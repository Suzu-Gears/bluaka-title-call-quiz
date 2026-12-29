import { beforeEach, describe, expect, it } from 'vitest'

import { formatLedger } from '../data/ledger'
import { md5 } from '../data/md5'
import { broken, html } from './fixtures/web'
import { imageUrl, voiceUrl } from './schale'
import {
  JP_STUDENTS,
  JP_VOICES,
  sound,
  summarize,
  TODAY,
  World,
  YAEKO,
} from './testing'

let world: World
beforeEach(() => {
  world = new World()
})

describe('変わっていないとき', () => {
  it('変更も知らせも、R2 に置くものも無い', async () => {
    expect(await world.ingest()).toMatchObject({
      changes: [],
      notes: [],
      troubles: [],
    })
    expect(world.placed).toEqual([])
  })
})

describe('新しい生徒', () => {
  it('SchaleDB の音声と一緒に、確かめずに、最後に足す', async () => {
    world.release(YAEKO, 'ch0358_title')
    const { ready, reviewed, troubles } = await world.ingest()
    world.accept(ready)
    expect({ reviewed, troubles }).toEqual({ reviewed: [], troubles: [] })
    expect(world.data.ledger.students.at(-1)).toEqual({
      id: YAEKO.id,
      name: 'ヤエコ',
      cv: '声優B',
      since: TODAY,
      clips: [
        {
          file: 'audio/10156/ch0358_title.g1.mp3',
          from: 'schaledb',
          schaledbMd5: md5(sound(YAEKO.id)),
        },
      ],
    })
    expect(world.stored.get('audio/10156/ch0358_title.g1.mp3')).toEqual(
      sound(YAEKO.id),
    )
    expect(world.stored.has('image/10156.webp')).toBe(true)
  })

  it('コラボの生徒には collab を付ける', async () => {
    world.list({ id: 10079, name: 'ミコト', devName: 'CH9998' })
    const { ready } = await world.ingest()
    expect(ready[0]).toMatchObject({ record: { collab: true } })
  })

  it('1 度に 8 人まではそのまま足せて、9 人からは全員を人が見る', async () => {
    const names = [...'アイウエオカキクケ'].map((kana) => `${kana}ミ`)
    names
      .slice(0, 8)
      .forEach((name, index) => world.list({ id: 20000 + index, name }))
    const eight = await world.ingest()
    expect(eight.ready).toHaveLength(8)

    world.list({ id: 20008, name: names[8] })
    const nine = await world.ingest()
    expect(nine.ready).toEqual([])
    expect(nine.reviewed).toHaveLength(9)
    expect(nine.reviewed[0].review).toEqual(['1 度に 9 人増える'])
  })

  it('IsReleased がまだ無ければ足さない', async () => {
    world.list({ id: YAEKO.id, name: 'ヤエコ', released: false })
    const { changes, troubles } = await world.ingest()
    expect({ changes, troubles }).toEqual({ changes: [], troubles: [] })
  })

  it('画像が HTML なら、そろうまで足さずに知らせる', async () => {
    world.release(YAEKO, 'ch0358_title')
    world.pages[imageUrl(YAEKO.id)] = html
    const { changes, troubles } = await world.ingest()
    expect(changes).toEqual([])
    expect(troubles).toEqual([
      'ヤエコ（10156）: 画像がまだ SchaleDB に無いので、足していません',
    ])
    expect(world.placed).toEqual([])
  })

  it.each([
    '伊久美',
    'Yaeko',
    'ヤエコ(水着)',
    'ヤエコ （水着）',
    'ヤエコ（水着',
    'Student_Name_CH0358',
  ])('名前が「%s」なら人が見る', async (name) => {
    world.list({ id: YAEKO.id, name })
    const { ready, reviewed } = await world.ingest()
    expect(ready).toEqual([])
    expect(reviewed[0].review).toEqual([expect.stringContaining(name)])
  })

  it.each(['未定', 'TBA', '-', '声優B、別の人'])(
    '声優が「%s」なら人が見る',
    async (cv) => {
      world.list({ id: YAEKO.id, name: 'ヤエコ', cv })
      const { ready, reviewed } = await world.ingest()
      expect(ready).toEqual([])
      expect(reviewed[0].review).toEqual([expect.stringContaining(cv)])
    },
  )

  it('正しい名前が手書きの設定に書いてあれば、そのまま足せる', async () => {
    world.list({ id: YAEKO.id, name: 'Yaeko' })
    world.data.overrides.students[YAEKO.id] = { name: 'ヤエコ' }
    const { ready, reviewed } = await world.ingest()
    expect(summarize(ready)).toEqual(['追加 Yaeko'])
    expect(reviewed).toEqual([])
  })

  it('声優が空の生徒だけを飛ばし、書いてもらえば足す', async () => {
    world.list({ id: YAEKO.id, name: 'ヤエコ', cv: '' })
    world.list({ id: 20065, name: 'ムツエ' })
    const first = await world.ingest()
    expect(summarize(first.changes)).toEqual(['追加 ムツエ'])
    expect(first.troubles).toEqual([
      expect.stringContaining('students["10156"].cv'),
      expect.stringContaining('ムツエ'),
    ])

    world.data.overrides.students[YAEKO.id] = { cv: '声優B' }
    const { ready } = await world.ingest()
    expect(ready[0]).toMatchObject({
      record: { name: 'ヤエコ', cv: '声優B' },
    })
  })
})

