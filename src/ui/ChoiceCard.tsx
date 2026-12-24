import cards from './cards.module.css'
import css from './ChoiceCard.module.css'
import { cx } from './cx'
import { JudgeMark, type Judgement } from './JudgeMark'
import shared from './shared.module.css'
import { StudentImage } from './StudentImage'
import { StudentName } from './StudentName'

/** revealed は、答えずに飛ばしたときの正解。当たったように見えないよう○を付けない */
export type ChoiceState =
  | 'idle'
  | 'selected'
  | Judgement
  | 'revealed'
  | 'dimmed'

type Props = {
  name: string
  image: string
  state: ChoiceState
  disabled?: boolean
  /** 答え合わせのあとも呼ぶ。声の聴き比べに使う */
  onClick: () => void
}

/** 4択の 1 枚。ChoiceGrid の中に置く。 */
export const ChoiceCard = ({
  name,
  image,
  state,
  disabled = false,
  onClick,
}: Props) => {
  const choosing = state === 'idle' || state === 'selected'
  return (
    <button
      type="button"
      className={cx(
        shared.press,
        cards.board,
        css.card,
        state !== 'idle' && cards[state],
      )}
      aria-pressed={choosing ? state === 'selected' : undefined}
      aria-disabled={disabled || undefined}
      onClick={disabled ? undefined : onClick}
    >
      <StudentImage src={image} eager />
      <span className={css.label}>
        <span className={cx(shared.slant, cards.tag, css.tag)}>
          <StudentName name={name} fit={7} fitNarrow={6} />
        </span>
      </span>
      {state === 'revealed' && <span className={shared.srOnly}>正解</span>}
      {(state === 'correct' || state === 'wrong') && (
        <span className={css.mark}>
          <JudgeMark result={state} />
        </span>
      )}
    </button>
  )
}
