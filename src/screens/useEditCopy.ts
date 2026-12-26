import { CHALLENGE_LIMITS } from '@/core/challenge'
import type { Draft } from '@/core/draft'
import { addMade } from '@/state/challenges'
import { go } from '@/state/nav'
import { useToast } from '@/ui/Toast'

/** 元の問題の写しを「作ったクイズ」に入れて、作る画面で開く。 */
export const useEditCopy = () => {
  const showToast = useToast()
  /** total は、元の問題の数。 */
  return (draft: Draft, total: number): void => {
    go('maker', addMade(draft))
    if (total > CHALLENGE_LIMITS.questions) {
      showToast(`先頭の${CHALLENGE_LIMITS.questions}問を入れました`)
    }
  }
}