describe('ほかの生徒の音声', () => {
  it('同じファイルが新しい生徒の下に載っても、足さずに記録し、ほかは進める', async () => {
    world.list(YAEKO)
    world.voices[YAEKO.id] = world.voices[10000]
    delete world.voices[10000]
    world.release({ id: 20065, name: 'ムツエ' }, 'ch0359_title')
    const { changes, notes } = await world.ingest()
    expect(summarize(changes)).toEqual([
      '追加 ヤエコ',
      '追加 ムツエ',
      '音声 audio/20065/ch0359_title.g1.mp3 schaledb',
    ])
    expect(notes).toEqual(['ヤエコ の ichiko_title は、イチコの音声です'])
  })
})

describe('形態が分かれるかもしれない生徒', () => {
  it('1 つの Id に 2 本の声が載ったら、声だけを人が見る', async () => {
    world.release(YAEKO, 'ch0358_title')
    world.sing(YAEKO.id, 'np0301_title', sound(10157))
    const { ready, reviewed } = await world.ingest()
    expect(summarize(ready)).toEqual(['追加 ヤエコ'])
    expect(reviewed.map(({ review }) => review)).toEqual([
      [expect.stringContaining('音声が 2 本ある')],
      [expect.stringContaining('音声が 2 本ある')],
    ])
  })

  it('音声待ちの間に別の Id でも載ったら、どちらかが決まるまで音声を出さない', async () => {
    world.list(YAEKO)
    world.describe(YAEKO.id, { name: 'Yaeko' })
    world.accept((await world.ingest()).ready)
    world.list({ id: 10157, name: 'ヤエコ' })
    world.sing(YAEKO.id, 'ch0358_title', sound(YAEKO.id))
    const { changes, troubles } = await world.ingest()
    expect(changes).toEqual([])
    expect(troubles).toEqual([
      expect.stringContaining('どちらかを書くまで、新しい音声は出しません'),
    ])

    world.data.overrides.students[YAEKO.id] = { schaledbIds: [10157] }
    expect(summarize((await world.ingest()).changes)).toEqual([
      '音声 audio/10156/ch0358_title.g1.mp3 schaledb',
    ])
  })
})

describe('形態が分かれる生徒', () => {
  const listForms = () => {
    world.list(YAEKO)
    world.list({ id: 10157, name: 'ヤエコ' })
    world.sing(YAEKO.id, 'ch0358_title', sound(YAEKO.id))
    world.sing(10157, 'np0301_title', sound(10157))
  }

  it('1 人として、人が見る分に入る。音声は形態ごとの Id に置く', async () => {
    listForms()
    const { ready, reviewed } = await world.ingest()
    expect(ready).toEqual([])
    expect(reviewed[0]).toMatchObject({
      record: { id: 10156, forms: [10156, 10157] },
      review: [expect.stringContaining('形態が 2 つ')],
    })
    expect(summarize(reviewed).slice(1)).toEqual([
      '音声 audio/10156/ch0358_title.g1.mp3 schaledb',
      '音声 audio/10157/np0301_title.g1.mp3 schaledb',
    ])
  })

  it('音声が後から来ても、声の主は人が見る', async () => {
    listForms()
    const { voices } = world
    world.voices = Object.fromEntries(
      Object.entries(voices).filter(([id]) => !['10156', '10157'].includes(id)),
    )
    world.describe(YAEKO.id, { name: 'ヤエコ' })
    world.accept((await world.ingest()).reviewed)
    world.voices = voices
    const { ready, reviewed } = await world.ingest()
    expect(ready).toEqual([])
    expect(reviewed.map(({ review }) => review)).toEqual([
      [expect.stringContaining('owner')],
      [expect.stringContaining('owner')],
    ])
  })

  it('2 つの形態に共通の声は、1 本だけ足す', async () => {
    listForms()
    world.sing(10157, 'np0301_title', sound(YAEKO.id, { filter: 'volume=1.2' }))
    const { changes, notes } = await world.ingest()
    expect(summarize(changes)).toEqual([
      '追加 ヤエコ',
      '音声 audio/10156/ch0358_title.g1.mp3 schaledb',
    ])
    expect(notes).toEqual([expect.stringContaining('同じ録音')])
  })

  it('片方の形態の音声がまだ置かれていなくても、wiki は見に行かない', async () => {
    listForms()
    delete world.pages[voiceUrl('JP_Voice/np0301_title.mp3')]
    const { changes, troubles } = await world.ingest()
    expect(summarize(changes)).toEqual([
      '追加 ヤエコ',
      '音声 audio/10156/ch0358_title.g1.mp3 schaledb',
    ])
    expect(troubles).toEqual([])
  })

  it('片方の Id に skip を書けば、もう片方だけが足されることもない', async () => {
    listForms()
    world.data.overrides.students[10156] = { skip: '載せない' }
    const { changes, troubles } = await world.ingest()
    expect({ changes, troubles }).toEqual({ changes: [], troubles: [] })
  })
})

