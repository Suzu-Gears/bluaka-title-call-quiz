import type { StudentId } from '@/core/catalog'
import { isObject, isSameJson } from '@/core/json'
import { readLegacy } from '@/core/legacy'
import type { NameIndex } from '@/core/names'
import {
  addAnswer,
  emptyRecords,
  mergeRecords,
  parseRecords,
  totalsOf,
  type NewAnswer,
  type Records,
  type Totals,
} from '@/core/records'
import {
  clearOldRecords,
  onSavedElsewhere,
  readOld,
  readSaved,
  save,
} from '@/platform/storage'

import { createStore } from '@/store'

/** 端末に残す形。 */
interface Saved {
  records: Records
  /** 同期先に同じものがある。 */
  synced: boolean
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
  return isObject(raw) && typeof records === 'object'
    ? { records, synced: raw.synced === true }
    : { records: emptyRecords(), synced: false }
}

const write = (saved: Saved) => {
  // 新しい版の記録に古い版が書き込むと壊すので、手を付けない
  if (recordProblemStore.get() !== 'newer') {
    recordProblemStore.set(save('records', saved) ? null : 'unsaved')
  }
  totalsStore.set(totalsOf(saved.records))
}

/** 今の記録。手を付けられないときは null。 */
const readOwn = (): Saved | null => {
  const saved = read()
  return recordProblemStore.get() === 'newer' ? null : saved
}

export const readRecords = (): Records | null => readOwn()?.records ?? null

/**
 * 記録を書き換えて、書いたものを返す。別のタブの分を消さないよう、毎回読み直して
 * から変える。記録に手を付けられないときは、何もせずに null を返す。
 */
export const updateRecords = (
  change: (records: Records) => Records,
): Records | null => {
  const saved = readOwn()
  if (!saved) {
    return null
  }
  const records = change(saved.records)
  if (!isSameJson(records, saved.records)) {
    write({ records, synced: false })
  }
  return records
}

/** 同期先に届いた記録を控える。その後に増えていれば、まだ届いていない。 */
export const markSynced = (records: Records): void => {
  if (isSameJson(readRecords(), records)) {
    write({ records, synced: true })
  }
}

/** 同期先に届いていない記録があるか。 */
export const hasUnsynced = (): boolean => readOwn()?.synced === false

/** 答えを記録する。 */
export const recordAnswers = (answers: readonly NewAnswer[]): void => {
  if (answers.length > 0) {
    updateRecords((records) => answers.reduce(addAnswer, records))
  }
}

/** 記録を全部捨てる。同期していれば、ほかの端末の記録も 0 に戻る。 */
export const resetRecords = (): void => {
  if (updateRecords(({ epoch }) => emptyRecords(epoch + 1))) {
    clearOldRecords()
  }
}

/**
 * 生徒データがそろったときと、入れ替わったときに呼ぶ。
 * 2.x の記録も合わせる。旧版でまだ遊んでいる間は増えるので、起動のたびに読む。
 */
export const openRecords = (names: NameIndex): void => {
  const saved = read()
  const legacy = readLegacy(readOld('proficiency.v1'), names.find)
  const records = legacy
    ? mergeRecords(saved.records, legacy.records)
    : saved.records
  write(isSameJson(records, saved.records) ? saved : { records, synced: false })
}

onSavedElsewhere('records', () => {
  const { records } = read()
  if (recordProblemStore.get() !== 'newer') {
    totalsStore.set(totalsOf(records))
  }
})
