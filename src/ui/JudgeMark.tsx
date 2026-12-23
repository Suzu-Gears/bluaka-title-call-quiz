import { cx } from './cx'
import { CorrectIcon, WrongIcon } from './icons'
import css from './JudgeMark.module.css'

export type Judgement = 'correct' | 'wrong'

type Props = {
  result: Judgement
  /** 結果の小さいカード用の 28px。ふつうは 40px */
  small?: boolean
}

/** 正誤の印。白い丸に ○ か ×。 */
export const JudgeMark = ({ result, small = false }: Props) => {
  const correct = result === 'correct'
  return (
    <span
      className={cx(css.mark, css[result], small && css.small)}
      role="img"
      aria-label={correct ? '正解' : '不正解'}
    >
      {correct ? <CorrectIcon /> : <WrongIcon />}
    </span>
  )
}
