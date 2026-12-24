import { existsSync } from 'node:fs'
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join, sep } from 'node:path'

import { isMediaFile } from './ledger'
import { md5 } from './md5'
import { openBucket, type Bucket } from './r2'

/** 音声と画像の置き場所。足すだけで、上書きも削除もしない。 */
export interface Media {
  /** 置いてある音声と画像。ファイル名 → 中身の MD5。 */
  list(): Promise<Map<string, string>>
  get(file: string): Promise<Uint8Array>
  /** 既にあるものは変えない。別の中身があれば例外。 */
  put(file: string, bytes: Uint8Array): Promise<void>
}

/** 名前の一部は取得元の文字列なので、置く前に形を確かめる。 */
const assertMediaFile = (file: string) => {
  if (!isMediaFile(file)) {
    throw new Error(`置けない名前です: ${file}`)
  }
}

export const folderMedia = (root: string): Media => ({
  async list() {
    const files = (await readdir(root, { recursive: true }))
      .map((file) => file.replaceAll(sep, '/'))
      .filter(isMediaFile)
    return new Map(
      await Promise.all(
        files.map(
          async (file) =>
            [file, md5(await readFile(join(root, file)))] as const,
        ),
      ),
    )
  },
  get: (file) => readFile(join(root, file)),
  async put(file, bytes) {
    assertMediaFile(file)
    const path = join(root, file)
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, bytes, { flag: 'wx' })
  },
})

export const bucketMedia = (bucket: Bucket): Media => ({
  async list() {
    const objects = await bucket.list()
    return new Map(
      objects
        .filter(({ key }) => isMediaFile(key))
        .map(({ key, etag }) => [key, etag]),
    )
  },
  get: (file) => bucket.get(file),
  async put(file, bytes) {
    assertMediaFile(file)
    const type = file.endsWith('.webp') ? 'image/webp' : 'audio/mpeg'
    try {
      await bucket.put(file, bytes, type)
    } catch (error) {
      // 重なって動いたビルドが先に置いたか、置けたのに返事だけが届かなかったなら、同じ中身がある
      const stored = await bucket.get(file).catch(() => null)
      if (!stored || md5(stored) !== md5(bytes)) {
        throw error
      }
    }
  },
})

/** MEDIA_DIR があればそのフォルダ、無ければ R2。どちらも無ければ例外。 */
export const openMedia = (env: NodeJS.ProcessEnv): Media =>
  env.MEDIA_DIR ? folderMedia(env.MEDIA_DIR) : bucketMedia(openBucket(env))

/** 本物には書かず、置く予定のものをフォルダに出す。 */
export const previewMedia = (media: Media, folder: string): Media => {
  const added = folderMedia(folder)
  return {
    list: () => media.list(),
    get: (file) =>
      existsSync(join(folder, file)) ? added.get(file) : media.get(file),
    put: (file, bytes) => added.put(file, bytes),
  }
}
