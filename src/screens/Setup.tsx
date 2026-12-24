import { masteryOf } from '@/core/records'
import { go } from '@/state/nav'
import {
  isUnfinished,
  planFor,
  roundStore,
  startQuiz,
  type Plan,
} from '@/state/quiz'
import { totalsStore } from '@/state/records'
import { changeSettings, settingsStore } from '@/state/settings'
import { useStore } from '@/store'
import { ActionBar } from '@/ui/ActionBar'
import { Button } from '@/ui/Button'
import { ProgressBar } from '@/ui/ProgressBar'
import { SectionHead } from '@/ui/SectionHead'
import { Segment } from '@/ui/Segment'
import { Stepper } from '@/ui/Stepper'
import { ToggleGroup } from '@/ui/ToggleGroup'

import { KIND_OPTIONS, MODE_NAMES } from './labels'
import { Page } from './Page'
import { ResumeButton } from './ResumeButton'
import { useRoll } from './roll'
import css from './Setup.module.css'

const MODE_OPTIONS = (['choice', 'input', 'blind'] as const).map((value) => ({
  value,
  label: MODE_NAMES[value],
}))

const MODE_NOTES = {
  choice: '流れた声の生徒を、4人の中から選びます',
  input: '生徒の名前を打ちます。途中で候補が出ます',
  blind: '生徒の名前を、候補なしで打ちます',
}

const TARGET_OPTIONS = [
  { value: 'all', label: 'ランダム' },
  { value: 'uncleared', label: 'まだの生徒' },
  { value: 'weak', label: '苦手な生徒' },
] as const

const targetNote = ({ target, targets }: Plan): string =>
  ({
    all: '選んだ生徒の全員から出します',
    uncleared: `まだ正解していない${targets.length}人から出します`,
    weak: `最近間違えた${targets.length}人から出します。2回続けて正解すると外れます`,
  })[target]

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

export const Setup = () => {
  const { voiced } = useRoll()
  const round = useStore(roundStore)
  const totals = useStore(totalsStore)
  const settings = useStore(settingsStore)
  const { mode, target, kinds } = settings
  const plan = planFor(voiced, totals, settings)
  const cleared = plan.pool.filter(
    ({ id }) => masteryOf(totals.get(id)) !== 'none',
  )
  const ready = plan.max > 0
  return (
    <Page title="出題の準備">
      <div className={css.form}>
        <SectionHead>難易度</SectionHead>
        <Segment
          label="難易度"
          options={MODE_OPTIONS}
          value={mode}
          onChange={(mode) => changeSettings({ mode })}
          italic
        />
        <p className={css.note}>{MODE_NOTES[mode]}</p>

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
        <p className={css.note}>{targetNote(plan)}</p>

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
        {isUnfinished(round) && <ResumeButton variant="secondary" size="lg" />}
        <Button
          variant="primary"
          size="lg"
          disabled={!ready}
          onClick={() => startQuiz() && go('quiz')}
        >
          クイズ開始
        </Button>
      </ActionBar>
    </Page>
  )
}
