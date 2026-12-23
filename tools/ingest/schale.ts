import { md5 } from '../data/md5'
import { Unreadable, type Reply, type Web } from './web'

export interface SchaleStudent {
  id: number
  name: string
  /** 空白は除いてある。SchaleDB で空なら空のまま。 */
  cv: string
  devName: string
  order: number
  released: boolean
}

export interface Snapshot {
  students: SchaleStudent[]
  /** タイトルコール。clipId → 載っている生徒と、置き場所。 */
  voices: Map<string, { student: number; path: string }>
}

const DATA = 'https://schaledb.com/data'
const TITLE_CALL = 'UITitleIdle1'

type Fields = Record<string, unknown>

const isFields = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const fieldsOf = (value: unknown): Fields => (isFields(value) ? value : {})

const parseJson = (bytes: Uint8Array): unknown => {
  try {
    return JSON.parse(new TextDecoder().decode(bytes))
  } catch {
    return undefined
  }
}

const readJson = async (web: Web, path: string): Promise<Fields> => {
  const reply = await web.get(`${DATA}/${path}`)
  const value = reply && parseJson(reply.bytes)
  if (!isFields(value)) {
    throw new Unreadable(`SchaleDB の ${path} を JSON として読めません`)
  }
  return value
}

/** 名前と声優は、コミットの文や画面にそのまま出る。 */
const SAFE_TEXT = /^[^\p{C}<>&"]{0,40}$/u

const toStudent = (raw: unknown): SchaleStudent => {
  const { Id, Name, CharacterVoice, DevName, DefaultOrder, IsReleased } =
    fieldsOf(raw)
  const name = typeof Name === 'string' ? Name.trim() : ''
  const cv =
    typeof CharacterVoice === 'string'
      ? CharacterVoice.replace(/\s+/g, '')
      : null
  const released: unknown = Array.isArray(IsReleased) ? IsReleased[0] : null
  if (
    typeof Id !== 'number' ||
    typeof DevName !== 'string' ||
    typeof DefaultOrder !== 'number' ||
    typeof released !== 'boolean' ||
    name === '' ||
    !SAFE_TEXT.test(name) ||
    cv === null ||
    !SAFE_TEXT.test(cv)
  ) {
    throw new Error(
      `SchaleDB の生徒の形が違います: ${JSON.stringify({ Id, Name, CharacterVoice, DevName, DefaultOrder, IsReleased })}`,
    )
  }
  return {
    id: Id,
    name,
    cv,
    devName: DevName,
    order: DefaultOrder,
    released,
  }
}

const toVoice = (student: string, { AudioClip }: Fields) => {
  const path = String(AudioClip)
  const clipId = /^[\w-]+\/([\w-]+)\.mp3$/.exec(path)?.[1]
  if (!clipId) {
    throw new Error(`SchaleDB の音声の形が違います: ${student} ${path}`)
  }
  return [clipId, { student: Number(student), path }] as const
}

const toVoices = (raw: Fields): Snapshot['voices'] =>
  new Map(
    Object.entries(raw).flatMap(([student, categories]) =>
      Object.values(fieldsOf(categories))
        .flat()
        .map(fieldsOf)
        .filter(({ Group }) => Group === TITLE_CALL)
        .map((voice) => toVoice(student, voice)),
    ),
  )

/** 読めないときも形が違うときも例外になり、全体が止まる。 */
export const readSnapshot = async (web: Web): Promise<Snapshot> => {
  const students = await readJson(web, 'jp/students.min.json')
  const voices = await readJson(web, 'jp/voice.min.json')
  return {
    students: Object.values(students).map(toStudent),
    voices: toVoices(voices),
  }
}

const toEnglishName = (raw: unknown): [number, string] => {
  const { Id, Name } = fieldsOf(raw)
  if (typeof Id !== 'number' || typeof Name !== 'string') {
    throw new Unreadable('SchaleDB の英語名の形が違います')
  }
  return [Id, Name]
}

/** wiki のページを探すときだけ使う。 */
export const readEnglishNames = async (
  web: Web,
): Promise<Map<number, string>> => {
  const students = await readJson(web, 'en/students.min.json')
  return new Map(Object.values(students).map(toEnglishName))
}

const textAt = (bytes: Uint8Array, start: number, end: number) =>
  new TextDecoder('latin1').decode(bytes.subarray(start, end))

const isHtml = ({ bytes }: Reply) =>
  textAt(bytes, 0, 15).toLowerCase() === '<!doctype html>'

/** 途中で切れていれば、RIFF ヘッダーの長さと合わない。 */
const isWholeWebp = (bytes: Uint8Array) =>
  bytes.length > 12 &&
  textAt(bytes, 0, 4) === 'RIFF' &&
  textAt(bytes, 8, 12) === 'WEBP' &&
  new DataView(bytes.buffer, bytes.byteOffset).getUint32(4, true) + 8 ===
    bytes.length

export const imageUrl = (id: number): string =>
  `https://schaledb.com/images/student/collection/${id}.webp`

/** SchaleDB は、無い画像に 200 で HTML を返す。 */
export const getImage = async (
  web: Web,
  id: number,
): Promise<Uint8Array | null> => {
  const url = imageUrl(id)
  const reply = await web.get(url)
  if (!reply || isHtml(reply)) {
    return null
  }
  if (!isWholeWebp(reply.bytes)) {
    throw new Unreadable(`webp ではないか、途中で切れています: ${url}`)
  }
  return reply.bytes
}

export const voiceUrl = (path: string): string =>
  `https://r2.schaledb.com/voice/${path}`

/** SchaleDB の音声の ETag は、中身の MD5 になっている。 */
export const getVoice = async (
  web: Web,
  path: string,
): Promise<Uint8Array | null> => {
  const reply = await web.get(voiceUrl(path))
  if (!reply) {
    return null
  }
  if (md5(reply.bytes) !== reply.etag) {
    throw new Unreadable(`中身と ETag が合いません: ${voiceUrl(path)}`)
  }
  return reply.bytes
}

export const voiceMd5 = async (
  web: Web,
  path: string,
): Promise<string | null> => {
  const etag = await web.etag(voiceUrl(path))
  if (etag === '') {
    throw new Unreadable(`ETag がありません: ${voiceUrl(path)}`)
  }
  return etag
}
