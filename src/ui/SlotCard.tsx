import cards from './cards.module.css'
import { cx } from './cx'
import { CloseIcon, PlusIcon } from './icons'
import shared from './shared.module.css'
import css from './SlotCard.module.css'
import { StudentImage } from './StudentImage'
import { StudentName } from './StudentName'

type Props = {
  name: string
  /** 渡さなければ、枠だけを出す */
  image?: string
  /** add は、これから選ぶ枠。remove は、押すと外れる */
  action: 'add' | 'change' | 'remove'
  onClick: () => void
}

/** 問題に入れる生徒の 1 枠。 */
export const SlotCard = ({ name, image, action, onClick }: Props) => (
  <button
    type="button"
    className={cx(shared.press, cards.captioned)}
    aria-label={action === 'remove' ? `${name}を外す` : name}
    onClick={onClick}
  >
    <span className={css.board}>
      {image ? (
        <StudentImage src={image} />
      ) : (
        <span className={css.blank}>
          {action === 'add' ? <PlusIcon /> : '？'}
        </span>
      )}
      {action === 'remove' && (
        <span className={css.remove}>
          <CloseIcon width="0.625rem" />
        </span>
      )}
    </span>
    <span className={cx(cards.caption, css.caption)}>
      <StudentName name={name} fit={5} />
    </span>
  </button>
)
