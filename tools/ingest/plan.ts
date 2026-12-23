import type { StudentId } from '@/core/catalog'

import { compose, filesToServe } from '../data/compose'
import {
  formsOf,
  imageFile,
  isVoiceFile,
  parseFile,
  type ClipRecord,
  type Ledger,
  type Overrides,
  type StudentRecord,
} from '../data/ledger'
import type { Change } from './change'
import type { SchaleStudent, Snapshot } from './schale'

/** 同じ音声の中で一番新しい世代。 */
export interface LatestClip {
  student: StudentRecord
  clip: ClipRecord
  clipId: string
  generation: number
}

export interface Newcomer {
  /** 目録に足す行。音声はまだ無い。 */
  record: StudentRecord
  /** SchaleDB での同じ生徒。形態が分かれる生徒は 2 件以上。 */
  sources: SchaleStudent[]
  review: string[]
}

export interface Work {
  /** 目録にいない生徒。 */
  newcomers: Newcomer[]
  /** 目録にあるのに、置いていないファイル。 */
  missing: string[]
  /** 目録の生徒のために置く画像。別の Id で載っている分も、人が forms に書く前に置く。 */
  images: { id: StudentId; name: string }[]
  /** 音声がまだ無い生徒と、見つかった音声を人が見る理由。 */
  silent: { student: StudentRecord; review: string[] }[]
  /** 既に声のある生徒に増えた、知らない音声。 */
  extras: { student: StudentRecord; clipId: string }[]
  /** SchaleDB のファイルが変わっていないかを見る音声。 */
  recheck: LatestClip[]
  /** 通信しなくても決まる変更。 */
  edits: Change[]
  /** 知っておくとよいだけのこと。 */
  notes: string[]
  /** 人が決めるか、直すこと。 */
  troubles: string[]
}

export interface WorkInput {
  ledger: Ledger
  overrides: Overrides
  snapshot: Snapshot
  /** 置いてある音声と画像の名前。 */
  stored: ReadonlySet<string>
  today: string
}

/** 目録の生徒と、SchaleDB での同じ生徒。 */
interface Match {
  student: StudentRecord
  source: SchaleStudent
}

const MAX_LOST = 4
const MAX_NEWCOMERS = 8

/** SchaleDB のどの Id がこの生徒か。 */
export const idsOf = (
  student: StudentRecord,
  overrides: Overrides,
): StudentId[] => [
  ...formsOf(student),
  ...(overrides.students[student.id]?.schaledbIds ?? []),
]

const isSkipped = (overrides: Overrides, id: StudentId) =>
  Boolean(overrides.students[id]?.skip)

export const latestClips = (student: StudentRecord): LatestClip[] => {
  const latest = new Map<string, LatestClip>()
  for (const clip of student.clips) {
    const { clipId, generation } = parseFile(clip.file)
    if (generation > (latest.get(clipId)?.generation ?? 0)) {
      latest.set(clipId, { student, clip, clipId, generation })
    }
  }
  return [...latest.values()]
}

const someOf = (names: string[]) =>
  names.length > 5 ? `${names.slice(0, 5).join('、')} など` : names.join('、')

const matchStudents = (
  students: StudentRecord[],
  { overrides, snapshot }: WorkInput,
): Match[] => {
  const sources = new Map(snapshot.students.map((s) => [s.id, s]))
  return students.flatMap((student) => {
    const id = idsOf(student, overrides).find((id) => sources.has(id))
    return id === undefined ? [] : [{ student, source: sources.get(id)! }]
  })
}

/** 目録にあるものが SchaleDB から大きく欠けていたら、入力の方を疑って止める。 */
const findLost = (
  students: StudentRecord[],
  matches: Match[],
  { overrides, snapshot }: WorkInput,
) => {
  const present = matches.map(({ student }) => student)
  const lost = students.filter(
    (student) =>
      !present.includes(student) && !overrides.students[student.id]?.gone,
  )
  if (lost.length > MAX_LOST) {
    const names = someOf(lost.map(({ id, name }) => `${name}（${id}）`))
    throw new Error(
      `SchaleDB から生徒が ${lost.length} 人消えています（${names}）。本当に消えたのなら、overrides.json の students[Id].gone に理由を書くと進みます`,
    )
  }
  const lostClips = present
    .flatMap(latestClips)
    .filter(
      ({ clip, clipId }) => clip.schaledbMd5 && !snapshot.voices.has(clipId),
    )
  if (lostClips.length > MAX_LOST) {
    const names = someOf(lostClips.map(({ clipId }) => clipId))
    throw new Error(
      `SchaleDB から音声が ${lostClips.length} 本消えています（${names}）。本当に消えたのなら、students.json のその音声から schaledbMd5 を消すと進みます`,
    )
  }
  return { lost, lostClips }
}

