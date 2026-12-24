import type { ReactNode } from 'react'

import { cx } from './cx'
import { BackIcon } from './icons'
import shared from './shared.module.css'
import css from './TopBar.module.css'

type Props = {
  /** 画面の名前 */
  title: string
  /** 省くと、戻るボタンを出さない */
  onBack?: () => void
  /** 右側の中身。数は `<b>3</b> / 10` と書くと、左の数だけ大きくなる */
  children?: ReactNode
}

/** 画面の上の帯。スクロールしても上に残る。 */
export const TopBar = ({ title, onBack, children }: Props) => (
  <header className={css.bar}>
    {onBack && (
      <button
        type="button"
        className={cx(css.back, shared.press)}
        aria-label="戻る"
        onClick={onBack}
      >
        <BackIcon />
      </button>
    )}
    <h1 tabIndex={-1} className={css.title}>
      {title}
    </h1>
    {children && <div className={css.side}>{children}</div>}
  </header>
)
