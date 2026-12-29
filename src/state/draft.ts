import type { StudentId } from '@/core/catalog'
import type { Round } from '@/core/round'
import { createStore } from '@/store'

/** 答えかけの中身。打ちかけの名前か、組み合わせで声ごとに選んだ生徒。 */
export type Draft = string | (StudentId | null)[]

/** 1 問の分だけ覚える。of は、どの問題のものか。 */
export const draftStore = createStore<{ of: string; draft: Draft } | null>(null)

// 生徒データが替わって今の問題が外れると、同じ番号に次の問題が来る。数でも見分ける
const keyOf = ({ id, at, questions }: Round) =>
  `${id} ${at} ${questions.length}`

/** 組み合わせで、次に聴かせる声の番号。まだ選んでいない、最初の声。 */
export const nextVoiceOf = (picks: readonly (StudentId | null)[]): number =>
  Math.max(0, picks.indexOf(null))

/** 今の問題の答えかけ。 */
export const readDraft = (round: Round): Draft | undefined => {
  const kept = draftStore.get()
  return kept?.of === keyOf(round) ? kept.draft : undefined
}

export const keepDraft = (round: Round, draft: Draft): void =>
  draftStore.set({ of: keyOf(round), draft })