const describeNamesake = (
  student: StudentRecord,
  ids: StudentId[],
  stored: ReadonlySet<string>,
) => {
  // 画像が R2 に無いまま forms に書くと、ビルドが失敗する
  const hasImages = ids.every((id) => stored.has(imageFile(id)))
  return [
    `${student.name} はもう目録にいますが、SchaleDB に別の Id（${ids}）でも載っています。どちらかを書くまで、新しい音声は出しません。`,
    `Id が変わったのなら、overrides.json の students["${student.id}"].schaledbIds に [${ids}] を書いてください。`,
    `形態が増えたのなら、${hasImages ? '' : '先に y と答えて画像を R2 に置き、そのあと '}students.json の ${student.name} に "forms":[${[...formsOf(student), ...ids]}] を書いてください`,
  ].join('')
}

/** 目録に足す行。声優が空の間は、人が書いたもので足せる。 */
const toRecord = (
  sources: SchaleStudent[],
  { overrides, today }: WorkInput,
): StudentRecord => {
  const [{ name, cv, devName }] = sources
  const forms = sources.map(({ id }) => id)
  const id = Math.min(...forms)
  return {
    id,
    name,
    cv: cv || (overrides.students[id]?.cv ?? ''),
    ...(forms.length > 1 && { forms }),
    ...(/^CH9\d{3}/.test(devName) && { collab: true }),
    since: today,
    clips: [],
  }
}

const findNewcomers = (input: WorkInput) => {
  const { ledger, overrides, snapshot, stored } = input
  const known = new Set(ledger.students.flatMap((s) => idsOf(s, overrides)))
  const byName = new Map(
    ledger.students.flatMap((student) =>
      [
        student.name,
        overrides.students[student.id]?.name ?? student.name,
        ...(student.formerNames ?? []),
      ].map((name) => [name, student]),
    ),
  )
  const unknown = snapshot.students
    .filter(({ id }) => !known.has(id))
    .sort((a, b) => a.order - b.order)

  const found: Omit<Newcomer, 'review'>[] = []
  /** 目録の生徒 → 別の Id で載っているもの。 */
  const relisted = new Map<StudentRecord, SchaleStudent[]>()
  const notes: string[] = []
  const troubles: string[] = []
  for (const name of new Set(unknown.map((source) => source.name))) {
    const group = unknown.filter((source) => source.name === name)
    const ids = group.map(({ id }) => id)
    const namesake = byName.get(name)
    const record = toRecord(group, input)
    if (ids.some((id) => isSkipped(overrides, id))) {
      // 形態が分かれる生徒は、どれかの Id に skip を書けば全部を外す
      notes.push(`${name} は、載せないと決めてあります`)
    } else if (namesake) {
      relisted.set(namesake, [...(relisted.get(namesake) ?? []), ...group])
      troubles.push(describeNamesake(namesake, ids, stored))
    } else if (!group.every(({ released }) => released)) {
      notes.push(`${name} は未実装です`)
    } else if (!record.cv) {
      troubles.push(
        `${name} は、SchaleDB の声優がまだ空なので足していません。急ぐときは overrides.json の students["${record.id}"].cv に声優を書いてください`,
      )
    } else {
      found.push({ record, sources: group })
    }
  }
  const newcomers = found.map((newcomer) => ({
    ...newcomer,
    review: reviewNewcomer(newcomer.record, found.length, overrides),
  }))
  return { newcomers, relisted, notes, troubles }
}

const findRecheck = (
  students: StudentRecord[],
  { snapshot, stored }: WorkInput,
) =>
  students
    .flatMap(latestClips)
    .filter(
      ({ clip, clipId }) =>
        snapshot.voices.has(clipId) && stored.has(clip.file),
    )

