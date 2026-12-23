import {
  readLocalJSONIfValid,
  saveBinary,
  saveJSON,
} from '@/lib/fileOperations'

/**
 * SchaleDB からのデータ取得。URL の推測は一切行わず、
 * voice.json の AudioClip をそのまま使う(命名規則の変更に影響されない)。
 */

export const SCHALEDB_STUDENTS_URL =
  'https://schaledb.com/data/jp/students.json'
export const SCHALEDB_VOICE_URL = 'https://schaledb.com/data/jp/voice.json'

export const resolveStudentImageUrl = (studentId: number): string =>
  `https://schaledb.com/images/student/collection/${studentId}.webp`

/** SchaleDB への連続アクセスを避けるための既定待ち時間。 */
export const DEFAULT_REQUEST_INTERVAL_MS = 1000

export const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms))

/**
 * HTTP ステータスを保持する取得エラー。
 * 404 は「SchaleDB にまだ音源が上がっていない」という日常的な状態を意味し、
 * 通信障害などの本物の失敗と区別する必要があるため型で持つ。
 */
export class HttpStatusError extends Error {
  constructor(
    readonly status: number,
    readonly url: string,
  ) {
    super(`Failed to download ${url}: ${status}`)
    this.name = 'HttpStatusError'
  }
}

/**
 * 200 なのに中身が Web ページだった、というエラー。
 * SchaleDB は無い画像にも 404 ではなく 200 とアプリの HTML を返すため、
 * 「まだ置かれていない」と同じに扱う。
 */
export class MissingAssetError extends Error {
  constructor(readonly url: string) {
    super(`ファイルの代わりに HTML が返されました: ${url}`)
    this.name = 'MissingAssetError'
  }
}

export function isNotFoundError(error: unknown): boolean {
  return (
    (error instanceof HttpStatusError && error.status === 404) ||
    error instanceof MissingAssetError
  )
}

export type AssetKind = 'webp' | 'mp3' | 'ogg'

const ascii = (body: Uint8Array, start: number, end: number): string =>
  String.fromCharCode(...body.subarray(start, end))

/** 先頭のバイト列から、期待した形式のファイルかどうかを確かめる。 */
export function matchesAssetKind(body: Uint8Array, kind: AssetKind): boolean {
  switch (kind) {
    case 'webp':
      return ascii(body, 0, 4) === 'RIFF' && ascii(body, 8, 12) === 'WEBP'
    case 'ogg':
      return ascii(body, 0, 4) === 'OggS'
    case 'mp3':
      return (
        ascii(body, 0, 3) === 'ID3' ||
        // MPEG のフレーム同期(11ビットがすべて1)
        (body.length > 1 && body[0] === 0xff && (body[1] & 0xe0) === 0xe0)
      )
  }
}

/** 期待した形式でなければ例外にする。保存や R2 への送信より前に呼ぶ。 */
export function assertAssetKind(
  body: Uint8Array,
  contentType: string | null,
  kind: AssetKind,
  url: string,
): void {
  if (matchesAssetKind(body, kind)) {
    return
  }
  const isHtml =
    /^text\/html\b/i.test(contentType ?? '') ||
    /^\s*<(!doctype|html)\b/i.test(ascii(body, 0, 64))
  if (isHtml) {
    throw new MissingAssetError(url)
  }
  throw new Error(
    `${kind} ではないデータが返されました(${contentType ?? '種類不明'}、${body.length}バイト): ${url}`,
  )
}

async function fetchJson(url: string): Promise<unknown> {
  const response = await fetch(url)
  if (!response.ok) {
    throw new Error(
      `Failed to fetch ${url}: ${response.status} ${response.statusText}`,
    )
  }
  return response.json()
}

/**
 * JSON を取得してローカルにキャッシュする。キャッシュがあればネットワークを使わない。
 * キャッシュの破棄は `npm run local-cache:purge` か tmp/ の削除で行う。
 */
export async function fetchJsonWithCache(
  url: string,
  cachePath: string,
): Promise<unknown> {
  const cached = readLocalJSONIfValid(cachePath)
  if (cached !== null) {
    return cached
  }
  const data = await fetchJson(url)
  saveJSON(cachePath, data)
  return data
}

/**
 * ファイルを取得して保存し、そのレスポンスから指紋を返す。
 * 指紋を取るためだけに HEAD を追加で投げると SchaleDB へのリクエストが倍になるため、
 * GET のレスポンスヘッダーから読み取る。
 */
export async function downloadBinary(
  url: string,
  localPath: string,
  kind: AssetKind,
): Promise<RemoteAssetSignature> {
  const response = await fetch(url)
  if (!response.ok) {
    throw new HttpStatusError(response.status, url)
  }
  // 全体をメモリに載せてから書くため、失敗時に不完全なファイルが残らない。
  // 対象は音声 15-35KB / 画像も小さく、件数も数百なので問題にならない。
  const body = new Uint8Array(await response.arrayBuffer())
  assertAssetKind(body, response.headers.get('content-type'), kind, url)
  saveBinary(localPath, body)

  const contentLength = Number(response.headers.get('content-length'))
  return {
    etag: response.headers.get('etag'),
    size:
      Number.isFinite(contentLength) && contentLength > 0
        ? contentLength
        : body.byteLength,
  }
}

export interface RemoteAssetSignature {
  etag: string | null
  size: number | null
}

/** 更新検知用。取得できない場合は null。 */
export async function headRemoteAsset(
  url: string,
): Promise<RemoteAssetSignature | null> {
  try {
    const response = await fetch(url, { method: 'HEAD' })
    if (!response.ok) {
      return null
    }
    const size = Number(response.headers.get('content-length'))
    return {
      etag: response.headers.get('etag'),
      size: Number.isFinite(size) && size > 0 ? size : null,
    }
  } catch {
    return null
  }
}
