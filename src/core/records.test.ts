import { describe, expect, it } from 'vitest'

import { intUpTo, seeded } from '../../tests/fixtures'
import type { Random } from './random'
import {
  addAnswer,
  confusedWith,
  emptyRecords,
  isWeak,
  joinRecords,
  masteryOf,
  mergeRecords,
  mergeSheets,
  moveUnsent,
  parseRecords,
  totalsOf,
  type NewAnswer,
  type Records,
  type Sheet,
} from './records'

const NOW = 1_800_000_000
const right: NewAnswer = { student: 1, ok: true, named: false }
const wrong: NewAnswer = { student: 1, ok: false, named: false, picked: 2 }

const play = (
  answers: NewAnswer[],
  { records = emptyRecords(), device = 'a', now = NOW } = {},
): Records =>
  answers.reduce((r, answer) => addAnswer(r, device, answer, now), records)

const anyAnswer = (random: Random): NewAnswer => {
  const student = 1 + intUpTo(random, 3)
  const ok = random() < 0.6
  return {
    student,
    ok,
    named: random() < 0.3,
    ...(!ok && { picked: 5 + intUpTo(random, 2) }),
  }
}

/** 生徒ごとの、正解・不正解・名前の入力での正解の数。 */
const countsOf = (records: Records) =>
  [...totalsOf(records)].map(([id, t]) => [id, t.correct, t.wrong, t.named])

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

  it('時計の遅れた端末で答えても、その回答が一番新しい', () => {
    const phone = play([wrong, wrong])
    const pc = play([right, right], {
      records: phone,
      device: 'b',
      now: NOW - 86_400,
    })
    expect(isWeak(totalsOf(pc).get(1))).toBe(false)
  })

  it('時刻に端数があっても、読み直すと同じ', () => {
    const records = play([wrong, right, right], { now: NOW + 0.5 })
    expect(parseRecords(JSON.parse(JSON.stringify(records)))).toEqual(records)
  })

  it('取り違えた相手は、どちらが正解でも分かる', () => {
    const totals = totalsOf(play([wrong, wrong]))
    expect(confusedWith(totals, 1)).toEqual([2])
    expect(confusedWith(totals, 2)).toEqual([1])
    expect(confusedWith(totals, 3)).toEqual([])
    // 正解のときの picked は本人なので、取り違えには入れない
    const hit = { ...right, picked: 1 }
    expect(confusedWith(totalsOf(play([wrong, hit, hit])), 1)).toEqual([])
  })
})

describe('合わせる', () => {
  const anyRecords = (random: Random): Records => {
    const devices = ['a', 'b', 'v1', 'v1@a', 'v1@b']
    return Array.from({ length: intUpTo(random, 12) }).reduce<Records>(
      (records) =>
        addAnswer(
          records,
          devices[intUpTo(random, devices.length - 1)],
          anyAnswer(random),
          NOW + intUpTo(random, 5),
        ),
      emptyRecords(random() < 0.2 ? 1 : 0),
    )
  }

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

  it('同じ秒の正解と不正解は、不正解の方を新しいとみなす', () => {
    const a = play([right, right], { now: NOW + 1 })
    const b = play([wrong], { device: 'b', now: NOW + 1 })
    expect(isWeak(totalsOf(mergeRecords(a, b)).get(1))).toBe(true)
  })

  it('「0 から始める」と、まだ知らない端末の古い記録は戻らない', () => {
    const old = play([right, wrong])
    const fresh = play([right], {
      records: emptyRecords(old.epoch + 1),
      device: 'c',
    })
    expect(mergeRecords(old, fresh)).toEqual(fresh)
    expect(mergeRecords(fresh, old)).toEqual(fresh)
  })

  it('別々に使ってきた端末をつなぐと、「0 から」の回数が違っても両方残る', () => {
    const shared = play([right], { records: emptyRecords(2) })
    for (const epoch of [0, 5]) {
      const mine = play([wrong], { records: emptyRecords(epoch), device: 'b' })
      const joined = joinRecords(shared, mine)
      expect(joined.epoch).toBe(2)
      expect(totalsOf(joined).get(1)).toMatchObject({ correct: 1, wrong: 1 })
    }
  })
})

interface Device {
  id: string
  records: Records
  /** 最後に送れた自分の列。 */
  sent: Sheet
  /** 送り始めた自分の列。届いたかどうかは、まだ分からない。 */
  sending: Sheet
}

/**
 * 同期先の文書と 1 往復する。新しい文書を返す。
 * lost は、送る途中で失われた（request）か、返事が届かなかった（reply）。
 */
const sync = (
  server: Records,
  device: Device,
  newId: string,
  lost?: 'request' | 'reply',
): Records => {
  const stored = JSON.stringify(server.sheets[device.id] ?? {})
  if (stored === JSON.stringify(device.sending)) {
    device.sent = device.sending
  } else if (stored !== JSON.stringify(device.sent)) {
    device.records = moveUnsent(device.records, device.id, newId, device.sent)
    device.id = newId
    device.sent = {}
  }
  device.records = mergeRecords(device.records, server)
  device.sending = device.records.sheets[device.id] ?? {}
  if (lost === 'request') {
    return server
  }
  if (lost !== 'reply') {
    device.sent = device.sending
  }
  return device.records
}

