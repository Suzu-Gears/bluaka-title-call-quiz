import { expect, it } from 'vitest'

import { intUpTo, names, seeded, studentNamed } from '../../tests/fixtures'
import {
  applyAnswerToEntry,
  buildProgressExport,
  isClearedEntry,
  mergeProficiency,
  needsReviewEntry,
  type ProficiencyEntry,
  type ProficiencyMap,
} from '../../tests/fixtures/v2'
import { readLegacy } from './legacy'
import { indexNames } from './names'
import {
  addAnswer,
  emptyRecords,
  isWeak,
  joinRecords,
  LEGACY_SHEET_ID,
  legacySheetIdOf,
  masteryOf,
  mergeRecords,
  mergeSheets,
  moveUnsent,
  totalsOf,
  type Records,
  type Sheet,
  type Tally,
} from './records'

const NOW = 1_800_000_000
const ichiko = studentNamed('イチコ')
const niina = studentNamed('ニイナ')

const read = (map: unknown) => readLegacy(map, names.find)

const sheetOf = (map: ProficiencyMap): Sheet => read(map)?.sheet ?? {}

const withSheets = (sheets: Records['sheets']): Records => ({
  ...emptyRecords(),
  sheets,
})

const play = (answers: readonly boolean[]) =>
  answers.reduce<ProficiencyEntry | undefined>(applyAnswerToEntry, undefined)

const expectSame = (tally: Tally | undefined, old: ProficiencyEntry) => {
  expect(tally?.correct ?? 0).toBe(old.correct)
  expect((tally?.correct ?? 0) + (tally?.wrong ?? 0)).toBe(old.attempts)
  expect(isWeak(tally)).toBe(needsReviewEntry(old))
  expect(masteryOf(tally) !== 'none').toBe(isClearedEntry(old))
}

/** 長さ n までの、正解と不正解の並びの全通り。 */
const sequences = (n: number): boolean[][] =>
  n === 0
    ? [[]]
    : sequences(n - 1).flatMap((rest) =>
        rest.length === n - 1
          ? [rest, [...rest, true], [...rest, false]]
          : [rest],
      )

it('数・攻略済み・苦手が、引き継いだ後も、続けて答えた後も 2.1 と同じ', () => {
  for (const before of sequences(6).filter((s) => s.length > 0)) {
    const old = play(before) as ProficiencyEntry
    const records = withSheets({
      [LEGACY_SHEET_ID]: sheetOf({ イチコ: old }),
    })
    expectSame(totalsOf(records).get(ichiko.id), old)
    for (const after of sequences(3)) {
      const played = after.reduce(
        (r, ok) =>
          addAnswer(r, 'd', { student: ichiko.id, ok, named: false }, NOW),
        records,
      )
      expectSame(
        totalsOf(played).get(ichiko.id),
        [...after].reduce(applyAnswerToEntry, old),
      )
    }
  }
})

it('2 つの写しを合わせた結果が 2.1 と同じ', () => {
  const random = seeded(1)
  const anyPlay = () =>
    play(
      Array.from({ length: 1 + intUpTo(random, 9) }, () => random() < 0.6),
    ) as ProficiencyEntry
  for (let i = 0; i < 3000; i++) {
    const a = { イチコ: anyPlay() }
    const b = { イチコ: anyPlay() }
    const merged = mergeSheets(sheetOf(a), sheetOf(b))
    expectSame(merged[ichiko.id], mergeProficiency(a, b).イチコ)
  }
})

it('連続正解数の無い古い記録は、間違えていれば苦手、いなければ苦手でない', () => {
  const sheet = sheetOf({
    イチコ: { correct: 3, attempts: 5 } as ProficiencyEntry,
    ニイナ: { correct: 3, attempts: 3 } as ProficiencyEntry,
  })
  expect(isWeak(sheet[ichiko.id])).toBe(true)
  expect(isWeak(sheet[niina.id])).toBe(false)
})

it('以前の名前と今の名前が並んでいたら足す。写しを合わせても増えない', () => {
  const renamed = indexNames([{ ...ichiko, formerNames: ['旧イチコ'] }])
  const map = {
    旧イチコ: { correct: 10, attempts: 12, streak: 3 },
    イチコ: { correct: 3, attempts: 5, streak: 0 },
  }
  const { sheet } = readLegacy(map, renamed.find)!
  expect(sheet[ichiko.id]).toMatchObject({ correct: 13, wrong: 4 })
  expect(mergeSheets(sheet, sheet)).toEqual(sheet)
})

