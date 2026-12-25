import { cx } from './cx'
import { ChevronIcon } from './icons'
import css from './QuestionRow.module.css'
import { StudentImage } from './StudentImage'

type Props = {
  number: number
  /** 正解の生徒の絵。まだ決めていなければ渡さない */
  image?: string
  title: string
  note: string
  /** このままでは出せない理由。note の代わりに出す */
  problem?: string
  onClick: () => void
}

/** 作っているクイズの 1 問。押すと、その問題を直す。 */
export const QuestionRow = ({
  number,
  image,
  title,
  note,
  problem,
  onClick,
}: Props) => (
  <button type="button" className={css.row} onClick={onClick}>
    <span className={css.number}>{number}</span>
    <span className={css.image}>
      {image ? <StudentImage src={image} /> : <span aria-hidden>？</span>}
    </span>
    <span className={css.title}>
      {title}
      <span className={cx(css.note, problem && css.problem)}>
        {problem ?? note}
      </span>
    </span>
    <ChevronIcon className={css.arrow} />
  </button>
)
