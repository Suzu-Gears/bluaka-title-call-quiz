import { useEffect } from 'react'

import { phaseOf, resultOf, type Reply, type Round } from '@/core/round'
import { playVoice, stopVoice, voiceStore } from '@/platform/voice'
import { replace } from '@/state/nav'
import {
  next,
  passSilent,
  replayVoice,
  reply,
  roundStore,
  voiceFileOf,
} from '@/state/quiz'
import { useStore } from '@/store'
import { ActionBar } from '@/ui/ActionBar'
import { Button } from '@/ui/Button'
import { Ticks, type TickState } from '@/ui/Ticks'
import { VoicePlayer } from '@/ui/VoicePlayer'

import { ChoiceAnswer } from './ChoiceAnswer'
import { NameAnswer } from './NameAnswer'
import { Page } from './Page'
import css from './Quiz.module.css'
import { Result } from './Result'
import { creditOf, useRoll } from './roll'

export const Quiz = () => {
  const round = useStore(roundStore)
  useEffect(() => {
    // 回が無いのに開いた。ブラウザの「進む」や、別のタブで消したときなど
    if (!round) {
      replace('home')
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
  const { byId } = useRoll()
  const voice = useStore(voiceStore)
  const question = questions[at]
  // 組み合わせの問題は、挑戦状の画面と一緒に作る
  if (question.kind === 'match') {
    return null
  }

  const answer: Reply | undefined = replies[at]
  const file = voiceFileOf(question)
  const student = byId.get(question.voice.student)
  const clip = student?.clips.find(({ ref }) => ref === question.voice.clip)
  if (!student || !clip) {
    return null
  }

  const failed = !answer && voice.file === file && voice.status === 'failed'
  const message = answer
    ? `${resultOf(question, answer) === 'correct' ? '正解！' : '不正解…'} ${creditOf(student, clip)}`
    : failed
      ? '音声を再生できません'
      : 'このタイトルコールは誰？'

  const toggle = () => {
    if (voice.status === 'playing') {
      stopVoice()
    } else if (answer && voice.file) {
      void playVoice(voice.file)
    } else {
      replayVoice()
    }
  }

  const answerProps = {
    student,
    clip,
    answer,
    locked: failed,
    onReply: reply,
  }
  return (
    <Page
      title="クイズ"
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
          status={answer || voice.file === file ? voice.status : 'idle'}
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
        <NameAnswer key={at} {...answerProps} hints={question.hints} />
      )}
      <ActionBar>
        <Button variant="secondary" onClick={replayVoice}>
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
        ) : failed ? (
          <Button variant="plain" size="md" onClick={passSilent}>
            数えずに次へ
          </Button>
        ) : (
          <Button
            variant="plain"
            size="md"
            onClick={() => reply({ kind: 'skip' })}
          >
            スキップ
          </Button>
        )}
      </ActionBar>
    </Page>
  )
}
