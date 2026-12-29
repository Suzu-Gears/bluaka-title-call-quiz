import type { StudentId } from '@/core/catalog'
import { isObject } from '@/core/json'
import { readLegacy } from '@/core/legacy'
import type { NameIndex } from '@/core/names'
import {
  addAnswer,
  emptyRecords,
  LEGACY_SHEET_ID,
  legacySheetIdOf,
  mergeRecords,
  parseRecords,
  totalsOf,
  type NewAnswer,
  type Records,
  type Sheet,
  type SheetId,
  type Totals,
} from '@/core/records'
import { startOver, type Ledger } from '@/core/sync'
import {
  clearOldRecords,
  newId,
  onSavedElsewhere,
  readOld,
  readOldText,
  readSaved,
  save,
} from '@/platform/storage'

import { createStore } from '@/store'

/** 端末に残す形。 */
interface Saved extends Ledger {
  /** 旧記録を入れる列。初めて読んだときに決め、後で変えない。 */
  legacySheet?: SheetId
}

export const totalsStore = createStore<Totals>(
  new Map<StudentId, never>() as Totals,
)

/**
 * 記録を残せない理由。
 * newer = 新しい版のアプリが書いた記録がある。unsaved = 端末に書き込めない。
 */
export const recordProblemStore = createStore<'newer' | 'unsaved' | null>(null)

/** 読めなければ新しく作る。新しい版の記録があれば、その知らせも出す。 */
const read = (): Saved => {
  const raw = readSaved('records')
  const records = isObject(raw) ? parseRecords(raw.records) : 'broken'
  if (records === 'newer') {
    recordProblemStore.set('newer')
  }
  return isObject(raw) &&
    typeof raw.device === 'string' &&
    typeof records === 'object'
    ? ({ ...raw, records } as Saved)
    : { device: newId(), records: emptyRecords() }
}

const write = (saved: Saved) => {
  // 新しい版の記録に古い版が書き込むと壊すので、手を付けない
  if (recordProblemStore.get() !== 'newer') {
    recordProblemStore.set(save('records', saved) ? null : 'unsaved')
  }
  totalsStore.set(totalsOf(saved.records))
}

/** 今の記録と、同期の控え。記録に手を付けられないときは null。 */
export const readLedger = (): Ledger | null => {
  const saved = read()
  return recordProblemStore.get() === 'newer' ? null : saved
}

/**
 * 記録を書き換えて、書いたものを返す。別のタブの分を消さないよう、毎回読み直して
 * から変える。記録に手を付けられないときは、何もせずに null を返す。
 */
export const updateLedger = (
  change: (ledger: Ledger) => Ledger,
): Ledger | null => {
  const saved = readLedger()
  if (!saved) {
    return null
  }
  const changed = change(saved)
  if (changed === saved) {
    return saved
  }
  write(changed)
  return changed
}

/** 答えを記録する。 */
export const recordAnswers = (answers: readonly NewAnswer[]): void => {
  if (answers.length > 0) {
    const now = Date.now() / 1000
    updateLedger((ledger) => ({
      ...ledger,
      records: answers.reduce(
        (records, answer) => addAnswer(records, ledger.device, answer, now),
        ledger.records,
      ),
    }))
  }
}

/** 記録を全部捨てる。同期していれば、ほかの端末の記録も 0 に戻る。 */
export const resetRecords = (): void => {
  if (updateLedger((ledger) => startOver(ledger, newId()))) {
    clearOldRecords()
  }
}

/** 2.x の記録を、epoch 0 の記録にする。「0 から」の後に合わせても戻らない。 */
export const legacyRecords = (sheetId: SheetId, sheet: Sheet): Records => ({
  ...emptyRecords(),
  sheets: { [sheetId]: sheet },
})

/**
 * 2.x の記録を合わせる。旧版でまだ遊んでいる間は増えるので、起動のたびに読む。
 * 同じ列に多い方で入れるので、何度読んでも二重に数えない。
 */
const adoptLegacy = (saved: Saved, names: NameIndex): Saved => {
  const legacy = readLegacy(readOld('proficiency.v1'), names.find)
  if (!legacy || Object.keys(legacy.sheet).length === 0) {
    return saved
  }
  // 同期やファイルの読み込みをした記録は、ほかの端末の分と混ざっている
  const isMixed =
    readOldText('syncCode.v1') || readOldText('proficiencyUpdatedAt.v1')
  const legacySheet =
    saved.legacySheet ??
    (isMixed ? LEGACY_SHEET_ID : legacySheetIdOf(saved.device))
  return {
    ...saved,
    legacySheet,
    records: mergeRecords(
      saved.records,
      legacyRecords(legacySheet, legacy.sheet),
    ),
  }
}

/** 生徒データがそろったときと、入れ替わったときに呼ぶ。 */
export const openRecords = (names: NameIndex): void => {
  write(adoptLegacy(read(), names))
}

onSavedElsewhere('records', () => {
  const { records } = read()
  if (recordProblemStore.get() !== 'newer') {
    totalsStore.set(totalsOf(records))
  }
})
