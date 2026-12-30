import { beforeEach, describe, expect, it } from 'vitest'

import { describeResult } from './report'
import { sound, wikiUrl, World, YAEKO } from './testing'

let world: World
beforeEach(() => {
  world = new World()
})

const show = async (others: string[] = []) =>
  describeResult(world.data.ledger, await world.ingest(), others)

describe('足すものの 1 行目', () => {
  it('音声だけが見つかった生徒は、追加と分けて書く', async () => {
    world.list({ id: 10156, name: 'ヤエコ', english: 'Yaeko' })
    world.accept((await world.ingest()).ready)
    world.sing(10156, 'ch0358_title', sound(10156))
    world.list({ id: 20065, name: 'ムツエ' })
    expect(await show()).toMatch(
      /^足すもの: ムツエを追加、ヤエコの音声を追加\n/,
    )
  })

  it('同じ録音の MD5 だけなら、画面は変わらないと書く', async () => {
    world.sing(10000, 'ichiko_title', sound(10000, { filter: 'volume=1.2' }))
    expect(await show()).toMatch(
      /^足すもの: 音声 1 本の MD5 を記録（同じ録音なので、画面は変わらない）\n/,
    )
  })

  it('手書きの設定で固定した名前や声優なら、画面は変わらないと書く', async () => {
    world.list({ id: 10001, name: 'ココノ', cv: '別の人' })
    world.data.overrides.students[10001] = { cv: '声優B' }
    expect(await show()).toMatch(
      /^足すもの: ココノの SchaleDB での名前か声優を記録（.*画面は変わらない）\n/,
    )
  })
})

describe('画面に出す文', () => {
  it('足すもの・置くだけのもの・知らせ・記録を分けて書く', async () => {
    world.release({ id: 10156, name: 'ヤエコ' }, 'ch0358_title')
    world.list({ id: 20065, name: 'ムツエ' })
    world.describe(20065, { name: 'ムツエ' })
    world.unlist(10005)
    const lost =
      'ナナセ が SchaleDB から消えました。一覧に残り、公開も続きます。承知したら overrides.json の students["10005"].gone に理由を書いてください'
    expect(await show(['image/10010.webp']))
      .toBe(`足すもの: ヤエコ、ムツエを追加
  ヤエコ（10156、声優B）
  ムツエ（20065、声優B）
  audio/10156/ch0358_title.g1.mp3 ← https://r2.schaledb.com/voice/JP_Voice/ch0358_title.mp3

R2 に置くだけのもの
  image/10010.webp

見てほしいこと
  ${lost}

ほかに分かったこと
  ムツエ は音声待ちです

書く所（npm run data:edit で直す。次のデプロイでサイトに出る）
  meta/overrides.json
  meta/students.json（students.json と書いてあるものだけ）
  students["10158"].cv は、"students" の中に "10158": {"cv":"…"} と書くという意味`)
  })

  it('何も無ければ、無いとだけ書く', async () => {
    expect(await show()).toBe('足すものはありません')
  })
})

describe('確かめてから足すもの', () => {
  /** 録り直し・改名・形態・増えた音声を、1 度に起こす。 */
  const changeAll = () => {
    world.sing(10000, 'ichiko_title', sound(777))
    world.list({ id: 10001, name: 'ココノー', cv: '別の人' })
    world.sing(10002, 'tooko_2_title', sound(778))
    world.list({ id: 10156, name: 'ヤエコ' })
    world.list({ id: 10157, name: 'ヤエコ' })
    world.sing(10156, 'ch0358_title', sound(779))
  }

  /** 「次からも出さないなら」に書いてあるとおりに、手書きの設定へ書く。 */
  const refuse = (text: string) => {
    const lines = text.matchAll(
      /次からも出さないなら: "(students|clips)" の中に "(.+?)": (.+)$/gm,
    )
    for (const [, section, key, value] of lines) {
      const table = world.data.overrides[section as 'students' | 'clips']
      table[key] = JSON.parse(value)
    }
  }

  it('理由・元の音声・足した結果・出さない書き方を、生徒ごとに書く', async () => {
    world.sing(10000, 'ichiko_title', sound(777))
    expect(await show()).toContain(`確かめてから足すもの
  10000 イチコ
    確かめること: 録り直し。SchaleDB の音声が、今の音声と違う録音になった
    開いて確かめる: 音声 https://r2.schaledb.com/voice/JP_Voice/ichiko_title.mp3
    開いて確かめる: 今の音声 https://bluaka-title-call-quiz.pages.dev/audio/10000/ichiko_title.g1.mp3
    足すと: 出題には新しい音声（ichiko_title.g2）が使われる。前の音声（ichiko_title.g1）も残るので、見分けられるように "clips" の中に "ichiko_title.g1": {"label":"初代"} のように書く。声優が代わったのなら、前の声優の cv も書く
    次からも出さないなら: "clips" の中に "ichiko_title.g2": {"exclude":"使わない理由"}
`)
  })

  it('2 度目の録り直しでは、1 つ前の世代を前の音声として出す', async () => {
    world.sing(10000, 'ichiko_title', sound(777))
    world.accept((await world.ingest()).reviewed)
    world.sing(10000, 'ichiko_title', sound(888))
    expect(await show()).toContain(
      '新しい音声（ichiko_title.g3）が使われる。前の音声（ichiko_title.g2）',
    )
  })

  it('wiki の音声は、ページを開いて聴ける', async () => {
    const ogg = sound(10000, { format: 'ogg' })
    world.list({ id: 10156, name: 'ヤエコ', english: 'Yaeko' })
    world.describe(10156, { name: 'Yaeko', ogg })
    expect(await show()).toContain(
      `開いて確かめる: 音声のある wiki のページ ${wikiUrl('Yaeko')}\n`,
    )
  })

  it('形態が分かれる生徒の声なら、声の主の書き方も出す', async () => {
    world.list({ id: 10010, name: 'イチコ', cv: '声優A' })
    world.data.ledger.students[0].forms = [10000, 10010]
    world.sing(10000, 'ichiko_b_title', sound(10010))
    expect(await show()).toContain(
      '声の主: 10010 の声なら "clips" の中に "ichiko_b_title.g1": {"owner":10010}\n',
    )
  })

  it('生徒はそのまま足せて、音声だけを確かめるときは、音声の断り方を書く', async () => {
    world.list({ id: 10156, name: 'ヤエコ' })
    world.sing(10156, 'ch0358_title', sound(10156, { seconds: 0.5 }))
    const text = await show()
    expect(text).toContain('足すもの: ヤエコを追加\n')
    expect(text).toContain(
      '次からも出さないなら: "clips" の中に "ch0358_title.g1": {"exclude":',
    )
  })

  it('書いてあるとおりに断れば、次から出ない', async () => {
    changeAll()
    const text = await show()
    expect(text.match(/^  \d+ .+$/gm)).toEqual([
      '  10001 ココノ',
      '  10156 ヤエコ',
      '  10002 トオコ',
      '  10000 イチコ',
    ])
    expect(text).toContain('collection/10157.webp')
    expect(text).toContain('今の音声に加えて、tooko_2_title.g1 も')
    refuse(text)
    const { reviewed, troubles } = await world.ingest()
    expect({ reviewed, troubles }).toEqual({ reviewed: [], troubles: [] })
  })
})
