import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  formatLedger,
  LEDGER_FILE,
  OVERRIDES_FILE,
  parseLedger,
} from '../data/ledger'
import type { Store } from '../data/store'
import { student } from '../data/testData'
import { broken } from './fixtures/web'
import { intake, isPublishing } from './intake'
import { JP_STUDENTS, sound, TODAY, World, YAEKO } from './testing'

const home = process.cwd()
let folder: string
let world: World
let log: string
/** 生徒データを書いた回数。 */
let writes: number

const store: Store = {
  read: async () => ({
    data: world.data,
    json: {
      [LEDGER_FILE]: formatLedger(world.data.ledger),
      [OVERRIDES_FILE]: '',
    },
  }),
  async write(_file, text, previous) {
    if (previous !== formatLedger(world.data.ledger)) {
      throw new Error('ほかのビルドが先に書いた')
    }
    world.data = { ...world.data, ledger: parseLedger(text) }
    writes++
  },
}

const deploy = (part: Partial<Parameters<typeof intake>[0]> = {}) =>
  intake({
    store,
    web: world.web(),
    media: world.media(),
    today: TODAY,
    ...part,
  })

/** 公開される生徒のうち、初めの 6 人の後に増えた分。 */
const published = () =>
  world.data.ledger.students
    .slice(6)
    .map(({ name, clips }) => [name, ...clips.map(({ file }) => file)])

const YAEKO_VOICE = 'audio/10156/ch0358_title.g1.mp3'

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'intake-'))
  process.chdir(folder)
  world = new World()
  writes = 0
  log = ''
  const print = (text: unknown) => {
    log += `${text}\n`
  }
  vi.spyOn(console, 'log').mockImplementation(print)
  vi.spyOn(console, 'error').mockImplementation(print)
})

afterEach(async () => {
  process.chdir(home)
  await rm(folder, { recursive: true })
  vi.restoreAllMocks()
})

it('動くのは、Cloudflare Pages の production のビルドだけ', () => {
  const production = { CF_PAGES: '1', CF_PAGES_BRANCH: 'production' }
  expect(isPublishing(production)).toBe(true)
  expect(isPublishing({ ...production, CF_PAGES_BRANCH: 'develop' })).toBe(
    false,
  )
  expect(isPublishing({ CF_PAGES_BRANCH: 'production' })).toBe(false)
  expect(isPublishing({})).toBe(false)
})

it('新しい生徒を足す。もう一度動かしても何も書かない', async () => {
  world.release(YAEKO, 'ch0358_title')
  await deploy()
  expect(published()).toEqual([['ヤエコ', YAEKO_VOICE]])
  expect(world.placed.sort()).toEqual([YAEKO_VOICE, 'image/10156.webp'])

  world.placed = []
  await deploy()
  expect([writes, world.placed]).toEqual([1, []])
})

it('足すものが無ければ、何も書かない', async () => {
  await deploy()
  expect(writes).toBe(0)
})

it('確かめてから足すものは、足さずに知らせる', async () => {
  world.release(YAEKO, 'ch0358_title')
  world.release({ id: 20065, name: '六恵' }, 'ch0359_title')
  world.list({ id: 10001, name: 'ココノ', cv: '別の人' })
  await deploy()
  expect(log).toContain('確かめてから足すもの\n  10001 ココノ')
  expect(log).toContain('\n  20065 六恵')
  expect(published()).toEqual([['ヤエコ', YAEKO_VOICE]])
  expect(world.placed.sort()).toEqual([YAEKO_VOICE, 'image/10156.webp'])
  expect(world.data.ledger.students[1].cv).toBe('声優B')
})

it('確かめた生徒の行を人が書けば、画像と音声を取り込む', async () => {
  world.release({ id: 20065, name: '六恵' }, 'ch0359_title')
  world.data.ledger.students.push(
    student({ id: 20065, name: '六恵', clips: [] }),
  )
  await deploy()
  const voice = 'audio/20065/ch0359_title.g1.mp3'
  expect(published()).toEqual([['六恵', voice]])
  expect(world.placed.sort()).toEqual([voice, 'image/20065.webp'])
})

it('音声待ちの生徒に、後から声が付けば足す', async () => {
  world.list(YAEKO)
  await deploy()
  expect(published()).toEqual([['ヤエコ']])
  world.sing(10156, 'ch0358_title', sound(10156))
  await deploy()
  expect(published()).toEqual([['ヤエコ', YAEKO_VOICE]])
})

describe('取り込めないとき', () => {
  beforeEach(async () => {
    world.release(YAEKO, 'ch0358_title')
    await deploy()
    world.release({ id: 20065, name: 'ムツエ' }, 'ch0359_title')
  })

  const expectAsBefore = () => {
    expect(published()).toEqual([['ヤエコ', YAEKO_VOICE]])
    expect(log).toContain('前に取り込んだ分までで公開します')
  }

  it('SchaleDB が読めなければ、前に取り込んだ分のまま進む', async () => {
    world.pages[JP_STUDENTS] = broken
    await deploy()
    expectAsBefore()
    expect(log).toContain(JP_STUDENTS)
  })

  it('R2 に置けなくても進む。次は続きから足す', async () => {
    const put = () => Promise.reject(new Error('置けない'))
    await deploy({ media: { ...world.media(), put } })
    expectAsBefore()
    await deploy()
    expect(published()).toHaveLength(2)
  })

  it('読んだ後にほかのビルドが書いていれば、上書きせずに進む', async () => {
    const stale = await store.read()
    world.data = {
      ...world.data,
      ledger: { ...world.data.ledger, students: [] },
    }
    await deploy({ store: { ...store, read: async () => stale } })
    expect(world.data.ledger.students).toEqual([])
    expect(log).toContain('ほかのビルドが先に書いた')
  })
})

it('生徒データが読めなければ、進まずに失敗する', async () => {
  const read = () => Promise.reject(new Error('読めない'))
  await expect(deploy({ store: { ...store, read } })).rejects.toThrow(
    '読めない',
  )
  expect(writes).toBe(0)
})

it('全員を停止している間は、何も取りに行かない', async () => {
  world.release(YAEKO, 'ch0358_title')
  world.data.overrides.withhold = 'all'
  await deploy()
  expect(log).toContain('停止中です')
  expect(writes).toBe(0)
})
