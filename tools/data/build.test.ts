import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'

import { parseCatalog } from '@/core/catalog'

import { build } from './build'
import { folderMedia, type Media } from './media'
import { dataOf, student } from './testData'

const data = dataOf([student({ id: 10000 })])
const VOICE = 'audio/10000/ichiko_title.g1.mp3'
const IMAGE = 'image/10000.webp'
const CATALOG = 'data/catalog.json'
const FINAL = 'data/final.json'

let root: string
let publicDir: string
let media: Media

const put = async (file: string, content: string) => {
  await mkdir(dirname(join(publicDir, file)), { recursive: true })
  await writeFile(join(publicDir, file), content)
}
const read = (file: string) => readFile(join(publicDir, file), 'utf8')
const everything = async () =>
  (await readdir(publicDir, { recursive: true })).sort()

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'build-'))
  publicDir = join(root, 'public')
  await mkdir(publicDir)
  media = folderMedia(join(root, 'media'))
  await media.put(VOICE, Buffer.from('音声'))
  await media.put(IMAGE, Buffer.from('画像'))
})
afterEach(() => rm(root, { recursive: true }))

it('音声、画像、final.json をそろえる', async () => {
  await build(data, media, publicDir, '2026-12-23')
  expect(await read(VOICE)).toBe('音声')
  expect(await read(IMAGE)).toBe('画像')
  expect(JSON.parse(await read(FINAL))).toMatchObject({
    builtAt: '2026-12-23',
    entries: [{ Name: 'イチコ' }],
  })
  expect(parseCatalog(JSON.parse(await read(CATALOG)))).toMatchObject({
    builtAt: '2026-12-23',
    students: [{ name: 'イチコ' }],
  })
})

it('1 件でも足りなければ、名前を出して、何も書かずに失敗する', async () => {
  await put('audio/99999/old_title.g1.mp3', '前の成果物')
  const before = await everything()
  const more = dataOf([
    ...data.ledger.students,
    student({ id: 10001, clips: [] }),
  ])
  await expect(build(more, media, publicDir, '')).rejects.toThrow(
    /1 件ありません\s+image\/10001\.webp/,
  )
  expect(await everything()).toEqual(before)
})

it('同じ中身なら取り直さず、違うものだけを取る', async () => {
  await put(VOICE, '音声')
  await put(IMAGE, '前の画像')
  expect(await build(data, media, publicDir, '')).toEqual({
    files: 2,
    fetched: 1,
  })
  expect(await read(IMAGE)).toBe('画像')
})

it('目録に無い音声と画像を、空のフォルダごと消す。ほかには触らない', async () => {
  await put('audio/99999/old_title.g1.mp3', '')
  await put('audio/10000/ichiko_title.mp3', '')
  await put('image/99999.webp', '')
  await put('fonts/a.woff2', '')
  await put('icon.png', '')
  await build(data, media, publicDir, '')
  expect(await everything()).toEqual([
    'audio',
    'audio/10000',
    VOICE,
    'data',
    CATALOG,
    FINAL,
    'fonts',
    'fonts/a.woff2',
    'icon.png',
    'image',
    IMAGE,
  ])
})

it('全員を停止すると、音声と画像が 1 つも残らない', async () => {
  await build(data, media, publicDir, '')
  await build(
    dataOf(data.ledger.students, { withhold: 'all' }),
    media,
    publicDir,
    '',
  )
  expect(await everything()).toEqual(['data', CATALOG, FINAL])
})

it('取った中身が一覧の MD5 と違えば、final.json を書かずに失敗する', async () => {
  const broken = { ...media, get: async () => Buffer.from('途中で切れた') }
  await expect(build(data, broken, publicDir, '')).rejects.toThrow('MD5')
  expect(await everything()).not.toContain(FINAL)
})
