import {
  decodeChallenge,
  findChallengeCode,
  type DecodedChallenge,
} from '@/core/challenge'
import { planChallenge } from '@/core/challengePlan'

import { createStore } from '@/store'
import { rollStore } from './catalog'
import { receive } from './challenges'
import { enterByLink } from './nav'

/** 挑戦状を開く。リンクからも、貼り付けた文からも、一覧からも、ここを通る。 */

export type Arrival =
  | ({ code: string } & DecodedChallenge)
  /** 開けない理由。empty = 出せる生徒がいない。 */
  | 'broken'
  | 'empty'

/** 開いている挑戦状。 */
export const arrivalStore = createStore<Arrival | null>(null)

const examine = async (code: string): Promise<Arrival | null> => {
  const decoded = await decodeChallenge(code)
  const roll = rollStore.get()
  if (typeof decoded === 'string' || typeof roll === 'string') {
    return typeof decoded === 'string' ? decoded : null
  }
  const questions = planChallenge(decoded.challenge, roll.students, Math.random)
  return questions.length === 0 ? 'empty' : { code, ...decoded }
}

/** 開いて、届いた挑戦状の一覧に入れる。 */
export const openChallenge = async (code: string): Promise<void> => {
  const arrival = await examine(code)
  if (arrival && typeof arrival !== 'string') {
    const { title, author = '', q } = arrival.challenge
    receive({ code, title, author, count: q.length })
  }
  arrivalStore.set(arrival)
}

export const closeArrival = (): void => arrivalStore.set(null)

/** リンクで届いた挑戦状。生徒データがそろうまで待たせる。 */
let pending: string | null = null

export const openPending = (): void => {
  if (pending !== null && typeof rollStore.get() !== 'string') {
    void openChallenge(pending)
    pending = null
  }
}

/** URL の # から後ろに挑戦状があれば受け取る。 */
export const takeLink = (): void => {
  const code = findChallengeCode(location.hash)
  if (code !== null) {
    pending = code
    enterByLink('challenges')
    openPending()
  }
}
