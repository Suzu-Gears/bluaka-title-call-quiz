import type { StudentId } from './catalog'
import { isObject, toCount } from './json'

/**
 * 回答の記録。
 *
 * 端末ごとに列（Sheet）を分け、端末は自分の列だけを増やす。表示する数は全部の
 * 列の和（旧記録の列だけは別。totalsOf を参照）。どの数も増えるだけなので、
 * 同じ列どうしは「大きい方」を採ればよく、何度、どの順で合わせても結果が
 * 変わらない。
 *
 * この形は端末・同期先・書き出しファイルに残り、古い版のアプリとも行き来する。
 * 意味は変えない。項目は Records・Tally・Answer に足せる（知らない項目も消さずに
 * 書き戻す）。Sheet に入れるのは生徒だけで、直近の回答の数は後から増やせない。
 */

export type SheetId = string

export interface Answer {
  /** 答えた時刻（秒）。同じ生徒の中では必ず後の回答ほど大きい。 */
  at: number
  ok: boolean
  /** 間違えたときに選んだ生徒。 */
  picked?: StudentId
}

export interface Tally {
  correct: number
  wrong: number
  /** correct のうち、名前の入力で正解した数。 */
  named: number
  /** 直近の回答。新しい順。 */
  last: Answer[]
}

export type Sheet = Record<string, Tally>

export interface Records {
  v: 2
  /**
   * 「すべての端末で 0 から始める」たびに 1 増える。大きい方だけが有効で、
   * 小さい方の列は捨てる。これが無いと、消した記録が別の端末から戻ってくる。
   *
   * 増えたら、端末は新しい列に書く。同じ列に書き続けると、前の回の書き出し
   * ファイルを読んだときに、多い方しか残らない。
   */
  epoch: number
  sheets: Record<SheetId, Sheet>
}

/** 直近の回答を残す数。この数だけ続けて正解すると「苦手」から外れる。 */
export const KEPT_ANSWERS = 2

/** 同期や読み込みで混ざったことのある旧記録の列。 */
export const LEGACY_SHEET_ID = 'v1'

/**
 * 一度も混ざっていない旧記録の列。2台が別々に遊んだ記録を同じ列に入れると
 * 多い方しか残らないので、端末ごとに分ける。
 *
 * device は、旧記録を初めて読んだときの端末の Id。後で Id が変わっても同じものを
 * 渡す。変えると、同じ旧記録を二重に数える。
 */
export const legacySheetIdOf = (device: SheetId): SheetId =>
  `${LEGACY_SHEET_ID}@${device}`

const isLegacyOfDevice = (id: SheetId) => id.startsWith(`${LEGACY_SHEET_ID}@`)

const NO_ANSWERS: Tally = { correct: 0, wrong: 0, named: 0, last: [] }

export const emptyRecords = (epoch = 0): Records => ({
  v: 2,
  epoch,
  sheets: {},
})

/* ---- 合わせる ---- */

// 同時刻なら不正解を新しいとみなす。苦手の印が消えない側に倒す。
const newestFirst = (a: Answer, b: Answer): number =>
  b.at - a.at ||
  Number(a.ok) - Number(b.ok) ||
  (a.picked ?? 0) - (b.picked ?? 0)

const newestOf = (a: readonly Answer[], b: readonly Answer[]): Answer[] =>
  [...a, ...b.filter((y) => a.every((x) => newestFirst(x, y) !== 0))]
    .sort(newestFirst)
    .slice(0, KEPT_ANSWERS)

/** 両方にあるキーだけ join で合わせる。 */
const unite = <T>(
  a: Record<string, T>,
  b: Record<string, T>,
  join: (a: T, b: T) => T,
): Record<string, T> => ({
  ...a,
  ...Object.fromEntries(
    Object.entries(b).map(([key, value]) => [
      key,
      Object.hasOwn(a, key) ? join(a[key], value) : value,
    ]),
  ),
})

const largerTally = (a: Tally, b: Tally): Tally => ({
  ...a,
  ...b,
  correct: Math.max(a.correct, b.correct),
  wrong: Math.max(a.wrong, b.wrong),
  named: Math.max(a.named, b.named),
  last: newestOf(a.last, b.last),
})

