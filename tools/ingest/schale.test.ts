import { describe, expect, it } from 'vitest'

import { md5 } from '../data/md5'
import { broken, webOf } from './fixtures/web'
import {
  getImage,
  getVoice,
  readEnglishNames,
  readSnapshot,
  voiceMd5,
} from './schale'
import { Unreadable } from './web'

const STUDENTS = 'https://schaledb.com/data/jp/students.min.json'
const VOICES = 'https://schaledb.com/data/jp/voice.min.json'
const ENGLISH = 'https://schaledb.com/data/en/students.min.json'

const ichiko = {
  Id: 10000,
  Name: 'イチコ',
  CharacterVoice: '声優 ',
  DevName: 'Aru',
  DefaultOrder: 0,
  IsReleased: [true, true, false],
}
const title = { Group: 'UITitleIdle1', AudioClip: 'jp_aru/ichiko_title.mp3' }

const read = (student: object, voice: object = title) =>
  readSnapshot(
    webOf({
      [STUDENTS]: () => Response.json({ 10000: student }),
      [VOICES]: () => Response.json({ 10000: { Normal: [voice] } }),
    }),
  )

describe('生徒と音声の一覧', () => {
  it('名前の前後と、声優の全部の空白を除く', async () => {
    const { students } = await read({
      ...ichiko,
      Name: ' イチコ　',
      CharacterVoice: '声優 の　名前 ',
    })
    expect(students).toEqual([
      {
        id: 10000,
        name: 'イチコ',
        cv: '声優の名前',
        devName: 'Aru',
        order: 0,
        released: true,
      },
    ])
  })

  it('声優が空なら、空のまま返す', async () => {
    const { students } = await read({ ...ichiko, CharacterVoice: ' ' })
    expect(students[0].cv).toBe('')
  })

  it.each(Object.keys(ichiko))('%s が無い・型が違うなら止める', async (key) => {
    const message = '生徒の形が違います'
    await expect(read({ ...ichiko, [key]: undefined })).rejects.toThrow(message)
    await expect(read({ ...ichiko, [key]: null })).rejects.toThrow(message)
    await expect(read({ ...ichiko, [key]: [[]] })).rejects.toThrow(message)
  })

  it.each(['', '<b>イチコ</b>', 'イチコ\n追加'])(
    '名前が %j なら止める',
    async (Name) => {
      await expect(read({ ...ichiko, Name })).rejects.toThrow('形が違います')
    },
  )

  it('知らない項目が増えても読む', async () => {
    await expect(read({ ...ichiko, MomoTalk: [] })).resolves.toBeDefined()
  })

  it('タイトルコールだけを、音声の名前で引ける', async () => {
    const web = webOf({
      [STUDENTS]: () => Response.json({}),
      [VOICES]: () =>
        Response.json({
          10000: {
            Normal: [title, { Group: 'Lobby', AudioClip: 'jp_aru/lobby.mp3' }],
            Event: [],
          },
          10099: {},
        }),
    })
    expect([...(await readSnapshot(web)).voices]).toEqual([
      ['ichiko_title', { student: 10000, path: 'jp_aru/ichiko_title.mp3' }],
    ])
  })

  it.each([undefined, 'jp_aru/ichiko title.mp3', 'jp_aru/ichiko_title.ogg'])(
    'タイトルコールの置き場所が %j なら、無いことにせずに止める',
    async (AudioClip) => {
      await expect(read(ichiko, { ...title, AudioClip })).rejects.toThrow(
        '音声の形が違います',
      )
    },
  )

  it.each([STUDENTS, VOICES])('%s が読めなければ止める', async (url) => {
    const good = {
      [STUDENTS]: () => Response.json({}),
      [VOICES]: () => Response.json({}),
    }
    const half = () => new Response('{"10000":{"Id":10000,"Na')
    const html = () => new Response('<!DOCTYPE html><title>SchaleDB</title>')
    const list = () => Response.json([])
    const gone = () => new Response(null, { status: 404 })
    for (const bad of [half, html, list, gone, broken]) {
      await expect(
        readSnapshot(webOf({ ...good, [url]: bad })),
      ).rejects.toThrow()
    }
    await expect(readSnapshot(webOf(good))).resolves.toBeDefined()
  })
})

describe('英語名', () => {
  const names = (answer: () => Response) =>
    readEnglishNames(webOf({ [ENGLISH]: answer }))

  it('Id で引ける', async () => {
    const map = await names(() =>
      Response.json({ 10000: { ...ichiko, Name: 'Aru' } }),
    )
    expect(map.get(10000)).toBe('Aru')
  })

  it('読めない・形が違うときは、wiki の分だけを飛ばせるようにする', async () => {
    const html = () => new Response('<!DOCTYPE html>')
    const nameless = () => Response.json({ 10000: { Id: 10000 } })
    for (const bad of [html, nameless, broken]) {
      await expect(names(bad)).rejects.toThrow(Unreadable)
    }
  })
})

describe('画像', () => {
  const image = (answer: () => Response) =>
    getImage(
      webOf({
        'https://schaledb.com/images/student/collection/10000.webp': answer,
      }),
      10000,
    )
  const webp = Buffer.from('RIFF\x0c\0\0\0WEBPVP8 data', 'latin1')

  it('そろっていれば中身を返す', async () => {
    const bytes = await image(() => new Response(webp))
    expect(Buffer.from(bytes!)).toEqual(webp)
  })

  it('404 と、200 で返る HTML は無い', async () => {
    expect(await image(() => new Response(null, { status: 404 }))).toBeNull()
    expect(
      await image(() => new Response('<!DOCTYPE html>\n<html lang="en">')),
    ).toBeNull()
  })

  it('途中で切れている・webp でない・5xx は読めなかった', async () => {
    const cut = () => new Response(webp.subarray(0, -1))
    const png = () => new Response('\x89PNG\r\n\x1a\n0000000000000000')
    const empty = () => new Response('')
    for (const bad of [cut, png, empty, broken]) {
      await expect(image(bad)).rejects.toThrow(Unreadable)
    }
  })
})

describe('音声', () => {
  const PATH = 'jp_aru/ichiko_title.mp3'
  const webWith = (answer: () => Response) =>
    webOf({ [`https://r2.schaledb.com/voice/${PATH}`]: answer })
  const withEtag = (etag: string) => () =>
    new Response('voice', { headers: { etag } })
  const good = withEtag(`"${md5('voice')}"`)
  const missing = () => new Response(null, { status: 404 })

  it('中身の MD5 が ETag と同じなら返す', async () => {
    const bytes = await getVoice(webWith(good), PATH)
    expect(new TextDecoder().decode(bytes!)).toBe('voice')
    expect(await voiceMd5(webWith(good), PATH)).toBe(md5('voice'))
  })

  it('404 は無い', async () => {
    expect(await getVoice(webWith(missing), PATH)).toBeNull()
    expect(await voiceMd5(webWith(missing), PATH)).toBeNull()
  })

  it('MD5 が合わない・ETag が無い・5xx は読めなかった', async () => {
    const noEtag = () => new Response('voice')
    for (const bad of [withEtag(`"${md5('other')}"`), noEtag, broken]) {
      await expect(getVoice(webWith(bad), PATH)).rejects.toThrow(Unreadable)
    }
    for (const bad of [noEtag, broken]) {
      await expect(voiceMd5(webWith(bad), PATH)).rejects.toThrow(Unreadable)
    }
  })
})
