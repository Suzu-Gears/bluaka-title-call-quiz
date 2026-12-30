import { execFileSync } from 'node:child_process'

import ffmpegPath from 'ffmpeg-static'

import { imageFile, type ClipRecord } from '../data/ledger'
import { md5 } from '../data/md5'
import type { Media } from '../data/media'
import { dataOf } from '../data/testData'
import { applyChanges, needsReview, type Change } from './change'
import { webOf } from './fixtures/web'
import { ingest } from './ingest'
import { imageUrl, voiceUrl } from './schale'
import type { Web } from './web'

export const TODAY = '2026-12-24'

const SCHALE = 'https://schaledb.com'
export const JP_STUDENTS = `${SCHALE}/data/jp/students.min.json`
export const JP_VOICES = `${SCHALE}/data/jp/voice.min.json`
export const EN_STUDENTS = `${SCHALE}/data/en/students.min.json`
export const wikiUrl = (name: string) =>
  `https://bluearchive.wiki/wiki/${encodeURIComponent(name)}`

const sounds = new Map<string, Uint8Array>()

/** 声の代わりの雑音。seed が同じなら同じ録音で、filter や形式が違えば中身は変わる。 */
export const sound = (
  seed: number,
  { format = 'mp3', filter = 'anull', seconds = 1 } = {},
): Uint8Array => {
  const key = [seed, format, filter, seconds].join()
  const made =
    sounds.get(key) ??
    new Uint8Array(
      execFileSync(ffmpegPath!, [
        ...['-v', 'error', '-f', 'lavfi'],
        ...['-i', `anoisesrc=c=brown:seed=${seed}:d=${seconds}:r=44100`],
        ...['-af', filter, '-f', format, 'pipe:1'],
      ]),
    )
  sounds.set(key, made)
  return made
}

const webp = (id: number) => {
  const bytes = Buffer.from(`RIFF....WEBP${id}`)
  bytes.writeUInt32LE(bytes.length - 8, 4)
  return new Uint8Array(bytes)
}

const respond = (bytes: Uint8Array) => () =>
  new Response(bytes, { headers: { etag: `"${md5(bytes)}"` } })

interface Listing {
  id: number
  name: string
  cv?: string
  devName?: string
  english?: string
  released?: boolean
}

/** SchaleDB にこれから載る生徒。 */
export const YAEKO = {
  id: 10156,
  name: 'ヤエコ',
  devName: 'CH0358',
  english: 'Yaeko',
}

/** 変更を 1 行で表す。何が起きたかを見比べるため。 */
export const summarize = (changes: Change[]) =>
  changes.map((change) => {
    switch (change.kind) {
      case 'add':
        return `追加 ${change.record.name}`
      case 'edit':
        return `変更 ${change.name} ${change.cv}`
      case 'voice':
        return `音声 ${change.clip.file} ${change.clip.from}`
      case 'confirm':
        return `MD5 ${change.file}`
    }
  })

/**
 * 小さな SchaleDB・wiki・R2 と、それに合った生徒データ。
 * 一覧には 6 人いて、何も変えなければ取り込みも何も変えない。
 */
export class World {
  /** SchaleDB の 3 つの JSON の中身。キーは生徒の Id。 */
  students: Record<string, Record<string, unknown>> = {}
  voices: Record<string, { Normal: Record<string, unknown>[] }> = {}
  englishNames: Record<string, unknown> = {}
  /** 画像・音声・wiki のページ。JSON の URL を書くと、そちらが返る。 */
  pages: Record<string, () => Response> = {}
  /** R2 の中身と、今回の取り込みで増えたもの。 */
  stored = new Map<string, Uint8Array>()
  placed: string[] = []
  data = dataOf([])

  constructor() {
    this.enroll({ id: 10000, name: 'イチコ', cv: '声優A' }, 'ichiko_title')
    this.enroll({ id: 10001, name: 'ココノ' }, 'kokono_title')
    this.enroll({ id: 10002, name: 'トオコ' }, 'tooko_title')
    this.enroll({ id: 10003, name: 'ミツエ' }, 'mitsue_title')
    this.enroll({ id: 10004, name: 'ニイナ' }, 'niina_title')
    this.enroll({ id: 10005, name: 'ナナセ' }, 'nanase_title')
  }

