import type { StudentId } from '@/core/catalog'

import {
  formsOf,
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
  /** 一覧に足す行。音声はまだ無い。 */
  record: StudentRecord
  /** SchaleDB での同じ生徒。形態が分かれる生徒は 2 件以上。 */
  sources: SchaleStudent[]
  review: string[]
}

export interface Work {
  /** 一覧にいない生徒。 */
  newcomers: Newcomer[]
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
}

/** 一覧の生徒と、SchaleDB での同じ生徒。 */
interface Match {
  student: StudentRecord
  source: SchaleStudent
}

const MAX_LOST = 4
const MAX_NEWCOMERS = 8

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
  { snapshot }: WorkInput,
): Match[] => {
  const sources = new Map(snapshot.students.map((s) => [s.id, s]))
  return students.flatMap((student) => {
    const id = formsOf(student).find((id) => sources.has(id))
    return id === undefined ? [] : [{ student, source: sources.get(id)! }]
  })
}

/** 一覧にあるものが SchaleDB から大きく欠けていたら、入力の方を疑って止める。返すのは消えた音声。 */
const findLostClips = (
  students: StudentRecord[],
  matches: Match[],
  { snapshot }: WorkInput,
) => {
  const present = matches.map(({ student }) => student)
  const lost = students.filter((student) => !present.includes(student))
  if (lost.length > MAX_LOST) {
    const names = someOf(lost.map(({ id, name }) => `${name}（${id}）`))
    throw new Error(
      `SchaleDB から生徒が ${lost.length} 人消えています（${names}）。本当に消えたのなら、tools/ingest/plan.ts の MAX_LOST を増やすと進みます`,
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
  return lostClips
}

/** 一覧に足す行。 */
const toRecord = (sources: SchaleStudent[]): StudentRecord => {
  const [{ name, cv, devName }] = sources
  const forms = sources.map(({ id }) => id)
  return {
    id: Math.min(...forms),
    name,
    cv,
    ...(forms.length > 1 && { forms }),
    ...(/^CH9\d{3}/.test(devName) && { collab: true }),
    clips: [],
  }
}

const findNewcomers = ({ ledger, overrides, snapshot }: WorkInput) => {
  const known = new Set(ledger.students.flatMap(formsOf))
  const byName = new Map(
    ledger.students.flatMap((student) =>
      [student.name, overrides.students[student.id]?.name ?? student.name].map(
        (name) => [name, student],
      ),
    ),
  )
  const unknown = snapshot.students
    .filter(({ id }) => !known.has(id))
    .sort((a, b) => a.order - b.order)

  const found: Omit<Newcomer, 'review'>[] = []
  /** 別の Id でも載っている、一覧の生徒。 */
  const relisted = new Set<StudentRecord>()
  const notes: string[] = []
  const troubles: string[] = []
  for (const name of new Set(unknown.map((source) => source.name))) {
    const group = unknown.filter((source) => source.name === name)
    const ids = group.map(({ id }) => id)
    const namesake = byName.get(name)
    const record = toRecord(group)
    if (ids.some((id) => isSkipped(overrides, id))) {
      // 形態が分かれる生徒は、どれかの Id に skip を書けば全部を外す
      notes.push(`${name} は、載せないと決めてあります`)
    } else if (namesake) {
      relisted.add(namesake)
      troubles.push(
        `${name} が、SchaleDB に別の Id（${ids}）でも載っています。新しい音声を出すには、増えた形態の Id を students.json の forms に書いてください`,
      )
    } else if (!group.every(({ released }) => released)) {
      notes.push(`${name} は未実装です`)
    } else if (!record.cv) {
      troubles.push(`${name} は、SchaleDB の声優がまだ空なので足していません`)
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
  { ledger, snapshot }: WorkInput,
) => {
  const owners = new Map(
    students.flatMap((student) => formsOf(student).map((id) => [id, student])),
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

/** 手書きの設定で固定した名前と声優は比べない。 */
const findEdits = (matches: Match[], overrides: Overrides): Change[] =>
  matches.flatMap(({ student, source }) => {
    const { id } = student
    const fixed = overrides.students[id] ?? {}
    const name = fixed.name ? student.name : source.name
    const cv = fixed.cv ? student.cv : source.cv || student.cv
    const review: string[] = []
    if (name !== student.name) {
      review.push(`名前が「${student.name}」から「${name}」に変わる`)
    }
    if (cv !== student.cv) {
      review.push(`声優が「${student.cv}」から「${cv}」に変わる`)
    }
    return review.length > 0 ? [{ kind: 'edit', id, name, cv, review }] : []
  })

export const findWork = (input: WorkInput): Work => {
  const { ledger, overrides } = input
  const students = ledger.students.filter(({ id }) => !isSkipped(overrides, id))
  const matches = matchStudents(students, input)
  const lostClips = findLostClips(students, matches, input)
  const { newcomers, relisted, notes, troubles } = findNewcomers(input)
  // 別の Id でも載っている生徒は、forms が決まるまで、だれの声かを選べない
  const settled = students.filter((student) => !relisted.has(student))
  const silent = matches
    .map(({ student }) => student)
    .filter(
      (student) => student.clips.length === 0 && settled.includes(student),
    )
  return {
    newcomers,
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
    troubles,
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

/** 公開中の音声は、長さ 1.02〜6.69 秒、音量 -25.8〜-9.2 dB。 */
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
