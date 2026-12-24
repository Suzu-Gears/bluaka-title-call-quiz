import type { StudentKind } from '@/core/catalog'
import type { Mode } from '@/core/draw'
import type { Mastery } from '@/core/records'

/** 難易度は、ゲームの総力戦と同じ呼び名。 */
export const MODE_NAMES: Record<Mode, string> = {
  choice: 'Normal',
  input: 'Hard',
  blind: 'Lunatic',
}

export const MASTERY_NAMES: Record<Mastery, string> = {
  none: '',
  cleared: '攻略済み',
  mastered: '完全攻略',
}

export const KIND_OPTIONS: readonly { value: StudentKind; label: string }[] = [
  { value: 'normal', label: '通常' },
  { value: 'costume', label: '別衣装' },
  { value: 'collab', label: 'コラボ' },
]
