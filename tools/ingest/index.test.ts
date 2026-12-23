import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PassThrough } from 'node:stream'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { openAdded } from '../data/added'
import { formatLedger } from '../data/ledger'
import { openMedia } from '../data/media'
import { fetchProduction, pushLedger } from '../data/production'
import { waitUntilPublished } from '../data/published'
import { student } from '../data/testData'
import { askOn, main, update } from './index'
import { sound, TODAY, World } from './testing'

vi.mock('../data/production')
vi.mock('../data/published', async (original) => ({
  ...(await original<object>()),
  waitUntilPublished: vi.fn(),
}))
vi.mock('../data/added', async (original) => ({
  ...(await original<object>()),
  openAdded: vi.fn(),
}))
vi.mock('../data/media', async (original) => ({
  ...(await original<object>()),
  openMedia: vi.fn(),
}))

const home = process.cwd()
let folder: string
let world: World
let screen: string

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'update-'))
  process.chdir(folder)
  world = new World()
  screen = ''
  vi.spyOn(console, 'log').mockImplementation((text: string) => {
    screen += `${text}\n`
  })
})

afterEach(async () => {
  process.chdir(home)
  await rm(folder, { recursive: true })
  vi.restoreAllMocks()
})

const ask = vi.fn<(question: string) => Promise<string>>()
beforeEach(() => ask.mockReset())

const answer = (text: string, media = world.media()) => {
  ask.mockResolvedValueOnce(text)
  return update({
    data: world.data,
    web: world.web(),
    media,
    today: TODAY,
    ask,
  })
}

const newNames = (result: Awaited<ReturnType<typeof update>>) =>
  result?.ledger.students.slice(6).map(({ name }) => name)

const IKUMI_FILES = ['audio/10156/ch0358_title.g1.mp3', 'image/10156.webp']
const MAMI_FILES = ['audio/20065/ch0359_title.g1.mp3', 'image/20065.webp']

/** そのまま足せるイクミと、確かめてから足す真美。 */
const releaseTwo = () => {
  world.release({ id: 10156, name: 'イクミ' }, 'ch0358_title')
  world.release({ id: 20065, name: '真美' }, 'ch0359_title')
  world.data.overrides.readings = { 真美: 'マミ' }
}

describe('答え', () => {
  beforeEach(releaseTwo)

  it('y なら、確かめるもの以外を足し、選ばなかった分は R2 にも置かない', async () => {
    const result = await answer('y')
    expect(newNames(result)).toEqual(['イクミ'])
    expect(result?.message).toMatch(/^data: イクミを追加\n/)
    expect(world.placed.sort()).toEqual(IKUMI_FILES)
  })

  it.each(['y 20065', 'Y all', ' y  20065 '])(
    '「%s」なら、確かめた分も足す',
    async (text) => {
      const result = await answer(text)
      expect(newNames(result)).toEqual(['イクミ', '真美'])
      expect(result?.message).toMatch(/^data: イクミ、真美を追加\n/)
      expect(world.placed.sort()).toEqual(
        [...IKUMI_FILES, ...MAMI_FILES].sort(),
      )
    },
  )

  it.each(['', '  ', 'n'])('「%s」なら、何も変えない', async (text) => {
    expect(await answer(text)).toBeNull()
    expect(world.placed).toEqual([])
  })

  it.each(['はい', 'y 10156', 'y 20065,10156', '20065'])(
    '「%s」は分からないので、何も変えずに失敗する',
    async (text) => {
      await expect(answer(text)).rejects.toThrow('何も変えていません')
      expect(world.placed).toEqual([])
    },
  )
})

describe('答えを聞く前', () => {
  it('何が増えるかと、選び方を見せる。目録は変えず、音声は手元で聴ける', async () => {
    releaseTwo()
    const before = structuredClone(world.data)
    await answer('')
    expect(screen).toContain('足すもの: イクミを追加')
    expect(screen).toContain('20065 真美')
    expect(ask.mock.lastCall?.[0]).toContain('y 20065')
    expect(world.data).toEqual(before)
    expect(
      new Uint8Array(
        await readFile('tmp/update/audio/10156/ch0358_title.g1.mp3'),
      ),
    ).toEqual(sound(10156))
  })

  it('足すものが無ければ、聞かずに終わる。前の回に出したものは消す', async () => {
    await mkdir('tmp/update/image', { recursive: true })
    await writeFile('tmp/update/image/1.webp', '')
    expect(await answer('y')).toBeNull()
    expect(ask).not.toHaveBeenCalled()
    expect(screen).toBe('足すものはありません\n')
  })

  it('確かめるものしか無ければ、Id を選ばない y は出さず、答えても何も変えない', async () => {
    world.release({ id: 20065, name: '真美' }, 'ch0359_title')
    expect(await answer('y')).toBeNull()
    expect(ask.mock.lastCall?.[0]).toContain('  y 20065 ')
    expect(ask.mock.lastCall?.[0]).not.toContain('以外を進める')
    expect(world.placed).toEqual([])
    expect(screen).toContain('何も変えずに終わりました')
  })
})

