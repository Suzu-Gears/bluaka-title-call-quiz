import type { StudentId } from '@/core/catalog'

import { parseJson } from './json'
import {
  listOf,
  matching,
  objectOf,
  oneOf,
  optional,
  positiveInteger,
  recordOf,
  text,
  wrong,
  type Shape,
} from './shape'

/** 音声 1 本。clipId・世代・既定の声の主は、ファイル名だけが持つ。 */
export interface ClipRecord {
  /** R2 のキーで、配信のパスでもある。例: `audio/10143/ch0355_title.g1.mp3` */
  file: string
  from: 'schaledb' | 'wiki' | 'manual'
  /** 同じ録音だと確かめた SchaleDB のファイルの MD5。まだ載っていなければ無い。 */
  schaledbMd5?: string
}

export interface StudentRecord {
  /** 記録と挑戦状の URL に残るので、一度書いたら変えない。 */
  id: StudentId
  name: string
  cv: string
  /** 形態が分かれる生徒だけが持つ。実装順。 */
  forms?: StudentId[]
  collab?: true
  formerNames?: string[]
  /** 一覧に入れた日（日本時間）。最初の移行で入れた生徒には無い。作り直した画面の NEW の表示に使う予定。 */
  since?: string
  /** 空なら音声待ち。 */
  clips: ClipRecord[]
}

/** R2 の meta/students.json。取り込みが書く。 */
export interface Ledger {
  schema: 1
  /** ゲームに実装された順。並びそのものが順番で、番号は持たない。 */
  students: StudentRecord[]
}

export interface StudentOverride {
  name?: string
  cv?: string
  /** SchaleDB 側の Id が変わったときの、新しい Id。 */
  schaledbIds?: StudentId[]
  /** wiki のページの名前。英語名から見つからないときに書く。 */
  wiki?: string
  /** 載せない理由。まだ一覧にいない生徒にも書ける。 */
  skip?: string
  /** SchaleDB から消えたのを承知している理由。一覧には残る。 */
  gone?: string
}

export interface ClipOverride {
  label?: string
  /** 今の声優と違うときの声優。 */
  cv?: string
  /** 声の主の形態が、フォルダの Id と違うとき。 */
  owner?: StudentId
  /** 出題と一覧から外す理由。ファイルは、更新前の PWA のために配り続ける。 */
  exclude?: string
}

/** R2 の meta/overrides.json。人が書き、取り込みからは読み取り専用。 */
export interface Overrides {
  /** 公開停止の指定。音声と画像を配らない生徒。 */
  withhold: 'all' | StudentId[]
  /** 名前の一部を置き換えて、読みを作る。 */
  readings: Record<string, string>
  /** キーは生徒の Id。 */
  students: Record<string, StudentOverride>
  /** キーは `ch0355_title.g1` の形。 */
  clips: Record<string, ClipOverride>
}

const VOICE_FILE = /^audio\/(\d+)\/([\w-]+)\.g([1-9]\d*)\.mp3$/

const IMAGE_FILE = /^image\/\d+\.webp$/

export const isVoiceFile = (file: string): boolean => VOICE_FILE.test(file)

/** 音声か画像の、決まった形の名前か。 */
export const isMediaFile = (file: string): boolean =>
  isVoiceFile(file) || IMAGE_FILE.test(file)

export const parseFile = (file: string) => {
  const match = VOICE_FILE.exec(file)
  if (!match) {
    throw new Error(`音声のファイル名の形が違います: ${file}`)
  }
  const [, folder, clipId, generation] = match
  return {
    folder: Number(folder),
    clipId,
    generation: Number(generation),
    ref: `${clipId}.g${generation}`,
  }
}

export const formsOf = (student: StudentRecord): StudentId[] =>
  student.forms ?? [student.id]

export const imageFile = (id: StudentId): string => `image/${id}.webp`

export const LEDGER_FILE = 'meta/students.json'
export const OVERRIDES_FILE = 'meta/overrides.json'

const ledgerShape = objectOf<Ledger>({
  schema: oneOf(1),
  students: listOf(
    objectOf<StudentRecord>({
      id: positiveInteger,
      name: text,
      cv: text,
      forms: optional(listOf(positiveInteger)),
      collab: optional(oneOf(true)),
      formerNames: optional(listOf(text)),
      since: optional(matching(/^\d{4}-\d{2}-\d{2}$/, '2026-12-23 の形の日付')),
      clips: listOf(
        objectOf<ClipRecord>({
          file: matching(VOICE_FILE, 'audio/10000/aru_title.g1.mp3 の形の名前'),
          from: oneOf('schaledb', 'wiki', 'manual'),
          schaledbMd5: optional(matching(/^[\da-f]{32}$/, 'MD5')),
        }),
      ),
    }),
  ),
})

