import { realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/** 自分で書いた Error は、読む人に向けた文だけを出す。ほかの例外は、調べられるように全部出す。 */
export const printError = (error: unknown) => {
  console.error(
    error instanceof Error && error.name === 'Error' ? error.message : error,
  )
}

/** コマンドとして動かされたときだけ main を動かす。テストから読み込んだだけなら何もしない。 */
export const runMain = async (
  url: string,
  main: () => Promise<void>,
): Promise<void> => {
  const script = process.argv[1]
  if (!script || realpathSync(script) !== fileURLToPath(url)) {
    return
  }
  await main().catch((error: unknown) => {
    printError(error)
    process.exitCode = 1
  })
}

const CONCURRENCY = 8

/** 1 つ失敗したら、残りは始めない。 */
export const inParallel = async <T>(
  items: readonly T[],
  job: (item: T) => Promise<unknown>,
): Promise<void> => {
  // ジェネレーターは、for を途中で抜けると終わる。配列の values() は終わらない
  const queue = (function* () {
    yield* items
  })()
  const work = async () => {
    for (const item of queue) {
      await job(item)
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, work))
}
