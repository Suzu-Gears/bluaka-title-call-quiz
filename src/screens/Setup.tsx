import { needsStudy, type StudyTarget } from '@/core/records'
import { challengeOf } from '@/core/round'
import { go } from '@/state/nav'
import {
  isUnfinished,
  planFor,
  removedStore,
  roundStore,
  startQuiz,
  type Plan,
} from '@/state/quiz'
import { totalsStore } from '@/state/records'
import { changeSettings, settingsStore, type Settings } from '@/state/settings'
import { useStore } from '@/store'
import { ActionBar } from '@/ui/ActionBar'
import { Button } from '@/ui/Button'
import { CheckGroup } from '@/ui/CheckGroup'
import { ComingSoon } from '@/ui/ComingSoon'
import { ModeName } from '@/ui/ModeName'
import { ProgressBar } from '@/ui/ProgressBar'
import { SectionHead } from '@/ui/SectionHead'
import { Segment } from '@/ui/Segment'
import { Stepper } from '@/ui/Stepper'

import { KIND_OPTIONS } from './labels'
import { RecordNotice } from './RecordNotice'
import { ResumeButton } from './ResumeButton'
import { useRoll } from './roll'
import css from './Setup.module.css'

const MODE_OPTIONS = [
  { value: 'choice', label: <ModeName name="Normal" />, note: '4択' },
  { value: 'input', label: <ModeName name="Hard" />, note: '候補あり' },
  { value: 'blind', label: <ModeName name="Extreme" />, note: '候補なし' },
] as const

const DRAW_MODE_OPTIONS = [
  { value: 'random', label: 'ランダム' },
  { value: 'study', label: '学習' },
] as const

const STUDY_OPTIONS = [
  { value: 'uncleared', label: '未正解' },
  { value: 'weak', label: '苦手' },
] as const

/** 始められない理由。 */
const problemOf = (
  { pool, targets }: Plan,
  { drawMode, studyTargets }: Settings,
): string => {
  if (pool.length === 0) {
    return '出題する生徒を選んでください'
  }
  if (drawMode === 'study' && targets.length === 0) {
    return studyTargets.length === 0
      ? '未正解か苦手を選んでください'
      : studyTargets.length === 2
        ? '未正解の生徒も苦手な生徒もいません'
        : studyTargets[0] === 'weak'
          ? '苦手な生徒はいません'
          : '全員に正解しています'
  }
  return '4択には4人以上の生徒が必要です'
}

/** クイズのタブ。どんなクイズにするかを選んで始める。 */
export const Setup = () => {
  const { voiced } = useRoll()
  const round = useStore(roundStore)
  const removed = useStore(removedStore)
  const totals = useStore(totalsStore)
  const settings = useStore(settingsStore)
  const { mode, drawMode, studyTargets, kinds } = settings
  const plan = planFor(voiced, totals, settings)
  const countOf = (target: StudyTarget) =>
    plan.pool.filter(({ id }) => needsStudy(totals.get(id), target)).length
  const ready = plan.max > 0
  const unfinished = isUnfinished(round)
  // 試し遊びの結果は、作る画面のためのもの
  const finished = round && !unfinished && !challengeOf(round)?.trial
  return (
    <>
      <div className={css.form}>
        <RecordNotice />
        {unfinished && removed > 0 && (
          <p>データがない生徒の{removed}問を途中のクイズから外しました</p>
        )}
        <SectionHead>難易度</SectionHead>
        <div className={css.levels}>
          <Segment
            label="難易度"
            options={MODE_OPTIONS}
            value={mode}
            onChange={(mode) => changeSettings({ mode })}
          />
          <ComingSoon />
        </div>

        <SectionHead>出題する生徒</SectionHead>
        <div className={css.checks}>
          <CheckGroup
            label="出題する生徒"
            options={KIND_OPTIONS}
            value={kinds}
            onChange={(kinds) => changeSettings({ kinds })}
          />
        </div>

        <SectionHead>出題モード</SectionHead>
        <Segment
          label="出題モード"
          options={DRAW_MODE_OPTIONS}
          value={drawMode}
          onChange={(drawMode) => changeSettings({ drawMode })}
        />
        {drawMode === 'study' && (
          <>
            <div className={css.checks}>
              <CheckGroup
                label="学習する生徒"
                options={STUDY_OPTIONS.map(({ value, label }) => ({
                  value,
                  label: `${label} ${countOf(value)}人`,
                }))}
                value={studyTargets}
                onChange={(studyTargets) => changeSettings({ studyTargets })}
              />
            </div>
            <ProgressBar
              label="正解した生徒"
              value={plan.pool.length - countOf('uncleared')}
              max={plan.pool.length}
              count
            />
          </>
        )}

        <SectionHead>問題数</SectionHead>
        {ready ? (
          <Stepper
            label="問題数"
            value={plan.count}
            min={1}
            max={plan.max}
            onChange={(count) => changeSettings({ count })}
          />
        ) : (
          <p role="status" className={css.problem}>
            {problemOf(plan, settings)}
          </p>
        )}
      </div>
      <ActionBar>
        {/* 出題中に戻ると、ここに出る。気付かずに始めると、途中の回が消える */}
        {unfinished && <ResumeButton variant="secondary" size="lg" />}
        {finished && (
          <ResumeButton variant="plain" size="lg">
            前回の結果
          </ResumeButton>
        )}
        <Button
          variant="primary"
          size="lg"
          disabled={!ready}
          onClick={() => startQuiz() && go('quiz')}
        >
          クイズ開始
        </Button>
      </ActionBar>
    </>
  )
}
