import type { StudentId } from './catalog'
import { isObject, toCount } from './json'

/**
 * 挑戦状（自作のクイズ）。定義を丸ごと URL の # の後ろに入れて渡す。
 *
 * 形は 2.x と同じ v2。2.x で作った URL を開け、ここで作った URL を 2.x でも
 * 開けるように、項目の名前と意味を変えない。名前が短いのは URL を短くするため。
 */

export type ChallengeQuestion =
  /** 択一。a = 正解、o = 決まった誤答、r = 挑むたびに選ぶ誤答の数。 */
  | { t: 'c'; a: StudentId; o: StudentId[]; r?: number; clip?: string }
  /** 組み合わせ。e の全員の声を、合う生徒に割り当てる。 */
  | { t: 'm'; e: StudentId[] }
  /** 名前の入力。lu = 候補を出さない。 */
  | { t: 'i'; a: StudentId; lu?: true; clip?: string }

export interface Challenge {
  title: string
  author?: string
  desc?: string
  /** 挑むたびに順番を変える。 */
  shuffle?: true
  q: ChallengeQuestion[]
}

export const CHALLENGE_LIMITS = {
  title: 40,
  author: 20,
  desc: 100,
  questions: 100,
  wrongs: 7,
  pairsMin: 2,
  pairsMax: 6,
} as const

/** 2.x の初めの形（v1）は、生徒を選ぶだけで問題は自動だった。 */
const V1_STUDENTS_MAX = 300

/**
 * これより長い文字列は開かない。正しいものは、圧縮しない形でも 13,000 字ほど。
 * 圧縮した壊れたデータも、この長さなら 15MB ほどまでしか膨らまない。
 */
const CODE_LENGTH_MAX = 20_000

/* ---- 検査 ---- */

export const uniqueIds = (value: unknown): StudentId[] =>
  Array.isArray(value) ? [...new Set(value.filter(toCount))] : []

/** 絵文字の途中で切ると残る片割れは消す。あると encodeURIComponent が失敗する。 */
export const toText = (value: unknown, limit: number): string =>
  typeof value === 'string'
    ? value
        .trim()
        .slice(0, limit)
        .replace(/\p{Cs}/gu, '')
    : ''

export const toClip = (value: unknown): string | undefined =>
  typeof value === 'string' && /^[\w-]+\.g[1-9]\d*$/.test(value)
    ? value
    : undefined

/** 壊れていれば null。その問題だけを捨てる。 */
export const parseQuestion = (raw: unknown): ChallengeQuestion | null => {
  if (!isObject(raw)) {
    return null
  }
  const { wrongs, pairsMin, pairsMax } = CHALLENGE_LIMITS
  if (raw.t === 'm') {
    const e = uniqueIds(raw.e)
    return e.length >= pairsMin && e.length <= pairsMax ? { t: 'm', e } : null
  }
  const a = toCount(raw.a)
  const clip = toClip(raw.clip)
  if (raw.t === 'c' && a) {
    const o = uniqueIds(raw.o)
      .filter((id) => id !== a)
      .slice(0, wrongs)
    const r = Math.min(toCount(raw.r), wrongs - o.length)
    return o.length + r > 0 ? { t: 'c', a, o, r: r || undefined, clip } : null
  }
  if (raw.t === 'i' && a) {
    return { t: 'i', a, lu: raw.lu === true || undefined, clip }
  }
  return null
}

/** v1 の出題方式ごとの問題。 */
const V1_QUESTIONS = new Map<unknown, (a: StudentId) => ChallengeQuestion>([
  ['multiple-choice', (a) => ({ t: 'c', a, o: [], r: 3 })],
  ['name-input', (a) => ({ t: 'i', a })],
  ['name-input-lunatic', (a) => ({ t: 'i', a, lu: true })],
])

const parseV1 = (raw: Record<string, unknown>): Challenge => {
  const toQuestion = V1_QUESTIONS.get(raw.mode)
  const ids = uniqueIds(raw.ids).slice(0, V1_STUDENTS_MAX)
  return {
    title: toText(raw.title, CHALLENGE_LIMITS.title),
    shuffle: true,
    q: toQuestion ? ids.map(toQuestion) : [],
  }
}

const parseV2 = (raw: Record<string, unknown>): Challenge => ({
  title: toText(raw.title, CHALLENGE_LIMITS.title),
  author: toText(raw.author, CHALLENGE_LIMITS.author) || undefined,
  desc: toText(raw.desc, CHALLENGE_LIMITS.desc) || undefined,
  shuffle: raw.shuffle === true || undefined,
  q: (Array.isArray(raw.q) ? raw.q : [])
    .map(parseQuestion)
    .filter((question) => question !== null)
    .slice(0, CHALLENGE_LIMITS.questions),
})

/* ---- URL ---- */

const toBase64Url = (bytes: Uint8Array): string =>
  btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '')

const fromBase64Url = (text: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(
    atob(text.replaceAll('-', '+').replaceAll('_', '/')),
    (char) => char.charCodeAt(0),
  )

const pipe = async (
  bytes: Uint8Array<ArrayBuffer>,
  through: CompressionStream | DecompressionStream,
): Promise<Uint8Array<ArrayBuffer>> =>
  new Uint8Array(
    await new Response(
      new Blob([bytes]).stream().pipeThrough(through),
    ).arrayBuffer(),
  )

export const encodeChallenge = async (
  challenge: Challenge,
): Promise<string> => {
  const json = JSON.stringify({ v: 2, ...challenge })
  const packed = await pipe(
    new TextEncoder().encode(json),
    new CompressionStream('deflate-raw'),
  )
  return `1.${toBase64Url(packed)}`
}

/** page は # も ? も付かないページの URL。 */
export const challengeUrl = (page: string, code: string): string =>
  `${page}#c=${code}`

/**
 * 文の中のどこにあっても挑戦状を拾う。URL でも、投稿の文ごとでも、
 * 値だけの貼り付けでも、アプリが # を %23 に変えた URL でもよい。
 */
export const findChallengeCode = (text: string): string | null =>
  (/(?:[#&?]|%23|%26|%3f)c(?:=|%3d)(\d+\.[\w-]+)/i.exec(text) ??
    /^\s*(\d+\.[\w-]+)\s*$/.exec(text))?.[1] ?? null

export interface DecodedChallenge {
  challenge: Challenge
  /** 壊れていて読めなかった問題の数。 */
  unreadable: number
}

const unpack = async (code: string): Promise<unknown> => {
  const bytes = fromBase64Url(code.slice(2))
  const json = code.startsWith('1.')
    ? await pipe(bytes, new DecompressionStream('deflate-raw'))
    : bytes
  return JSON.parse(new TextDecoder().decode(json))
}

/** 'newer' は新しい版のアプリで作られた形。更新を勧める。 */
export const decodeChallenge = async (
  code: string,
): Promise<DecodedChallenge | 'newer' | 'broken'> => {
  if (!/^[01]\./.test(code)) {
    return /^\d+\./.test(code) ? 'newer' : 'broken'
  }
  if (code.length > CODE_LENGTH_MAX) {
    return 'broken'
  }
  const raw = await unpack(code).catch(() => null)
  if (!isObject(raw) || typeof raw.v !== 'number') {
    return 'broken'
  }
  if (raw.v > 2) {
    return 'newer'
  }
  const [challenge, written] =
    raw.v === 1 ? [parseV1(raw), raw.ids] : [parseV2(raw), raw.q]
  return Array.isArray(written) && challenge.q.length > 0
    ? { challenge, unreadable: written.length - challenge.q.length }
    : 'broken'
}
