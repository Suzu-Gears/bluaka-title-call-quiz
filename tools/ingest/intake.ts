import { formatLedger, LEDGER_FILE } from '../data/ledger'
import { openMedia, type Media } from '../data/media'
import { loadEnv } from '../data/r2'
import { printError, runMain } from '../data/run'
import { openStore, type Store } from '../data/store'
import { todayInJapan, update } from './index'
import { openWeb, type Web } from './web'

/**
 * npm run build の最初の段。Cloudflare Pages の公開のビルドでだけ動き、新しい生徒と音声を取り込む。
 * 確かめてから足すものはログに出すだけにして、npm run data:update に任せる。
 */

/**
 * 取り込めなくても例外にしない。取得元が止まっている間も、急ぎの直しや公開停止を出せるように。
 * 生徒データが読めないときは例外。そのまま進んでも、次の data:build が失敗する。
 */
export const intake = async ({
  store,
  web,
  media,
  today,
}: {
  store: Store
  web: Web
  media: Media
  today: string
}): Promise<void> => {
  const { data, json } = await store.read()
  try {
    const ledger = await update({
      data,
      web,
      media,
      today,
      ask: async () => 'y',
    })
    if (ledger) {
      await store.write(LEDGER_FILE, formatLedger(ledger), json[LEDGER_FILE])
    }
  } catch (error) {
    printError(error)
    console.error(
      '新しい生徒を取り込めませんでした。前に取り込んだ分までで公開します',
    )
  }
}

export const isPublishing = ({
  CF_PAGES,
  CF_PAGES_BRANCH,
}: NodeJS.ProcessEnv) => CF_PAGES === '1' && CF_PAGES_BRANCH === 'production'

await runMain(import.meta.url, async () => {
  const env = loadEnv()
  if (!isPublishing(env)) {
    console.log('公開のビルドではないので、新しい生徒は取り込みません')
    return
  }
  await intake({
    store: openStore(env),
    web: openWeb(),
    media: openMedia(env),
    today: todayInJapan(),
  })
})