describe('名前や声優が変わったとき', () => {
  beforeEach(() => {
    world.list({ id: 10000, name: 'イチコ社長', cv: '声優A' })
    world.list({ id: 10001, name: 'ココノ', cv: '別の人' })
  })

  it('人が見る。改名には、進捗が消えて見えることも書く', async () => {
    const { ready, reviewed } = await world.ingest()
    expect(ready).toEqual([])
    expect(summarize(reviewed)).toEqual([
      '変更 イチコ社長 声優A',
      '変更 ココノ 別の人',
    ])
    expect(reviewed[0].review).toEqual([
      expect.stringMatching(
        /攻略済みが消えて見える.*students\["10000"\]\.name/,
      ),
    ])
    world.accept(reviewed)
    expect(world.data.ledger.students[0].formerNames).toEqual(['イチコ'])
  })

  it('声優が代わったら、録り直しも一緒に出す', async () => {
    world.sing(10001, 'kokono_title', sound(777))
    const { reviewed } = await world.ingest()
    expect(summarize(reviewed)).toContain(
      '音声 audio/10001/kokono_title.g2.mp3 schaledb',
    )
  })

  it('2 度改名しても、前の名前を全部残す', async () => {
    for (const name of ['イチコ社長', 'イチコ会長']) {
      world.list({ id: 10000, name, cv: '声優A' })
      world.accept((await world.ingest()).changes)
    }
    expect(world.data.ledger.students[0].formerNames).toEqual([
      'イチコ',
      'イチコ社長',
    ])
  })

  it('手書きの設定で固定してあれば、そのまま足せる', async () => {
    world.data.overrides.students = {
      10000: { name: 'イチコ' },
      10001: { cv: '声優B' },
    }
    const { ready, reviewed } = await world.ingest()
    expect(ready).toHaveLength(2)
    expect(reviewed).toEqual([])
  })

  it('声優が空になったら、一覧はそのままにして知らせる', async () => {
    world.list({ id: 10000, name: 'イチコ', cv: '' })
    world.list({ id: 10001, name: 'ココノ' })
    const { changes, troubles } = await world.ingest()
    expect(changes).toEqual([])
    expect(troubles).toEqual([expect.stringContaining('イチコ の声優')])

    world.data.overrides.students[10000] = { cv: '声優A' }
    expect(await world.ingest()).toMatchObject({ changes: [], troubles: [] })
  })
})

describe('Id が変わったとき', () => {
  beforeEach(() => {
    world.unlist(10000)
    world.list({ id: 19999, name: 'イチコ', cv: '声優A' })
  })

  it('足さずに、2 通りの直し方を 1 つにまとめて知らせる', async () => {
    const { changes, troubles } = await world.ingest()
    expect(changes).toEqual([])
    expect(troubles).toEqual([
      expect.stringMatching(
        /students\["10000"\]\.schaledbIds に \[19999\].*"forms":\[10000,19999\]/,
      ),
    ])
    expect(world.placed).toEqual(['image/19999.webp'])

    world.data.ledger.students[0].forms = [10000, 19999]
    expect(await world.ingest()).toMatchObject({ changes: [], troubles: [] })
  })

  it('前の名前で載っていても、同じ生徒かもしれないので足さない', async () => {
    Object.assign(world.data.ledger.students[0], {
      name: 'イチコ（社長）',
      formerNames: ['イチコ'],
    })
    expect((await world.ingest()).changes).toEqual([])
  })

  it('schaledbIds に書けば同じ生徒。新しい音声は、画像のある今の Id に置く', async () => {
    world.data.overrides.students[10000] = { schaledbIds: [19999] }
    world.sing(19999, 'ichiko_title', sound(10000))
    expect(await world.ingest()).toMatchObject({ changes: [], troubles: [] })

    world.sing(19999, 'ichiko_new_title', sound(555))
    const { reviewed } = await world.ingest()
    expect(summarize(reviewed)).toEqual([
      '音声 audio/10000/ichiko_new_title.g1.mp3 schaledb',
    ])
  })
})

