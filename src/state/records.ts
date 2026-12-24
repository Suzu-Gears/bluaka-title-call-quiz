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
  type SheetId,
  type Totals,
} from '@/core/records'
import {
  newId,
  onSavedElsewhere,
  readOld,
  readOldText,
  readSaved,
  save,
} from '@/platform/storage'

import { createStore } from '@/store'

/** 端末に残す形。同期で使う控えも、後でここに足す。 */
interface Saved {
  /** この端末の列の Id。 */
  device: SheetId
  /** 旧記録を入れる列。初めて読んだときに決め、後で変えない。 */
  legacySheet?: SheetId
  records: Records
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

/** 答えを記録する。別のタブの分を消さないよう、毎回読み直してから足す。 */
export const recordAnswers = (answers: readonly NewAnswer[]): void => {
  if (answers.length === 0) {
    return
  }
  const saved = read()
  if (recordProblemStore.get() === 'newer') {
    return
  }
  const now = Date.now() / 1000
  write({
    ...saved,
    records: answers.reduce(
      (records, answer) => addAnswer(records, saved.device, answer, now),
      saved.records,
    ),
  })
}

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
  const old: Records = {
    ...emptyRecords(),
    sheets: { [legacySheet]: legacy.sheet },
  }
  return {
    ...saved,
    legacySheet,
    records: mergeRecords(saved.records, old),
  }
}

/** 目録がそろったときと、入れ替わったときに呼ぶ。 */
export const openRecords = (names: NameIndex): void => {
  write(adoptLegacy(read(), names))
}

onSavedElsewhere('records', () => {
  const { records } = read()
  if (recordProblemStore.get() !== 'newer') {
    totalsStore.set(totalsOf(records))
  }
})
