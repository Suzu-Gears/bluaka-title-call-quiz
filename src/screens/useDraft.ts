import { draftStore, keepDraft, readDraft, type Draft } from '@/state/draft'
import { roundStore } from '@/state/quiz'
import { useStore } from '@/store'

/**
 * 今の問題の、答えかけの中身。ほかの画面を開いて戻っても残り、問題が替わると
 * initial に戻る。1 つの問題で使えるのは 1 つだけ。
 */
export const useDraft = <T extends Draft>(
  initial: T,
): [T, (draft: T) => void] => {
  const round = useStore(roundStore)
  useStore(draftStore)
  return [
    (round && (readDraft(round) as T | undefined)) ?? initial,
    (draft) => round && keepDraft(round, draft),
  ]
}