const addTally = (a: Tally, b: Tally): Tally => ({
  correct: a.correct + b.correct,
  wrong: a.wrong + b.wrong,
  named: a.named + b.named,
  last: newestOf(a.last, b.last),
})

/** 同じ列の 2 つの写しを合わせる。 */
export const mergeSheets = (a: Sheet, b: Sheet): Sheet =>
  unite(a, b, largerTally)

/** 別々の回答を数えた 2 つを足す。 */
export const addSheets = (a: Sheet, b: Sheet): Sheet => unite(a, b, addTally)

/**
 * 知らない項目が食い違うときは b を採る。手元にあるほかの端末の列は古い写しの
 * ことがあるので、同期先の記録を b に渡す。
 */
export const mergeRecords = (a: Records, b: Records): Records =>
  a.epoch === b.epoch
    ? { ...a, ...b, sheets: unite(a.sheets, b.sheets, mergeSheets) }
    : a.epoch > b.epoch
      ? a
      : b

/**
 * 別々に使ってきた記録を 1 つにする（同期コードでつなぐとき、ファイルを読むとき）。
 * epoch は base に揃える。つなぐ前の「0 から」の回数は比べても意味が無い。
 */
export const joinRecords = (base: Records, joining: Records): Records =>
  mergeRecords({ ...joining, epoch: base.epoch }, base)

/** sheet のうち、base より後に増えた分。 */
const sheetSince = (sheet: Sheet, base: Sheet): Sheet =>
  Object.fromEntries(
    Object.entries(sheet)
      .map(([id, tally]): [string, Tally] => {
        const before = Object.hasOwn(base, id) ? base[id] : NO_ANSWERS
        return [
          id,
          {
            ...tally,
            correct: Math.max(0, tally.correct - before.correct),
            wrong: Math.max(0, tally.wrong - before.wrong),
            named: Math.max(0, tally.named - before.named),
          },
        ]
      })
      .filter(([, tally]) => tally.correct + tally.wrong > 0),
  )

/**
 * 端末の複製や保存の巻き戻りで、同じ列に 2 通りの続きができたときの直し。
 * 最後に送れた列（sent）より後に増えた分だけを、新しい列 to へ移す。
 * 元の列は、この後に同期先のものと合わせれば、もう一方の続きになる。
 *
 * 送れたのに返事が届かなかっただけのときに使うと、二重に数える。送る前の列も
 * 控えておき、同期先の列がそれとも sent とも違うときだけ使う。
 *
 * records と sent は 1 回の保存にまとめる。片方だけが巻き戻ると、増えた分が
 * 分からなくなる。
 */
export const moveUnsent = (
  records: Records,
  from: SheetId,
  to: SheetId,
  sent: Sheet,
): Records => ({
  ...records,
  sheets: {
    ...records.sheets,
    [from]: sent,
    [to]: sheetSince(records.sheets[from] ?? {}, sent),
  },
})

/* ---- 数える ---- */

export type Totals = ReadonlyMap<StudentId, Tally>

export const totalsOf = ({ sheets }: Records): Totals => {
  const sumOf = (test: (id: SheetId) => boolean): Sheet =>
    Object.entries(sheets)
      .filter(([id]) => test(id))
      .reduce<Sheet>((sum, [, sheet]) => addSheets(sum, sheet), {})
  // 混ざった記録は、混ざっていない記録を含むことがある（書き出した側の端末には
  // 印が残らない）。足すと二重に数えるので、多い方にする。
  const legacy = mergeSheets(
    sheets[LEGACY_SHEET_ID] ?? {},
    sumOf(isLegacyOfDevice),
  )
  const played = sumOf((id) => id !== LEGACY_SHEET_ID && !isLegacyOfDevice(id))
  return new Map(
    Object.entries(addSheets(legacy, played)).map(([id, tally]) => [
      Number(id),
      tally,
    ]),
  )
}

/** まだ正解していない → 攻略済み（1回でも正解）→ 完全攻略（名前の入力で正解）。 */
export type Mastery = 'none' | 'cleared' | 'mastered'

export const masteryOf = (tally: Tally = NO_ANSWERS): Mastery =>
  tally.correct === 0 ? 'none' : tally.named === 0 ? 'cleared' : 'mastered'

