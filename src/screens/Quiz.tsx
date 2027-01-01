import { useEffect } from 'react'

import type { Student } from '@/core/catalog'
import {
  percentOf,
  phaseOf,
  resultOf,
  type Question,
  type Reply,
  type Round,
} from '@/core/round'
import { playVoice, stopVoice, voiceStore } from '@/platform/voice'
import { replace } from '@/state/nav'
import { reply, roundStore } from '@/state/quiz'
import { totalsStore } from '@/state/records'
import { settingsStore } from '@/state/settings'
import { useStore } from '@/store'
import { ActionBar } from '@/ui/ActionBar'
import { Button } from '@/ui/Button'
import { cx } from '@/ui/cx'
import { VoicePlayer } from '@/ui/VoicePlayer'

import { ChoiceAnswer } from './ChoiceAnswer'
import { MatchQuestion } from './MatchQuestion'
import { NameAnswer } from './NameAnswer'
import { NextButton, PassButton, QuestionPage } from './QuestionPage'
import css from './QuestionPage.module.css'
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
  if (phaseOf(round) === 'finished') {
    return <Result round={round} />
  }
  const question = round.questions[round.at]
  return (
    <QuestionPage round={round}>
      {/* key は、前の問題の入力や画像を残さないため */}
      {question.kind === 'match' ? (
        <MatchQuestion key={round.at} round={round} question={question} />
      ) : (
        <SingleQuestion key={round.at} round={round} question={question} />
      )}
    </QuestionPage>
  )
}

type SingleProps = {
  round: Round
  question: Exclude<Question, { kind: 'match' }>
}

/** 正解の生徒の、これまでの正答率。 */
const Rate = ({ student: { id, name } }: { student: Student }) => {
  const { correct = 0, wrong = 0 } = useStore(totalsStore).get(id) ?? {}
  const total = correct + wrong
  return (
    total > 0 && (
      <>
        {name}の正答率 {percentOf({ correct, total })}%（{correct} / {total}）
      </>
    )
  )
}

/** 1 人の声を当てる問題。4択か、名前の入力で答える。 */
const SingleQuestion = ({ round, question }: SingleProps) => {
  const roll = useRoll()
  const voice = useStore(voiceStore)
  const listen = useListen()
  const { showRate } = useStore(settingsStore)

  const answer: Reply | undefined = round.replies[round.at]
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
    <div className={cx(showRate && css.withRate)}>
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
      {question.kind === 'choice' ? (
        <ChoiceAnswer {...answerProps} options={question.options} />
      ) : (
        <NameAnswer
          {...answerProps}
          hints={question.hints}
          kinds={'kinds' in round.source ? round.source.kinds : undefined}
        />
      )}
      {/* 答える前から場所を空けて、カードを動かさない */}
      {showRate && (
        <p className={css.rate}>{answer && <Rate student={student} />}</p>
      )}
      <ActionBar>
        <Button variant="secondary" onClick={() => void play(clip.file)}>
          もう一度聴く
        </Button>
        {/* key を分ける。要素を使い回すと、フォーカスが移らない */}
        {answer ? (
          <NextButton
            key="next"
            round={round}
            // 名前を打って Enter で答えたら、もう一度の Enter で次へ進める
            autoFocus={question.kind === 'input'}
          />
        ) : unheard ? (
          <PassButton
            key="pass"
            round={round}
            onListen={() => void play(clip.file)}
          />
        ) : (
          <Button
            key="skip"
            variant="plain"
            size="md"
            onClick={() => reply({ kind: 'skip' })}
          >
            スキップ
          </Button>
        )}
      </ActionBar>
    </div>
  )
}
