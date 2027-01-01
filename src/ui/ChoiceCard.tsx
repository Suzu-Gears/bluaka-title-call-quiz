import cards from './cards.module.css'
import css from './ChoiceCard.module.css'
import { cx } from './cx'
import { JudgeMark, type Judgement } from './JudgeMark'
import shared from './shared.module.css'
import { SlantedImage } from './SlantedImage'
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
  /** いない名前を答えたときは渡さない。絵の代わりに「？」を出す */
  image?: string
  state: ChoiceState
  disabled?: boolean
  /** 答え合わせのあとも呼ぶ。声の聴き比べに使う。渡さなければボタンにしない */
  onClick?: () => void
}

/** 4択の 1 枚。ゲームの編成の一覧と同じ組み立て。ChoiceGrid の中に置く。 */
export const ChoiceCard = ({
  name,
  image,
  state,
  disabled = false,
  onClick,
}: Props) => {
  const choosing = state === 'idle' || state === 'selected'
  const look = cx(cards.board, css.card, state !== 'idle' && cards[state])
  const content = (
    <>
      <SlantedImage src={image} eager />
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
    </>
  )
  return onClick ? (
    <button
      type="button"
      className={cx(shared.press, look)}
      aria-pressed={choosing ? state === 'selected' : undefined}
      aria-disabled={disabled || undefined}
      onClick={disabled ? undefined : onClick}
    >
      {content}
    </button>
  ) : (
    <div className={look}>{content}</div>
  )
}
