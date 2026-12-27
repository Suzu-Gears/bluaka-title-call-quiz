import css from './CheckBox.module.css'
import { cx } from './cx'

type Props = {
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
  /** 選んでいないが、当てはまっている。薄いチェックを出す */
  implied?: boolean
}

export const CheckBox = ({
  label,
  checked,
  onChange,
  implied = false,
}: Props) => (
  <label className={css.field}>
    <input
      type="checkbox"
      className={css.input}
      checked={checked}
      onChange={(event) => onChange(event.target.checked)}
    />
    <span className={css.box}>
      {(checked || implied) && (
        <svg
          viewBox="0 0 32 32"
          className={cx(css.mark, !checked && css.implied)}
          aria-hidden
        >
          <path className={css.rim} d="m7.5 13.3 7.6 9.4L25.2 6.6" />
          <path className={css.fill} d="m7.5 13.3 7.6 9.4L25.2 6.6" />
        </svg>
      )}
    </span>
    {label}
  </label>
)
