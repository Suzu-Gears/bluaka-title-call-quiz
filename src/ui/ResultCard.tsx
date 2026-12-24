import cards from './cards.module.css'
import { cx } from './cx'
import { JudgeMark, type Judgement } from './JudgeMark'
import css from './ResultCard.module.css'
import shared from './shared.module.css'
import { StudentImage } from './StudentImage'
import { StudentName } from './StudentName'

type Props = {
  name: string
  /** 答えなかったときは渡さない。絵の代わりに「？」を出す */
  image?: string
  result: Judgement
  /** 声の無いカードには渡さない。押せない見た目になる */
  onClick?: () => void
}

/** 結果の 1 枚。4択のカードを小さくした形。押すと声を聴ける。 */
export const ResultCard = ({ name, image, result, onClick }: Props) => {
  const content = (
    <>
      <span className={cx(cards.board, css.board, cards[result])}>
        {image ? (
          <StudentImage src={image} />
        ) : (
          <span className={css.blank} aria-hidden>
            ？
          </span>
        )}
        <span className={css.mark}>
          <JudgeMark result={result} small />
        </span>
      </span>
      <span className={cx(cards.caption, css.caption)}>
        <StudentName name={name} fit={5} />
      </span>
    </>
  )
  return onClick ? (
    <button
      type="button"
      className={cx(shared.press, cards.captioned)}
      onClick={onClick}
    >
      {content}
    </button>
  ) : (
    <div className={cards.captioned}>{content}</div>
  )
}