const withholdShape: Shape<Overrides['withhold']> = (value, where) => {
  if (value === 'all') {
    return value
  }
  return Array.isArray(value)
    ? listOf(positiveInteger)(value, where)
    : wrong(where, '"all" か、生徒の Id の配列', value)
}

const overridesShape = objectOf<Overrides>({
  withhold: withholdShape,
  readings: recordOf(text, text),
  students: recordOf(
    matching(/^[1-9]\d*$/, '生徒の Id'),
    objectOf<StudentOverride>({
      name: optional(text),
      cv: optional(text),
      schaledbIds: optional(listOf(positiveInteger)),
      wiki: optional(text),
      skip: optional(text),
      gone: optional(text),
    }),
  ),
  clips: recordOf(
    matching(/^[\w-]+\.g[1-9]\d*$/, 'ch0355_title.g1 の形の名前'),
    objectOf<ClipOverride>({
      label: optional(text),
      cv: optional(text),
      owner: optional(positiveInteger),
      exclude: optional(text),
    }),
  ),
})

const assertUnique = (values: (string | number)[], what: string) => {
  const repeated = values.find((value, index) => values.indexOf(value) < index)
  if (repeated !== undefined) {
    throw new Error(`${LEDGER_FILE}: ${what} ${repeated} が 2 回出てきます`)
  }
}

/** forms は手でも書く。増えた形態だけを書くと、元の画像が配られなくなる。 */
const assertFormsHaveId = (student: StudentRecord) => {
  if (!formsOf(student).includes(student.id)) {
    throw new Error(
      `${LEDGER_FILE}: ${student.name} の forms に、id の ${student.id} も要ります`,
    )
  }
}

/** 人が行を足すこともあるので、重なりも見る。 */
export const parseLedger = (json: string): Ledger => {
  const ledger = ledgerShape(parseJson(json, LEDGER_FILE), LEDGER_FILE)
  const clips = ledger.students.flatMap((student) => student.clips)
  ledger.students.forEach(assertFormsHaveId)
  assertUnique(ledger.students.flatMap(formsOf), 'Id')
  assertUnique(
    clips.map(({ file }) => parseFile(file).ref),
    '音声',
  )
  return ledger
}

export const parseOverrides = (json: string): Overrides =>
  overridesShape(parseJson(json, OVERRIDES_FILE), OVERRIDES_FILE)

export interface Data {
  ledger: Ledger
  overrides: Overrides
}

/** 新しい生徒として取り込んだ後で、いる生徒の新しい Id だと人が書いた行を除く。 */
const withoutRenumbered = (ledger: Ledger, overrides: Overrides): Ledger => {
  const renumbered = Object.values(overrides.students).flatMap(
    ({ schaledbIds = [] }) => schaledbIds,
  )
  return {
    ...ledger,
    students: ledger.students.filter(({ id }) => !renumbered.includes(id)),
  }
}

/** 停止の指定は、書き間違えると効かないまま公開されるので、Id がいるかを見る。 */
const assertWithheldExist = ({ students }: Ledger, { withhold }: Overrides) => {
  const ids = new Set(students.map(({ id }) => id))
  const unknown =
    withhold === 'all' ? [] : withhold.filter((id) => !ids.has(id))
  if (unknown.length > 0) {
    throw new Error(
      `${OVERRIDES_FILE} > withhold: ${unknown.join('、')} は ${LEDGER_FILE} の id にありません`,
    )
  }
}

export const parseData = (ledgerJson: string, overridesJson: string): Data => {
  const overrides = parseOverrides(overridesJson)
  const ledger = withoutRenumbered(parseLedger(ledgerJson), overrides)
  assertWithheldExist(ledger, overrides)
  return { ledger, overrides }
}

/** 人が開いて直すこともあるので、1 人 1 行で書く。 */
export const formatLedger = ({ schema, students }: Ledger): string =>
  [
    '{',
    `  "schema": ${schema},`,
    '  "students": [',
    students.map((student) => `    ${JSON.stringify(student)}`).join(',\n'),
    '  ]',
    '}',
    '',
  ].join('\n')
