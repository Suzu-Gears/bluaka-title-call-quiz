import { useState, type ReactNode } from 'react'

import { sample } from '@/core/random'
import {
  missedStudents,
  percentOf,
  resultOf,
  scoreOf,
  type Round,
} from '@/core/round'
import { studentImageUrl } from '@/platform/assets'
import { voiceStore } from '@/platform/voice'
import { back, placeStore, replace } from '@/state/nav'
import {
  isPerfect,
  PERFECT_VOICE,
  planFor,
  retryMissed,
  startQuiz,
} from '@/state/quiz'
import { totalsStore } from '@/state/records'
import { settingsStore } from '@/state/settings'
import { useStore } from '@/store'
import { ActionBar } from '@/ui/ActionBar'
import { Button } from '@/ui/Button'
import { cx } from '@/ui/cx'
import { GoalRow } from '@/ui/GoalRow'
import { MissedList } from '@/ui/MissedList'
import { ResultCard } from '@/ui/ResultCard'
import { ResultGrid } from '@/ui/ResultGrid'
import { SectionHead } from '@/ui/SectionHead'

import { pickedOf } from './ChoiceAnswer'
import { Page } from './Page'
import stampUrl from './perfect-stamp.webp'
import { RecordNotice } from './RecordNotice'
import css from './Result.module.css'
import { useRoll } from './roll'
import { useListen } from './useListen'

const openSetup = () => {
  if (placeStore.get().from === 'setup') {
    back()
  } else {
    replace('setup')
  }
}

const Panel = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className={css.panel}>
    <SectionHead>{title}</SectionHead>
    {children}
  </section>
)

/** 満点のはなまる。全問を終えた直後だけ、ココナの声に合わせて押す。 */
const PerfectStamp = ({ onClick }: { onClick: () => void }) => {
  const [fresh] = useState(() => {
    const { file, status } = voiceStore.get()
    return file === PERFECT_VOICE && status === 'playing'
  })
  return (
    <button
      type="button"
      className={cx(css.perfect, fresh && css.fresh)}
      onClick={onClick}
    >
      <img
        src={stampUrl}
        alt="ココナのはなまるスタンプ"
        className={css.stamp}
      />
      <span>100点満点、花丸です！</span>
    </button>
  )
}

export const Result = ({ round }: { round: Round }) => {
  const { byId, voiced } = useRoll()
  const totals = useStore(totalsStore)
  const settings = useStore(settingsStore)
  const listen = useListen()
  const { correct, total } = scoreOf(round)
  const silent = round.questions.length - total
  const perfect = isPerfect(round)
  const missed = missedStudents(round).length
  // 「まだ」や「苦手」の生徒が尽きたら、黙ってほかの出し方に変えずに選び直す
  const canRestart = planFor(voiced, totals, settings).count > 0

  const answered = round.questions.flatMap((question, key) => {
    const reply = round.replies[key]
    const result = resultOf(question, reply)
    if (question.kind === 'match' || result === 'silent') {
      return []
    }
    const student = byId.get(question.voice.student)
    const clip = student?.clips.find(({ ref }) => ref === question.voice.clip)
    const picked = byId.get(pickedOf(reply) ?? 0)
    return student && clip ? { key, result, student, clip, picked } : []
  })
  const wrong = answered.filter(({ result }) => result === 'wrong')
  const right = answered.filter(({ result }) => result === 'correct')

  const correctCard = ({ key, student, clip }: (typeof answered)[number]) => (
    <ResultCard
      key={key}
      name={student.name}
      image={studentImageUrl(clip.image)}
      result="correct"
      onClick={() => void listen(clip.file)}
    />
  )

  const mineCard = ({ picked }: (typeof answered)[number]) => {
    if (!picked) {
      return <ResultCard name="スキップ" result="wrong" />
    }
    const { id, name, clips } = picked
    const hear = () => {
      const clip = sample(clips, Math.random)
      if (clip) {
        void listen(clip.file)
      }
    }
    return (
      <ResultCard
        name={name}
        image={studentImageUrl(id)}
        result="wrong"
        onClick={clips.length > 0 ? hear : undefined}
      />
    )
  }

  return (
    <Page title="リザルト">
      <div className={css.result}>
        <div className={css.score}>
          <p className={css.clear}>QUIZ CLEAR</p>
          <p className={css.points}>
            <b>{correct}</b> / {total}
            {total > 0 && (
              <span className={css.rate}>{percentOf({ correct, total })}%</span>
            )}
          </p>
        </div>
        <RecordNotice />
        <Panel title="任務">
          <div className={css.mission}>
            <ul className={css.goals}>
              <GoalRow goal="最後まで回答する" done />
              <GoalRow
                goal="半分以上正解する"
                done={total > 0 && correct * 2 >= total}
              />
              <GoalRow goal="全問正解する" done={perfect} />
            </ul>
            {perfect && (
              <PerfectStamp onClick={() => void listen(PERFECT_VOICE)} />
            )}
          </div>
        </Panel>
        {silent > 0 && (
          <p className={css.note}>
            音声が鳴らなかった{silent}問は数えていません
          </p>
        )}
        {wrong.length > 0 && (
          <Panel title="間違えた問題">
            <MissedList
              items={wrong.map((answer) => ({
                key: answer.key,
                correct: correctCard(answer),
                mine: mineCard(answer),
              }))}
            />
          </Panel>
        )}
        {right.length > 0 && (
          <Panel title="正解した問題">
            <ResultGrid>{right.map(correctCard)}</ResultGrid>
          </Panel>
        )}
      </div>
      <ActionBar>
        {missed > 0 && (
          <Button variant="secondary" onClick={() => retryMissed(round)}>
            {missed}人を復習
          </Button>
        )}
        {canRestart ? (
          <Button variant="primary" onClick={startQuiz}>
            もう一度
          </Button>
        ) : (
          <Button variant="primary" onClick={openSetup}>
            出題を選び直す
          </Button>
        )}
      </ActionBar>
    </Page>
  )
}
