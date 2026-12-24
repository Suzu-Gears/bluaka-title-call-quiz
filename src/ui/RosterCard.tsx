import type { CSSProperties } from 'react'

import cards from './cards.module.css'
import { cx } from './cx'
import css from './RosterCard.module.css'
import shared from './shared.module.css'
import { StudentImage } from './StudentImage'
import { StudentName } from './StudentName'
import { textLength } from './textLength'

type Props = {
  name: string
  image: string
  /** 声優。ゲームがレベルを書く帯に出す */
  cv: string
  /** 下の欄で声を聴いている生徒 */
  current?: boolean
  onClick: () => void
}

/** 生徒名簿の 1 枚。ノートに貼った写真の見立て。 */
export const RosterCard = ({
  name,
  image,
  cv,
  current = false,
  onClick,
}: Props) => (
  <button
    type="button"
    className={cx(shared.press, cards.captioned, current && css.current)}
    aria-current={current || undefined}
    onClick={onClick}
  >
    <span className={css.photo}>
      <span className={css.paper}>
        <StudentImage src={image} />
        {/* 押すと下の欄で読み上げるので、一覧では読み上げない */}
        <span
          className={css.cv}
          style={{ '--length': textLength(cv) } as CSSProperties}
          aria-hidden
        >
          <span>CV.{cv}</span>
        </span>
      </span>
    </span>
    <span className={cx(cards.caption, css.caption)}>
      <span className={css.marker}>
        <StudentName name={name} fit={7} fitNarrow={6} />
      </span>
    </span>
  </button>
)
