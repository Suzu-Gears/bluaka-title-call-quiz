import { cx } from './cx'
import css from './Segment.module.css'
import shared from './shared.module.css'

type Props<T extends string> = {
  tabs: readonly { value: T; label: string }[]
  current: T
  onChange: (value: T) => void
}

/** 画面の上の、行き来する画面の切り替え。見た目は Segment と同じ。 */
export const Tabs = <T extends string>({
  tabs,
  current,
  onChange,
}: Props<T>) => (
  <nav className={cx(css.group, css.tabs)}>
    {tabs.map(({ value, label }) => (
      <button
        key={value}
        type="button"
        aria-current={value === current ? 'page' : undefined}
        className={cx(shared.slant, css.cell)}
        onClick={() => onChange(value)}
      >
        {label}
      </button>
    ))}
  </nav>
)
