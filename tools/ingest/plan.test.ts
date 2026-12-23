import { describe, expect, it } from 'vitest'

import type { ClipRecord } from '../data/ledger'
import { dataOf } from '../data/testData'
import { findWork } from './plan'

/** 音声を 1 本ずつ持つ生徒が count 人いて、SchaleDB にも同じだけ載っている。 */
const inputOf = (count: number) => {
  const students = Array.from({ length: count }, (_, index) => {
    const id = 10000 + index
    const clip: ClipRecord = {
      file: `audio/${id}/v${id}_title.g1.mp3`,
      from: 'schaledb',
      schaledbMd5: '0'.repeat(32),
    }
    return { id, name: `生徒${id}`, cv: '声優', clips: [clip] }
  })
  return {
    ...dataOf(students),
    snapshot: {
      students: students.map(({ id, name, cv }, order) => ({
        ...{ id, name, cv, order },
        ...{ devName: '', released: true },
      })),
      voices: new Map(
        students.map(({ id }) => [
          `v${id}_title`,
          { student: id, path: `x/v${id}_title.mp3` },
        ]),
      ),
    },
    stored: new Set(
      students.flatMap(({ id, clips }) => [
        `image/${id}.webp`,
        ...clips.map(({ file }) => file),
      ]),
    ),
  }
}

describe('R2 に無いとき', () => {
  it('4 件までは進み、5 件からは別のバケットを疑って止まる', () => {
    const { stored, ...rest } = inputOf(20)
    const lack = (count: number) =>
      findWork({
        ...rest,
        stored: new Set([...stored].slice(count)),
        today: '2026-12-24',
      })
    expect(lack(4).missing).toHaveLength(4)
    expect(() => lack(5)).toThrow('5 件、R2 にありません')
  })
})

describe('SchaleDB から減ったとき', () => {
  const lose = (count: number, what: 'students' | 'voices') => {
    const { snapshot, ...rest } = inputOf(20)
    return () =>
      findWork({
        ...rest,
        snapshot: {
          ...snapshot,
          [what]:
            what === 'students'
              ? snapshot.students.slice(count)
              : new Map([...snapshot.voices].slice(count)),
        },
        today: '2026-12-24',
      })
  }

  it('4 つまでは進み、5 つからは入力を疑って止まる', () => {
    expect(lose(4, 'students')().troubles).toHaveLength(4)
    expect(lose(5, 'students')).toThrow(
      '生徒が 5 人消えています（生徒10000（10000）',
    )
    expect(lose(4, 'voices')().notes).toHaveLength(4)
    expect(lose(5, 'voices')).toThrow('音声が 5 本')
  })

  it('SchaleDB に載ったことのない音声は、消えたと数えない', () => {
    const { ledger, snapshot, ...rest } = inputOf(20)
    for (const student of ledger.students) {
      student.clips = student.clips.map(({ file }) => ({
        file,
        from: 'manual',
      }))
    }
    const voices = new Map()
    const work = findWork({
      ...rest,
      ledger,
      snapshot: { ...snapshot, voices },
      today: '2026-12-24',
    })
    expect(work).toMatchObject({ notes: [], troubles: [] })
  })
})
