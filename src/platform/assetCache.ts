import { appUpdateConfig } from '../../pwa-app-update.config'

import { assetUrl } from './assets'

/**
 * 配っているファイルの一覧（ビルドで作る cache-manifest.json）を使って、端末に
 * どれだけ保存できているかを調べ、足りない分を保存する。
 * 保存する場所は Service Worker と同じ。
 */

const PARALLEL = 10

/** 作り直す前の画面だけが読むもの。更新していない端末のために配っている。 */
const FOR_OLD_VERSIONS = [
  'data/final.json',
  'fonts/kosugi-maru-core.woff2',
  'kokona-stamp.png',
]

interface AssetFile {
  path: string
  size: number
}

const totalOf = (files: readonly AssetFile[]) =>
  files.reduce((sum, { size }) => sum + size, 0)

/** 遊ぶのに要らないものと、Service Worker が保存しないものは数えない。 */
const isNeeded = (path: string) =>
  path !== '404.html' &&
  !FOR_OLD_VERSIONS.includes(path) &&
  !appUpdateConfig.passthrough?.paths?.includes(path)

export const parseManifest = (raw: unknown): AssetFile[] | null => {
  const { files } = (raw ?? {}) as { files?: Partial<AssetFile>[] }
  if (!Array.isArray(files)) {
    return null
  }
  const needed = files.flatMap((file) =>
    typeof file?.path === 'string' && isNeeded(file.path)
      ? [{ path: file.path, size: Number(file.size) || 0 }]
      : [],
  )
  return needed.length > 0 ? needed : null
}

/** 配っているファイルの一覧。通信できないときと、開発中は null。 */
const fetchFiles = async (): Promise<AssetFile[] | null> => {
  try {
    const response = await fetch(assetUrl('cache-manifest.json'), {
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    })
    return parseManifest(await response.json())
  } catch {
    return null
  }
}

const openCache = () => caches.open(appUpdateConfig.cacheName)

export interface Savings {
  saved: number
  total: number
  missing: AssetFile[]
}

/** 端末にある量と、まだ無いファイル。分からなければ null。 */
export const measureSavings = async (): Promise<Savings | null> => {
  const files = await fetchFiles()
  if (!files || !('caches' in window)) {
    return null
  }
  const keys = await (await openCache()).keys()
  const saved = new Set(keys.map(({ url }) => new URL(url).pathname))
  const missing = files.filter(
    ({ path }) => !saved.has(new URL(assetUrl(path), location.href).pathname),
  )
  const total = totalOf(files)
  return { saved: total - totalOf(missing), total, missing }
}

/**
 * 保存する。1 件ずつの失敗では止めず、失敗した数を返す。onSaved には、保存した量の
 * 合計を渡す。
 */
export const saveFiles = async (
  files: readonly AssetFile[],
  onSaved: (bytes: number) => void,
  signal: AbortSignal,
): Promise<number> => {
  const cache = await openCache()
  // Service Worker が動いていれば、取るだけで保存される。二重に書くと倍近く遅い
  const savesItself = Boolean(navigator.serviceWorker?.controller)
  const queue = [...files]
  let bytes = 0
  let failed = 0
  const work = async () => {
    for (
      let file = queue.shift();
      file && !signal.aborted;
      file = queue.shift()
    ) {
      const url = assetUrl(file.path)
      try {
        const response = await fetch(url, { signal })
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`)
        }
        if (!savesItself) {
          await cache.put(url, response)
        }
        bytes += file.size
        onSaved(bytes)
      } catch {
        failed += signal.aborted ? 0 : 1
      }
    }
  }
  await Promise.all(Array.from({ length: PARALLEL }, work))
  return failed
}

export const formatBytes = (bytes: number): string =>
  bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
    : `${Math.round(bytes / 1024)} KB`