describe('SchaleDB から消えたとき', () => {
  it('一覧に残し、承知の仕方を毎回知らせる', async () => {
    world.unlist(10000)
    const { changes, troubles } = await world.ingest()
    expect(changes).toEqual([])
    expect(troubles).toEqual([
      expect.stringContaining('students["10000"].gone'),
    ])
  })

  it('音声待ちの生徒が消えても、ほかは進む', async () => {
    world.list(YAEKO)
    world.describe(YAEKO.id, { name: 'Yaeko' })
    world.accept((await world.ingest()).ready)
    world.unlist(YAEKO.id)
    expect((await world.ingest()).troubles).toEqual([
      expect.stringContaining('students["10156"].gone'),
    ])
  })

  it('承知した生徒は数えず、知らせない', async () => {
    const ids = [10000, 10001, 10002, 10003, 10004]
    world.unlist(...ids)
    await expect(world.ingest()).rejects.toThrow('生徒が 5 人消えています')

    for (const id of ids) {
      world.data.overrides.students[id] = { gone: 'コラボの終わり' }
    }
    expect(await world.ingest()).toMatchObject({ changes: [], troubles: [] })
  })

  it('載せない生徒は、一覧にいても何も調べない', async () => {
    world.unlist(10000)
    world.list({ id: 10001, name: 'ココノ改', cv: '別の人' })
    world.data.overrides.students = {
      10000: { skip: '載せない' },
      10001: { skip: '載せない' },
    }
    const { changes, troubles } = await world.ingest()
    expect({ changes, troubles }).toEqual({ changes: [], troubles: [] })
  })
})

describe('壊れた入力', () => {
  const others = [10001, 10002, 10003, 10004, 10005]

  it.each<[string, string, () => void]>([
    ['生徒と音声が大きく減った', '消えています', () => world.unlist(...others)],
    [
      '音声の一覧だけが空になった',
      '音声が 6 本消えています',
      () => (world.voices = {}),
    ],
    [
      '1 人だけ声優の項目が無い',
      '生徒の形が違います',
      () => delete world.students[10000].CharacterVoice,
    ],
    [
      '生徒の JSON の代わりに HTML が来た',
      'students.min.json',
      () => (world.pages[JP_STUDENTS] = html),
    ],
    [
      '音声の JSON が 503 だった',
      'voice.min.json',
      () => (world.pages[JP_VOICES] = broken),
    ],
  ])('%sとき、何もせずに止まる', async (_, message, damage) => {
    world.release(YAEKO, 'ch0358_title')
    damage()
    await expect(world.ingest()).rejects.toThrow(message)
    expect(world.placed).toEqual([])
  })

  it('音声の Group の名前が変わったら止まる', async () => {
    for (const { Normal } of Object.values(world.voices)) {
      Normal.forEach((voice) => (voice.Group = 'UITitleRenamed'))
    }
    await expect(world.ingest()).rejects.toThrow('音声が 6 本消えています')
  })
})

