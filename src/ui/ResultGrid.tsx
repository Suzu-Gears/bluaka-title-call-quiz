import type { ReactNode } from 'react'

import css from './ResultGrid.module.css'

type Props = { children: ReactNode }

/** 結果のカードを並べる。 */
export const ResultGrid = ({ children }: Props) => (
  <div className={css.grid}>{children}</div>
)
