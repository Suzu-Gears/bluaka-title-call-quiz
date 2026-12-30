import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

import {
  LEDGER_FILE,
  OVERRIDES_FILE,
  parseData,
  parseLedger,
  parseOverrides,
  type Data,
} from './ledger'
import { md5 } from './md5'
import { openBucket, type Bucket } from './r2'

export type DataFile = typeof LEDGER_FILE | typeof OVERRIDES_FILE

export interface Stored {
  data: Data
  /** 2 つのファイルの中身そのまま。書くときに、読んだ後に変わっていないかを見る。 */
  json: Record<DataFile, string>
}

/** 生徒データの置き場所。音声や画像と同じ R2 に置き、Git には入れない。 */
export interface Store {
  /** 無くても例外。空とみなして進むと、公開済みの生徒が消える。 */
  read(): Promise<Stored>
  /** previous は読んだときの中身。その後にほかのビルドか人が変えていれば例外。 */
  write(file: DataFile, text: string, previous: string): Promise<void>
}

const readWith = async (
  get: (file: string) => Promise<Uint8Array>,
): Promise<Stored> => {
  const read = async (file: string) => {
    const bytes = await get(file).catch((cause: unknown) => {
      throw new Error(`${file} が読めません（${String(cause)}）`, { cause })
    })
    return Buffer.from(bytes).toString()
  }
  const [ledgerJson, overridesJson] = await Promise.all(
    [LEDGER_FILE, OVERRIDES_FILE].map(read),
  )
  return {
    data: parseData(ledgerJson, overridesJson),
    json: { [LEDGER_FILE]: ledgerJson, [OVERRIDES_FILE]: overridesJson },
  }
}

/** 例: meta/history/students-2026-12-30T03-00-00.000Z.json */
const historyFile = (file: DataFile, now: Date) =>
  file
    .replace('meta/', 'meta/history/')
    .replace('.json', `-${now.toISOString().replaceAll(':', '-')}.json`)

const PARSE = { [LEDGER_FILE]: parseLedger, [OVERRIDES_FILE]: parseOverrides }

export const bucketStore = (bucket: Bucket): Store => ({
  read: () => readWith((file) => bucket.get(file)),
  async write(file, text, previous) {
    // 次に読めない形のまま置かない
    PARSE[file](text)
    const put = (key: string, content: string, replacing?: string) =>
      bucket.put(key, Buffer.from(content), 'application/json', replacing)
    await put(historyFile(file, new Date()), previous)
    await put(file, text, md5(previous))
  },
})

/** 手元のバックアップは読み取り専用。 */
const folderStore = (root: string): Store => ({
  read: () => readWith((file) => readFile(join(root, file))),
  write: () => Promise.reject(new Error('MEDIA_DIR のフォルダには書きません')),
})

/** 音声と画像と同じ所。MEDIA_DIR があればそのフォルダ、無ければ R2。 */
export const openStore = (env: NodeJS.ProcessEnv): Store =>
  env.MEDIA_DIR ? folderStore(env.MEDIA_DIR) : bucketStore(openBucket(env))