describe('何台かで遊ぶ', () => {
  it('ばらばらに遊んで同期しても、数が欠けも重なりもしない', () => {
    for (let seed = 0; seed < 300; seed++) {
      const random = seeded(seed)
      const devices = ['a', 'b', 'c'].map((id) => ({
        id,
        records: emptyRecords(),
        skew: intUpTo(random, 86_400) - 43_200,
      }))
      let server = emptyRecords()
      let alone = emptyRecords()
      for (let step = 0; step < 60; step++) {
        const device = devices[intUpTo(random, 2)]
        if (random() < 0.6) {
          const answer = anyAnswer(random)
          const now = NOW + step + device.skew
          device.records = addAnswer(device.records, device.id, answer, now)
          alone = addAnswer(alone, 'x', answer, now)
          continue
        }
        const seen = server
        server = mergeRecords(device.records, server)
        // 送れたのに返事が届かないことがある
        device.records =
          random() < 0.3 ? device.records : mergeRecords(device.records, seen)
      }
      for (const device of devices) {
        server = mergeRecords(server, device.records)
      }
      expect(countsOf(server)).toEqual(countsOf(alone))
    }
  })

  it('端末が複製されても、送受信が途切れても、1 台で遊んだのと同じ記録になる', () => {
    for (let seed = 0; seed < 300; seed++) {
      const random = seeded(seed)
      let server = emptyRecords()
      let devices: Device[] = [
        { id: 'a', records: emptyRecords(), sent: {}, sending: {} },
      ]
      let alone = emptyRecords()
      for (let step = 0; step < 40; step++) {
        const device = devices[intUpTo(random, devices.length - 1)]
        const roll = random()
        if (roll < 0.6) {
          const answer = anyAnswer(random)
          const now = NOW + step
          device.records = addAnswer(device.records, device.id, answer, now)
          alone = addAnswer(alone, 'x', answer, now)
        } else if (roll < 0.9) {
          const lost = ([undefined, undefined, 'request', 'reply'] as const)[
            intUpTo(random, 3)
          ]
          server = sync(server, device, `n${step}`, lost)
        } else if (devices.length < 4) {
          // 送り終えた状態での複製。2 台とも同じ Id で続ける
          server = sync(server, device, `n${step}`)
          devices = [...devices, { ...device }]
        }
      }
      devices.forEach((device, i) => {
        server = sync(server, device, `last${i}`)
      })
      expect(totalsOf(server)).toEqual(totalsOf(alone))
    }
  })

  it('送った後に増えた分だけを新しい列へ移し、ほかの列と項目は変えない', () => {
    const legacy = play([right], { device: 'v1@a' })
    const sent = {
      ...play([right, { ...right, student: 3 }], { records: legacy }),
      note: 1,
    }
    const played = play([wrong], { records: sent, now: NOW + 9 })
    const moved = moveUnsent(played, 'a', 'b', sent.sheets.a)
    expect(moved).toMatchObject(sent)
    expect(moved.sheets.b).toMatchObject({ 1: { correct: 0, wrong: 1 } })
    expect(Object.keys(moved.sheets.b)).toEqual(['1'])
  })
})

describe('読み込む', () => {
  const records = play([right, wrong], { records: emptyRecords(3) })

  it('書いたものがそのまま読める', () => {
    expect(parseRecords(JSON.parse(JSON.stringify(records)))).toEqual(records)
  })

  it('知らない項目を、合わせて書き戻すまで残す', () => {
    const later = JSON.parse(JSON.stringify(records))
    later.note = 1
    later.sheets.a[1].streak = 9
    later.sheets.a[1].last[0].ms = 1200
    const read = parseRecords(later) as Records
    expect(read).toEqual(later)
    expect(mergeRecords(emptyRecords(3), read)).toMatchObject(later)
    const next = addAnswer(read, 'a', right, NOW + 9)
    expect(next).toMatchObject({ note: 1 })
    expect(next.sheets.a[1]).toMatchObject({ streak: 9 })
    expect(next.sheets.a[1].last[1]).toMatchObject({ ms: 1200 })
  })

  it('知らない項目は、手元の古い写しで上書きしない', () => {
    const withNote = (note: number): Records =>
      parseRecords({
        ...records,
        note,
        sheets: { a: { 1: { ...records.sheets.a[1], fast: note } } },
      }) as Records
    const [old, latest] = [withNote(1), withNote(5)]
    expect(mergeRecords(old, latest)).toEqual(latest)
    expect(mergeRecords(latest, records)).toEqual(latest)
    expect(joinRecords(latest, old)).toEqual(latest)
  })

  it('新しい版の形は、合わせずに知らせる', () => {
    expect(parseRecords({ ...records, v: 3 })).toBe('newer')
  })

  it.each([null, 1, [], {}, { v: 1, sheets: {} }, { v: 2 }])(
    '%j は壊れている',
    (raw) => {
      expect(parseRecords(raw)).toBe('broken')
    },
  )

  it('壊れた所だけを捨てる', () => {
    const raw = JSON.parse(
      `{"v":2,"epoch":-1,"sheets":{"__proto__":{"1":{"correct":1}},"x":3,"y":null,
        "a":{"abc":{},"2":null,"1":{"correct":2,"wrong":"9","named":5,
        "last":[null,{"at":4},{"at":3,"ok":true},{"at":"x","ok":true},{"at":9,"ok":false,"picked":-1}]}}}}`,
    )
    const read = parseRecords(raw) as Records
    expect(read.epoch).toBe(0)
    expect(Object.keys(read.sheets)).toEqual(['__proto__', 'a'])
    expect(Object.keys(read.sheets.a)).toEqual(['1'])
    expect(read.sheets.a[1]).toEqual({
      correct: 2,
      wrong: 0,
      named: 2,
      last: [
        { at: 9, ok: false },
        { at: 3, ok: true },
      ],
    })
    expect(({} as Record<string, unknown>)[1]).toBeUndefined()
    expect(mergeSheets(read.sheets.a, {})).toEqual(read.sheets.a)
  })
})
