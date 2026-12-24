import {
  complete,
  merge,
  openAdded,
  parseAdded,
  unrecorded,
  type AddedStore,
} from '../data/added'
import { formatLedger, readData, type Data } from '../data/ledger'
import { openMedia, type Media } from '../data/media'
import { loadEnv } from '../data/r2'
import { printError, runMain } from '../data/run'
import { todayInJapan, update } from './index'
import { openWeb, type Web } from './web'

/**
 * npm run build の最初の段。Cloudflare Pages の公開のビルドでだけ動き、新しい生徒と音声を取り込む。
 * 確かめてから足すものはログに出すだけにして、npm run data:update に任せる。
 */

/**
 * 取り込めなくても例外にしない。取得元が止まっている間も、急ぎの直しや公開停止を出せるように。
 * 前に取り込んだ分が読めないときは例外。そのまま進むと、公開済みの生徒が消える。
 */
export const intake = async ({
  recorded,
  store,
  web,
  media,
  today,
}: {
  recorded: Data
  store: AddedStore
  web: Web
  media: Media
  today: string
}): Promise<void> => {
  const before = await store.read()
  const data = complete(recorded, before)
  try {
    const next = await update({
      data,
      web,
      media,
      today,
      ask: async () => 'y',
    })
    const { ledger } = next ?? data
    const added = parseAdded(before)
    const after = formatLedger(
      merge(unrecorded(ledger, recorded.ledger), added),
    )
    if (after !== formatLedger(added)) {
      // 次に読めない形のまま置かない
      complete(recorded, after)
      await store.write(after, before)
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
    recorded: await readData(),
    store: openAdded(env),
    web: openWeb(),
    media: openMedia(env),
    today: todayInJapan(),
  })
})
