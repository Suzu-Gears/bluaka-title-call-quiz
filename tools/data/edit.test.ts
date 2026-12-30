import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { edit } from './edit'
import { formatLedger, LEDGER_FILE, OVERRIDES_FILE } from './ledger'
import { md5 } from './md5'
import { bucketMedia } from './media'
import type { Bucket } from './r2'
import { bucketStore } from './store'
import { dataOf, student } from './testData'

const VOICE = 'audio/10000/ichiko_title.g1.mp3'
const data = dataOf([student({ id: 10000 })])

let home: string
let folder: string
let screen: string
/** R2 の中身。 */
let stored: Map<string, string>
const ask = vi.fn<(question: string) => Promise<string>>()

const bucket: Bucket = {
  list: async () =>
    [...stored].map(([key, text]) => ({ key, etag: md5(text), size: 1 })),
  async get(key) {
    const text = stored.get(key)
    if (text === undefined) {
      throw new Error('NoSuchKey')
    }
    return Buffer.from(text)
  },
  async put(key, bytes, _type, replacing) {
    const before = stored.get(key)
    if ((before === undefined ? undefined : md5(before)) !== replacing) {
      throw new Error('PreconditionFailed')
    }
    stored.set(key, Buffer.from(bytes).toString())
  },
}

const run = () =>
  edit({ store: bucketStore(bucket), media: bucketMedia(bucket), ask, folder })

const place = async (file: string, text: string) => {
  await mkdir(join(folder, file, '..'), { recursive: true })
  await writeFile(join(folder, file), text)
}

const overridesWith = (part: object) =>
  JSON.stringify({ ...data.overrides, ...part }, null, 2)

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), 'edit-'))
  folder = join(home, 'edit')
  screen = ''
  vi.spyOn(console, 'log').mockImplementation((text: string) => {
    screen += `${text}\n`
  })
  ask.mockReset().mockResolvedValue('y')
  stored = new Map([
    [LEDGER_FILE, formatLedger(data.ledger)],
    [OVERRIDES_FILE, overridesWith({})],
    [VOICE, '声'],
    ['image/10000.webp', '絵'],
  ])
  await run()
})

afterEach(async () => {
  vi.restoreAllMocks()
  await rm(home, { recursive: true })
})

it('写して直すと、違いを見せてから、前の中身を残して R2 に書く', async () => {
  const before = stored.get(OVERRIDES_FILE)
  const after = overridesWith({ students: { 10000: { name: 'イチコ改' } } })
  await place(OVERRIDES_FILE, after)
  await run()
  expect(screen).toMatch(/^\+.*イチコ改/m)
  expect(stored.get(OVERRIDES_FILE)).toBe(after)
  const history = [...stored].filter(([key]) => key.includes('/history/'))
  expect(history).toEqual([
    [expect.stringContaining('meta/history/overrides-'), before],
  ])
  // 次は、また写すところから始まる
  await run()
  expect(await readFile(join(folder, OVERRIDES_FILE), 'utf8')).toBe(after)
})

it('声を足せる。2 つのファイルと音声がまとめて R2 に入る', async () => {
  const added = 'audio/10000/ichiko_title.g2.mp3'
  const [ichiko] = data.ledger.students
  const clips = [...ichiko.clips, { file: added, from: 'manual' as const }]
  const { ledger } = dataOf([{ ...ichiko, clips }])
  await place(LEDGER_FILE, formatLedger(ledger))
  await expect(run()).rejects.toThrow(added)

  await place(added, '新しい声')
  await place(
    OVERRIDES_FILE,
    overridesWith({ clips: { 'ichiko_title.g2': { label: '現行' } } }),
  )
  await run()
  expect(stored.get(added)).toBe('新しい声')
  expect(stored.get(LEDGER_FILE)).toBe(formatLedger(ledger))
  expect(stored.get(OVERRIDES_FILE)).toContain('現行')
})

it('生徒がいなくなる直し方なら、書く前に知らせる', async () => {
  await place(
    LEDGER_FILE,
    formatLedger(dataOf([student({ id: 10001, clips: [] })]).ledger),
  )
  await place('image/10001.webp', '絵')
  ask.mockResolvedValue('')
  await run()
  expect(screen).toContain('いなくなる生徒: イチコ（10000）')
})

const nothingWritten = async (action: () => Promise<unknown>) => {
  const before = new Map(stored)
  await action()
  expect(stored).toEqual(before)
}

it('y と答えなければ、何も書かず、直したものは残る', async () => {
  const after = overridesWith({ withhold: [10000] })
  await place(OVERRIDES_FILE, after)
  ask.mockResolvedValue('')
  await nothingWritten(run)
  expect(await readFile(join(folder, OVERRIDES_FILE), 'utf8')).toBe(after)
})

it.each([
  ['形の間違い', OVERRIDES_FILE, '{', OVERRIDES_FILE],
  [
    'いない生徒の公開停止',
    OVERRIDES_FILE,
    overridesWith({ withhold: [1] }),
    '1',
  ],
  ['公開済みの音声の差し替え', VOICE, '別の声', '世代の番号'],
])('%s は、聞く前に止める', async (_, file, text, message) => {
  await place(file, text)
  await nothingWritten(() => expect(run()).rejects.toThrow(message))
  expect(ask).not.toHaveBeenCalled()
})

it('途中で切れても、もう一度動かせば残りを書いて終わる', async () => {
  const [ichiko] = data.ledger.students
  const ledger = formatLedger(dataOf([{ ...ichiko, cv: '声優B' }]).ledger)
  const overrides = overridesWith({ withhold: [10000] })
  await place(LEDGER_FILE, ledger)
  await place(OVERRIDES_FILE, overrides)
  // 一覧は書けたのに、返事だけが届かない
  const { put } = bucket
  const broken = vi.spyOn(bucket, 'put').mockImplementation(async (...args) => {
    await put(...args)
    if (args[0] === LEDGER_FILE) {
      throw new Error('切れた')
    }
  })
  await expect(run()).rejects.toThrow('切れた')
  broken.mockRestore()
  expect(stored.get(OVERRIDES_FILE)).not.toBe(overrides)

  await run()
  expect(stored.get(LEDGER_FILE)).toBe(ledger)
  expect(stored.get(OVERRIDES_FILE)).toBe(overrides)
})

it('写した後にデプロイが生徒を足していたら、上書きせずに止める', async () => {
  await place(OVERRIDES_FILE, overridesWith({ withhold: [10000] }))
  stored.set(LEDGER_FILE, formatLedger(dataOf([]).ledger))
  await nothingWritten(() =>
    expect(run()).rejects.toThrow('R2 の方が変わりました'),
  )
})
