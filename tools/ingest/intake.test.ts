import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { complete, type AddedStore } from '../data/added'
import { student } from '../data/testData'
import { broken } from './fixtures/web'
import { intake, isPublishing } from './intake'
import { IKUMI, JP_STUDENTS, sound, TODAY, World } from './testing'

const home = process.cwd()
let folder: string
let world: World
let log: string
/** R2 に残した分と、書いた回数。 */
let added: string | null
let writes: number

const store: AddedStore = {
  read: async () => added,
  async write(text, previous) {
    if (previous !== added) {
      throw new Error('ほかのビルドが先に書いた')
    }
    added = text
    writes++
  },
}

const deploy = (part: Partial<Parameters<typeof intake>[0]> = {}) =>
  intake({
    recorded: world.data,
    store,
    web: world.web(),
    media: world.media(),
    today: TODAY,
    ...part,
  })

/** 公開される生徒のうち、初めの 6 人の後に増えた分。 */
const published = () =>
  complete(world.data, added)
    .ledger.students.slice(6)
    .map(({ name, clips }) => [name, ...clips.map(({ file }) => file)])

const IKUMI_VOICE = 'audio/10156/ch0358_title.g1.mp3'

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'intake-'))
  process.chdir(folder)
  world = new World()
  added = null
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

it('新しい生徒を足す。Git の目録は変えず、もう一度動かしても何も書かない', async () => {
  world.release(IKUMI, 'ch0358_title')
  const git = structuredClone(world.data)
  await deploy()
  expect(published()).toEqual([['イクミ', IKUMI_VOICE]])
  expect(world.data).toEqual(git)
  expect(world.placed.sort()).toEqual([IKUMI_VOICE, 'image/10156.webp'])

  world.placed = []
  await deploy()
  expect([writes, world.placed]).toEqual([1, []])
})

it('足すものが無ければ、何も書かない', async () => {
  await deploy()
  expect(added).toBeNull()
})

it('確かめてから足すものは、足さずに知らせる', async () => {
  world.release(IKUMI, 'ch0358_title')
  world.release({ id: 20065, name: '真美' }, 'ch0359_title')
  world.list({ id: 10001, name: 'エイミ', cv: '別の人' })
  await deploy()
  expect(log).toContain('確かめてから足すもの\n  10001 エイミ')
  expect(log).toContain('\n  20065 真美')
  expect(published()).toEqual([['イクミ', IKUMI_VOICE]])
  expect(world.placed.sort()).toEqual([IKUMI_VOICE, 'image/10156.webp'])
  expect(complete(world.data, added).ledger.students[1].cv).toBe('山根綺')
})

it('確かめた生徒の行を人が Git に書けば、画像と音声を取り込む', async () => {
  world.release({ id: 20065, name: '真美' }, 'ch0359_title')
  world.data.ledger.students.push(
    student({ id: 20065, name: '真美', clips: [] }),
  )
  await deploy()
  const voice = 'audio/20065/ch0359_title.g1.mp3'
  expect(published()).toEqual([['真美', voice]])
  expect(world.placed.sort()).toEqual([voice, 'image/20065.webp'])
})

describe('音声待ちの生徒に、後から声が付いたとき', () => {
  beforeEach(() => world.list(IKUMI))
  const sing = () => world.sing(10156, 'ch0358_title', sound(10156))

  it('取り込んだ分だけにいる生徒に足す', async () => {
    await deploy()
    expect(published()).toEqual([['イクミ']])
    sing()
    await deploy()
    expect(published()).toEqual([['イクミ', IKUMI_VOICE]])
  })

  it('Git にいる生徒にも足す', async () => {
    world.accept((await world.ingest()).ready)
    sing()
    await deploy()
    expect(published()).toEqual([['イクミ', IKUMI_VOICE]])
  })
})

it('Git に記録した後で、記録する前のコミットをビルドし直しても、生徒は消えない', async () => {
  world.release(IKUMI, 'ch0358_title')
  await deploy()
  const [old, before] = [world.data, published()]
  world.data = complete(old, added)
  world.release({ id: 20065, name: 'マミ' }, 'ch0359_title')
  await deploy()
  expect(published()).toHaveLength(2)

  world.data = old
  world.pages[JP_STUDENTS] = broken
  await deploy()
  expect(published()).toHaveLength(2)
  expect(published()).toEqual(expect.arrayContaining(before))
})

describe('取り込めないとき', () => {
  beforeEach(async () => {
    world.release(IKUMI, 'ch0358_title')
    await deploy()
    world.release({ id: 20065, name: 'マミ' }, 'ch0359_title')
  })

  const expectAsBefore = () => {
    expect(published()).toEqual([['イクミ', IKUMI_VOICE]])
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

  it('ほかのビルドが先に書いていれば、上書きせずに進む', async () => {
    const stale = added
    await deploy({
      store: {
        ...store,
        read: async () => {
          added = null
          return stale
        },
      },
    })
    expect(added).toBeNull()
    expect(log).toContain('ほかのビルドが先に書いた')
  })
})

it('残していた分が読めないか壊れていれば、進まずに失敗する', async () => {
  const read = () => Promise.reject(new Error('読めない'))
  await expect(deploy({ store: { ...store, read } })).rejects.toThrow(
    '読めない',
  )
  added = '{'
  await expect(deploy()).rejects.toThrow('R2 の meta/added-students.json')
  expect(added).toBe('{')
})

it('全員を停止している間は、何も取りに行かない', async () => {
  world.release(IKUMI, 'ch0358_title')
  world.data.overrides.withhold = 'all'
  await deploy()
  expect(log).toContain('停止中です')
  expect(added).toBeNull()
})
