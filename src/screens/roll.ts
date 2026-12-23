import type { Clip, Student } from '@/core/catalog'
import { rollStore, type Roll } from '@/state/catalog'
import { useStore } from '@/store'

/** 目録。App が、そろうまで画面を出さない。 */
export const useRoll = (): Roll => {
  const roll = useStore(rollStore)
  if (typeof roll === 'string') {
    throw new Error('目録がまだありません')
  }
  return roll
}

/** 声の主。「初代 CV.丹下桜」のように、声が複数ある生徒ではどれかも示す。 */
export const creditOf = ({ cv }: Student, clip: Clip): string =>
  [clip.label, `CV.${clip.cv ?? cv}`].filter(Boolean).join(' ')
