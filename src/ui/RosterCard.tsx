import cards from './cards.module.css'
import { cx } from './cx'
import css from './RosterCard.module.css'
import shared from './shared.module.css'
import { StudentImage } from './StudentImage'
import { StudentName } from './StudentName'

type Props = {
  name: string
  image: string
  /** 声を再生中 */
  playing?: boolean
  onClick: () => void
}

/** 生徒名簿の 1 枚。ノートに貼った写真の見立て。 */
export const RosterCard = ({
  name,
  image,
  playing = false,
  onClick,
}: Props) => (
  <button
    type="button"
    className={cx(shared.press, cards.captioned, playing && css.playing)}
    aria-current={playing || undefined}
    onClick={onClick}
  >
    <span className={css.photo}>
      <span className={css.paper}>
        <StudentImage src={image} />
      </span>
    </span>
    <span className={cx(cards.caption, css.caption, playing && shared.bold)}>
      <span className={css.marker}>
        <StudentName name={name} fit={7} fitNarrow={6} />
      </span>
    </span>
  </button>
)
