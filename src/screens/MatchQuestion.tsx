import { useState } from 'react'

import type { StudentId } from '@/core/catalog'
import { resultOf, type Question, type Round } from '@/core/round'
import { studentImageUrl } from '@/platform/assets'
import { playVoice, stopVoice, voiceStore } from '@/platform/voice'
import { nextVoiceOf } from '@/state/draft'
import { isJustMoved, reply } from '@/state/quiz'
import { useStore } from '@/store'
import { ActionBar } from '@/ui/ActionBar'
import { Button } from '@/ui/Button'
import { PickCard } from '@/ui/PickCard'
import { PickTray } from '@/ui/PickTray'
import { Segment } from '@/ui/Segment'
import { VoicePlayer } from '@/ui/VoicePlayer'

import css from './MatchQuestion.module.css'
import { NextButton, PassButton } from './QuestionPage'
import { creditOf, useRoll } from './roll'
import { useDraft } from './useDraft'
import { useListen } from './useListen'

/** 生徒を選んでから、次の声が鳴るまでの間（ms）。選んだことが見える長さ。 */
const NEXT_VOICE_DELAY = 400

type Props = { round: Round; question: Extract<Question, { kind: 'match' }> }

/** 組み合わせ。声を順に聴き、誰の声かを 1 人ずつ選ぶ。 */
export const MatchQuestion = ({ round, question }: Props) => {
  const { byId } = useRoll()
  const voice = useStore(voiceStore)
  const listen = useListen()
  /** 声ごとに、選んだ生徒。 */
  const [picks, setPicks] = useDraft<(StudentId | null)[]>(
    question.voices.map(() => null),
  )
  /** 答え合わせの後に、聴き直しているか。それまでは正誤を出しておく。 */
  const [comparing, setComparing] = useState(false)

  const answer = round.replies[round.at]
  const voices = question.voices.flatMap(({ student: id, clip: ref }) => {
    const student = byId.get(id)
    const clip = student?.clips.find((clip) => clip.ref === ref)
    return student && clip ? { student, clip } : []
  })
  const playing = voices.findIndex(({ clip }) => clip.file === voice.file)
  /** 何番目の声を聴いているか。 */
  const turn = playing >= 0 ? playing : nextVoiceOf(picks)
  const { student, clip } = voices[turn] ?? {}
  if (!student || !clip || voices.length < question.voices.length) {
    return null
  }

  const unheard = !answer && voice.heard === false
  const complete = !picks.includes(null)
  const answered = answer?.kind === 'pick' ? answer.students : []

  const hear = (at: number, delay = 0) => {
    if (answer) {
      setComparing(true)
      void listen(voices[at].clip.file)
    } else {
      void playVoice(voices[at].clip.file, delay)
    }
  }

  const withPick = (at: number, id: StudentId | null) =>
    picks.map((pick, i) => (i === at ? id : pick))

  const press = (id: StudentId) => {
    if (isJustMoved()) {
      return
    }
    if (answer) {
      hear(voices.findIndex(({ student }) => student.id === id))
      return
    }
    const at = picks.indexOf(id)
    if (at >= 0) {
      setPicks(withPick(at, null))
      hear(at)
      return
    }
    const picked = withPick(turn, id)
    setPicks(picked)
    // 次の、まだ選んでいない声へ進む。最後まで行ったら、飛ばした声へ戻る
    const rest = [...picked.keys()].filter((i) => picked[i] === null)
    const next = rest.find((i) => i > turn) ?? rest[0]
    if (next !== undefined) {
      hear(next, NEXT_VOICE_DELAY)
    }
  }

  const message = unheard
    ? '音声を再生できません'
    : answer && !comparing
      ? resultOf(question, answer) === 'correct'
        ? '正解！'
        : '不正解…'
      : answer
        ? `${student.name} ${creditOf(student, clip)}`
        : `${turn + 1}番目の声は誰？`

  return (
    <>
      <div className={css.voice}>
        <VoicePlayer
          status={voice.status}
          levels={answer && voice.levels}
          progress={voice.progress}
          onClick={() =>
            voice.status === 'playing' ? stopVoice() : hear(turn)
          }
        >
          {message}
        </VoicePlayer>
        <Segment
          label="声"
          options={voices.map((_, i) => ({
            value: String(i),
            label: String(i + 1),
          }))}
          value={String(turn)}
          onChange={(value) => hear(Number(value))}
        />
      </div>
      <PickTray>
        {question.cards
          .flatMap((id) => byId.get(id) ?? [])
          .map(({ id, name }) => {
            const right = voices.findIndex(({ student }) => student.id === id)
            const mine = (answer ? answered : picks).indexOf(id)
            return (
              <PickCard
                key={id}
                name={name}
                image={studentImageUrl(answer ? voices[right].clip.image : id)}
                order={(answer ? right : mine) + 1 || undefined}
                answer={
                  answer && {
                    correct: mine === right,
                    picked: mine + 1 || undefined,
                  }
                }
                disabled={unheard && mine < 0}
                onClick={() => press(id)}
              />
            )
          })}
      </PickTray>
      <ActionBar>
        <Button variant="secondary" onClick={() => hear(turn)}>
          もう一度聴く
        </Button>
        {answer ? (
          <NextButton key="next" round={round} />
        ) : unheard ? (
          <PassButton key="pass" round={round} onListen={() => hear(turn)} />
        ) : complete ? (
          <Button
            key="answer"
            variant="primary"
            onClick={() => reply({ kind: 'pick', students: picks })}
          >
            回答
          </Button>
        ) : (
          <Button
            key="skip"
            variant="plain"
            size="md"
            // 選んだ分は、生徒ごとの記録に正誤を残す
            onClick={() =>
              reply(
                picks.some((id) => id !== null)
                  ? { kind: 'pick', students: picks }
                  : { kind: 'skip' },
              )
            }
          >
            スキップ
          </Button>
        )}
      </ActionBar>
    </>
  )
}
