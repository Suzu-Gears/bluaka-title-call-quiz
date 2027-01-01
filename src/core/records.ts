import type { StudentId } from './catalog'
import { isObject, toCount } from './json'

/**
 * 回答の記録。生徒ごとに 3 つの数を持つ。
 *
 * 2 つの記録を合わせるときは、生徒ごとに、それぞれの数の多い方を採る（streak だけは
 * largerTally を参照）。何度、どの順で合わせても結果が変わらないので、送った返事が届かなくても、もう一度合わせればよい。
 * その代わり、同期しないまま 2 台で同じ生徒に答えた分は足されない。
 *
 * この形は端末・同期先・書き出したファイルに残る。変えるときは v を上げ、前の形も
 * 読めるようにする。
 */

export interface Tally {
  correct: number
  wrong: number
  /** 最後の不正解の後に、続けて正解した数。CLEAR_STREAK で止める。 */
  streak: number
}

export type Tallies = Record<string, Tally>

export interface Records {
  v: 3
  /**
   * 「0に戻す」のたびに 1 増える。大きい方だけが有効で、小さい方は捨てる。
   * これが無いと、消した記録が別の端末から戻ってくる。
   */
  epoch: number
  students: Tallies
}

/** この数だけ続けて正解すると「苦手」から外れる。 */
export const CLEAR_STREAK = 2

const NO_ANSWERS: Tally = { correct: 0, wrong: 0, streak: 0 }

export const emptyRecords = (epoch = 0): Records => ({
  v: 3,
  epoch,
  students: {},
})

/* ---- 合わせる ---- */

const largerTally = (a: Tally, b: Tally): Tally => ({
  correct: Math.max(a.correct, b.correct),
  wrong: Math.max(a.wrong, b.wrong),
  // 不正解の多い方が、後の回答まで知っている
  streak:
    a.wrong === b.wrong
      ? Math.max(a.streak, b.streak)
      : a.wrong > b.wrong
        ? a.streak
        : b.streak,
})

export const mergeRecords = (a: Records, b: Records): Records => {
  if (a.epoch !== b.epoch) {
    return a.epoch > b.epoch ? a : b
  }
  const students = { ...a.students }
  for (const [id, tally] of Object.entries(b.students)) {
    students[id] = largerTally(students[id] ?? NO_ANSWERS, tally)
  }
  return { ...a, students }
}

/**
 * 別々に使ってきた記録を 1 つにする（同期コードでつなぐとき、ファイルを読むとき）。
 * epoch は base に揃える。つなぐ前の「0に戻す」の回数は、比べても意味が無い。
 */
export const joinRecords = (base: Records, joining: Records): Records =>
  mergeRecords(base, { ...joining, epoch: base.epoch })

/* ---- 数える ---- */

export type Totals = ReadonlyMap<StudentId, Tally>

export const totalsOf = ({ students }: Records): Totals =>
  new Map(Object.entries(students).map(([id, tally]) => [Number(id), tally]))

/** 1 回でも正解した。 */
export const isCleared = ({ correct }: Tally = NO_ANSWERS): boolean =>
  correct > 0

/** 間違えた後で、まだ続けて正解していない。 */
export const isWeak = ({ wrong, streak }: Tally = NO_ANSWERS): boolean =>
  wrong > 0 && streak < CLEAR_STREAK

/** 学習で出す生徒。uncleared = 未正解、weak = 苦手。両方に当てはまることもある。 */
export type StudyTarget = 'uncleared' | 'weak'

export const needsStudy = (
  tally: Tally | undefined,
  target: StudyTarget,
): boolean => (target === 'weak' ? isWeak(tally) : !isCleared(tally))

/* ---- 書き足す ---- */

export interface NewAnswer {
  student: StudentId
  ok: boolean
}

export const addAnswer = (
  records: Records,
  { student, ok }: NewAnswer,
): Records => {
  const tally = records.students[student] ?? NO_ANSWERS
  return {
    ...records,
    students: {
      ...records.students,
      [student]: {
        correct: tally.correct + Number(ok),
        wrong: tally.wrong + Number(!ok),
        streak: ok ? Math.min(tally.streak + 1, CLEAR_STREAK) : 0,
      },
    },
  }
}

/* ---- 読み込む ---- */

const parseTallies = (raw: Record<string, unknown>): Tallies =>
  Object.fromEntries(
    Object.entries(raw).flatMap(([id, tally]) => {
      if (!/^[1-9]\d*$/.test(id) || !isObject(tally)) {
        return []
      }
      const correct = toCount(tally.correct)
      const wrong = toCount(tally.wrong)
      const streak = Math.min(toCount(tally.streak), CLEAR_STREAK)
      return correct + wrong > 0 ? [[id, { correct, wrong, streak }]] : []
    }),
  )

/**
 * 端末や同期先から読んだ記録。
 * 'newer' は新しい版のアプリが書いた形。合わせると壊すので、更新を勧める。
 */
export const parseRecords = (raw: unknown): Records | 'newer' | 'broken' => {
  if (!isObject(raw) || typeof raw.v !== 'number') {
    return 'broken'
  }
  if (raw.v > 3) {
    return 'newer'
  }
  return raw.v === 3 && isObject(raw.students)
    ? { v: 3, epoch: toCount(raw.epoch), students: parseTallies(raw.students) }
    : 'broken'
}
