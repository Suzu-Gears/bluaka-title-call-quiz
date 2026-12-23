import css from './ListRow.module.css'
import { ChevronIcon } from './icons'

type Props = {
  title: string
  description?: string
  /** 右に出す数字 */
  count?: string | number
} & (
  | { href: string }
  | { href?: undefined; onClick: () => void; disabled?: boolean }
)

/** 別の画面への入口になる行。 */
export const ListRow = ({ title, description, count, ...action }: Props) => {
  const content = (
    <>
      <span className={css.text}>
        <span className={css.title}>{title}</span>
        {description && <span className={css.description}>{description}</span>}
      </span>
      {count !== undefined && <span className={css.count}>{count}</span>}
      <ChevronIcon className={css.arrow} />
    </>
  )
  return action.href === undefined ? (
    <button
      type="button"
      disabled={action.disabled}
      className={css.row}
      onClick={action.onClick}
    >
      {content}
    </button>
  ) : (
    <a href={action.href} className={css.row}>
      {content}
    </a>
  )
}
