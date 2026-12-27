import { isObject } from '@/core/json'
import { readLegacy } from '@/core/legacy'
import type { NameIndex } from '@/core/names'
import {
  joinRecords,
  LEGACY_SHEET_ID,
  parseRecords,
  totalsOf,
  type Records,
} from '@/core/records'

import { legacyRecords, readLedger, updateLedger } from './records'
import { syncNow } from './sync'

/** 記録の書き出しと読み込み。2.x の版で書き出したものも読める。 */

export const exportRecords = (): void => {
  const now = new Date()
  const content = {
    app: 'bluaka-title-call-quiz',
    exportedAt: now.toISOString(),
    records: readLedger()?.records,
  }
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(content)], { type: 'application/json' }),
  )
  const link = document.createElement('a')
  link.href = url
  link.download = `title-call-quiz-${now.toLocaleDateString('sv')}.json`
  link.click()
  // Safari は、押した後しばらくしてから中身を取りに来る
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/** 読み込んだ記録。 */
export interface LoadedRecords {
  records: Records
  /** 記録のある生徒の数。 */
  count: number
  /** 名前が分からず、除いた生徒の数。 */
  unknown: number
}

const BROKEN = '記録を読み込めません'

const parse = (raw: unknown, names: NameIndex): LoadedRecords | string => {
  if (isObject(raw) && isObject(raw.records)) {
    const records = parseRecords(raw.records)
    return records === 'newer'
      ? 'アプリを更新してから読み込んでください'
      : records === 'broken'
        ? BROKEN
        : { records, count: totalsOf(records).size, unknown: 0 }
  }
  const legacy = readLegacy(raw, names.find)
  return legacy && Object.keys(legacy.sheet).length > 0
    ? {
        records: legacyRecords(LEGACY_SHEET_ID, legacy.sheet),
        count: Object.keys(legacy.sheet).length,
        unknown: legacy.unknownNames.length,
      }
    : BROKEN
}

/** 書き出した文字を読む。まだ合わせない。読めなければ、その理由を返す。 */
export const readRecords = (
  text: string,
  names: NameIndex,
): LoadedRecords | string => {
  try {
    const loaded = parse(JSON.parse(text), names)
    return typeof loaded === 'object' && loaded.count === 0
      ? '記録が入っていません'
      : loaded
  } catch {
    return BROKEN
  }
}

/**
 * 今の記録に合わせる。同じものを何度読んでも、二重に数えない。
 * 記録に手を付けられなければ false。
 */
export const addRecords = (records: Records): boolean => {
  const updated = updateLedger((ledger) => ({
    ...ledger,
    records: joinRecords(ledger.records, records),
  }))
  if (!updated) {
    return false
  }
  void syncNow()
  return true
}
