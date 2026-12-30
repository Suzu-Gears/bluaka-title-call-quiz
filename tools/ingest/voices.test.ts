import { beforeEach, describe, expect, it } from 'vitest'

import { md5 } from '../data/md5'
import { broken, html } from './fixtures/web'
import { voiceUrl } from './schale'
import { EN_STUDENTS, sound, summarize, wikiUrl, World, YAEKO } from './testing'

let world: World
beforeEach(() => {
  world = new World()
})

describe('wiki の音声', () => {
  const ogg = () => sound(YAEKO.id, { format: 'ogg' })

  beforeEach(() => world.list(YAEKO))

  it('どこにも無ければ、音声待ちとして先に載せる', async () => {
    world.describe(YAEKO.id, { name: 'Yaeko' })
    const { ready, notes, troubles } = await world.ingest()
    expect(summarize(ready)).toEqual(['追加 ヤエコ'])
    expect(notes).toEqual(['ヤエコ は音声待ちです'])
    expect(troubles).toEqual([])
  })

  it('SchaleDB に無くて wiki にあれば、それを使う', async () => {
    world.describe(YAEKO.id, { name: 'Yaeko', ogg: ogg() })
    const { ready } = await world.ingest()
    expect(summarize(ready)).toEqual([
      '追加 ヤエコ',
      '音声 audio/10156/ch0358_title.g1.mp3 wiki',
    ])
    expect(ready[1]).toMatchObject({ url: wikiUrl('Yaeko') })
    expect(ready[1]).not.toHaveProperty('clip.schaledbMd5')
  })

  it('音声待ちの生徒の分は、次からも探す', async () => {
    world.describe(YAEKO.id, { name: 'Yaeko' })
    world.accept((await world.ingest()).ready)
    world.describe(YAEKO.id, { name: 'Yaeko', ogg: ogg() })
    const { ready } = await world.ingest()
    expect(summarize(ready)).toEqual([
      '音声 audio/10156/ch0358_title.g1.mp3 wiki',
    ])
  })

  it('音声待ちの生徒の音声が読めないとき、知らせは 1 つだけ', async () => {
    world.describe(YAEKO.id, { name: 'Yaeko' })
    world.accept((await world.ingest()).ready)
    world.sing(YAEKO.id, 'ch0358_title', sound(YAEKO.id))
    world.pages[voiceUrl('JP_Voice/ch0358_title.mp3')] = broken
    const { changes, troubles } = await world.ingest()
    expect(changes).toEqual([])
    expect(troubles).toEqual([expect.stringContaining('503')])
  })

  it('実装日の前なら使わない', async () => {
    world.describe(YAEKO.id, { name: 'Yaeko', on: '2026/12/25', ogg: ogg() })
    expect(summarize((await world.ingest()).ready)).toEqual(['追加 ヤエコ'])
    expect((await world.ingest('2026-12-25')).ready).toHaveLength(2)
  })

  it.each([
    ['ページの形が変わった', wikiUrl('Yaeko'), html],
    ['ページが 503 の', wikiUrl('Yaeko'), broken],
    ['英語名の JSON が読めない', EN_STUDENTS, html],
  ])('%sときは、音声待ちで載せて知らせる', async (_, url, page) => {
    world.describe(YAEKO.id, { name: 'Yaeko', ogg: ogg() })
    world.pages[url] = page
    const { ready, troubles } = await world.ingest()
    expect(summarize(ready)).toEqual(['追加 ヤエコ'])
    expect(troubles).toEqual([expect.stringContaining('ヤエコ（10156）: ')])
  })

  it('ogg が壊れていても、ほかの生徒は進む', async () => {
    world.describe(YAEKO.id, { name: 'Yaeko', ogg: Buffer.from('OggS 壊れた') })
    world.release({ id: 20065, name: 'ムツエ' }, 'ch0359_title')
    const { ready, troubles } = await world.ingest()
    expect(summarize(ready)).toEqual([
      '追加 ヤエコ',
      '追加 ムツエ',
      '音声 audio/20065/ch0359_title.g1.mp3 schaledb',
    ])
    expect(troubles).toEqual([expect.stringContaining('ヤエコ')])
  })

  it('ほかの生徒の声だったら、生徒だけを足し、音声は人が見る', async () => {
    const ichiko = sound(10000, { format: 'ogg' })
    world.describe(YAEKO.id, { name: 'Yaeko', ogg: ichiko })
    const { ready, reviewed } = await world.ingest()
    expect(summarize(ready)).toEqual(['追加 ヤエコ'])
    expect(reviewed[0].review).toEqual([
      'イチコの音声（ichiko_title.g1）と同じ録音',
    ])
  })

  it('手書きの設定に書いた名前のページの音声を使う', async () => {
    world.describe(YAEKO.id, { name: 'YaekoBand', ogg: ogg() })
    const first = await world.ingest()
    expect(first.troubles).toEqual([expect.stringContaining('この生徒の wiki')])

    world.accept(first.ready)
    world.data.overrides.students[YAEKO.id] = { wiki: 'YaekoBand' }
    const { ready, troubles } = await world.ingest()
    expect(summarize(ready)).toEqual([
      '音声 audio/10156/ch0358_title.g1.mp3 wiki',
    ])
    expect(troubles).toEqual([])
  })

  it('変換の結果だけが違う音声が置いてあれば、それを使う', async () => {
    world.describe(YAEKO.id, { name: 'Yaeko', ogg: ogg() })
    world.stored.set('audio/10156/ch0358_title.g1.mp3', sound(YAEKO.id))
    const { ready } = await world.ingest()
    expect(summarize(ready)).toEqual([
      '追加 ヤエコ',
      '音声 audio/10156/ch0358_title.g1.mp3 wiki',
    ])
    expect(world.placed).toEqual(['image/10156.webp'])
  })

  it('断った後で SchaleDB に別の録音が載ったら、人が見る', async () => {
    world.describe(YAEKO.id, { name: 'Yaeko', ogg: ogg() })
    await world.ingest()
    world.data.overrides.clips['ch0358_title.g1'] = { exclude: '別の台詞' }
    world.sing(YAEKO.id, 'ch0358_title', sound(777))
    const { reviewed } = await world.ingest()
    expect(summarize(reviewed)).toEqual([
      '音声 audio/10156/ch0358_title.g2.mp3 schaledb',
    ])
  })

  it('断った録音が、後から SchaleDB に別の名前で載っても、人が見る', async () => {
    world.describe(YAEKO.id, { name: 'Yaeko', ogg: ogg() })
    const [added] = (await world.ingest()).changes
    world.accept([added])
    world.data.overrides.clips['ch0358_title.g1'] = { exclude: '別の台詞' }
    world.sing(YAEKO.id, 'yaeko_title', sound(YAEKO.id))
    const { ready, reviewed } = await world.ingest()
    expect(ready).toEqual([])
    expect(reviewed[0].review).toEqual([
      expect.stringContaining('ch0358_title.g1'),
    ])
  })

  it('出題から外した音声と同じ録音が別の名前で載ったら、人が見る', async () => {
    world.describe(YAEKO.id, { name: 'Yaeko', ogg: ogg() })
    world.accept((await world.ingest()).ready)
    world.data.overrides.clips['ch0358_title.g1'] = { exclude: '雑音が多い' }
    world.sing(YAEKO.id, 'yaeko_title', sound(YAEKO.id))
    expect(summarize((await world.ingest()).reviewed)).toEqual([
      '音声 audio/10156/yaeko_title.g1.mp3 schaledb',
    ])
  })

  it('後から SchaleDB に別の名前で載っても、同じ録音なら足さない', async () => {
    world.describe(YAEKO.id, { name: 'Yaeko', ogg: ogg() })
    world.accept((await world.ingest()).ready)
    world.sing(YAEKO.id, 'yaeko_title', sound(YAEKO.id))
    const { changes, notes } = await world.ingest()
    expect(changes).toEqual([])
    expect(notes).toEqual([expect.stringContaining('yaeko_title')])
  })

  it('後から SchaleDB に載ったら、同じ録音かを確かめて MD5 だけを書く', async () => {
    world.describe(YAEKO.id, { name: 'Yaeko', ogg: ogg() })
    world.accept((await world.ingest()).ready)
    world.sing(YAEKO.id, 'ch0358_title', sound(YAEKO.id))
    const { changes } = await world.ingest()
    expect(changes).toEqual([
      {
        kind: 'confirm',
        id: YAEKO.id,
        file: 'audio/10156/ch0358_title.g1.mp3',
        schaledbMd5: md5(sound(YAEKO.id)),
        review: [],
      },
    ])
    expect(world.placed).toEqual([])
  })
})

