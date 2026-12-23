import type { ReactNode } from 'react'

import css from './ChoiceGrid.module.css'
import { cx } from './cx'

type Props = {
  children: ReactNode
  /** ChoiceCardSlanted を並べるとき */
  slanted?: boolean
}

/** 4択の並び。画面の高さと幅から、4 枚が 1 画面に入る大きさを決める。 */
export const ChoiceGrid = ({ children, slanted = false }: Props) => (
  <div
    className={cx(css.grid, slanted && css.slanted)}
    role="group"
    aria-label="選択肢"
  >
    {children}
  </div>
)
