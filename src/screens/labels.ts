import type { StudentKind } from '@/core/catalog'
import type { ChallengeQuestion } from '@/core/challenge'
import type { DraftQuestion } from '@/core/draft'

export const KIND_OPTIONS: readonly { value: StudentKind; label: string }[] = [
  { value: 'normal', label: '通常' },
  { value: 'costume', label: '別衣装' },
  { value: 'collab', label: 'コラボ' },
]

/** 1 問の種類。 */
export const kindOf = (question: ChallengeQuestion | DraftQuestion): string =>
  question.t === 'm'
    ? '組み合わせ'
    : question.t === 'i'
      ? question.lu
        ? '名前入力（候補なし）'
        : '名前入力'
      : `${1 + question.o.length + (question.r ?? 0)}択`

/** 「10問（4択 6・組み合わせ 4）」。種類が 1 つなら「4択 10問」。 */
export const summaryOf = (questions: readonly ChallengeQuestion[]): string => {
  const counts = new Map<string, number>()
  for (const question of questions) {
    const kind = kindOf(question)
    counts.set(kind, (counts.get(kind) ?? 0) + 1)
  }
  const total = `${questions.length}問`
  const [[first], ...others] = [...counts].sort((a, b) => b[1] - a[1])
  return others.length === 0
    ? `${first} ${total}`
    : `${total}（${[...counts].map(([kind, n]) => `${kind} ${n}`).join('・')}）`
}

/** 題の無い挑戦状は、アプリの名前で呼ぶ。 */
export const titleOf = ({ title }: { title: string }): string =>
  title || 'タイトルコールクイズ'