describe('音声の中身', () => {
  it.each([
    ['短すぎる', { seconds: 0.5 }, '長さが 0.5 秒'],
    ['長すぎる', { seconds: 9 }, '長さが 9.0 秒'],
    ['小さすぎる', { filter: 'volume=0.01' }, '音量が'],
  ])('%s音声は、生徒だけを足して人が見る', async (_, options, reason) => {
    world.list(YAEKO)
    world.sing(YAEKO.id, 'ch0358_title', sound(YAEKO.id, options))
    const { ready, reviewed } = await world.ingest()
    expect(summarize(ready)).toEqual(['追加 ヤエコ'])
    expect(reviewed).toHaveLength(1)
    expect(reviewed[0].review).toEqual([expect.stringContaining(reason)])
  })
})

describe('録り直し', () => {
  const G1 = 'audio/10000/ichiko_title.g1.mp3'
  const G2 = 'audio/10000/ichiko_title.g2.mp3'
  const rerecorded = () => sound(777)

  it('前の音声を残して、次の世代を人が見る', async () => {
    world.sing(10000, 'ichiko_title', rerecorded())
    const { ready, reviewed } = await world.ingest()
    expect(ready).toEqual([])
    expect(summarize(reviewed)).toEqual([`音声 ${G2} schaledb`])
    expect(world.stored.get(G1)).toEqual(sound(10000))
    world.accept(reviewed)
    expect(world.data.ledger.students[0].clips.map(({ file }) => file)).toEqual(
      [G1, G2],
    )
  })

  it('足さずにおくと、次も同じ変更が出る', async () => {
    world.sing(10000, 'ichiko_title', rerecorded())
    const first = await world.ingest()
    world.placed = []
    const second = await world.ingest()
    expect(first.reviewed).toHaveLength(1)
    expect(second.changes).toEqual(first.changes)
    expect(world.placed).toEqual([])
  })

  it('断ったら出ない。断った録音も置き、同じ名前の別の録音とは見分ける', async () => {
    world.sing(10000, 'ichiko_title', rerecorded())
    world.data.overrides.clips['ichiko_title.g2'] = {
      exclude: '雑音が入っている',
    }
    // 断ってから日があくと、同じ名前で正しい録音に替わっていることがある
    const refused = await world.ingest()
    expect(refused.changes).toEqual([])
    expect(refused.troubles).toEqual([
      expect.stringMatching(
        /ichiko_title\.g2 は断ってある.*https:.*ichiko_title\.mp3/,
      ),
    ])
    expect(world.placed).toEqual([G2])
    expect(await world.ingest()).toMatchObject({ changes: [], troubles: [] })
    expect(world.placed).toEqual([G2])

    world.sing(10000, 'ichiko_title', sound(778))
    expect(summarize((await world.ingest()).reviewed)).toEqual([
      '音声 audio/10000/ichiko_title.g3.mp3 schaledb',
    ])
  })

  it('確かめられない音声があれば、何本かをまとめて知らせ、残りは確かめる', async () => {
    world.sing(10000, 'ichiko_title', rerecorded())
    world.pages[voiceUrl('JP_Voice/kokono_title.mp3')] = broken
    world.pages[voiceUrl('JP_Voice/niina_title.mp3')] = broken
    const { reviewed, troubles } = await world.ingest()
    expect(summarize(reviewed)).toEqual([`音声 ${G2} schaledb`])
    expect(troubles).toEqual([expect.stringMatching(/2 本.*503/)])
  })

  it('取り込んだ後で元の音声に戻っても、同じ音声を 2 度入れない', async () => {
    world.sing(10000, 'ichiko_title', rerecorded())
    world.accept((await world.ingest()).reviewed)
    world.sing(10000, 'ichiko_title', sound(10000))
    expect((await world.ingest()).changes).toEqual([])
  })

  it('取り込んだ後で、元の録音が別の圧縮で戻ったら、人が見る', async () => {
    world.sing(10000, 'ichiko_title', rerecorded())
    world.accept((await world.ingest()).reviewed)
    world.sing(10000, 'ichiko_title', sound(10000, { filter: 'volume=1.2' }))
    const { reviewed } = await world.ingest()
    expect(reviewed[0].review).toEqual([
      expect.stringContaining('録り直し'),
      'イチコの音声（ichiko_title.g1）と同じ録音',
    ])
  })

  it('録り直しを取り込んだ後は、新しい方の音声と比べる', async () => {
    world.sing(10000, 'ichiko_title', rerecorded())
    world.accept((await world.ingest()).reviewed)
    const louder = sound(777, { filter: 'volume=1.2' })
    world.sing(10000, 'ichiko_title', louder)
    expect((await world.ingest()).changes).toMatchObject([
      { kind: 'confirm', file: G2, schaledbMd5: md5(louder) },
    ])
  })

  it('2 つ目の形態の分は、その形態のフォルダに置く', async () => {
    world.list({ id: 10010, name: 'イチコ', cv: '声優A' })
    world.data.ledger.students[0].forms = [10000, 10010]
    world.sing(10010, 'ichiko_b_title', sound(10010))
    world.accept((await world.ingest()).changes)
    world.sing(10010, 'ichiko_b_title', sound(778))
    const { reviewed } = await world.ingest()
    expect(summarize(reviewed)).toEqual([
      '音声 audio/10010/ichiko_b_title.g2.mp3 schaledb',
    ])
  })

  it('2 つの形態の声が入れ替わって直ったら、人が見る', async () => {
    world.list({ id: 10010, name: 'イチコ', cv: '声優A' })
    world.data.ledger.students[0].forms = [10000, 10010]
    world.sing(10010, 'ichiko_b_title', sound(10010))
    world.accept((await world.ingest()).changes)
    world.sing(10000, 'ichiko_title', sound(10010))
    world.sing(10010, 'ichiko_b_title', sound(10000))
    const { reviewed } = await world.ingest()
    expect(summarize(reviewed)).toEqual([
      `音声 ${G2} schaledb`,
      '音声 audio/10010/ichiko_b_title.g2.mp3 schaledb',
    ])
  })

  it('ファイルが変わっても同じ録音なら、MD5 だけを直す', async () => {
    const louder = sound(10000, { filter: 'volume=1.2' })
    world.sing(10000, 'ichiko_title', louder)
    const { changes } = await world.ingest()
    expect(changes).toEqual([
      {
        kind: 'confirm',
        id: 10000,
        file: G1,
        schaledbMd5: md5(louder),
        review: [],
      },
    ])
  })
})

describe('既に声のある生徒に音声が増えたとき', () => {
  beforeEach(() => {
    world.sing(10000, 'ichiko_title_2', sound(555))
  })

  it('人が見る。足さずにおくと、次も同じ変更が出る', async () => {
    const first = await world.ingest()
    expect(first.ready).toEqual([])
    expect(summarize(first.reviewed)).toEqual([
      '音声 audio/10000/ichiko_title_2.g1.mp3 schaledb',
    ])
    expect((await world.ingest()).changes).toEqual(first.changes)
  })

  it('断ったら出ない', async () => {
    await world.ingest()
    world.data.overrides.clips['ichiko_title_2.g1'] = { exclude: '別の台詞' }
    const { changes, troubles } = await world.ingest()
    expect({ changes, troubles }).toEqual({ changes: [], troubles: [] })
  })
})
