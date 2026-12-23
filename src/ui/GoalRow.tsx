import type { ReactNode } from 'react'

import { cx } from './cx'
import css from './GoalRow.module.css'
import { StarIcon } from './icons'
import shared from './shared.module.css'

type Props = {
  goal: string
  done: boolean
  /** 右の小札 */
  badge?: ReactNode
}

/** 目標と、達成したかどうかの星。ul の中に並べる。 */
export const GoalRow = ({ goal, done, badge }: Props) => (
  <li className={cx(css.row, done && css.done)}>
    <StarIcon className={css.star} />
    <span className={css.goal}>
      <span className={shared.srOnly}>{done ? '達成: ' : '未達成: '}</span>
      {goal}
    </span>
    {badge}
  </li>
)
