import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { stdin, stdout } from 'node:process'

import { askOn, type Ask } from './ask'
import { filesToServe } from './compose'
import { LEDGER_FILE, OVERRIDES_FILE, parseData } from './ledger'
import { folderMedia, openMedia, type Media } from './media'
import { loadEnv } from './r2'
import { inParallel, runMain } from './run'
import { openStore, type Store } from './store'

/**
 * npm run data:edit
 * 取り込みでは決められない生徒データを、人が直す。
 * 1 回目は、R2 から tmp/edit/ に写す。直した後の 2 回目は、検査して違いを見せ、答えを聞いてから R2 に書く。
 * サイトに出るのは、次に production をデプロイしたとき。
 */

const FOLDER = 'tmp/edit'

const FILES = [LEDGER_FILE, OVERRIDES_FILE] as const

const save = async (path: string, text: string) => {
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, text)
}

const diffOf = (before: string, after: string): string =>
  spawnSync('git', ['diff', '--no-index', '--no-color', '-U0', before, after], {
    encoding: 'utf8',
  }).stdout

export const edit = async ({
  store,
  media,
  ask,
  folder,
}: {
  store: Store
  media: Media
  ask: Ask
  folder: string
}): Promise<void> => {
  const current = await store.read()
  /** 写したときのまま残しておく方。 */
  const originalOf = (file: string) => join(folder, 'original', file)
  if (!existsSync(folder)) {
    for (const file of FILES) {
      await save(join(folder, file), current.json[file])
      await save(originalOf(file), current.json[file])
    }
    console.log(
      [
        `R2 から写しました。次のファイルを直してから、もう一度動かしてください`,
        ...FILES.map((file) => `  ${join(folder, file)}`),
        `音声や画像を足すなら、${folder}/audio/10000/xxx.g1.mp3 や ${folder}/image/10000.webp の形で置きます`,
      ].join('\n'),
    )
    return
  }

  const finish = async () => {
    await rm(folder, { recursive: true })
    console.log(
      'R2 に書きました。サイトに出すには、production のデプロイを動かしてください',
    )
  }
  const files = await Promise.all(
    FILES.map(async (file) => ({
      file,
      before: await readFile(originalOf(file), 'utf8'),
      after: await readFile(join(folder, file), 'utf8'),
    })),
  )
  // 直した後と同じなら、前に動かしたときに書けている。返事だけが届かないこともある
  const isKnown = ({ file, before, after }: (typeof files)[number]) =>
    [before, after].includes(current.json[file])
  if (!files.every(isKnown)) {
    throw new Error(
      `写した後で、R2 の方が変わりました。${folder} を別の所へ移し、もう一度写してから直してください`,
    )
  }
  const [{ after: ledgerJson }, { after: overridesJson }] = files
  const { ledger, overrides } = parseData(ledgerJson, overridesJson)

  const added = folderMedia(folder)
  const [adding, stored] = await Promise.all([added.list(), media.list()])
  const clashing = [...adding].filter(
    ([file, hash]) => stored.has(file) && stored.get(file) !== hash,
  )
  if (clashing.length > 0) {
    throw new Error(
      `R2 に別の中身であります。音声は、世代の番号を上げた名前にしてください: ${clashing.map(([file]) => file).join('、')}`,
    )
  }
  const missing = filesToServe(ledger, overrides).filter(
    (file) => !stored.has(file) && !adding.has(file),
  )
  if (missing.length > 0) {
    throw new Error(`R2 にも ${folder} にもありません: ${missing.join('、')}`)
  }

  const changed = files.filter(
    ({ file, after }) => after !== current.json[file],
  )
  const newFiles = [...adding.keys()].filter((file) => !stored.has(file))
  if (changed.length === 0 && newFiles.length === 0) {
    if (files.some(({ before, after }) => before !== after)) {
      await finish()
    } else {
      console.log(
        `まだ何も直していません。やめるなら ${folder} を消してください`,
      )
    }
    return
  }
  const left = current.data.ledger.students.filter(
    ({ id }) => !ledger.students.some((student) => student.id === id),
  )
  console.log(
    [
      ...changed.map(({ file }) =>
        diffOf(originalOf(file), join(folder, file)),
      ),
      ...newFiles.map((file) => `R2 に置くもの: ${file}`),
      ...left.map(
        ({ id, name }) =>
          `いなくなる生徒: ${name}（${id}）。記録と挑戦状からも引けなくなります`,
      ),
    ].join('\n'),
  )
  const answer = await ask(
    '\nR2 に書きますか？（y で書く。Enter で何もしない）\n> ',
  )
  if (answer.trim().toLowerCase() !== 'y') {
    console.log('何も書いていません')
    return
  }

  await inParallel(newFiles, async (file) =>
    media.put(file, await added.get(file)),
  )
  for (const { file, before, after } of changed) {
    await store.write(file, after, before)
  }
  await finish()
}

await runMain(import.meta.url, async () => {
  const env = loadEnv()
  if (env.MEDIA_DIR) {
    throw new Error('MEDIA_DIR があるときは使えません。直すのは R2 だけです')
  }
  await edit({
    store: openStore(env),
    media: openMedia(env),
    ask: askOn(stdin, stdout),
    folder: FOLDER,
  })
})
