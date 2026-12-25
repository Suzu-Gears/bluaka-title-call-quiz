import { describe, expect, it } from 'vitest'

import { intUpTo, seeded } from '../../tests/fixtures'
import { isSameJson } from './json'
import type { Random } from './random'
import {
  addAnswer,
  emptyRecords,
  parseRecords,
  totalsOf,
  type NewAnswer,
  type Records,
} from './records'
import {
  acknowledge,
  beginSending,
  hasUnsent,
  ownSheet,
  receive,
  startOver,
  type Ledger,
} from './sync'

const NOW = 1_800_000_000

const ledgerOf = (device: string, records = emptyRecords()): Ledger => ({
  device,
  records,
})

const play = (ledger: Ledger, answer: Partial<NewAnswer> = {}, now = NOW) => ({
  ...ledger,
  records: addAnswer(
    ledger.records,
    ledger.device,
    { student: 1, ok: true, named: false, ...answer },
    now,
  ),
})

/** 保存や通信を通した値にする。 */
const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value))

const read = (doc: string): Records | null => {
  const records = doc ? parseRecords(JSON.parse(doc)) : null
  if (typeof records === 'string') {
    throw new Error(records)
  }
  return records
}

class Server {
  rev = 0
  doc = ''
  push = (rev: number, doc: string): boolean => {
    if (rev !== this.rev) {
      return false
    }
    this.rev++
    this.doc = doc
    return true
  }
}

type Fate = 'ok' | 'lost' | 'no reply' | 'late'

/** 1 回の同期。late は、送ったものを後で届ける関数を返す。 */
const sync = (
  server: Server,
  before: Ledger,
  newId: string,
  fate: Fate = 'ok',
): { ledger: Ledger; late?: () => void } => {
  const { rev } = server
  const remote = read(server.doc)
  let ledger = receive(before, remote, newId)
  if (isSameJson(ledger.records, remote)) {
    return { ledger: copy(acknowledge(ledger, ownSheet(ledger))) }
  }
  ledger = copy(beginSending(ledger))
  const doc = JSON.stringify(ledger.records)
  switch (fate) {
    case 'lost':
      return { ledger }
    case 'late':
      return { ledger, late: () => server.push(rev, doc) }
    case 'no reply':
      server.push(rev, doc)
      return { ledger }
    case 'ok':
      server.push(rev, doc)
      return { ledger: copy(acknowledge(ledger, ownSheet(ledger))) }
  }
}

const anyAnswer = (random: Random): NewAnswer => {
  const ok = random() < 0.6
  return {
    student: 1 + intUpTo(random, 3),
    ok,
    named: random() < 0.3,
    ...(!ok && { picked: 5 + intUpTo(random, 2) }),
  }
}

describe('何台かで同期する', () => {
  it('複製されても、送受信が途切れても、遅れて届いても、1 台で遊んだのと同じ記録になる', () => {
    let splits = 0
    for (let seed = 0; seed < 1000; seed++) {
      const random = seeded(seed)
      const server = new Server()
      let devices = [ledgerOf('a'), ledgerOf('b')]
      let alone = ledgerOf('x')
      let late: (() => void)[] = []
      const run = (i: number, id: string, fate?: Fate) => {
        const result = sync(server, devices[i], id, fate)
        splits += Number(result.ledger.device === id)
        devices[i] = result.ledger
        late.push(...(result.late ? [result.late] : []))
      }
      for (let step = 0; step < 60; step++) {
        const i = intUpTo(random, devices.length - 1)
        const roll = random()
        if (roll < 0.5) {
          const answer = anyAnswer(random)
          devices[i] = play(devices[i], answer, NOW + step)
          alone = play(alone, answer, NOW + step)
        } else if (roll < 0.85) {
          const fates = ['ok', 'ok', 'lost', 'no reply', 'late'] as const
          run(i, `n${step}`, fates[intUpTo(random, 4)])
        } else if (roll < 0.95) {
          late.forEach((arrive) => arrive())
          late = []
        } else if (devices.length < 5) {
          // 送り終えた状態での複製。2 台とも同じ列で続ける
          run(i, `n${step}`)
          devices = [...devices, copy(devices[i])]
        }
      }
      devices.forEach((_, i) => run(i, `last${i}`))
      expect(totalsOf(read(server.doc)!)).toEqual(totalsOf(alone.records))
    }
    // 複製の直しが、本当に試されている
    expect(splits).toBeGreaterThan(100)
  })

  it('複製されていなければ、送りかけが何度途切れても列は増えない', () => {
    const server = new Server()
    let ledger = ledgerOf('a')
    for (const fate of ['ok', 'lost', 'late', 'no reply', 'lost', 'ok']) {
      ledger = sync(server, play(ledger), 'new', fate as Fate).ledger
    }
    expect(Object.keys(read(server.doc)!.sheets)).toEqual(['a'])
    expect(totalsOf(ledger.records).get(1)).toMatchObject({ correct: 6 })
    expect(hasUnsent(ledger)).toBe(false)
    expect(hasUnsent(play(ledger))).toBe(true)
  })
})

describe('つなぐ', () => {
  it('別々に使ってきた端末をつなぐと、両方の記録が残る', () => {
    const server = new Server()
    sync(server, play(startOver(ledgerOf('a'), 'a2')), 'x')
    const joined = receive(
      play(ledgerOf('b'), { ok: false }),
      read(server.doc),
      'x',
      true,
    )
    expect(joined.records.epoch).toBe(1)
    expect(joined.device).toBe('b')
    expect(totalsOf(joined.records).get(1)).toMatchObject({
      correct: 1,
      wrong: 1,
    })
  })

  it('同期をやめて、同じ同期先につなぎ直しても、二重に数えない', () => {
    const server = new Server()
    const { ledger } = sync(server, play(ledgerOf('a')), 'x')
    const again = receive(play(ledger), read(server.doc), 'x', true)
    const { ledger: synced } = sync(server, again, 'y')
    expect(totalsOf(synced.records).get(1)).toMatchObject({ correct: 2 })
  })
})

describe('0 から始める', () => {
  it('ほかの端末の記録も消え、消した記録は戻らない', () => {
    const server = new Server()
    let a = sync(server, play(ledgerOf('a')), 'x').ledger
    let b = sync(server, play(ledgerOf('b')), 'x').ledger
    a = sync(server, play(startOver(a, 'a2'), { student: 2 }), 'x').ledger
    b = sync(server, play(b), 'b2').ledger
    // 前の回の列に書き続けない
    expect(b.device).toBe('b2')
    b = sync(server, play(b, { student: 3 }), 'x').ledger
    a = sync(server, a, 'x').ledger
    for (const { records } of [a, b]) {
      expect([...totalsOf(records).keys()]).toEqual([2, 3])
    }
  })
})
