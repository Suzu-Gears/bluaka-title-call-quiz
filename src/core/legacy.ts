import type { Student } from './catalog'
import { isObject } from './json'
import { addSheets, KEPT_ANSWERS, type Sheet, type Tally } from './records'

/**
 * 2.x の記録（端末の保存、スプレッドシート、書き出しファイル）を列に直す。
 *
 * どの列に入れるかは、混ざったことがあるかで呼ぶ側が決める（records.ts）。
 * 同じ列へは必ず大きい方で入れるので、何度読んでも、旧版が残っていて増え
 * 続けても、二重に数えない。
 *
 * 起動時や同期先から読んだ分は、epoch 0 の記録として mergeRecords で合わせる。
 * 「0 から始める」の後に、消した記録が戻らない。利用者が選んだファイルだけは
 * joinRecords で合わせる。
 */

/** 2.1 と同じ読み方。文字列の数や端数も受ける。 */
const toLegacyCount = (value: unknown): number => {
  const count = Math.floor(Number(value))
  return Number.isSafeInteger(count) && count > 0 ? count : 0
}

/**
 * 旧記録には時刻が無いので、「何回目の不正解の後の、何回目の正解か」を時刻の
 * 代わりにする。不正解の多い写しほど新しいとみなすことになり、2.1 の合わせ方と
 * 一致する。本物の時刻よりずっと小さいので、3.0 での回答は必ず後になる。
 */
const toTally = (entry: Record<string, unknown>): Tally => {
  const correct = toLegacyCount(entry.correct)
  const wrong = Math.max(0, toLegacyCount(entry.attempts) - correct)
  // 2.x の初めは streak が無かった。間違えていなければ正解数と同じ
  const streak =
    wrong === 0 ? correct : Math.min(toLegacyCount(entry.streak), correct)
  const run = Math.min(streak, KEPT_ANSWERS)
  const since = wrong * (KEPT_ANSWERS + 1)
  return {
    correct,
    wrong,
    named: 0,
    // 0 が最後の不正解、1 からがその後に続いた正解
    last: [run, run - 1]
      .filter((step) => step >= (wrong === 0 ? 1 : 0))
      .map((step) => ({ at: since + step, ok: step > 0 })),
  }
}

export interface LegacyRecords {
  sheet: Sheet
  /** 目録に無い名前。目録に以前の名前が載れば、次に読んだときに入る。 */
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
  let sheet: Sheet = {}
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
    if (student) {
      // 以前の名前と今の名前が並んでいたら、どちらも本物の回答
      sheet = addSheets(sheet, { [student.id]: tally })
    } else {
      unknownNames.push(name)
    }
  }
  return { sheet, unknownNames }
}
