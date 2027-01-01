import { stdin, stdout } from 'node:process'

import { askOn, type Ask } from '../data/ask'
import {
  formatLedger,
  formsOf,
  imageFile,
  LEDGER_FILE,
  type Data,
  type Ledger,
} from '../data/ledger'
import { openMedia, type Media } from '../data/media'
import { loadEnv } from '../data/r2'
import { runMain } from '../data/run'
import { openStore } from '../data/store'
import { applyChanges, idOf, needsReview, type Change } from './change'
import { ingest } from './ingest'
import { describeResult } from './report'
import { openWeb, type Web } from './web'

/**
 * npm run data:update
 * SchaleDB と wiki を見て、生徒データに足りないものを見せる。
 * 答えを聞いてから R2 に書く。サイトに出るのは、次に production をデプロイしたとき。
 */

const questionFor = (changes: Change[]) => {
  const isReady = !changes.every(needsReview)
  const ids = [...new Set(changes.filter(needsReview).map(idOf))]
  return [
    '',
    'どうしますか？',
    ...(isReady ? ['  y         「確かめてから足すもの」以外を進める'] : []),
    ...(ids.length > 0
      ? [
          `  y ${ids[0]}   選んだ Id の分も足す（空白で区切って並べられる）`,
          '  y all     全部足す',
        ]
      : []),
    '  Enter     何もしない。生徒データを直すときは、ここで終わってから npm run data:edit',
    '> ',
  ].join('\n')
}

/** 足す変更。やめるなら空。 */
const choose = (answer: string, changes: Change[]): Change[] => {
  const [yes, ...ids] = answer.trim().toLowerCase().split(/\s+/)
  if (yes === '' || yes === 'n') {
    return []
  }
  const known = ['all', ...changes.filter(needsReview).map((c) => `${idOf(c)}`)]
  const unknown = ids.filter((id) => !known.includes(id))
  if (yes !== 'y' || unknown.length > 0) {
    throw new Error(
      `答え「${answer.trim()}」が分かりません。何も変えていません`,
    )
  }
  return changes.filter(
    (change) =>
      !needsReview(change) ||
      ids.includes('all') ||
      ids.includes(`${idOf(change)}`),
  )
}

const filesOf = (change: Change): string[] => {
  switch (change.kind) {
    case 'add':
      return formsOf(change.record).map(imageFile)
    case 'voice':
      return [change.clip.file]
    default:
      return []
  }
}

/** 見せて、答えを聞き、音声と画像を R2 に置く。一覧が変わらなければ null。 */
export const update = async ({
  data,
  web,
  media,
  today,
  ask,
}: {
  data: Data
  web: Web
  media: Media
  today: string
  ask: Ask
}): Promise<Ledger | null> => {
  const { ledger, overrides } = data
  if (overrides.withhold === 'all') {
    console.log('停止中です（overrides.json の withhold が "all"）')
    return null
  }
  // 答えを聞くまでは R2 に置かず、ここに持っておく
  const files = new Map<string, Uint8Array>()
  const result = await ingest({
    ledger,
    overrides,
    web,
    media: {
      ...media,
      put: async (file, bytes) => {
        files.set(file, bytes)
      },
    },
    today,
  })
  const { changes } = result
  console.log(describeResult(ledger, result))
  if (changes.length === 0) {
    return null
  }

  const chosen = choose(await ask(questionFor(changes)), changes)
  if (chosen.length === 0) {
    console.log('何も変えずに終わりました')
    return null
  }
  const wanted = chosen.flatMap(filesOf)
  for (const [file, bytes] of files) {
    if (wanted.includes(file)) {
      await media.put(file, bytes)
      console.log(`R2 に置きました: ${file}`)
    }
  }
  return applyChanges(ledger, chosen)
}

export const todayInJapan = () =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo' }).format(
    new Date(),
  )

export const main = async (env: NodeJS.ProcessEnv, web: Web, ask: Ask) => {
  if (env.MEDIA_DIR) {
    throw new Error('MEDIA_DIR があるときは使えません。書くのは R2 だけです')
  }
  console.log('調べています（30 秒ほど）\n')
  const store = openStore(env)
  const { data, json } = await store.read()
  const ledger = await update({
    data,
    web,
    media: openMedia(env),
    today: todayInJapan(),
    ask,
  })
  if (!ledger) {
    return
  }
  await store.write(LEDGER_FILE, formatLedger(ledger), json[LEDGER_FILE])
  console.log(
    '生徒データを書き換えました。サイトに出すには、production のデプロイを動かしてください',
  )
}

await runMain(import.meta.url, () =>
  main(loadEnv(), openWeb(), askOn(stdin, stdout)),
)