describe('R2', () => {
  it('置いた後で一覧に書けなくても、次は何も置かずに同じ所へ着く', async () => {
    world.list(YAEKO)
    world.describe(YAEKO.id, {
      name: 'Yaeko',
      ogg: sound(YAEKO.id, { format: 'ogg' }),
    })
    const first = await world.ingest()
    expect(world.placed).toHaveLength(2)
    world.placed = []

    const second = await world.ingest()
    expect(second.changes).toEqual(first.changes)
    expect(world.placed).toEqual([])
  })

  it('一覧にある音声が無ければ知らせ、ほかは進める', async () => {
    world.stored.delete('audio/10000/ichiko_title.g1.mp3')
    world.sing(10000, 'ichiko_title', sound(777))
    world.release(YAEKO, 'ch0358_title')
    const { ready, troubles } = await world.ingest()
    expect(ready).toHaveLength(2)
    expect(troubles).toEqual([
      expect.stringMatching(/1 件.*ichiko_title\.g1\.mp3/),
    ])
  })

  it('形態を書いたときに画像が無ければ、取れたときに置く', async () => {
    world.list({ id: 10010, name: 'イチコ', cv: '声優A' })
    const page = world.pages[imageUrl(10010)]
    world.pages[imageUrl(10010)] = broken
    world.data.ledger.students[0].forms = [10000, 10010]
    expect((await world.ingest()).troubles).toEqual([
      expect.stringContaining('image/10010.webp'),
      expect.stringContaining('503'),
    ])

    world.pages[imageUrl(10010)] = page
    expect(await world.ingest()).toMatchObject({ changes: [], troubles: [] })
    expect(world.placed).toEqual(['image/10010.webp'])
  })

  it('公開を止めた生徒の画像を R2 から消しても、置き直さない', async () => {
    world.stored.delete('image/10000.webp')
    world.data.overrides.withhold = [10000]
    expect(await world.ingest()).toMatchObject({ changes: [], troubles: [] })
    expect(world.placed).toEqual([])
  })

  it('壊れた音声が 1 本あれば、そのファイルを 1 度だけ知らせ、ほかは進める', async () => {
    const file = 'audio/10003/mitsue_title.g1.mp3'
    world.stored.set(file, new TextEncoder().encode('<!DOCTYPE html>'))
    world.release(YAEKO, 'ch0358_title')
    world.release({ id: 20065, name: 'ムツエ' }, 'ch0359_title')
    const { ready, troubles } = await world.ingest()
    expect(ready).toHaveLength(4)
    expect(troubles).toEqual([expect.stringContaining(file)])
  })
})

describe('手書きの設定の書き間違い', () => {
  it('どこにも当たらないキーを知らせる。skip は断ったという意味なので、断った音声の exclude と同じく知らせない', async () => {
    world.stored.set('audio/10000/ichiko_title.g7.mp3', sound(777))
    world.data.overrides.students = {
      10000: { name: 'イチコ' },
      99998: { skip: '載せない' },
      99999: { name: 'だれか' },
    }
    world.data.overrides.clips = {
      'ichiko_title.g1': { label: '初代' },
      'ichiko_title.g7': { exclude: '使わない' },
      'ichiko_titel.g1': { exclude: '名前の打ち間違い' },
      'ichiko_title.g9': { label: '現行' },
    }
    const { troubles } = await world.ingest()
    expect(troubles).toEqual([
      expect.stringContaining('students["99999"]'),
      expect.stringContaining('clips["ichiko_titel.g1"]'),
      expect.stringContaining('clips["ichiko_title.g9"]'),
    ])
  })

  it('人が見ている最中の生徒と音声への直しは、間違いではない', async () => {
    world.release({ id: YAEKO.id, name: '伊久美' }, 'ch0358_title')
    world.data.overrides.readings = { 伊久美: 'ヤエコ' }
    world.data.overrides.students[YAEKO.id] = { cv: '声優B' }
    world.data.overrides.clips['ch0358_title.g1'] = { label: '現行' }
    const { reviewed, troubles } = await world.ingest()
    expect(reviewed).toHaveLength(2)
    expect(troubles).toEqual([])
  })

  it('新しい衣装の読みが無ければ知らせる', async () => {
    world.release({ id: YAEKO.id, name: 'ヤエコ（晴着）' }, 'ch0358_title')
    const { ready, troubles } = await world.ingest()
    expect(ready).toHaveLength(2)
    expect(troubles).toEqual([expect.stringContaining('readings')])

    world.data.overrides.readings = { 晴着: 'ハレギ' }
    expect((await world.ingest()).troubles).toEqual([])
  })
})

describe('1 人ずつ増えていくとき', () => {
  it('毎回 1 人が増え、まとめて入れたときと同じ一覧になる', async () => {
    const newcomers = [
      { id: 20101, name: 'サンゴロウ（水着）', clipId: 'ch0901_title' },
      { id: 10201, name: 'イツコ', clipId: 'ch0902_title' },
      { id: 20102, name: 'アオイロ', clipId: 'ch0903_title' },
    ]
    world.data.overrides.readings = { 水着: 'ミズギ' }
    const together = new World()
    for (const { id, name, clipId } of newcomers) {
      for (const each of [world, together]) {
        each.release({ id, name }, clipId)
      }
      const { ready, reviewed, troubles } = await world.ingest()
      expect(ready).toHaveLength(2)
      expect([...reviewed, ...troubles]).toEqual([])
      world.accept(ready)
    }
    together.accept((await together.ingest()).ready)
    expect(formatLedger(world.data.ledger)).toBe(
      formatLedger(together.data.ledger),
    )
  })
})
