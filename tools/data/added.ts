import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

import {
  formsOf,
  LEDGER_FILE,
  OVERRIDES_FILE,
  parseFile,
  parseLedger,
  type ClipRecord,
  type Data,
  type Ledger,
  type StudentRecord,
} from './ledger'
import { md5 } from './md5'
import { openBucket, type Bucket } from './r2'

/**
 * 公開のビルドが取り込んだ分の目録。ビルドからは Git に書けないので、R2 のこのファイルに残す。
 * npm run data:update が Git の目録に移した後も消さない。前のコミットをビルドし直しても、公開済みの生徒が消えないように。
 */
export const ADDED_FILE = 'meta/added-students.json'

export interface AddedStore {
  /** 無ければ null。読めなければ例外。 */
  read(): Promise<string | null>
  /** previous は読んだときの中身。その後にほかのビルドが書いていれば例外。 */
  write(text: string, previous: string | null): Promise<void>
}

export const bucketAdded = (bucket: Bucket): AddedStore => ({
  async read() {
    // 無いのか読めないのかを、一覧で見分ける
    const objects = await bucket.list()
    return objects.some(({ key }) => key === ADDED_FILE)
      ? Buffer.from(await bucket.get(ADDED_FILE)).toString()
      : null
  },
  write: (text, previous) =>
    bucket.put(
      ADDED_FILE,
      Buffer.from(text),
      'application/json',
      previous === null ? undefined : md5(previous),
    ),
})

const folderAdded = (root: string): AddedStore => {
  const path = join(root, ADDED_FILE)
  return {
    read: async () => (existsSync(path) ? readFile(path, 'utf8') : null),
    async write(text) {
      await mkdir(dirname(path), { recursive: true })
      await writeFile(path, text)
    },
  }
}

/** 音声と画像と同じ所。MEDIA_DIR があればそのフォルダ、無ければ R2。 */
export const openAdded = (env: NodeJS.ProcessEnv): AddedStore =>
  env.MEDIA_DIR ? folderAdded(env.MEDIA_DIR) : bucketAdded(openBucket(env))

const refOf = ({ file }: ClipRecord) => parseFile(file).ref

const isSame = (a: StudentRecord, b: StudentRecord) =>
  formsOf(a).some((id) => formsOf(b).includes(id))

/** recorded に無い音声だけを残す。 */
const withoutClipsOf = (ledger: Ledger, recorded: Ledger) => {
  const refs = new Set(
    recorded.students.flatMap(({ clips }) => clips).map(refOf),
  )
  return ledger.students.map((student) => ({
    ...student,
    clips: student.clips.filter((clip) => !refs.has(refOf(clip))),
  }))
}

/** Git の目録に無い分。音声だけが増えた生徒は、増えた音声だけを持つ。 */
export const unrecorded = (ledger: Ledger, recorded: Ledger): Ledger => ({
  ...ledger,
  students: withoutClipsOf(ledger, recorded).filter(
    (student) =>
      student.clips.length > 0 ||
      !recorded.students.some((known) => isSame(known, student)),
  ),
})

/** 足りない生徒と音声だけを補う。同じものが両方にあれば、first の方を使う。 */
export const merge = (first: Ledger, second: Ledger): Ledger => {
  const extra = withoutClipsOf(second, first)
  return {
    ...first,
    students: [
      ...first.students.map((student) => ({
        ...student,
        clips: [
          ...student.clips,
          ...extra
            .filter((other) => isSame(student, other))
            .flatMap(({ clips }) => clips),
        ],
      })),
      ...extra.filter(
        (other) => !first.students.some((student) => isSame(student, other)),
      ),
    ],
  }
}

export const parseAdded = (json: string | null): Ledger =>
  json === null
    ? { schema: 1, students: [] }
    : parseLedger(json, `R2 の ${ADDED_FILE}`)

/**
 * Git の data/ に、公開のビルドが取り込んだ分を足す。
 * 停止は、書き間違えると効かないまま公開されるので、Id が目録にいるかを見る。
 */
export const complete = (recorded: Data, addedJson: string | null): Data => {
  const { overrides } = recorded
  // 新しい生徒として取り込んだ後で、Id が変わっただけだと人が書いたもの
  const renumbered = Object.values(overrides.students).flatMap(
    ({ schaledbIds = [] }) => schaledbIds,
  )
  const added = parseAdded(addedJson)
  const ledger = merge(recorded.ledger, {
    ...added,
    students: added.students.filter(({ id }) => !renumbered.includes(id)),
  })
  const ids = new Set(ledger.students.map(({ id }) => id))
  const { withhold } = overrides
  const unknown =
    withhold === 'all' ? [] : withhold.filter((id) => !ids.has(id))
  if (unknown.length > 0) {
    throw new Error(
      `${OVERRIDES_FILE} > withhold: ${unknown.join('、')} は ${LEDGER_FILE} の id にありません`,
    )
  }
  return { ledger, overrides }
}
