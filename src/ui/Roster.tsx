import { Children, type ReactNode } from 'react'

import css from './Roster.module.css'

type Props = {
  /** 見出し部分に置く、絞り込みと検索 */
  children: ReactNode
  /** 白いページに並べる RosterCard。無ければ、いないことを文で出す */
  cards: ReactNode
}

/** 生徒名簿の枠。見出し部分と、生徒を並べる白いページ。 */
export const Roster = ({ children, cards }: Props) => (
  <div className={css.roster}>
    <div className={css.head}>{children}</div>
    <div className={css.page}>
      {Children.count(cards) > 0 ? (
        cards
      ) : (
        <p role="status" className={css.empty}>
          当てはまる生徒がいません
        </p>
      )}
    </div>
  </div>
)
