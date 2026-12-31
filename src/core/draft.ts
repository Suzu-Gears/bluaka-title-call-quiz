import { latestClips, type Student, type StudentId } from './catalog'
import {
  CHALLENGE_LIMITS,
  parseQuestion,
  toClip,
  toText,
  uniqueIds,
  type Challenge,
} from './challenge'
import { isObject, toCount } from './json'
import type { Question, Voice } from './round'

/** 作っている途中のクイズ。正解が決まっていないなど、まだ出せない問題も入る。 */

export type DraftQuestion =
  /** o = 決まった誤答、r = おまかせの誤答の数。 */
  | { t: 'c'; a: StudentId | null; o: StudentId[]; r: number; clip?: string }
  | { t: 'm'; e: StudentId[] }
  | { t: 'i'; a: StudentId | null; lu: boolean; clip?: string }

export type DraftKind = DraftQuestion['t']

export interface Draft {
  title: string
  author: string
  desc: string
  shuffle: boolean
  q: DraftQuestion[]
}

export const EMPTY_DRAFT: Draft = {
  title: '',
  author: '',
  desc: '',
  shuffle: false,
  q: [],
}

/** 正解を選べば、すぐ出せる形で始める。 */
export const newQuestion = (t: DraftKind): DraftQuestion =>
  t === 'c'
    ? { t, a: null, o: [], r: 3 }
    : t === 'm'
      ? { t, e: [] }
      : { t, a: null, lu: false }

export const isBlank = (question: DraftQuestion): boolean =>
  question.t === 'm'
    ? question.e.length === 0
    : question.a === null && !(question.t === 'c' && question.o.length > 0)

const parseDraftQuestion = (raw: unknown): DraftQuestion | null => {
  if (!isObject(raw)) {
    return null
  }
  const { wrongs, pairsMax } = CHALLENGE_LIMITS
  const a = toCount(raw.a) || null
  const clip = toClip(raw.clip)
  switch (raw.t) {
    case 'c': {
      const o = uniqueIds(raw.o)
        .filter((id) => id !== a)
        .slice(0, wrongs)
      const r = Math.min(toCount(raw.r), wrongs - o.length)
      return { t: 'c', a, o, r, clip }
    }
    case 'm':
      return { t: 'm', e: uniqueIds(raw.e).slice(0, pairsMax) }
    case 'i':
      return { t: 'i', a, lu: raw.lu === true, clip }
    default:
      return null
  }
}

/** 保存しておいたもの。2.x の下書きも同じ形で、壊れた所だけを捨てる。 */
export const parseDraft = (raw: unknown): Draft => {
  const { title, author, desc, shuffle, q } = isObject(raw) ? raw : {}
  return {
    title: toText(title, CHALLENGE_LIMITS.title),
    author: toText(author, CHALLENGE_LIMITS.author),
    desc: toText(desc, CHALLENGE_LIMITS.desc),
    shuffle: shuffle === true,
    q: (Array.isArray(q) ? q : [])
      .map(parseDraftQuestion)
      .filter((question) => question !== null)
      .slice(0, CHALLENGE_LIMITS.questions),
  }
}

/** まだ出せない理由。answer = 正解が無い、wrongs = 誤答が無い、pairs = 1 人以下。 */
export type DraftProblem = 'answer' | 'wrongs' | 'pairs'

export const problemOf = (question: DraftQuestion): DraftProblem | null => {
  if (question.t === 'm') {
    return question.e.length < CHALLENGE_LIMITS.pairsMin ? 'pairs' : null
  }
  if (question.a === null) {
    return 'answer'
  }
  return question.t === 'c' && question.o.length + question.r === 0
    ? 'wrongs'
    : null
}

/** 渡せる形にする。problemOf に当たる問題は、先に直してもらう。 */
export const toChallenge = (draft: Draft): Challenge => ({
  title: toText(draft.title, CHALLENGE_LIMITS.title),
  author: toText(draft.author, CHALLENGE_LIMITS.author) || undefined,
  desc: toText(draft.desc, CHALLENGE_LIMITS.desc) || undefined,
  shuffle: draft.shuffle || undefined,
  q: draft.q.map(parseQuestion).filter((question) => question !== null),
})

/** 遊んだ回と同じ問題を、同じ誤答と声で作る。先頭の 100 問まで。 */
export const draftOf = (
  questions: readonly Question[],
  students: ReadonlyMap<StudentId, Student>,
): Draft => {
  // おまかせでも同じ声になる生徒では、URL が長くなるだけなので指定しない
  const clipOf = ({ student, clip }: Voice) => {
    const latest = latestClips(students.get(student)?.clips ?? [])
    return latest.length === 1 && latest[0].ref === clip ? undefined : clip
  }
  return {
    ...EMPTY_DRAFT,
    q: questions
      .slice(0, CHALLENGE_LIMITS.questions)
      .map((question): DraftQuestion => {
        if (question.kind === 'match') {
          return { t: 'm', e: question.cards }
        }
        const { voice } = question
        const a = voice.student
        const clip = clipOf(voice)
        return question.kind === 'input'
          ? { t: 'i', a, lu: !question.hints, clip }
          : {
              t: 'c',
              a,
              o: question.options.filter((id) => id !== a),
              r: 0,
              clip,
            }
      }),
  }
}
