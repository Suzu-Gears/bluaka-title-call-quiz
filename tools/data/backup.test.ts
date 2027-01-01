import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'

import { backUp } from './backup'
import { md5 } from './md5'
import { folderMedia } from './media'
import type { Bucket } from './r2'

const VOICE = 'audio/10000/ichiko_title.g1.mp3'

const bucketOf = (contents: Record<string, string>): Bucket => ({
  list: async () =>
    Object.entries(contents).map(([key, content]) => ({
      key,
      etag: md5(Buffer.from(content)),
    })),
  get: async (key) => Buffer.from(contents[key]),
  put: () => Promise.reject(new Error('R2 に書いてはいけない')),
})
const bucket = bucketOf({ [VOICE]: 'voice', 'meta/a.json': '{}', 'audio/': '' })

let folder: string
beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'backup-'))
})
afterEach(() => rm(folder, { recursive: true }))

it('meta/ も含めた全部をバックアップする', async () => {
  await backUp(bucket, folder)
  expect(await readFile(join(folder, 'objects/meta/a.json'), 'utf8')).toBe('{}')
  expect(await readFile(join(folder, 'objects', VOICE), 'utf8')).toBe('voice')
})

it('バックアップは、そのまま置き場所の写しとして読める', async () => {
  await backUp(bucket, folder)
  expect(await folderMedia(join(folder, 'objects')).list()).toEqual(
    new Map([[VOICE, md5(Buffer.from('voice'))]]),
  )
})

it('空でないフォルダには書かない', async () => {
  await writeFile(join(folder, 'a.txt'), '')
  await expect(backUp(bucket, folder)).rejects.toThrow('空のフォルダ')
  expect(await readdir(folder)).toEqual(['a.txt'])
})

it('中身が一覧と合わなければ失敗する', async () => {
  const broken = { ...bucket, get: async () => Buffer.from('') }
  await expect(backUp(broken, folder)).rejects.toThrow(VOICE)
})