const findExtras = (
  students: StudentRecord[],
  { ledger, overrides, snapshot }: WorkInput,
) => {
  const owners = new Map(
    students.flatMap((student) =>
      idsOf(student, overrides).map((id) => [id, student]),
    ),
  )
  const listed = new Set(
    ledger.students.flatMap(latestClips).map(({ clipId }) => clipId),
  )
  return [...snapshot.voices].flatMap(([clipId, voice]) => {
    const student = owners.get(voice.student)
    return student?.clips.length && !listed.has(clipId)
      ? [{ student, clipId }]
      : []
  })
}

const findEdits = (matches: Match[], overrides: Overrides): Change[] =>
  matches.flatMap(({ student, source }) => {
    const { id } = student
    const { name } = source
    const cv = source.cv || student.cv
    const fixed = overrides.students[id] ?? {}
    const review: string[] = []
    if (name !== student.name && !fixed.name) {
      review.push(
        `名前が「${student.name}」から「${name}」に変わる。2.x の進捗は名前がキーなので、この生徒の攻略済みが消えて見える。3.0.0 までは overrides.json の students["${id}"].name に今の名前を書いて固定する`,
      )
    }
    if (cv !== student.cv && !fixed.cv) {
      review.push(`声優が「${student.cv}」から「${cv}」に変わる`)
    }
    return name === student.name && cv === student.cv
      ? []
      : [{ kind: 'edit', id, name, cv, review }]
  })

/** 大きく欠けていたら、別のバケットを見ているおそれがあるので止める。 */
const findMissing = ({ ledger, overrides, stored }: WorkInput) => {
  const missing = filesToServe(ledger, overrides).filter(
    (file) => !stored.has(file),
  )
  if (missing.length > MAX_LOST) {
    throw new Error(
      `目録にあるファイルが ${missing.length} 件、R2 にありません（${someOf(missing)}）。R2 のアクセスキーとバケット名を確かめてください`,
    )
  }
  return missing
}

export const describeMissing = (missing: string[]): string[] =>
  missing.length > 0
    ? [
        `目録にあるファイルが ${missing.length} 件、R2 にありません（${someOf(missing)}）。このままでは次のビルドが失敗します。バックアップか手元から、同じ名前で R2 に置いてください`,
      ]
    : []

const describeLost = ({ id, name }: StudentRecord) =>
  `${name} が SchaleDB から消えました。目録に残り、公開も続きます。承知したら overrides.json の students["${id}"].gone に理由を書いてください`

const describeEmptyCv = ({ student, source }: Match, overrides: Overrides) =>
  source.cv || overrides.students[student.id]?.cv
    ? []
    : [
        `${student.name} の声優が SchaleDB で空になりました。「${student.cv}」のままにしてあります。これでよければ overrides.json の students["${student.id}"].cv に同じ名前を書いてください`,
      ]

export const findWork = (input: WorkInput): Work => {
  const { ledger, overrides } = input
  const students = ledger.students.filter(({ id }) => !isSkipped(overrides, id))
  const matches = matchStudents(students, input)
  const { lost, lostClips } = findLost(students, matches, input)
  const missing = findMissing(input)
  const { newcomers, relisted, notes, troubles } = findNewcomers(input)
  const forms = students.flatMap((student) =>
    formsOf(student).map((id) => ({ id, name: student.name })),
  )
  // 別の Id でも載っている生徒は、forms か schaledbIds が決まるまで、だれの声かを選べない
  const settled = students.filter((student) => !relisted.has(student))
  const silent = matches
    .map(({ student }) => student)
    .filter(
      (student) => student.clips.length === 0 && settled.includes(student),
    )
  return {
    newcomers,
    missing,
    images: [
      ...[...relisted.values()].flat(),
      ...forms.filter(({ id }) => missing.includes(imageFile(id))),
    ],
    silent: silent.map((student) => ({
      student,
      review: reviewForms(student),
    })),
    extras: findExtras(settled, input),
    recheck: findRecheck(students, input),
    edits: findEdits(matches, overrides),
    notes: [
      ...notes,
      ...lostClips.map(
        ({ clipId }) =>
          `${clipId} が SchaleDB から消えました（配信は続けます）`,
      ),
    ],
    troubles: [
      ...lost.filter((student) => !relisted.has(student)).map(describeLost),
      ...matches.flatMap((match) => describeEmptyCv(match, overrides)),
      ...troubles,
    ],
  }
}

