import { beforeEach, describe, expect, it } from 'vitest'

import { commitMessage, describeResult } from './report'
import { IKUMI, sound, wikiUrl, World } from './testing'

let world: World
beforeEach(() => {
  world = new World()
})

const commit = async () =>
  commitMessage(world.data.ledger, (await world.ingest()).ready)

const show = async (others: string[] = []) =>
  describeResult(world.data.ledger, await world.ingest(), { others })

describe('コミットの文', () => {
  it('1 行目に、誰が増えたかを書く', async () => {
    world.list({ id: 10155, name: 'シミコ（マジカル）' })
    expect(await commit()).toMatch(/^data: シミコ（マジカル）を追加\n\n/)
  })

  it('音声だけが見つかった生徒は、追加と分けて書く', async () => {
    world.list({ id: 10156, name: 'イクミ', english: 'Ikumi' })
    world.accept((await world.ingest()).ready)
    world.sing(10156, 'ch0358_title', sound(10156))
    world.list({ id: 20065, name: 'マミ' })
    expect(await commit()).toMatch(/^data: マミを追加、イクミの音声を追加\n/)
  })

  it('2 行目からに、誰に何を足したかと、音声の取得元を書く', async () => {
    world.release({ id: 10156, name: 'イクミ' }, 'ch0358_title')
    world.list({ id: 10000, name: 'アル社長', cv: '近藤玲奈' })
    world.data.overrides.students[10000] = { name: 'アル' }
    expect(await commit()).toBe(
      `data: イクミを追加、アル社長の SchaleDB での名前か声優を記録（上書き表で固定してあるので、画面は変わらない）

- イクミ（10156、山根綺）
- アル社長（10000、近藤玲奈）
- audio/10156/ch0358_title.g1.mp3 ← https://r2.schaledb.com/voice/JP_Voice/ch0358_title.mp3
`,
    )
  })

  it('同じ録音の MD5 だけなら、画面は変わらないと書く', async () => {
    world.sing(10000, 'aru_title', sound(10000, { filter: 'volume=1.2' }))
    expect(await commit()).toMatch(
      /^data: 音声 1 本の MD5 を記録（同じ録音なので、画面は変わらない）\n/,
    )
  })
})

it('公開のビルドが取り込んだ分も書く', async () => {
  const [aru] = world.data.ledger.students
  expect(commitMessage(world.data.ledger, [], [aru])).toBe(
    `data: アルを記録

- アル（10000、近藤玲奈）
- audio/10000/aru_title.g1.mp3
`,
  )
  world.list(IKUMI)
  const { ready } = await world.ingest()
  expect(commitMessage(world.data.ledger, ready, [aru])).toMatch(
    /^data: イクミを追加、アルを記録\n/,
  )
})

describe('声優だけの変更', () => {
  beforeEach(() => {
    world.list({ id: 10001, name: 'エイミ', cv: '別の人' })
  })

  it('画面に出る', async () => {
    const { reviewed } = await world.ingest()
    expect(commitMessage(world.data.ledger, reviewed)).toMatch(
      /^data: エイミの名前か声優を更新\n/,
    )
  })

  it('上書き表で固定してあれば、画面は変わらないと書く', async () => {
    world.data.overrides.students[10001] = { cv: '山根綺' }
    expect(await commit()).toMatch(
      /^data: エイミの SchaleDB での名前か声優を記録（.*画面は変わらない）\n/,
    )
  })
})

describe('画面に出す文', () => {
  it('足すもの・置くだけのもの・知らせ・記録を分けて書く', async () => {
    world.release({ id: 10156, name: 'イクミ' }, 'ch0358_title')
    world.list({ id: 20065, name: 'マミ' })
    world.describe(20065, { name: 'マミ' })
    world.unlist(10005)
    const lost =
      'ホシノ が SchaleDB から消えました。目録に残り、公開も続きます。承知したら overrides.json の students["10005"].gone に理由を書いてください'
    expect(await show(['image/10010.webp'])).toBe(`足すもの: イクミ、マミを追加
  イクミ（10156、山根綺）
  マミ（20065、山根綺）
  audio/10156/ch0358_title.g1.mp3 ← https://r2.schaledb.com/voice/JP_Voice/ch0358_title.mp3

R2 に置くだけのもの
  image/10010.webp

見てほしいこと
  ${lost}

ほかに分かったこと
  マミ は音声待ちです

書く所（GitHub の production。コミットすると公開される）
  https://github.com/Suzu-Gears/bluaka-title-call-quiz/edit/production/data/overrides.json
  https://github.com/Suzu-Gears/bluaka-title-call-quiz/edit/production/data/students.json（students.json と書いてあるものだけ）
  students["10158"].cv は、"students" の中に "10158": {"cv":"…"} と書くという意味`)
  })

  it('何も無ければ、無いとだけ書く', async () => {
    expect(await show()).toBe('足すものはありません')
  })
})

