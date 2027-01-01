import { ChevronIcon } from './icons'
import css from './QuestionRow.module.css'
import { StudentImage } from './StudentImage'

type Props = {
  number: number
  /** 正解の生徒の絵。まだ決めていなければ渡さない */
  image?: string
  title: string
  note: string
  onClick: () => void
}

/** 作っているクイズの 1 問。押すと、その問題を直す。 */
export const QuestionRow = ({ number, image, title, note, onClick }: Props) => (
  <button type="button" className={css.row} onClick={onClick}>
    <span className={css.number}>{number}</span>
    <span className={css.image}>
      {image ? <StudentImage src={image} /> : <span aria-hidden>？</span>}
    </span>
    <span className={css.title}>
      {title}
      <span className={css.note}>{note}</span>
    </span>
    <ChevronIcon className={css.arrow} />
  </button>
)
