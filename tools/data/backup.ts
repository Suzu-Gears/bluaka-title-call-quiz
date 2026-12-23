import { mkdir, readdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

import { md5 } from './md5'
import { loadEnv, openBucket, type Bucket } from './r2'
import { inParallel, runMain } from './run'

/**
 * R2 の中身を全部、手元のフォルダへバックアップする。R2 には何も書かない。
 *
 *   npm run r2:backup -- <フォルダ>
 *
 * できた objects/ は、そのまま MEDIA_DIR に使える。index.json は全部そろって
 * から書くので、無ければ途中で止まったバックアップ。
 */
export const backUp = async (
  bucket: Bucket,
  folder: string,
): Promise<number> => {
  await mkdir(folder, { recursive: true })
  if ((await readdir(folder)).length > 0) {
    throw new Error(`空のフォルダを指定してください: ${folder}`)
  }
  // 末尾が「/」のキーは、R2 の画面が作るフォルダの目印で、中身が無い
  const objects = (await bucket.list()).filter(({ key }) => !key.endsWith('/'))
  await inParallel(objects, async ({ key, etag }) => {
    const bytes = await bucket.get(key)
    if (md5(bytes) !== etag) {
      throw new Error(`取った中身が一覧の MD5 と違います: ${key}`)
    }
    const path = join(folder, 'objects', key)
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, bytes)
  })
  await writeFile(
    join(folder, 'index.json'),
    JSON.stringify({ objects }, null, 2),
  )
  return objects.length
}

await runMain(import.meta.url, async () => {
  const folder = process.argv[2]
  if (!folder) {
    throw new Error('使い方: npm run r2:backup -- <フォルダ>')
  }
  const count = await backUp(openBucket(loadEnv()), folder)
  console.log(`${count} 件を ${folder} にバックアップしました`)
})
