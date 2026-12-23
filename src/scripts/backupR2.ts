import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

import {
  describeR2Configuration,
  downloadObjectToFile,
  isR2Configured,
  listObjects,
} from '@/lib/cloudflareR2Client'
import { saveJSON } from '@/lib/fileOperations'

/**
 * R2 の全オブジェクトを手元のフォルダへ控える。R2 には何も書かない。
 *
 *   npm run r2:backup -- <保存先のフォルダ>
 *
 * 取得した中身の MD5 を R2 側の ETag と突き合わせ、1 件でも合わなければ失敗で終わる。
 * 途中で止まったときは、同じフォルダへもう一度実行すると足りないものだけを取る。
 * 中身が変わったものは上書きするので、控えるたびに新しいフォルダを指定する。
 */

const CONCURRENCY = 8

const outputDir = process.argv[2]
if (!outputDir) {
  console.error('保存先のフォルダを指定してください。')
  process.exit(1)
}
if (!isR2Configured()) {
  console.error(
    `R2 の環境変数が設定されていません。${describeR2Configuration()}`,
  )
  process.exit(1)
}

const objectsDir = path.resolve(outputDir, 'objects')
const localPathOf = (key: string): string => {
  const localPath = path.resolve(objectsDir, key)
  if (!localPath.startsWith(objectsDir + path.sep)) {
    throw new Error(`保存先の外を指すキーです: ${key}`)
  }
  return localPath
}
const md5Of = (filePath: string): string | null =>
  fs.existsSync(filePath)
    ? createHash('md5').update(fs.readFileSync(filePath)).digest('hex')
    : null

const objects = await listObjects()
console.log(`R2 のオブジェクト: ${objects.length} 件`)

const mismatched: string[] = []
let downloaded = 0
let unchanged = 0
const queue = [...objects]
await Promise.all(
  Array.from({ length: CONCURRENCY }, async () => {
    for (let item = queue.shift(); item; item = queue.shift()) {
      // 末尾が「/」のキーは、GUI などが作るフォルダの印で中身が無い。
      // ファイルとして書くと、そのフォルダの中身を保存できなくなる。
      if (item.key.endsWith('/')) {
        unchanged += 1
        continue
      }
      try {
        const localPath = localPathOf(item.key)
        if (md5Of(localPath) === item.etag) {
          unchanged += 1
          continue
        }
        await downloadObjectToFile(item.key, localPath)
        downloaded += 1
        if (md5Of(localPath) !== item.etag) {
          mismatched.push(`${item.key}(中身が R2 の ETag と一致しません)`)
        }
      } catch (error) {
        mismatched.push(`${item.key}(${(error as Error).message})`)
      }
    }
  }),
)

saveJSON(path.join(outputDir, 'index.json'), {
  backedUpAt: new Date().toISOString(),
  count: objects.length,
  bytes: objects.reduce((sum, item) => sum + item.size, 0),
  failed: mismatched,
  objects,
})

console.log(`取得: ${downloaded} 件、取得済み: ${unchanged} 件`)
if (mismatched.length > 0) {
  console.error(`控えられなかったもの: ${mismatched.length} 件`)
  mismatched.forEach((item) => console.error(`  ${item}`))
  process.exit(1)
}
console.log('全件の中身が R2 と一致しました。')
