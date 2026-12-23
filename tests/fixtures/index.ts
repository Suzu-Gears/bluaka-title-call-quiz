import { hasVoice, indexById } from '../../src/core/catalog'
import { catalogFromFinal } from '../../src/core/catalogFromFinal'
import { indexNames } from '../../src/core/names'
import type { Random } from '../../src/core/random'
import final from './final.json'

/** 2026-12-23 に公開していた 282 人の目録。 */
export const catalog = catalogFromFinal(final)
export const students = catalog.students.filter(hasVoice)
export const byId = indexById(students)
export const names = indexNames(students)

export const studentNamed = (name: string) => {
  const student = students.find((s) => s.name === name)
  if (!student) {
    throw new Error(`${name} がいません`)
  }
  return student
}

/** 同じ種なら同じ列を返す乱数（mulberry32）。 */
export const seeded = (seed: number): Random => {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** 0 から max まで（max を含む）の整数。 */
export const intUpTo = (random: Random, max: number): number =>
  Math.floor(random() * (max + 1))
