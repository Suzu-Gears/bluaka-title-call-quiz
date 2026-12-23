import cards from './cards.module.css'
import { cx } from './cx'
import { JudgeMark, type Judgement } from './JudgeMark'
import css from './ResultCard.module.css'
import shared from './shared.module.css'
import { StudentImage } from './StudentImage'
import { StudentName } from './StudentName'

type Props = {
  name: string
  image: string
  result: Judgement
  onClick: () => void
}

/** 結果の 1 枚。4択のカードを小さくした形。押すと声を聴ける。 */
export const ResultCard = ({ name, image, result, onClick }: Props) => (
  <button
    type="button"
    className={cx(shared.press, cards.captioned)}
    onClick={onClick}
  >
    <span className={cx(cards.board, css.board, cards[result])}>
      <StudentImage src={image} />
      <span className={css.mark}>
        <JudgeMark result={result} small />
      </span>
    </span>
    <span className={cx(cards.caption, css.caption)}>
      <StudentName name={name} fit={5} />
    </span>
  </button>
)
