import { md5 } from '../data/md5'
import { Unreadable, type Web } from './web'

/** SchaleDB の英語名（公式訳）と wiki の呼び名の違い。 */
const COSTUMES: Record<string, string> = {
  Armed: 'Battle',
  Bunny: 'Bunny Girl',
  Camp: 'Camping',
  'Cheer Squad': 'Cheerleader',
  Cycling: 'Riding',
  Pajamas: 'Pajama',
  'Pop Idol': 'Idol',
  School: 'School Uniform',
  Small: 'Kid',
  Track: 'Sportswear',
}

/** 公式訳がまだ無い生徒は、SchaleDB も wiki と同じ名前のことが多い。そのままを先に試す。 */
const pageNames = (english: string): string[] => {
  const renamed = english
    .replace(/^Aris\b/, 'Arisu')
    .replace('*', '＊')
    .replace(
      /\((.+)\)$/,
      (_, costume: string) => `(${COSTUMES[costume] ?? costume})`,
    )
  return [...new Set([english, renamed])].filter((name) => name !== '')
}

const toPath = (name: string) => encodeURIComponent(name.replaceAll(' ', '_'))

const pageUrl = (name: string) =>
  `https://bluearchive.wiki/wiki/${toPath(name)}`

/** 音声の URL のフォルダは、ファイル名の MD5 の先頭 1 桁と 2 桁で決まる（MediaWiki の決まり）。 */
const audioUrl = (name: string) => {
  const file = `${name} Title.ogg`
  const hash = md5(file.replaceAll(' ', '_'))
  return `https://static.wikitide.net/bluearchivewiki/${hash[0]}/${hash.slice(0, 2)}/${toPath(file)}`
}

/** 見出しの title に「名前・CharacterId・DevName」が 1 行ずつ、表に日本版の実装日が書いてある。 */
const parsePage = (html: string) => {
  const heading = /<th\b[^>]*\bcharacter-name\b[^>]*>/.exec(html)?.[0] ?? ''
  const title = /\btitle="([^"&]+)&#10;CharacterId: *(\d+)/.exec(heading)
  const date =
    /Release Date JP\s*<\/th>\s*<td[^>]*>\s*(\d{4})\/(\d\d)\/(\d\d)/.exec(html)
  if (!title || !date) {
    return null
  }
  return {
    name: title[1],
    id: Number(title[2]),
    releasedOn: date.slice(1).join('-'),
  }
}

const isOgg = (bytes: Uint8Array) =>
  new TextDecoder('latin1').decode(bytes.subarray(0, 4)) === 'OggS'

export interface TitleCall {
  /** ogg のまま。 */
  bytes: Uint8Array
  /** 見つけたページの URL。人が聴いて確かめるときに開く。 */
  page: string
}

/** その生徒のタイトルコール。まだ無いか、実装日の前なら null。 */
export const findTitleCall = async (
  web: Web,
  student: { id: number; english: string; wiki?: string },
  today: string,
): Promise<TitleCall | null> => {
  let other = ''
  const names = student.wiki ? [student.wiki] : pageNames(student.english)
  for (const page of names.map(pageUrl)) {
    const reply = await web.get(page)
    if (!reply) {
      continue
    }
    const found = parsePage(new TextDecoder().decode(reply.bytes))
    if (!found) {
      throw new Unreadable(`wiki のページの形が違います: ${page}`)
    }
    if (found.id !== student.id) {
      other = `（「${found.name}」は別の生徒 ${found.id} のページです）`
      continue
    }
    // 音声は、実装の何日も前から置かれていることがある
    if (found.releasedOn > today) {
      return null
    }
    // 別名のページは転送される。音声は転送先の名前で置かれている
    const audio = await web.get(audioUrl(found.name))
    if (!audio) {
      return null
    }
    if (!isOgg(audio.bytes)) {
      throw new Unreadable(`wiki の音声が ogg ではありません: ${page}`)
    }
    return { bytes: audio.bytes, page }
  }
  throw new Unreadable(
    `この生徒の wiki のページが、まだ無いか見つかりません${other}。ページがあれば、overrides.json のこの生徒の wiki に、その名前を書いてください`,
  )
}
