import cards from './cards.module.css'
import type { ChoiceCard } from './ChoiceCard'
import css from './ChoiceCardSlanted.module.css'
import { cx } from './cx'
import { JudgeMark } from './JudgeMark'
import shared from './shared.module.css'
import { StudentImage } from './StudentImage'
import { StudentName } from './StudentName'

/**
 * 4択の 1 枚の、写真を平行四辺形で切り出す形。ChoiceCard と見比べるための案で、
 * どちらかに決まったら片方を消す。
 */
export const ChoiceCardSlanted: typeof ChoiceCard = ({
  name,
  image,
  state,
  disabled = false,
  onClick,
}) => (
  <button
    type="button"
    className={cx(
      shared.press,
      cards.board,
      css.card,
      state !== 'idle' && cards[state],
    )}
    aria-disabled={disabled || undefined}
    onClick={disabled ? undefined : onClick}
  >
    <span className={css.photo}>
      <span className={css.pane}>
        <span className={css.image}>
          <StudentImage src={image} eager />
        </span>
      </span>
    </span>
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