describe('確かめてから足すもの', () => {
  /** 録り直し・改名・形態・増えた音声を、1 度に起こす。 */
  const changeAll = () => {
    world.sing(10000, 'aru_title', sound(777))
    world.list({ id: 10001, name: 'エイミー', cv: '別の人' })
    world.sing(10002, 'haruna_2_title', sound(778))
    world.list({ id: 10156, name: 'イクミ' })
    world.list({ id: 10157, name: 'イクミ' })
    world.sing(10156, 'ch0358_title', sound(779))
  }

  /** 「次からも出さないなら」に書いてあるとおりに、上書き表へ書く。 */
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
    world.sing(10000, 'aru_title', sound(777))
    expect(await show()).toContain(`確かめてから足すもの
  10000 アル
    確かめること: 録り直し。SchaleDB の音声が、今の音声と違う録音になった
    開いて確かめる: 音声 https://r2.schaledb.com/voice/JP_Voice/aru_title.mp3
    開いて確かめる: 今の音声 https://bluaka-title-call-quiz.pages.dev/audio/10000/aru_title.g1.mp3
    足すと: 出題には新しい音声（aru_title.g2）が使われる。前の音声（aru_title.g1）も残るので、見分けられるように "clips" の中に "aru_title.g1": {"label":"初代"} のように書く。声優が代わったのなら、前の声優の cv も書く
    次からも出さないなら: "clips" の中に "aru_title.g2": {"exclude":"使わない理由"}
`)
  })

  it('2 度目の録り直しでは、1 つ前の世代を前の音声として出す', async () => {
    world.sing(10000, 'aru_title', sound(777))
    world.accept((await world.ingest()).reviewed)
    world.sing(10000, 'aru_title', sound(888))
    expect(await show()).toContain(
      '新しい音声（aru_title.g3）が使われる。前の音声（aru_title.g2）',
    )
  })

  it('wiki の音声は、ページを開いて聴ける', async () => {
    const ogg = sound(10000, { format: 'ogg' })
    world.list({ id: 10156, name: 'イクミ', english: 'Ikumi' })
    world.describe(10156, { name: 'Ikumi', ogg })
    expect(await show()).toContain(
      `開いて確かめる: 音声のある wiki のページ ${wikiUrl('Ikumi')}\n`,
    )
  })

  it('形態が分かれる生徒の声なら、声の主の書き方も出す', async () => {
    world.list({ id: 10010, name: 'アル', cv: '近藤玲奈' })
    world.data.ledger.students[0].forms = [10000, 10010]
    world.sing(10000, 'aru_b_title', sound(10010))
    expect(await show()).toContain(
      '声の主: 10010 の声なら "clips" の中に "aru_b_title.g1": {"owner":10010}\n',
    )
  })

  it('生徒はそのまま足せて、音声だけを確かめるときは、音声の断り方を書く', async () => {
    world.list({ id: 10156, name: 'イクミ' })
    world.sing(10156, 'ch0358_title', sound(10156, { seconds: 0.5 }))
    const text = await show()
    expect(text).toContain('足すもの: イクミを追加\n')
    expect(text).toContain(
      '次からも出さないなら: "clips" の中に "ch0358_title.g1": {"exclude":',
    )
  })

  it('書いてあるとおりに断れば、次から出ない', async () => {
    changeAll()
    const text = await show()
    expect(text.match(/^  \d+ .+$/gm)).toEqual([
      '  10001 エイミ',
      '  10156 イクミ',
      '  10002 ハルナ',
      '  10000 アル',
    ])
    expect(text).toContain('collection/10157.webp')
    expect(text).toContain('今の音声に加えて、haruna_2_title.g1 も')
    refuse(text)
    const { reviewed, troubles } = await world.ingest()
    expect({ reviewed, troubles }).toEqual({ reviewed: [], troubles: [] })
  })
})
