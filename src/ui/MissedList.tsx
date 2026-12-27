import type { Key, ReactNode } from 'react'

import css from './MissedList.module.css'

type Props = {
  /** 1 問ずつ、正解と自分の答えの ResultCard */
  items: readonly { key: Key; correct: ReactNode; mine: ReactNode }[]
}

/** 間違えた問題。正解と自分の答えを並べ、見比べて、聴き比べられるようにする。 */
export const MissedList = ({ items }: Props) => (
  <ul className={css.list}>
    {items.map(({ key, correct, mine }) => (
      <li key={key} className={css.pair}>
        <div>
          <p className={css.label}>正解</p>
          {correct}
        </div>
        <div>
          <p className={css.label}>自分の答え</p>
          {mine}
        </div>
      </li>
    ))}
  </ul>
)
