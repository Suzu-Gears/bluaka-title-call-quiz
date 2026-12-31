import { describe, expect, it } from 'vitest'

import { intUpTo, seeded } from '../../tests/fixtures'
import type { Random } from './random'
import {
  addAnswer,
  emptyRecords,
  isWeak,
  joinRecords,
  masteryOf,
  mergeRecords,
  parseRecords,
  totalsOf,
  type NewAnswer,
  type Records,
} from './records'

const right: NewAnswer = { student: 1, ok: true, named: false }
const wrong: NewAnswer = { student: 1, ok: false, named: false }

const play = (answers: NewAnswer[], records = emptyRecords()): Records =>
  answers.reduce(addAnswer, records)

const anyAnswer = (random: Random): NewAnswer => ({
  student: 1 + intUpTo(random, 3),
  ok: random() < 0.6,
  named: random() < 0.3,
})

/** 保存や通信を通した値にする。 */
const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value))

describe('答える', () => {
  it('続けて 2 回正解するまで苦手に残る', () => {
    const weak = (answers: NewAnswer[]) =>
      isWeak(totalsOf(play(answers)).get(1))
    expect(weak([])).toBe(false)
    expect(weak([right])).toBe(false)
    expect(weak([wrong])).toBe(true)
    expect(weak([wrong, right])).toBe(true)
    expect(weak([wrong, right, right])).toBe(false)
    expect(weak([wrong, right, right, wrong])).toBe(true)
  })

  it('攻略済みは 1 回の正解、完全攻略は名前の入力での正解', () => {
    const mastery = (answers: NewAnswer[]) =>
      masteryOf(totalsOf(play(answers)).get(1))
    expect(mastery([])).toBe('none')
    expect(mastery([{ ...wrong, named: true }])).toBe('none')
    expect(mastery([right])).toBe('cleared')
    expect(mastery([right, { ...wrong, named: true }])).toBe('cleared')
    expect(mastery([right, { ...right, named: true }, wrong])).toBe('mastered')
  })
})

describe('合わせる', () => {
  const anyRecords = (random: Random): Records =>
    play(
      Array.from({ length: intUpTo(random, 12) }, () => anyAnswer(random)),
      emptyRecords(random() < 0.2 ? 1 : 0),
    )

  it('何度、どの順で合わせても同じ', () => {
    const random = seeded(2)
    for (let i = 0; i < 2000; i++) {
      const [a, b, c] = [1, 2, 3].map(() => anyRecords(random))
      expect(mergeRecords(a, a)).toEqual(a)
      expect(mergeRecords(a, b)).toEqual(mergeRecords(b, a))
      expect(mergeRecords(mergeRecords(a, b), c)).toEqual(
        mergeRecords(a, mergeRecords(b, c)),
      )
    }
  })

  it('同期してから遊べば、何台で遊んでも 1 台と同じ記録になる', () => {
    const random = seeded(3)
    const devices = [emptyRecords(), emptyRecords(), emptyRecords()]
    let server = emptyRecords()
    let alone = emptyRecords()
    for (let step = 0; step < 300; step++) {
      const i = intUpTo(random, 2)
      const answers = [anyAnswer(random), anyAnswer(random)]
      alone = play(answers, alone)
      devices[i] = play(answers, mergeRecords(devices[i], server))
      // 返事が届かず、もう一度送ることがある
      server = mergeRecords(server, devices[i])
      server = random() < 0.3 ? mergeRecords(server, devices[i]) : server
    }
    expect(server).toEqual(alone)
  })

  it('「0に戻す」と、まだ知らない端末の古い記録は戻らない', () => {
    const old = play([right, wrong])
    const fresh = play([right], emptyRecords(old.epoch + 1))
    expect(mergeRecords(old, fresh)).toEqual(fresh)
    expect(mergeRecords(fresh, old)).toEqual(fresh)
  })

  it('別々に使ってきた端末をつなぐと、「0に戻す」の回数が違っても両方残る', () => {
    const shared = play([right], emptyRecords(2))
    for (const epoch of [0, 5]) {
      const joined = joinRecords(shared, play([wrong], emptyRecords(epoch)))
      expect(joined.epoch).toBe(2)
      expect(totalsOf(joined).get(1)).toMatchObject({ correct: 1, wrong: 1 })
    }
  })
})

describe('読み込む', () => {
  const records = play([right, wrong], emptyRecords(3))

  it('書いたものがそのまま読める', () => {
    expect(parseRecords(copy(records))).toEqual(records)
  })

  it('新しい版の形は、合わせずに知らせる', () => {
    expect(parseRecords({ ...records, v: 4 })).toBe('newer')
  })

  it.each([null, 1, [], {}, { v: 1, students: {} }, { v: 2 }, { v: 3 }])(
    '%j は壊れている',
    (raw) => {
      expect(parseRecords(raw)).toBe('broken')
    },
  )

  it('壊れた所だけを捨てる', () => {
    const raw = JSON.parse(
      `{"v":3,"epoch":-1,"students":{"__proto__":{"correct":1},"abc":{"correct":1},
        "2":null,"3":{"correct":0},"1":{"correct":2,"wrong":"9","named":5,"streak":9}}}`,
    )
    expect(parseRecords(raw)).toEqual({
      v: 3,
      epoch: 0,
      students: { 1: { correct: 2, wrong: 0, named: 2, streak: 2 } },
    })
  })
})
