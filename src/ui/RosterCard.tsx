import cards from './cards.module.css'
import { cx } from './cx'
import css from './RosterCard.module.css'
import shared from './shared.module.css'
import { StudentImage } from './StudentImage'
import { StudentName } from './StudentName'

type Props = {
  name: string
  image: string
  /** 下の欄で声を聴いている生徒 */
  current?: boolean
  onClick: () => void
}

/** 生徒名簿の 1 枚。ノートに貼った写真の見立て。 */
export const RosterCard = ({
  name,
  image,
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
      </span>
    </span>
    <span className={cx(cards.caption, css.caption)}>
      <span className={css.marker}>
        <StudentName name={name} fit={7} fitNarrow={6} />
      </span>
    </span>
  </button>
)
