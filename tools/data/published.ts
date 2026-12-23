import { setTimeout as sleep } from 'node:timers/promises'
import { isDeepStrictEqual } from 'node:util'

import type { QuizEntry } from '@/lib/interfaces'

import { complete, openAdded } from './added'
import { compose } from './compose'
import { toEntries } from './final'
import type { Data } from './ledger'
import { fetchProduction } from './production'
import { loadEnv } from './r2'
import { runMain } from './run'

/**
 * npm run data:published
 * production の data/ と、公開のビルドが取り込んだ分が、公開中のサイトに出るまで待つ。
 */

export const SITE = 'https://bluaka-title-call-quiz.pages.dev'
const INTERVAL = 30_000
const LIMIT = 20 * 60_000

type Wait = (ms: number) => Promise<unknown>
type Entries = Partial<QuizEntry>[]

/** 並びの番号は、1 人増えるとほかの生徒の分もずれるので、違う人数には数えない。 */
const withoutOrder = (entry: Partial<QuizEntry>) => ({
  ...entry,
  DefaultOrder: 0,
  NameSortOrder: 0,
})

/** 公開中のものと違う所。同じなら null。 */
const differenceFrom = (expected: Entries, live: Entries): string | null => {
  if (isDeepStrictEqual(live, expected)) {
    return null
  }
  const known = live.map(withoutOrder)
  const changed = expected.filter(
    (entry) =>
      !known.some((other) => isDeepStrictEqual(other, withoutOrder(entry))),
  )
  if (changed.length === 0) {
    return `人数か並びが違います（今は ${live.length} 人、正しくは ${expected.length} 人）`
  }
  const names = changed.slice(0, 5).map(({ Name }) => Name)
  return `${changed.length} 人が違います（${names.join('、')}）`
}

const readLive = async (url: string): Promise<Entries> => {
  const response = await fetch(url, { signal: AbortSignal.timeout(INTERVAL) })
  if (!response.ok) {
    throw new Error(`${response.status} が返りました`)
  }
  const { entries } = (await response.json()) as { entries?: unknown }
  if (!Array.isArray(entries)) {
    throw new Error('entries がありません')
  }
  return entries
}

/** 公開されるはずのもの。 */
export const readCurrent = async (env: NodeJS.ProcessEnv): Promise<Data> =>
  complete(fetchProduction().data, await openAdded(env).read())

/** 公開の途中は読めないこともあるので、サイトが読めないのは「まだ」として待つ。 */
export const waitUntilPublished = async (
  read: () => Promise<Data>,
  wait: Wait = sleep,
): Promise<void> => {
  const url = `${SITE}/data/final.json`
  let data = await read()

  for (let waited = 0; ; waited += INTERVAL) {
    const entries = toEntries(compose(data.ledger, data.overrides))
    // JSON にすると消える undefined の項目を、比べる前に落とす
    const expected: Entries = JSON.parse(JSON.stringify(entries))
    const difference = await readLive(url).then(
      (live) => differenceFrom(expected, live),
      (error: unknown) => `読めません（${String(error)}）`,
    )
    if (difference === null) {
      return
    }
    if (waited >= LIMIT) {
      throw new Error(
        `20 分待っても公開されません（${difference}）。GitHub で production の一番新しいコミットのチェック → Cloudflare Pages の Details から、ビルドのログを見てください`,
      )
    }
    console.log(`まだです: ${difference}`)
    await wait(INTERVAL)
    // 待つ間にビルドが新しい生徒を取り込むことがある。読み直せなければ、前に読んだものと比べる
    data = await read().catch(() => data)
  }
}

await runMain(import.meta.url, async () => {
  const env = loadEnv()
  await waitUntilPublished(() => readCurrent(env))
  console.log('公開中のデータは production と同じです')
})
