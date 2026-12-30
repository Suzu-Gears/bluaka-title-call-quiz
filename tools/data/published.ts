import { setTimeout as sleep } from 'node:timers/promises'
import { isDeepStrictEqual } from 'node:util'

import type { Student } from '@/core/catalog'

import { compose } from './compose'
import type { Data } from './ledger'
import { loadEnv } from './r2'
import { runMain } from './run'
import { openStore } from './store'

/**
 * npm run data:published
 * R2 の生徒データが、公開中のサイトに出るまで待つ。
 */

export const SITE = 'https://bluaka-title-call-quiz.pages.dev'
const INTERVAL = 30_000
const LIMIT = 20 * 60_000

type Wait = (ms: number) => Promise<unknown>
/** 公開中のものと違う所。同じなら null。 */
const differenceFrom = (
  expected: Student[],
  live: Student[],
): string | null => {
  if (isDeepStrictEqual(live, expected)) {
    return null
  }
  const changed = expected.filter(
    (student) => !live.some((other) => isDeepStrictEqual(other, student)),
  )
  if (changed.length === 0) {
    return `人数か並びが違います（今は ${live.length} 人、正しくは ${expected.length} 人）`
  }
  const names = changed.slice(0, 5).map(({ name }) => name)
  return `${changed.length} 人が違います（${names.join('、')}）`
}

const readLive = async (url: string): Promise<Student[]> => {
  const response = await fetch(url, { signal: AbortSignal.timeout(INTERVAL) })
  if (!response.ok) {
    throw new Error(`${response.status} が返りました`)
  }
  const { students } = (await response.json()) as { students?: unknown }
  if (!Array.isArray(students)) {
    throw new Error('students がありません')
  }
  return students
}

/** 公開の途中は読めないこともあるので、サイトが読めないのは「まだ」として待つ。 */
export const waitUntilPublished = async (
  read: () => Promise<Data>,
  wait: Wait = sleep,
): Promise<void> => {
  const url = `${SITE}/data/catalog.json`
  let data = await read()

  for (let waited = 0; ; waited += INTERVAL) {
    const students = compose(data.ledger, data.overrides)
    // JSON にすると消える undefined の項目を、比べる前に落とす
    const expected: Student[] = JSON.parse(JSON.stringify(students))
    const difference = await readLive(url).then(
      (live) => differenceFrom(expected, live),
      (error: unknown) => `読めません（${String(error)}）`,
    )
    if (difference === null) {
      return
    }
    if (waited >= LIMIT) {
      throw new Error(
        `20 分待っても公開されません（${difference}）。Cloudflare の画面で Workers & Pages → このサイトのプロジェクト → Deployments を開き、ビルドが動いたかと、そのログを見てください`,
      )
    }
    console.log(`まだです: ${difference}`)
    await wait(INTERVAL)
    // 待つ間にビルドが新しい生徒を取り込むことがある。読み直せなければ、前に読んだものと比べる
    data = await read().catch(() => data)
  }
}

await runMain(import.meta.url, async () => {
  const store = openStore(loadEnv())
  await waitUntilPublished(async () => (await store.read()).data)
  console.log('公開中のデータは R2 と同じです')
})