/** 直近の回答に不正解がある。続けて正解し、不正解が押し出されると外れる。 */
export const isWeak = (tally: Tally = NO_ANSWERS): boolean =>
  tally.last.some(({ ok }) => !ok)

/** 学習で出す生徒。uncleared = 未正解、weak = 苦手。両方に当てはまることもある。 */
export type StudyTarget = 'uncleared' | 'weak'

export const needsStudy = (
  tally: Tally | undefined,
  target: StudyTarget,
): boolean => (target === 'weak' ? isWeak(tally) : masteryOf(tally) === 'none')

/** 最近この生徒と取り違えた生徒。どちらが正解だったかは問わない。 */
export const confusedWith = (totals: Totals, id: StudentId): StudentId[] => [
  ...new Set(
    [...totals].flatMap(([answer, { last }]) => {
      const picks = last.flatMap(({ picked }) => picked ?? [])
      return answer === id ? picks : picks.includes(id) ? [answer] : []
    }),
  ),
]

/* ---- 書き足す ---- */

export interface NewAnswer {
  student: StudentId
  ok: boolean
  /** 名前の入力で答えた。 */
  named: boolean
  picked?: StudentId
}

/** now は秒。 */
export const addAnswer = (
  records: Records,
  device: SheetId,
  { student, ok, named, picked }: NewAnswer,
  now: number,
): Records => {
  const seen = Object.values(records.sheets).flatMap(
    (sheet) => sheet[student]?.last.map(({ at }) => at) ?? [],
  )
  const sheet = records.sheets[device] ?? {}
  const tally = sheet[student] ?? NO_ANSWERS
  const answer: Answer = {
    // 時計が遅れた端末で答えても、この回答が一番新しくなるようにする
    at: Math.max(Math.floor(now), ...seen.map((at) => at + 1)),
    ok,
    picked: ok ? undefined : picked,
  }
  return {
    ...records,
    sheets: {
      ...records.sheets,
      [device]: {
        ...sheet,
        [student]: {
          ...tally,
          correct: tally.correct + Number(ok),
          wrong: tally.wrong + Number(!ok),
          named: tally.named + Number(ok && named),
          last: [answer, ...tally.last].slice(0, KEPT_ANSWERS),
        },
      },
    },
  }
}

/* ---- 読み込む ---- */

const parseAnswer = (raw: unknown): Answer[] =>
  isObject(raw) && typeof raw.ok === 'boolean' && toCount(raw.at) > 0
    ? [
        {
          ...raw,
          at: toCount(raw.at),
          ok: raw.ok,
          picked: toCount(raw.picked) || undefined,
        },
      ]
    : []

const parseTally = (raw: Record<string, unknown>): Tally => ({
  ...raw,
  correct: toCount(raw.correct),
  wrong: toCount(raw.wrong),
  named: Math.min(toCount(raw.named), toCount(raw.correct)),
  last: newestOf(
    Array.isArray(raw.last) ? raw.last.flatMap(parseAnswer) : [],
    [],
  ),
})

const parseSheet = (raw: Record<string, unknown>): Sheet =>
  Object.fromEntries(
    Object.entries(raw).flatMap(([id, tally]) =>
      /^[1-9]\d*$/.test(id) && isObject(tally) ? [[id, parseTally(tally)]] : [],
    ),
  )

/**
 * 端末や同期先から読んだ記録。
 * 'newer' は新しい版のアプリが書いた形。合わせると壊すので、更新を勧める。
 */
export const parseRecords = (raw: unknown): Records | 'newer' | 'broken' => {
  if (!isObject(raw) || typeof raw.v !== 'number') {
    return 'broken'
  }
  if (raw.v > 2) {
    return 'newer'
  }
  if (raw.v !== 2 || !isObject(raw.sheets)) {
    return 'broken'
  }
  return {
    ...raw,
    v: 2,
    epoch: toCount(raw.epoch),
    sheets: Object.fromEntries(
      Object.entries(raw.sheets).flatMap(([id, sheet]) =>
        isObject(sheet) ? [[id, parseSheet(sheet)]] : [],
      ),
    ),
  }
}