describe('目録には入らないファイル', () => {
  it('増えた形態は、先に画像だけを R2 に置く。声は forms を書いてから、主の書き方と一緒に出す', async () => {
    world.list({ id: 10010, name: 'アル', cv: '近藤玲奈' })
    world.sing(10000, 'aru_b_title', sound(10010))
    expect(await answer('y')).toBeNull()
    expect(screen).toContain('R2 に置くだけのもの\n  image/10010.webp')
    expect(screen).toContain('先に y と答えて画像を R2 に置き')
    expect(screen).not.toContain('aru_b_title')
    expect(screen).toContain('push するものはありません')
    expect(world.placed).toEqual(['image/10010.webp'])

    screen = ''
    expect(await answer('y')).toBeNull()
    expect(screen).toContain('"forms":[10000,10010]')
    expect(screen).not.toContain('先に y と答えて')

    world.data.ledger.students[0].forms = [10000, 10010]
    await answer('')
    expect(screen).toContain('"aru_b_title.g1": {"owner":10010}')
  })
})

it('R2 に置く途中で失敗しても、もう一度動かせば続きから進む', async () => {
  releaseTwo()
  const media = world.media()
  let left = 1
  const failing = {
    ...media,
    put: async (file: string, bytes: Uint8Array) => {
      if (left-- === 0) {
        throw new Error('R2 に置けません')
      }
      await media.put(file, bytes)
    },
  }
  await expect(answer('y', failing)).rejects.toThrow('R2 に置けません')
  expect(world.placed).toHaveLength(1)

  expect(newNames(await answer('y'))).toEqual(['イクミ'])
  expect(world.placed.sort()).toEqual(IKUMI_FILES)
})

it('停止中は、何も取りに行かない', async () => {
  world.data.overrides.withhold = 'all'
  const refuse = () => Promise.reject(new Error('取りに行った'))
  const web = { get: refuse, etag: refuse }
  expect(
    await update({
      data: world.data,
      web,
      media: world.media(),
      today: TODAY,
      ask,
    }),
  ).toBeNull()
  expect(screen).toContain('停止中です')
})

describe('コマンド全体', () => {
  const addedIs = (json: string | null) =>
    vi.mocked(openAdded).mockReturnValue({
      read: async () => json,
      write: () => Promise.reject(new Error('書いた')),
    })

  beforeEach(() => {
    world.release({ id: 10156, name: 'イクミ' }, 'ch0358_title')
    vi.mocked(fetchProduction).mockReturnValue({
      commit: '読んだコミット',
      data: world.data,
    })
    vi.mocked(openMedia).mockReturnValue(world.media())
    addedIs(null)
    ask.mockResolvedValue('y')
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.resetAllMocks()
  })

  it('R2 に置いてから、読んだコミットの上に push し、新しい目録が公開されるまで待つ', async () => {
    // 日本では翌日
    vi.useFakeTimers({ toFake: ['Date'], now: Date.UTC(2026, 11, 24, 16) })
    vi.mocked(pushLedger).mockImplementation(() => {
      expect(world.placed.sort()).toEqual(IKUMI_FILES)
    })
    await main({}, world.web(), ask)

    const [parent, ledger, message] = vi.mocked(pushLedger).mock.lastCall!
    expect(parent).toBe('読んだコミット')
    expect(ledger.students.at(-1)).toMatchObject({
      name: 'イクミ',
      since: '2026-12-25',
    })
    expect(message).toMatch(/^data: イクミを追加\n/)
    expect(waitUntilPublished).toHaveBeenCalledOnce()
  })

  describe('公開のビルドが取り込んだ分があるとき', () => {
    const mami = student({
      id: 20065,
      name: 'マミ',
      since: '2026-12-01',
      clips: [],
    })
    beforeEach(() => {
      addedIs(formatLedger({ schema: 1, students: [mami] }))
      world.list({ id: 20065, name: 'マミ', cv: mami.cv })
    })

    it('新しく足すものと一緒に、取り込んだ日のまま Git に記録する', async () => {
      await main({}, world.web(), ask)
      const [, ledger, message] = vi.mocked(pushLedger).mock.lastCall!
      expect(ledger.students.slice(6)).toMatchObject([mami, { name: 'イクミ' }])
      expect(message).toMatch(/^data: イクミを追加、マミを記録\n/)
    })

    it('ほかに足すものが無くても記録できる。Enter なら何もしない', async () => {
      world.unlist(10156)
      ask.mockResolvedValueOnce('')
      await main({}, world.web(), ask)
      expect(screen).toContain('Git の目録に記録するもの')
      expect(ask.mock.lastCall?.[0]).toContain('  y  ')
      expect(pushLedger).not.toHaveBeenCalled()

      await main({}, world.web(), ask)
      const [, ledger, message] = vi.mocked(pushLedger).mock.lastCall!
      expect(ledger.students.slice(6)).toEqual([mami])
      expect(message).toMatch(/^data: マミを記録\n/)
    })
  })

  it('MEDIA_DIR があるときは見るだけで、聞かず、置かず、push しない', async () => {
    await main({ MEDIA_DIR: folder }, world.web(), ask)
    expect(screen).toContain('足すもの: イクミを追加')
    expect(ask).not.toHaveBeenCalled()
    expect(world.placed).toEqual([])
    expect(pushLedger).not.toHaveBeenCalled()
  })
})

describe('答えの受け取り', () => {
  it.each([
    ['改行で終わる答え', 'y 20065\n', 'y 20065'],
    ['改行の無い答え', 'y 20065', 'y 20065'],
    ['Windows の改行', 'y\r\n', 'y'],
    ['空のまま閉じた入力', '', ''],
  ])('%s', async (_, text, expected) => {
    const input = new PassThrough()
    input.end(text)
    expect(await askOn(input, new PassThrough())('> ')).toBe(expected)
  })
})
