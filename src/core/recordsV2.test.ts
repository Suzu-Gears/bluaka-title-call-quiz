import { expect, it } from 'vitest'

import { isWeak, parseRecords, totalsOf, type Records } from './records'

const read = (sheets: unknown) =>
  parseRecords({ v: 2, epoch: 4, sheets }) as Records

const tally = (correct: number, wrong: number, last: [number, boolean][]) => ({
  correct,
  wrong,
  named: 0,
  last: last.map(([at, ok]) => ({ at, ok, ...(!ok && { picked: 9 }) })),
})

it('端末ごとの列を足し、選んだ生徒と時刻は残さない', () => {
  const records = read({
    a: { 1: { ...tally(3, 1, [[50, true]]), named: 2 }, 2: tally(1, 0, []) },
    b: { 1: { ...tally(1, 1, [[40, false]]), named: 1 } },
  })
  expect(records).toEqual({
    v: 3,
    epoch: 4,
    students: {
      1: { correct: 4, wrong: 2, named: 3, streak: 1 },
      2: { correct: 1, wrong: 0, named: 0, streak: 0 },
    },
  })
})

it('苦手かどうかは、全部の端末の直近 2 回で決まる', () => {
  const a = tally(2, 1, [
    [30, true],
    [20, true],
  ])
  const weakWith = (b: unknown) =>
    isWeak(totalsOf(read({ a: { 1: a }, b: { 1: b } })).get(1))
  expect(weakWith(tally(0, 1, [[10, false]]))).toBe(false)
  expect(weakWith(tally(0, 1, [[25, false]]))).toBe(true)
  // 同じ秒なら、不正解の方を新しいとみなす
  expect(weakWith(tally(0, 1, [[30, false]]))).toBe(true)
})

it('2.x から引き継いだ列は、混ざった記録と二重に数えない', () => {
  const { students } = read({
    v1: { 1: tally(7, 3, [[10, true]]) },
    'v1@a': { 1: tally(5, 3, [[10, true]]) },
    'v1@b': { 1: tally(4, 1, [[4, true]]) },
    a: { 1: tally(1, 0, [[99, true]]) },
  })
  expect(students[1]).toMatchObject({ correct: 10, wrong: 4 })
})

it('壊れた所だけを捨てる', () => {
  const raw = JSON.parse(
    `{"__proto__":{"1":{"correct":1}},"x":3,"y":null,
      "a":{"abc":{},"2":null,"1":{"correct":2,"wrong":"9","named":5,
      "last":[null,{"at":4},{"at":3,"ok":true},{"at":"x","ok":true},{"at":9,"ok":false}]}}}`,
  )
  expect(read(raw).students).toEqual({
    1: { correct: 3, wrong: 0, named: 2, streak: 0 },
  })
})
