import { cx } from './cx'
import css from './GoalRow.module.css'
import shared from './shared.module.css'
import { Star } from './Star'

type Props = {
  goal: string
  done: boolean
}

/** 目標と、達成したかどうかの星。ul の中に並べる。 */
export const GoalRow = ({ goal, done }: Props) => (
  <li className={cx(css.row, done && css.done)}>
    <Star lit={done} />
    <span>
      <span className={shared.srOnly}>{done ? '達成: ' : '未達成: '}</span>
      {goal}
    </span>
  </li>
)
