import { mkdir, readdir, rm, rmdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

import type { Catalog } from '@/core/catalog'
import { FINAL_DATA_SCHEMA_VERSION, type FinalData } from '@/lib/interfaces'

import { complete, openAdded } from './added'
import { compose, filesToServe } from './compose'
import { toEntries } from './final'
import { readData, type Data } from './ledger'
import { md5 } from './md5'
import { folderMedia, openMedia, type Media } from './media'
import { loadEnv } from './r2'
import { inParallel, runMain } from './run'

/**
 * data/ と R2 だけから、public/ に配るものをそろえる。取得元には行かない。
 */

const write = async (path: string, content: Uint8Array | string) => {
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, content)
}

/** wanted に無いファイルと、空になったフォルダを消す。 */
const prune = async (root: string, folder: string, wanted: Set<string>) => {
  const entries = await readdir(join(root, folder), { withFileTypes: true })
  for (const entry of entries) {
    const path = `${folder}/${entry.name}`
    if (entry.isDirectory()) {
      await prune(root, path, wanted)
    } else if (!wanted.has(path)) {
      await rm(join(root, path))
    }
  }
  const left = await readdir(join(root, folder))
  if (left.length === 0) {
    await rmdir(join(root, folder))
  }
}

export const build = async (
  { ledger, overrides }: Data,
  media: Media,
  publicDir: string,
  builtAt: string,
): Promise<{ files: number; fetched: number }> => {
  const files = filesToServe(ledger, overrides)
  const stored = await media.list()
  const missing = files.filter((file) => !stored.has(file))
  if (missing.length > 0) {
    throw new Error(
      [
        `R2（MEDIA_DIR があればそのフォルダ）に、目録のファイルが ${missing.length} 件ありません`,
        ...missing,
      ].join('\n  '),
    )
  }

  const present = await folderMedia(publicDir).list()
  const stale = files.filter((file) => present.get(file) !== stored.get(file))
  await inParallel(stale, async (file) => {
    const bytes = await media.get(file)
    if (md5(bytes) !== stored.get(file)) {
      throw new Error(`取った中身が一覧の MD5 と違います: ${file}`)
    }
    await write(join(publicDir, file), bytes)
  })

  for (const folder of ['audio', 'image']) {
    await mkdir(join(publicDir, folder), { recursive: true })
    await prune(publicDir, folder, new Set(files))
  }
  const students = compose(ledger, overrides)
  const catalog: Catalog = { schema: 1, builtAt, students }
  await write(join(publicDir, 'data/catalog.json'), JSON.stringify(catalog))
  const final: FinalData = {
    schemaVersion: FINAL_DATA_SCHEMA_VERSION,
    builtAt,
    entries: toEntries(students),
  }
  await write(
    join(publicDir, 'data/final.json'),
    JSON.stringify(final, null, 2),
  )
  return { files: files.length, fetched: stale.length }
}

await runMain(import.meta.url, async () => {
  const env = loadEnv()
  const { files, fetched } = await build(
    complete(await readData(), await openAdded(env).read()),
    openMedia(env),
    'public',
    new Date().toISOString(),
  )
  console.log(`音声と画像 ${files} 件をそろえました（取得 ${fetched} 件）`)
})
