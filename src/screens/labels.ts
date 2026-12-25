import type { StudentKind } from '@/core/catalog'
import type { Mode } from '@/core/draw'

/** 難易度は、ゲームの総力戦と同じ呼び名。 */
export const MODE_NAMES: Record<Mode, string> = {
  choice: 'Normal',
  input: 'Hard',
  blind: 'Lunatic',
}

export const KIND_OPTIONS: readonly { value: StudentKind; label: string }[] = [
  { value: 'normal', label: '通常' },
  { value: 'costume', label: '別衣装' },
  { value: 'collab', label: 'コラボ' },
]
