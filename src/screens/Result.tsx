import {
  missedStudents,
  percentOf,
  resultOf,
  scoreOf,
  type Round,
} from '@/core/round'
import { assetUrl, studentImageUrl } from '@/platform/assets'
import { playVoice, voiceStore } from '@/platform/voice'
import { back, placeStore, replace } from '@/state/nav'
import {
  isPerfect,
  planFor,
  playPerfectVoice,
  retryMissed,
  startQuiz,
} from '@/state/quiz'
import { totalsStore } from '@/state/records'
import { settingsStore } from '@/state/settings'
import { useStore } from '@/store'
import { ActionBar } from '@/ui/ActionBar'
import { Button } from '@/ui/Button'
import { GoalRow } from '@/ui/GoalRow'
import { ResultCard } from '@/ui/ResultCard'
import { ResultGrid } from '@/ui/ResultGrid'
import { SectionHead } from '@/ui/SectionHead'
import { useToast } from '@/ui/Toast'

import { Page } from './Page'
import { RecordNotice } from './RecordNotice'
import css from './Result.module.css'
import { useRoll } from './roll'

const openSetup = () => {
  if (placeStore.get().from === 'setup') {
    back()
  } else {
    replace('setup')
  }
}

export const Result = ({ round }: { round: Round }) => {
  const { byId, voiced } = useRoll()
  const totals = useStore(totalsStore)
  const settings = useStore(settingsStore)
  const showToast = useToast()
  const { correct, total } = scoreOf(round)
  const silent = round.questions.length - total
  const perfect = isPerfect(round)
  const missed = missedStudents(round).length
  // 「まだ」や「苦手」の生徒が尽きたら、黙ってほかの出し方に変えずに選び直す
  const canRestart = planFor(voiced, totals, settings).count > 0

  const listen = async (file: string) => {
    await playVoice(file)
    const voice = voiceStore.get()
    if (voice.file === file && voice.status === 'failed') {
      showToast('音声を再生できません', { failed: true })
    }
  }

  const cards = round.questions.flatMap((question, i) => {
    const result = resultOf(question, round.replies[i])
    if (question.kind === 'match' || result === 'silent') {
      return []
    }
    const student = byId.get(question.voice.student)
    const clip = student?.clips.find(({ ref }) => ref === question.voice.clip)
    return student && clip
      ? [
          <ResultCard
            key={i}
            name={student.name}
            image={studentImageUrl(clip.image)}
            result={result}
            onClick={() => void listen(clip.file)}
          />,
        ]
      : []
  })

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
        {perfect && (
          <button
            type="button"
            className={css.perfect}
            onClick={playPerfectVoice}
          >
            <img
              src={assetUrl('kokona-stamp.png')}
              alt="ココナのはなまるスタンプ"
              className={css.stamp}
            />
            100点満点、花丸です！
          </button>
        )}
        <section className={css.goals}>
          <SectionHead>任務</SectionHead>
          <ul>
            <GoalRow goal="最後まで回答する" done />
            <GoalRow
              goal="半分以上正解する"
              done={total > 0 && correct * 2 >= total}
            />
            <GoalRow goal="全問正解する" done={perfect} />
          </ul>
        </section>
        {silent > 0 && (
          <p className={css.note}>
            音声が鳴らなかった{silent}問は数えていません
          </p>
        )}
        {cards.length > 0 && <ResultGrid>{cards}</ResultGrid>}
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
            出題の準備へ
          </Button>
        )}
      </ActionBar>
    </Page>
  )
}
