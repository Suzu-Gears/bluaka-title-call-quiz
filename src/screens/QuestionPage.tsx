import { useState, type ReactNode } from 'react'

import { resultOf, type Round } from '@/core/round'
import { back } from '@/state/nav'
import { next, passSilent } from '@/state/quiz'
import { Button } from '@/ui/Button'
import { ConfirmWindow } from '@/ui/ConfirmWindow'
import { Ticks, type TickState } from '@/ui/Ticks'

import { Page } from './Page'
import css from './QuestionPage.module.css'

const ticksOf = ({ questions, replies, at }: Round): TickState[] =>
  questions.map((question, i) =>
    i < replies.length
      ? resultOf(question, replies[i])
      : i === at
        ? 'current'
        : 'pending',
  )

type Props = { round: Round; children: ReactNode }

/** 出題中の画面の枠。どの種類の問題でも同じ。 */
export const QuestionPage = ({ round, children }: Props) => {
  const [leaving, setLeaving] = useState(false)
  return (
    <Page
      title="クイズ"
      onBack={() => setLeaving(true)}
      side={
        <span>
          <b>{round.at + 1}</b> / {round.questions.length}
        </span>
      }
    >
      <div className={css.ticks}>
        <Ticks states={ticksOf(round)} />
      </div>
      {children}
      <ConfirmWindow
        open={leaving}
        title="クイズの中断"
        action="中断する"
        onConfirm={() => {
          // 先に閉じる。二度押しで、2 つ前の画面まで戻らないように
          setLeaving(false)
          back()
        }}
        onClose={() => setLeaving(false)}
      >
        <p>
          クイズを中断しますか？
          <br />
          あとで続きから再開できます。
        </p>
      </ConfirmWindow>
    </Page>
  )
}

/** 答え合わせの後に、次へ進むボタン。 */
export const NextButton = ({
  round: { at, questions },
  autoFocus,
}: {
  round: Round
  autoFocus?: boolean
}) => (
  <Button variant="primary" autoFocus={autoFocus} onClick={next}>
    {at + 1 < questions.length ? '次の問題へ' : '結果を見る'}
  </Button>
)

/** 声が鳴らない問題を飛ばすボタン。 */
export const PassButton = () => (
  <Button variant="plain" size="md" onClick={passSilent}>
    数えずに次へ
  </Button>
)