it('「0 から」の後に旧記録を読み直しても戻らない。選んだファイルなら入る', () => {
  const legacy = withSheets({
    [LEGACY_SHEET_ID]: sheetOf({ イチコ: play([true]) as ProficiencyEntry }),
  })
  const right = { student: niina.id, ok: true, named: false }
  const fresh = addAnswer(emptyRecords(1), 'd', right, NOW)
  expect(mergeRecords(fresh, legacy)).toEqual(fresh)
  expect(totalsOf(joinRecords(fresh, legacy)).size).toBe(2)
})

it('端末の Id が変わった後も、同じ列へ読み直せば増えない', () => {
  const legacy = withSheets({
    [legacySheetIdOf('d1')]: sheetOf({
      イチコ: play([true, false]) as ProficiencyEntry,
    }),
  })
  const right = { student: ichiko.id, ok: true, named: false }
  const played = addAnswer(legacy, 'd1', right, NOW)
  const moved = moveUnsent(played, 'd1', 'd2', {})
  expect(totalsOf(mergeRecords(moved, legacy)).get(ichiko.id)).toMatchObject({
    correct: 2,
    wrong: 1,
  })
})

it('文字列の数や端数も、2.1 と同じように読む', () => {
  expect(
    sheetOf({
      イチコ: { correct: '5', attempts: 6.9, streak: '4' },
    } as unknown as ProficiencyMap),
  ).toEqual(sheetOf({ イチコ: { correct: 5, attempts: 6, streak: 4 } }))
})

it('書き出したファイルも、同じ列になる', () => {
  const map = { イチコ: play([true, false, true]) as ProficiencyEntry }
  expect(read(buildProgressExport(map, '2026-12-23T00:00:00Z'))).toEqual(
    read(map),
  )
})

it('生徒データに無い名前を知らせ、回答の無い行と壊れた行は捨てる', () => {
  expect(
    read({
      イチコ: { correct: 3, attempts: 2, streak: 1 },
      ニイナ: { correct: 0, attempts: 0, streak: 0 },
      だれか: { correct: 1, attempts: 1, streak: 1 },
      壊れ: 'x',
      ココノ: { correct: 'x', attempts: -3 },
    }),
  ).toMatchObject({
    sheet: { [ichiko.id]: { correct: 3, wrong: 0 } },
    unknownNames: ['だれか'],
  })
  expect(Object.keys(sheetOf({}))).toEqual([])
  expect(read(null)).toBeNull()
  expect(read([])).toBeNull()
})

it('同期したことの無い 2 台の旧記録は、足し合わせる', () => {
  const totals = totalsOf(
    withSheets({
      [legacySheetIdOf('スマホ')]: sheetOf({
        イチコ: { correct: 16, attempts: 20, streak: 3 },
        ニイナ: { correct: 3, attempts: 3, streak: 3 },
      }),
      [legacySheetIdOf('PC')]: sheetOf({
        イチコ: { correct: 6, attempts: 15, streak: 0 },
        ニイナ: { correct: 0, attempts: 3, streak: 0 },
      }),
    }),
  )
  expect(totals.get(ichiko.id)).toMatchObject({ correct: 22, wrong: 13 })
  expect(totals.get(niina.id)).toMatchObject({ correct: 3, wrong: 3 })
  expect(isWeak(totals.get(niina.id))).toBe(true)
})

it('スマホの記録を PC に読み込んであっても、二重に数えない', () => {
  const phone: ProficiencyMap = {
    イチコ: { correct: 5, attempts: 8, streak: 1 },
  }
  const pc = mergeProficiency(phone, {
    イチコ: { correct: 7, attempts: 7, streak: 7 },
  })
  const totals = totalsOf(
    withSheets({
      [legacySheetIdOf('スマホ')]: sheetOf(phone),
      [LEGACY_SHEET_ID]: sheetOf(pc),
    }),
  )
  expectSame(totals.get(ichiko.id), pc.イチコ)
})
