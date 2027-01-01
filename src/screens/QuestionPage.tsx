import { useEffect, useState, type ReactNode } from 'react'

import { resultOf, type Round } from '@/core/round'
import { voiceStore } from '@/platform/voice'
import { back } from '@/state/nav'
import { next, passSilent } from '@/state/quiz'
import { useStore } from '@/store'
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

const nextLabelOf = ({ at, questions }: Round): string =>
  at + 1 < questions.length ? '次の問題へ' : '結果を見る'

/** 答え合わせの後に、次へ進むボタン。 */
export const NextButton = ({
  round,
  autoFocus,
}: {
  round: Round
  autoFocus?: boolean
}) => (
  <Button variant="primary" autoFocus={autoFocus} onClick={next}>
    {nextLabelOf(round)}
  </Button>
)

/**
 * 声が鳴らない問題を飛ばすボタン。鳴らせなかったら、飛ばすかを確認する
 * ウィンドウを自分から開く。閉じた後は、ボタンで開き直せる。
 */
export const PassButton = ({
  round,
  onListen,
}: {
  round: Round
  /** もう一度鳴らす。 */
  onListen: () => void
}) => {
  const failed = useStore(voiceStore).status === 'failed'
  const [asking, setAsking] = useState(false)
  useEffect(() => {
    // 中断の確認を開いている間は、上に重ねない
    const covered = document.querySelector('dialog[open]')
    setAsking((asking) => failed && (asking || !covered))
  }, [failed])
  const label = nextLabelOf(round)
  return (
    <>
      <Button variant="plain" size="md" onClick={() => setAsking(true)}>
        {label}
      </Button>
      <ConfirmWindow
        open={asking}
        title="再生エラー"
        action={label}
        onConfirm={passSilent}
        cancel="もう一度聴く"
        onCancel={onListen}
        onClose={() => setAsking(false)}
      >
        <p>
          音声を再生できませんでした。
          <br />
          この問題を採点対象にせず
          <wbr />
          {label === '結果を見る' ? '結果' : '次の問題'}へ進みますか？
        </p>
      </ConfirmWindow>
    </>
  )
}
