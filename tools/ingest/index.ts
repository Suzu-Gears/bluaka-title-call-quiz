import { once } from 'node:events'
import { mkdir, rm } from 'node:fs/promises'
import { stdin, stdout } from 'node:process'
import { createInterface } from 'node:readline'

import { complete, openAdded, unrecorded } from '../data/added'
import {
  formsOf,
  imageFile,
  type Data,
  type Ledger,
  type StudentRecord,
} from '../data/ledger'
import { folderMedia, openMedia, previewMedia, type Media } from '../data/media'
import { fetchProduction, pushLedger } from '../data/production'
import { readCurrent, waitUntilPublished } from '../data/published'
import { loadEnv } from '../data/r2'
import { runMain } from '../data/run'
import { applyChanges, idOf, needsReview, type Change } from './change'
import { ingest } from './ingest'
import { commitMessage, describeResult } from './report'
import { openWeb, type Web } from './web'

/**
 * npm run data:update
 * SchaleDB と wiki を見て、生徒データに足りないものを見せる。
 * 答えを聞いてから R2 に置き、production に push して、公開されるまで待つ。
 */

/** 答えを聞くまでは、置く予定のものをここに出す。聴いて確かめることもできる。 */
const OUT = 'tmp/update'

export type Ask = (question: string) => Promise<string>

export interface Update {
  ledger: Ledger
  message: string
}

const questionFor = (changes: Change[], hasOthers: boolean) => {
  const isReady = hasOthers || !changes.every(needsReview)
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
    '  Enter     何もしない。GitHub で書いた後はこれで終わり、もう一度動かす',
    '> ',
  ].join('\n')
}

/** 足す変更。やめるなら null。 */
const choose = (answer: string, changes: Change[]): Change[] | null => {
  const [yes, ...ids] = answer.trim().toLowerCase().split(/\s+/)
  if (yes === '' || yes === 'n') {
    return null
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

/** 見せて、答えを聞き、R2 に置く。目録に書くことが無ければ null。 */
export const update = async ({
  data,
  pending = [],
  web,
  media,
  today,
  ask,
}: {
  data: Data
  /** data の目録のうち、まだ Git に無い分。 */
  pending?: StudentRecord[]
  web: Web
  media: Media
  today: string
  ask: Ask
}): Promise<Update | null> => {
  const { ledger, overrides } = data
  if (overrides.withhold === 'all') {
    console.log('停止中です（overrides.json の withhold が "all"）')
    return null
  }
  await rm(OUT, { recursive: true, force: true })
  await mkdir(OUT, { recursive: true })
  const result = await ingest({
    ledger,
    overrides,
    web,
    media: previewMedia(media, OUT),
    today,
  })
  const { changes } = result
  const preview = folderMedia(OUT)
  const files = [...(await preview.list()).keys()]
  const others = files.filter(
    (file) => !changes.flatMap(filesOf).includes(file),
  )
  console.log(describeResult(ledger, result, { others, pending }))
  const hasOthers = others.length + pending.length > 0
  if (changes.length === 0 && !hasOthers) {
    return null
  }

  const chosen = choose(await ask(questionFor(changes, hasOthers)), changes)
  if (!chosen || (chosen.length === 0 && !hasOthers)) {
    console.log('何も変えずに終わりました')
    return null
  }
  // 選ばなかった分は、R2 にも置かない
  const wanted = [...others, ...chosen.flatMap(filesOf)]
  for (const file of files.filter((file) => wanted.includes(file))) {
    await media.put(file, await preview.get(file))
    console.log(`R2 に置きました: ${file}`)
  }
  if (chosen.length + pending.length === 0) {
    console.log('目録は変わらないので、production に push するものはありません')
    return null
  }
  return {
    ledger: applyChanges(ledger, chosen),
    message: commitMessage(ledger, chosen, pending),
  }
}

/**
 * 入力が閉じていれば、何もしないのと同じ。
 * question() は改行の無い最後の行を捨てるので、line で受ける。
 */
export const askOn =
  (input: NodeJS.ReadableStream, output: NodeJS.WritableStream): Ask =>
  async (question) => {
    const terminal = createInterface({ input, output, prompt: question })
    try {
      terminal.prompt()
      return await Promise.race([
        once(terminal, 'line').then(([line]) => String(line)),
        once(terminal, 'close').then(() => ''),
      ])
    } finally {
      terminal.close()
    }
  }

export const todayInJapan = () =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo' }).format(
    new Date(),
  )

export const main = async (env: NodeJS.ProcessEnv, web: Web, ask: Ask) => {
  console.log('調べています（30 秒ほど）\n')
  const { commit, data: recorded } = fetchProduction()
  const data = complete(recorded, await openAdded(env).read())
  const next = await update({
    data,
    pending: unrecorded(data.ledger, recorded.ledger).students,
    web,
    media: openMedia(env),
    today: todayInJapan(),
    ask: env.MEDIA_DIR
      ? async () => {
          console.log('\nMEDIA_DIR があるので、見るだけです')
          return ''
        }
      : ask,
  })
  if (!next) {
    return
  }
  pushLedger(commit, next.ledger, next.message)
  console.log('production に push しました。公開されるまで待ちます（数分）')
  await waitUntilPublished(() => readCurrent(env))
  console.log('公開しました')
}

await runMain(import.meta.url, () =>
  main(loadEnv(), openWeb(), askOn(stdin, stdout)),
)
