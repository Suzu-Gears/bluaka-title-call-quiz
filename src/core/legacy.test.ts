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
  masteryOf,
  mergeRecords,
  totalsOf,
  type Records,
  type Tally,
} from './records'

const ichiko = studentNamed('イチコ')
const niina = studentNamed('ニイナ')

const read = (map: unknown) => readLegacy(map, names.find)

const recordsOf = (map: ProficiencyMap): Records => read(map)!.records

const tallyOf = (records: Records, { id }: { id: number }) =>
  totalsOf(records).get(id)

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
    const records = recordsOf({ イチコ: old })
    expectSame(tallyOf(records, ichiko), old)
    for (const after of sequences(3)) {
      const played = after.reduce(
        (r, ok) => addAnswer(r, { student: ichiko.id, ok, named: false }),
        records,
      )
      expectSame(
        tallyOf(played, ichiko),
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
    const merged = mergeRecords(recordsOf(a), recordsOf(b))
    expectSame(tallyOf(merged, ichiko), mergeProficiency(a, b).イチコ)
  }
})

it('連続正解数の無い古い記録は、間違えていれば苦手、いなければ苦手でない', () => {
  const records = recordsOf({
    イチコ: { correct: 3, attempts: 5 } as ProficiencyEntry,
    ニイナ: { correct: 3, attempts: 3 } as ProficiencyEntry,
  })
  expect(isWeak(tallyOf(records, ichiko))).toBe(true)
  expect(isWeak(tallyOf(records, niina))).toBe(false)
})

it('以前の名前と今の名前が並んでいたら足す。写しを合わせても増えない', () => {
  const renamed = indexNames([{ ...ichiko, formerNames: ['旧イチコ'] }])
  const map = {
    旧イチコ: { correct: 10, attempts: 12, streak: 3 },
    イチコ: { correct: 3, attempts: 5, streak: 0 },
  }
  const { records } = readLegacy(map, renamed.find)!
  expect(tallyOf(records, ichiko)).toMatchObject({ correct: 13, wrong: 4 })
  expect(mergeRecords(records, records)).toEqual(records)
})

it('「0に戻す」の後に旧記録を読み直しても戻らない。選んだファイルなら入る', () => {
  const legacy = recordsOf({ イチコ: play([true]) as ProficiencyEntry })
  const right = { student: niina.id, ok: true, named: false }
  const fresh = addAnswer(emptyRecords(1), right)
  expect(mergeRecords(fresh, legacy)).toEqual(fresh)
  expect(totalsOf(joinRecords(fresh, legacy)).size).toBe(2)
})

it('引き継いで遊んだ後に、旧記録を読み直しても増えない', () => {
  const legacy = recordsOf({ イチコ: play([true, false]) as ProficiencyEntry })
  const right = { student: ichiko.id, ok: true, named: false }
  const played = addAnswer(legacy, right)
  expect(mergeRecords(played, legacy)).toEqual(played)
})

it('文字列の数や端数も、2.1 と同じように読む', () => {
  expect(
    recordsOf({
      イチコ: { correct: '5', attempts: 6.9, streak: '4' },
    } as unknown as ProficiencyMap),
  ).toEqual(recordsOf({ イチコ: { correct: 5, attempts: 6, streak: 4 } }))
})

it('書き出したファイルも、同じ記録になる', () => {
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
    records: { students: { [ichiko.id]: { correct: 3, wrong: 0 } } },
    unknownNames: ['だれか'],
  })
  expect(recordsOf({})).toEqual(emptyRecords())
  expect(read(null)).toBeNull()
  expect(read([])).toBeNull()
})
