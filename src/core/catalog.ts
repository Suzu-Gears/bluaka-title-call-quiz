import { characterOf } from './studentName'

/**
 * 生徒データ。取り込みが作り、アプリからは読み取り専用。
 */

/**
 * 生徒の Id。記録と挑戦状の URL に残るので、一度公開したら変えない。
 * 形態が分かれる生徒（ホシノ（臨戦）など）は、一番小さい形態の Id で表す。
 */
export type StudentId = number

export type StudentKind = 'normal' | 'costume' | 'collab'

export interface Clip {
  /** 挑戦状の URL にも載る名前。例: `ch0355_title.g1` */
  ref: string
  file: string
  /** 答え合わせで出す画像。形態ごとに声が分かれる生徒では、声の主の形態。 */
  image: number
  label?: string
  /** 今の声優と違うときだけ入る。 */
  cv?: string
}

export interface Student {
  id: StudentId
  name: string
  /** 漢字の名前の読み。かなでも答えられるようにする。 */
  reading?: string
  kind: StudentKind
  cv: string
  clips: Clip[]
  images: number[]
  /** この生徒を指す、ほかの Id（形態の Id、以前の Id）。 */
  otherIds?: number[]
  formerNames?: string[]
}

/** 音声が 1 つ以上ある、出題できる生徒。 */
export type VoicedStudent = Student & { clips: [Clip, ...Clip[]] }

export const hasVoice = (student: Student): student is VoicedStudent =>
  student.clips.length > 0

export interface Catalog {
  schema: 1
  builtAt: string
  /** ゲームに実装された順。 */
  students: Student[]
}

/** 知らない形なら null。呼ぶ側は手元のキャッシュを使い続ける。 */
export const parseCatalog = (raw: unknown): Catalog | null => {
  const catalog = raw as Catalog | null
  return catalog?.schema === 1 &&
    Array.isArray(catalog.students) &&
    catalog.students.length > 0
    ? catalog
    : null
}

const japanese = new Intl.Collator('ja')

/** 五十音順。同じキャラの中では実装順のまま。 */
export const sortByName = (students: readonly Student[]): Student[] => {
  const key = ({ name, reading }: Student) => characterOf(reading ?? name)
  return [...students].sort((a, b) => japanese.compare(key(a), key(b)))
}

/** Id で引く表。形態の Id や以前の Id でも引ける。 */
export const indexById = <S extends Student>(
  students: readonly S[],
): ReadonlyMap<StudentId, S> =>
  // 後から入れた方が残る。今の Id を最後に入れて優先する
  new Map([
    ...students.flatMap((student) =>
      (student.otherIds ?? []).map((id) => [id, student] as const),
    ),
    ...students.map((student) => [student.id, student] as const),
  ])
