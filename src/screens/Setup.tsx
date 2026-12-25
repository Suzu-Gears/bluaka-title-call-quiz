import { masteryOf } from '@/core/records'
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
import { changeSettings, settingsStore } from '@/state/settings'
import { useStore } from '@/store'
import { ActionBar } from '@/ui/ActionBar'
import { Button } from '@/ui/Button'
import { ModeName } from '@/ui/ModeName'
import { ProgressBar } from '@/ui/ProgressBar'
import { SectionHead } from '@/ui/SectionHead'
import { Segment } from '@/ui/Segment'
import { Stepper } from '@/ui/Stepper'
import { ToggleGroup } from '@/ui/ToggleGroup'

import { KIND_OPTIONS } from './labels'
import { RecordNotice } from './RecordNotice'
import { ResumeButton } from './ResumeButton'
import { useRoll } from './roll'
import css from './Setup.module.css'

const MODE_OPTIONS = [
  { value: 'choice', label: <ModeName name="Normal" />, note: '4択' },
  { value: 'input', label: <ModeName name="Hard" />, note: '名前入力' },
  { value: 'blind', label: <ModeName name="Lunatic" />, note: '候補なし' },
] as const

const TARGET_OPTIONS = [
  { value: 'all', label: 'ランダム' },
  { value: 'uncleared', label: 'まだの生徒' },
  { value: 'weak', label: '苦手な生徒' },
] as const

/** 始められない理由。 */
const problemOf = ({ mode, target, pool, targets }: Plan): string => {
  if (pool.length === 0) {
    return '出題する生徒を選んでください'
  }
  if (targets.length === 0) {
    return target === 'weak'
      ? '苦手な生徒はいません'
      : '全員に正解しています。ランダムで遊べます'
  }
  return mode === 'choice' ? '4択には、4人以上の生徒が要ります' : ''
}

/** クイズのタブ。どんなクイズにするかを選んで始める。 */
export const Setup = () => {
  const { voiced } = useRoll()
  const round = useStore(roundStore)
  const removed = useStore(removedStore)
  const totals = useStore(totalsStore)
  const settings = useStore(settingsStore)
  const { mode, target, kinds } = settings
  const plan = planFor(voiced, totals, settings)
  const cleared = plan.pool.filter(
    ({ id }) => masteryOf(totals.get(id)) !== 'none',
  )
  const ready = plan.max > 0
  const unfinished = isUnfinished(round)
  return (
    <>
      <div className={css.form}>
        <RecordNotice />
        {unfinished && removed > 0 && (
          <p>今のデータに無い生徒の{removed}問は、途中のクイズから外しました</p>
        )}
        <SectionHead>難易度</SectionHead>
        <Segment
          label="難易度"
          options={MODE_OPTIONS}
          value={mode}
          onChange={(mode) => changeSettings({ mode })}
        />

        <SectionHead>出題する生徒</SectionHead>
        <ToggleGroup
          label="出題する生徒"
          options={KIND_OPTIONS}
          value={kinds}
          onChange={(kinds) => changeSettings({ kinds })}
        />
        <ProgressBar
          label="正解した生徒"
          value={cleared.length}
          max={plan.pool.length}
          count
        />

        <SectionHead>出題のしかた</SectionHead>
        <Segment
          label="出題のしかた"
          options={TARGET_OPTIONS}
          value={target}
          onChange={(target) => changeSettings({ target })}
        />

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
            {problemOf(plan)}
          </p>
        )}
      </div>
      <ActionBar>
        {/* 出題中に戻ると、ここに出る。気付かずに始めると、途中の回が消える */}
        {unfinished && <ResumeButton variant="secondary" size="lg" />}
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