const STUDENT_NAME = /^[ァ-ヶー＊]+(（[^（）\s]+）)?$/
const PERSON_NAME = /^\p{L}+$/u
const PLACEHOLDER = /^(未定|未公開|未発表|非公開|不明|TBA|TBD|unknown|none)$/i

/** SchaleDB は、どの形態の声も 1 つ目の形態の下に載せる。だれの声かは人が決める。 */
const reviewForms = ({ forms }: StudentRecord): string[] =>
  forms
    ? [
        `形態が ${forms.length} つに分かれる生徒。どの形態の声か（owner）を確かめる`,
      ]
    : []

/** 1 度に多すぎる・形態が分かれる・名前か声優の書き方がいつもと違う生徒は、人が見る。 */
const reviewNewcomer = (
  record: StudentRecord,
  total: number,
  overrides: Overrides,
): string[] => {
  const { name, cv } = { ...record, ...overrides.students[record.id] }
  const review = reviewForms(record)
  if (total > MAX_NEWCOMERS) {
    review.push(`1 度に ${total} 人増える`)
  }
  if (!STUDENT_NAME.test(name)) {
    review.push(`名前「${name}」が、カタカナと（衣装）の形になっていない`)
  }
  if (!PERSON_NAME.test(cv) || PLACEHOLDER.test(cv)) {
    review.push(`声優「${cv}」が、人の名前に見えない`)
  }
  return review
}

/** 公開中の 286 本は、長さ 1.02〜6.69 秒、音量 -25.8〜-9.2 dB。 */
export const reviewVoice = (
  { seconds, db }: { seconds: number; db: number },
  sameAs: string | undefined,
): string[] => {
  const review: string[] = []
  if (seconds < 0.8 || seconds > 8) {
    review.push(`長さが ${seconds.toFixed(1)} 秒（いつもは 1〜7 秒）`)
  }
  if (db < -30 || db > -6) {
    review.push(`音量が ${db.toFixed(0)} dB（いつもは -26〜-9 dB）`)
  }
  if (sameAs) {
    review.push(`${sameAs}と同じ録音`)
  }
  return review
}

/** 上書き表の書き間違いと、足りない読み。人が見る分まで当てた目録で調べる。 */
export const checkOverrides = (
  ledger: Ledger,
  overrides: Overrides,
  stored: Iterable<string>,
): string[] => {
  const ids = new Set(ledger.students.map(({ id }) => String(id)))
  const refs = new Set(
    ledger.students
      .flatMap(({ clips }) => clips)
      .map(({ file }) => parseFile(file).ref),
  )
  const strayStudents = Object.entries(overrides.students)
    .filter(([id, { skip }]) => !skip && !ids.has(id))
    .map(([id]) => `students["${id}"]`)
  // 断った音声は目録に無いが、R2 には置いてある
  const refused = new Set(
    [...stored].filter(isVoiceFile).map((file) => parseFile(file).ref),
  )
  const strayClips = Object.entries(overrides.clips)
    .filter(
      ([ref, { exclude }]) => !refs.has(ref) && !(exclude && refused.has(ref)),
    )
    .map(([ref]) => `clips["${ref}"]`)
  const unreadable = compose(ledger, overrides).filter(
    ({ name, reading = name }) => /\p{Script=Han}/u.test(reading),
  )
  return [
    ...[...strayStudents, ...strayClips].map(
      (key) =>
        `overrides.json の ${key} にあたるものが目録にありません。書き間違いか、まだ足していない生徒・音声です`,
    ),
    ...unreadable.map(
      ({ name, reading = name }) =>
        `${name} の読みに漢字が残っています（${reading}）。3.0.0 の画面で、かなでも答えられるようにするためのものです。overrides.json の "readings" の中に、"巫女": "ミコ" のように書くと、この知らせは止まります`,
    ),
  ]
}
