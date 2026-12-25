import type { StudentKind } from '@/core/catalog'

export const KIND_OPTIONS: readonly { value: StudentKind; label: string }[] = [
  { value: 'normal', label: '通常' },
  { value: 'costume', label: '別衣装' },
  { value: 'collab', label: 'コラボ' },
]
