import type { ReactNode } from 'react'

import css from './ChoiceGrid.module.css'

type Props = { children: ReactNode }

/** 4択の並び。画面の高さと幅から、4 枚が 1 画面に入る大きさを決める。 */
export const ChoiceGrid = ({ children }: Props) => (
  <div className={css.grid} role="group" aria-label="選択肢">
    {children}
  </div>
)