  /** SchaleDB に生徒を載せる。画像も置く。 */
  list({ id, name, cv = '声優B', ...rest }: Listing) {
    const { devName = `CH${id}`, english = name, released = true } = rest
    this.students[id] = {
      Id: id,
      Name: name,
      CharacterVoice: cv,
      DevName: devName,
      DefaultOrder: Object.keys(this.students).length,
      IsReleased: [released, false, false],
    }
    this.englishNames[id] = { Id: id, Name: english }
    this.pages[imageUrl(id)] = respond(webp(id))
  }

  /** SchaleDB に、音声も一緒に載せる。 */
  release(listing: Listing, clipId: string) {
    this.list(listing)
    this.sing(listing.id, clipId, sound(listing.id))
  }

  unlist(...ids: number[]) {
    for (const id of ids) {
      delete this.students[id]
      delete this.voices[id]
    }
  }

  /** SchaleDB に音声を載せる。同じ名前なら差し替える。 */
  sing(id: number, clipId: string, bytes: Uint8Array) {
    const path = `JP_Voice/${clipId}.mp3`
    this.voices[id] ??= { Normal: [] }
    if (!this.pages[voiceUrl(path)]) {
      this.voices[id].Normal.push({ Group: 'UITitleIdle1', AudioClip: path })
    }
    this.pages[voiceUrl(path)] = respond(bytes)
  }

  /** wiki にページを作る。ogg を渡せば音声も置く。 */
  describe(
    id: number,
    {
      name,
      on = '2026/12/23',
      ogg,
    }: { name: string; on?: string; ogg?: Uint8Array },
  ) {
    const html = `<table>
<tr><th class="character-name" title="${name}&#10;CharacterId: ${id}&#10;DevName: CH${id}">${name}</th></tr>
<tr><th>Release Date JP</th><td>${on}</td></tr></table>`
    this.pages[wikiUrl(name)] = () => new Response(html)
    if (ogg) {
      const file = `${name}_Title.ogg`
      const hash = md5(file)
      this.pages[
        `https://static.wikitide.net/bluearchivewiki/${hash[0]}/${hash.slice(0, 2)}/${file}`
      ] = respond(ogg)
    }
  }

  /** SchaleDB・R2・一覧の全部にいる生徒にする。 */
  enroll(listing: Listing, clipId: string) {
    const { id, name, cv = '声優B' } = listing
    this.release(listing, clipId)
    const file = `audio/${id}/${clipId}.g1.mp3`
    const bytes = sound(id)
    this.stored.set(file, bytes)
    this.stored.set(imageFile(id), webp(id))
    const clip: ClipRecord = {
      file,
      from: 'schaledb',
      schaledbMd5: md5(bytes),
    }
    this.data.ledger.students.push({ id, name, cv, clips: [clip] })
  }

  web(): Web {
    const json = (value: unknown) => () => Response.json(value)
    return webOf({
      [JP_STUDENTS]: json(this.students),
      [JP_VOICES]: json(this.voices),
      [EN_STUDENTS]: json(this.englishNames),
      ...this.pages,
    })
  }

  media(): Media {
    const { stored, placed } = this
    return {
      list: async () =>
        new Map([...stored].map(([file, bytes]) => [file, md5(bytes)])),
      get: async (file) => {
        const bytes = stored.get(file)
        if (!bytes) {
          throw new Error(`R2 にありません: ${file}`)
        }
        return bytes
      },
      put: async (file, bytes) => {
        if (stored.has(file)) {
          throw new Error(`R2 への上書きです: ${file}`)
        }
        stored.set(file, bytes)
        placed.push(file)
      },
    }
  }

  async ingest(today = TODAY) {
    const result = await ingest({
      ...this.data,
      web: this.web(),
      media: this.media(),
      today,
    })
    const ready = result.changes.filter((change) => !needsReview(change))
    const reviewed = result.changes.filter(needsReview)
    return { ...result, ready, reviewed }
  }

  /** 変更を一覧に入れる。 */
  accept(changes: Change[]) {
    this.data.ledger = applyChanges(this.data.ledger, changes)
    this.placed = []
  }
}
