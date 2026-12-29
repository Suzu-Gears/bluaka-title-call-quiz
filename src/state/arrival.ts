import {
  decodeChallenge,
  findChallengeCode,
  type Challenge,
} from '@/core/challenge'
import { planChallenge } from '@/core/challengePlan'

import { createStore } from '@/store'
import { rollStore } from './catalog'
import { receive } from './challenges'
import { enterByLink } from './nav'

/** 挑戦状を開く。リンクからも、貼り付けた文からも、一覧からも、ここを通る。 */

export type Arrival =
  | {
      code: string
      challenge: Challenge
      /** 今の生徒データで出せる問題の数。 */
      playable: number
      missing: number
      replaced: number
      unreadable: number
    }
  /** 開けない理由。empty = 出せる生徒がいない。 */
  | 'broken'
  | 'newer'
  | 'empty'

/** 開いている挑戦状。 */
export const arrivalStore = createStore<Arrival | null>(null)

const examine = async (code: string): Promise<Arrival | null> => {
  const decoded = await decodeChallenge(code)
  const roll = rollStore.get()
  if (typeof decoded === 'string' || typeof roll === 'string') {
    return typeof decoded === 'string' ? decoded : null
  }
  const { challenge, unreadable } = decoded
  const { questions, missing, replaced } = planChallenge(
    challenge,
    roll.students,
    Math.random,
  )
  return questions.length === 0
    ? 'empty'
    : {
        code,
        challenge,
        playable: questions.length,
        missing,
        replaced,
        unreadable,
      }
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
  const { hash } = location
  // 途中で切れたリンクでも、黙ってふつうに開かず、壊れていると伝える
  const code = findChallengeCode(hash) ?? (/^#c\b/.test(hash) ? '' : null)
  if (code !== null) {
    pending = code
    enterByLink('challenges')
    openPending()
  }
}
