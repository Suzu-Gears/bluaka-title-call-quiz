import { ignoreHeldEnter } from './heldEnter'
import { ChevronIcon } from './icons'
import css from './ListRow.module.css'
import { NotifyDot } from './NotifyDot'

type Props = {
  title: string
  /** 題の下に小さく添える字 */
  note?: string
  /** 右に出す数字 */
  count?: string | number
  /** 知らせがある。読み上げには note で伝える */
  dot?: boolean
} & (
  | { href: string }
  | { href?: undefined; onClick: () => void; disabled?: boolean }
)

/** 別の画面への入口になる行。 */
export const ListRow = ({ title, note, count, dot, ...action }: Props) => {
  const content = (
    <>
      <span className={css.title}>
        {title}
        {note && <span className={css.note}>{note}</span>}
      </span>
      {count !== undefined && <span className={css.count}>{count}</span>}
      {dot && (
        <span aria-hidden="true">
          <NotifyDot />
        </span>
      )}
      <ChevronIcon className={css.arrow} />
    </>
  )
  return action.href === undefined ? (
    <button
      type="button"
      disabled={action.disabled}
      className={css.row}
      onClick={action.onClick}
      onKeyDown={ignoreHeldEnter}
    >
      {content}
    </button>
  ) : (
    <a href={action.href} className={css.row}>
      {content}
    </a>
  )
}
