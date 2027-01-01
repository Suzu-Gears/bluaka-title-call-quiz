import { useState, type ReactNode } from 'react'

import { challengeUrl, decodeChallenge } from '@/core/challenge'
import { draftOf } from '@/core/draft'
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
import { voiceStore } from '@/platform/voice'
import type { Roll } from '@/state/catalog'
import { placeStore } from '@/state/nav'
import {
  isJustMoved,
  isPerfect,
  leaveResult,
  PERFECT_VOICE,
  retryChallenge,
  retryMissed,
} from '@/state/quiz'
import { useStore } from '@/store'
import { ActionBar } from '@/ui/ActionBar'
import { Button } from '@/ui/Button'
import { cx } from '@/ui/cx'
import { GoalRow } from '@/ui/GoalRow'
import { MissedList } from '@/ui/MissedList'
import { ResultCard } from '@/ui/ResultCard'
import { ResultGrid } from '@/ui/ResultGrid'
import { SectionHead } from '@/ui/SectionHead'

import { summaryOf, titleOf } from './labels'
import { Page } from './Page'
import { RecordNotice } from './RecordNotice'
import css from './Result.module.css'
import { useRoll } from './roll'
import { HASHTAG, ShareWindow } from './ShareWindow'
import { useEditCopy } from './useEditCopy'
import { useHear, useListen } from './useListen'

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

/** 鳴った問題の答え。組み合わせの問題では、声ごとに分ける。 */
const answersOf = (round: Round, byId: Roll['byId']) =>
  round.questions.flatMap((question, key) => {
    const reply = round.replies[key]
    const result = resultOf(question, reply)
    if (result === 'silent') {
      return []
    }
    const picks = reply.kind === 'pick' ? reply.students : []
    const typed = reply.kind === 'pick' ? reply.typed : undefined
    return voicesOf(question).flatMap((voice, i) => {
      const student = byId.get(voice.student)
      const clip = student?.clips.find(({ ref }) => ref === voice.clip)
      const picked = byId.get(picks[i] ?? 0)
      return student && clip
        ? { key: `${key}-${i}`, result, student, clip, picked, typed }
        : []
    })
  })
type Answer = ReturnType<typeof answersOf>[number]

export const Result = ({ round }: { round: Round }) => {
  const { byId } = useRoll()
  const { from } = useStore(placeStore)
  const listen = useListen()
  const hear = useHear()
  const { correct, total } = scoreOf(round)
  const silent = round.questions.length - total
  const perfect = isPerfect(round)
  const missed = missedStudents(round).length
  const challenge = challengeOf(round)

  const answered = answersOf(round, byId)
  // 組み合わせの問題で間違えたときは、取り違えた生徒だけを並べる
  const wrong = answered.filter(({ student, picked }) => student !== picked)
  const right = answered.filter(({ result }) => result === 'correct')

  const correctCard = ({ key, student, clip }: Answer) => (
    <ResultCard
      key={key}
      name={student.name}
      image={studentImageUrl(clip.image)}
      result="correct"
      onClick={() => void listen(clip.file)}
    />
  )

  const mineCard = ({ picked, typed = 'スキップ' }: Answer) => {
    if (!picked) {
      return <ResultCard name={typed} result="wrong" />
    }
    const { id, name, clips } = picked
    return (
      <ResultCard
        name={name}
        image={studentImageUrl(id)}
        result="wrong"
        onClick={clips.length > 0 ? () => hear(clips) : undefined}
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
          <p className={css.note}>再生できなかった{silent}問は採点対象外です</p>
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
              <Button variant="primary" onClick={() => leaveResult('maker')}>
                編集に戻る
              </Button>
            ) : (
              <Button
                variant="primary"
                onClick={() => leaveResult('challenges')}
              >
                一覧に戻る
              </Button>
            )}
          </>
        ) : (
          <>
            <Button variant="secondary" onClick={() => leaveResult('students')}>
              リストに戻る
            </Button>
            <Button variant="primary" onClick={() => leaveResult('setup')}>
              クイズ選択に戻る
            </Button>
          </>
        )}
      </ActionBar>
    </Page>
  )
}

/** 結果を渡すボタンと、遊んだ問題を挑戦状にするボタン。 */
const ShareButtons = ({ round }: { round: Round }) => {
  const { byId } = useRoll()
  const editCopy = useEditCopy()
  const [sharing, setSharing] = useState(false)
  const { questions, source } = round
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
      const cells = answersOf(round, byId).map(
        ({ student, clip, picked, typed }) => ({
          name: student.name,
          image: studentImageUrl(clip.image),
          mine:
            student === picked
              ? undefined
              : picked
                ? { name: picked.name, image: studentImageUrl(picked.id) }
                : { name: typed ?? 'スキップ' },
        }),
      )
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

  return (
    <>
      <div className={css.buttons}>
        <Button variant="plain" onClick={() => setSharing(true)}>
          結果を共有
        </Button>
        {!challenge && (
          <Button
            variant="plain"
            onClick={() => {
              if (!isJustMoved()) {
                editCopy(draftOf(questions, byId), questions.length)
              }
            }}
          >
            挑戦状にする
          </Button>
        )}
      </div>
      {sharing && (
        <ShareWindow
          title="結果を共有"
          text={text}
          copy={{ label: '文をコピー', text }}
          draw={draw}
          onClose={() => setSharing(false)}
        />
      )}
    </>
  )
}
