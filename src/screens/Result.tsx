import { useState, type ReactNode } from 'react'

import {
  CHALLENGE_LIMITS,
  challengeUrl,
  decodeChallenge,
} from '@/core/challenge'
import { draftOf } from '@/core/draft'
import { sample } from '@/core/random'
import {
  challengeOf,
  missedStudents,
  percentOf,
  resultOf,
  scoreOf,
  voicesOf,
  type Round,
} from '@/core/round'
import { studentImageUrl } from '@/platform/assets'
import stampUrl from '@/platform/perfect-stamp.webp'
import { pageUrl } from '@/platform/share'
import { drawInvitation, drawResult } from '@/platform/shareImage'
import { newId } from '@/platform/storage'
import { voiceStore } from '@/platform/voice'
import { saveMade } from '@/state/challenges'
import { go, leaveTo, placeStore } from '@/state/nav'
import {
  isPerfect,
  PERFECT_VOICE,
  planFor,
  retryChallenge,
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
import { useToast } from '@/ui/Toast'

import { summaryOf, titleOf } from './labels'
import { Page } from './Page'
import { RecordNotice } from './RecordNotice'
import css from './Result.module.css'
import { useRoll } from './roll'
import { HASHTAG, ShareWindow } from './ShareWindow'
import { useListen } from './useListen'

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
  const { from } = useStore(placeStore)
  const listen = useListen()
  const { correct, total } = scoreOf(round)
  const silent = round.questions.length - total
  const perfect = isPerfect(round)
  const missed = missedStudents(round).length
  const challenge = challengeOf(round)
  // 「まだ」や「苦手」の生徒が尽きたら、黙ってほかの出し方に変えずに選び直す
  const canContinue = planFor(voiced, totals, settings).count > 0

  const answered = round.questions.flatMap((question, key) => {
    const reply = round.replies[key]
    const result = resultOf(question, reply)
    if (result === 'silent') {
      return []
    }
    const picks = reply.kind === 'pick' ? reply.students : []
    return voicesOf(question).flatMap((voice, i) => {
      const student = byId.get(voice.student)
      const clip = student?.clips.find(({ ref }) => ref === voice.clip)
      const picked = byId.get(picks[i] ?? 0)
      return student && clip
        ? { key: `${key}-${i}`, result, student, clip, picked }
        : []
    })
  })
  // 組み合わせの問題で間違えたときは、取り違えた生徒だけを並べる
  const wrong = answered.filter(({ student, picked }) => student !== picked)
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
    <Page title="リザルト" noBack>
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
        {challenge && <p className={css.title}>{titleOf(challenge)}</p>}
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
        {!challenge?.trial && <ShareButtons round={round} />}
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
            <div className={css.buttons}>
              <Button variant="plain" onClick={() => retryMissed(round)}>
                {missed}人を復習
              </Button>
            </div>
          </Panel>
        )}
        {right.length > 0 && (
          <Panel title="正解した問題">
            <ResultGrid>{right.map(correctCard)}</ResultGrid>
          </Panel>
        )}
      </div>
      <ActionBar>
        {challenge ? (
          <>
            <Button
              variant="secondary"
              onClick={() => void retryChallenge(challenge)}
            >
              もう一度
            </Button>
            {challenge.trial && from === 'maker' ? (
              <Button variant="primary" onClick={() => leaveTo('maker')}>
                編集へ戻る
              </Button>
            ) : (
              <Button variant="primary" onClick={() => leaveTo('challenges')}>
                一覧へ戻る
              </Button>
            )}
          </>
        ) : (
          <>
            <Button
              variant={canContinue ? 'secondary' : 'primary'}
              onClick={() => leaveTo('setup')}
            >
              出題を選び直す
            </Button>
            {canContinue && (
              <Button variant="primary" onClick={startQuiz}>
                次のクイズへ
              </Button>
            )}
          </>
        )}
      </ActionBar>
    </Page>
  )
}

/** 結果を渡すボタンと、遊んだ問題を挑戦状にするボタン。 */
const ShareButtons = ({ round }: { round: Round }) => {
  const { byId } = useRoll()
  const showToast = useToast()
  const [sharing, setSharing] = useState(false)
  const { questions, replies, source } = round
  const { correct, total } = scoreOf(round)
  if (total === 0) {
    return null
  }

  // 復習は、挑戦状の一部しか出していないので、ふつうの結果として渡す
  const challenge = source.kind === 'challenge' ? source : undefined
  const perfect = isPerfect(round)
  const score = {
    correct,
    total,
    percent: percentOf({ correct, total }),
    perfect,
  }

  const draw = async () => {
    if (!challenge) {
      const cells = questions.flatMap((question, i) => {
        const result = resultOf(question, replies[i])
        const picks = replies[i].kind === 'pick' ? replies[i].students : []
        return result === 'silent'
          ? []
          : voicesOf(question).map(({ student }, i) => ({
              name: byId.get(student)?.name ?? '',
              image: studentImageUrl(student),
              correct: picks[i] === student,
            }))
      })
      return drawResult(score, cells)
    }
    const decoded = await decodeChallenge(challenge.code)
    return typeof decoded === 'string'
      ? null
      : drawInvitation(
          {
            ...decoded.challenge,
            title: titleOf(challenge),
            summary: summaryOf(decoded.challenge.q),
          },
          score,
        )
  }

  const quizName = challenge?.title
    ? `「${challenge.title}」`
    : 'タイトルコールクイズ'
  const text = [
    `${quizName}で ${correct}/${total}問 正解！`,
    perfect && '💮100点満点、花丸です！',
    'あなたは全員わかりますか？',
    HASHTAG,
    challenge ? challengeUrl(pageUrl(), challenge.code) : pageUrl(),
  ]
    .filter(Boolean)
    .join('\n')

  const makeChallenge = () => {
    const id = newId()
    saveMade({ id, ...draftOf(questions, byId) })
    go('maker', id)
    if (questions.length > CHALLENGE_LIMITS.questions) {
      showToast(`先頭の${CHALLENGE_LIMITS.questions}問を入れました`)
    }
  }

  return (
    <div className={css.buttons}>
      <Button variant="plain" onClick={() => setSharing(true)}>
        結果を共有
      </Button>
      {!challenge && (
        <Button variant="plain" onClick={makeChallenge}>
          挑戦状にする
        </Button>
      )}
      {sharing && (
        <ShareWindow
          title="結果を共有"
          text={text}
          copy={{ label: '文をコピー', text }}
          draw={draw}
          onClose={() => setSharing(false)}
        />
      )}
    </div>
  )
}
