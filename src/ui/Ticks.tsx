import { cx } from './cx'
import { ProgressBar } from './ProgressBar'
import css from './Ticks.module.css'

/** silent は、声が鳴らず数えない問題 */
export type TickState = 'correct' | 'wrong' | 'silent' | 'current' | 'pending'

/** これより多いと 1 つが細くなりすぎるので、棒に替える */
const MAX_TICKS = 20

/** 問題ごとの目盛り。正誤は、色のほかに高さでも見分ける。 */
export const Ticks = ({ states }: { states: readonly TickState[] }) => {
  const count = (state: TickState) => states.filter((s) => s === state).length
  const correct = count('correct')
  const wrong = count('wrong')
  const answered = correct + wrong + count('silent')
  const position = answered + count('current')
  return (
    <div
      role="img"
      aria-label={`${states.length}問中${position}問目、正解${correct}、不正解${wrong}`}
    >
      {states.length > MAX_TICKS ? (
        <ProgressBar
          label={`正解 ${correct}・不正解 ${wrong}`}
          value={answered}
          max={states.length}
        />
      ) : (
        <div className={css.ticks}>
          {states.map((state, index) => (
            <span key={index} className={cx(css.tick, css[state])} />
          ))}
        </div>
      )}
    </div>
  )
}
