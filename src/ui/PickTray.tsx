import type { ReactNode } from 'react'

import css from './PickTray.module.css'

type Props = { children: ReactNode }

/** 生徒選択のカードを並べる灰色の面。 */
export const PickTray = ({ children }: Props) => (
  <div className={css.tray}>{children}</div>
)
