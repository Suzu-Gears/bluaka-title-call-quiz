import type { Student } from './catalog'
import { isObject } from './json'
import { CLEAR_STREAK, emptyRecords, type Records, type Tally } from './records'

/**
 * 2.x の記録（端末の保存、スプレッドシート、書き出しファイル）を今の形に直す。
 *
 * 合わせるときは多い方を採るので、何度読んでも、旧版が残っていて増え続けても、
 * 二重に数えない。
 *
 * epoch は 0 にする。起動時や同期先から読んだ分を mergeRecords で合わせれば、
 * 「0に戻す」の後に、消した記録が戻らない。利用者が選んだファイルだけは
 * joinRecords で合わせる。
 */

/** 2.1 と同じ読み方。文字列の数や端数も受ける。 */
const toLegacyCount = (value: unknown): number => {
  const count = Math.floor(Number(value))
  return Number.isSafeInteger(count) && count > 0 ? count : 0
}

const toTally = (entry: Record<string, unknown>): Tally => {
  const correct = toLegacyCount(entry.correct)
  return {
    correct,
    wrong: Math.max(0, toLegacyCount(entry.attempts) - correct),
    named: 0,
    // 2.x の初めは streak が無かった。無ければ 0 で、間違えた生徒は苦手になる
    streak: Math.min(toLegacyCount(entry.streak), CLEAR_STREAK),
  }
}

export interface LegacyRecords {
  records: Records
  /** 生徒データに無い名前。生徒データに以前の名前が載れば、次に読んだときに入る。 */
  unknownNames: string[]
}

/** 旧記録として読めなければ null。 */
export const readLegacy = (
  raw: unknown,
  find: (name: string) => Student | undefined,
): LegacyRecords | null => {
  if (!isObject(raw)) {
    return null
  }
  // 書き出したファイルは { formatVersion, exportedAt, proficiency }
  const entries = isObject(raw.proficiency) ? raw.proficiency : raw
  const students: Records['students'] = {}
  const unknownNames: string[] = []
  for (const [name, entry] of Object.entries(entries)) {
    if (!isObject(entry)) {
      continue
    }
    const tally = toTally(entry)
    if (tally.correct + tally.wrong === 0) {
      continue
    }
    const student = find(name)
    if (!student) {
      unknownNames.push(name)
      continue
    }
    const { id } = student
    const other = students[id]
    // 以前の名前と今の名前が並んでいたら、どちらも本物の回答なので足す
    students[id] = other
      ? {
          ...tally,
          correct: tally.correct + other.correct,
          wrong: tally.wrong + other.wrong,
          streak: Math.max(tally.streak, other.streak),
        }
      : tally
  }
  return { records: { ...emptyRecords(), students }, unknownNames }
}
