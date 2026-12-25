import { isObject } from '@/core/json'
import { readLegacy } from '@/core/legacy'
import type { NameIndex } from '@/core/names'
import {
  joinRecords,
  LEGACY_SHEET_ID,
  parseRecords,
  type Records,
} from '@/core/records'

import { legacyRecords, readLedger, updateLedger } from './records'
import { syncNow } from './sync'

/** 記録のファイル。2.x の版で書き出したものも読める。 */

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

interface Outcome {
  message: string
  failed?: boolean
}

const BROKEN: Outcome = {
  message: '記録のファイルとして読めません',
  failed: true,
}

const parse = (
  text: string,
  names: NameIndex,
): { records: Records; unknown: number } | Outcome => {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return BROKEN
  }
  if (isObject(raw) && isObject(raw.records)) {
    const records = parseRecords(raw.records)
    return records === 'newer'
      ? {
          message: '新しい版の記録です。アプリを更新してください',
          failed: true,
        }
      : records === 'broken'
        ? BROKEN
        : { records, unknown: 0 }
  }
  const legacy = readLegacy(raw, names.find)
  return legacy && Object.keys(legacy.sheet).length > 0
    ? {
        records: legacyRecords(LEGACY_SHEET_ID, legacy.sheet),
        unknown: legacy.unknownNames.length,
      }
    : BROKEN
}

/** 今の記録に合わせる。同じファイルを何度読んでも、二重に数えない。 */
export const importRecords = async (
  file: File,
  names: NameIndex,
): Promise<Outcome> => {
  const parsed = parse(await file.text(), names)
  if ('message' in parsed) {
    return parsed
  }
  const { records, unknown } = parsed
  const updated = updateLedger((ledger) => ({
    ...ledger,
    records: joinRecords(ledger.records, records),
  }))
  if (!updated) {
    return { message: 'アプリを更新してから読み込んでください', failed: true }
  }
  void syncNow()
  return {
    message: unknown
      ? `読み込みました。名前の分からない${unknown}人は除きました`
      : '記録を読み込みました',
  }
}
