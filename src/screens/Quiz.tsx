import { useEffect, useState } from 'react'

import { phaseOf, resultOf, type Reply, type Round } from '@/core/round'
import { playVoice, stopVoice, voiceStore } from '@/platform/voice'
import { back, replace } from '@/state/nav'
import { next, passSilent, reply, roundStore } from '@/state/quiz'
import { useStore } from '@/store'
import { ActionBar } from '@/ui/ActionBar'
import { Button } from '@/ui/Button'
import { Ticks, type TickState } from '@/ui/Ticks'
import { VoicePlayer } from '@/ui/VoicePlayer'
import { Window } from '@/ui/Window'

import { ChoiceAnswer } from './ChoiceAnswer'
import { NameAnswer } from './NameAnswer'
import { Page } from './Page'
import css from './Quiz.module.css'
import { Result } from './Result'
import { creditOf, speakerOf, useRoll } from './roll'
import { useHeadingFocus } from './useHeadingFocus'
import { useListen } from './useListen'

export const Quiz = () => {
  const round = useStore(roundStore)
  useHeadingFocus(round?.at)
  useEffect(() => {
    // 回が無いのに開いた。ブラウザの「進む」や、別のタブで消したときなど
    if (!round) {
      replace('setup')
    }
  }, [round])
  if (!round) {
    return null
  }
  return phaseOf(round) === 'finished' ? (
    <Result round={round} />
  ) : (
    <Question round={round} />
  )
}

const ticksOf = ({ questions, replies, at }: Round): TickState[] =>
  questions.map((question, i) =>
    i < replies.length
      ? resultOf(question, replies[i])
      : i === at
        ? 'current'
        : 'pending',
  )

const Question = ({ round }: { round: Round }) => {
  const { questions, replies, at } = round
  const roll = useRoll()
  const voice = useStore(voiceStore)
  const listen = useListen()
  const [leaving, setLeaving] = useState(false)
  const question = questions[at]
  // 組み合わせの問題は、挑戦状の画面と一緒に作る
  if (question.kind === 'match') {
    return null
  }

  const answer: Reply | undefined = replies[at]
  const student = roll.byId.get(question.voice.student)
  const clip = student?.clips.find(({ ref }) => ref === question.voice.clip)
  if (!student || !clip) {
    return null
  }

  // 一度も聴けていない。読み直している間も、聴けるまでは答えさせない
  const unheard = !answer && voice.heard === false
  /** 答え合わせの後に、聴き比べている別の声。 */
  const other =
    answer && voice.file && voice.file !== clip.file
      ? speakerOf(roll, voice.file)
      : undefined
  const message = other
    ? `${other.student.name} ${creditOf(other.student, other.clip)}`
    : answer
      ? `${resultOf(question, answer) === 'correct' ? '正解！' : '不正解…'} ${creditOf(student, clip)}`
      : unheard
        ? '音声を再生できません'
        : 'このタイトルコールは誰？'

  /** 一度も聴けていないうちは、鳴らないことを板の文で伝えるので、知らせは出さない。 */
  const play = answer || voice.heard ? listen : playVoice
  const toggle = () => {
    if (voice.status === 'playing') {
      stopVoice()
    } else {
      void play(voice.file ?? clip.file)
    }
  }

  const answerProps = {
    student,
    clip,
    answer,
    locked: unheard,
    onReply: reply,
  }
  return (
    <Page
      title="クイズ"
      onBack={() => setLeaving(true)}
      side={
        <span>
          <b>{at + 1}</b> / {questions.length}
        </span>
      }
    >
      <div className={css.ticks}>
        <Ticks states={ticksOf(round)} />
      </div>
      <div className={css.voice}>
        <VoicePlayer
          status={voice.status}
          // 形が答えの手がかりになるので、答えるまで見せない
          levels={answer && voice.levels}
          progress={voice.progress}
          onClick={toggle}
        >
          {message}
        </VoicePlayer>
      </div>
      {/* key は、前の問題の入力や画像を残さないため */}
      {question.kind === 'choice' ? (
        <ChoiceAnswer key={at} {...answerProps} options={question.options} />
      ) : (
        <NameAnswer
          key={at}
          {...answerProps}
          hints={question.hints}
          kinds={'kinds' in round.source ? round.source.kinds : undefined}
        />
      )}
      <ActionBar>
        <Button variant="secondary" onClick={() => void play(clip.file)}>
          もう一度聴く
        </Button>
        {answer ? (
          <Button
            // 「スキップ」と要素を使い回すと、フォーカスが移らない
            key="next"
            variant="primary"
            // 名前を打って Enter で答えたら、もう一度の Enter で次へ進める
            autoFocus={question.kind === 'input'}
            onClick={next}
          >
            {at + 1 < questions.length ? '次の問題へ' : '結果を見る'}
          </Button>
        ) : unheard ? (
          <Button
            // 次の問題では作り直す。使い回すと、フォーカスが「スキップ」に残る
            key={at}
            variant="plain"
            size="md"
            onClick={passSilent}
          >
            数えずに次へ
          </Button>
        ) : (
          <Button
            key={at}
            variant="plain"
            size="md"
            onClick={() => reply({ kind: 'skip' })}
          >
            スキップ
          </Button>
        )}
      </ActionBar>
      <Window
        open={leaving}
        title="クイズの中断"
        onClose={() => setLeaving(false)}
        actions={
          <>
            <Button variant="plain" size="md" onClick={() => setLeaving(false)}>
              キャンセル
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                // 先に閉じる。二度押しで、2 つ前の画面まで戻らないように
                setLeaving(false)
                back()
              }}
            >
              中断する
            </Button>
          </>
        }
      >
        <p>
          クイズを中断しますか？
          <br />
          あとで続きから再開できます。
        </p>
      </Window>
    </Page>
  )
}
