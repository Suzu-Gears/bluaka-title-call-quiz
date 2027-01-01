import cards from './cards.module.css'
import { cx } from './cx'
import css from './PickCard.module.css'
import shared from './shared.module.css'
import { StudentImage } from './StudentImage'
import { StudentName } from './StudentName'

type Props = {
  name: string
  image: string
  /** 選んだ順。1 から。選んでいなければ渡さない */
  order?: number
  /** 答え合わせの正誤。order を正しい順とみなす */
  correct?: boolean
  /** 選べる人数に達したときなど */
  disabled?: boolean
  onClick: () => void
}

/** 生徒選択の 1 枚。押すたびに、選ぶ・外すが入れ替わる。 */
export const PickCard = ({
  name,
  image,
  order,
  correct,
  disabled = false,
  onClick,
}: Props) => {
  const picked = order !== undefined
  return (
    <button
      type="button"
      className={cx(
        shared.press,
        cards.board,
        css.card,
        picked && (correct === false ? cards.wrong : cards.correct),
        picked && correct === undefined && css.picked,
        disabled && cards.dimmed,
      )}
      aria-pressed={correct === undefined ? picked : undefined}
      disabled={disabled}
      onClick={onClick}
    >
      <StudentImage src={image} />
      <span className={cx(shared.slant, cards.tag, css.tag)}>
        <StudentName name={name} fit={6} />
      </span>
      {picked && (
        <span className={css.order} role="img" aria-label={`${order}番目`}>
          {order}
        </span>
      )}
    </button>
  )
}
