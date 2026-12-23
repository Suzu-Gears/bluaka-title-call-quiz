import { cx } from './cx'
import css from './Segment.module.css'
import shared from './shared.module.css'

type Props<T extends string> = {
  label: string
  options: readonly { value: T; label: string }[]
  value: readonly T[]
  onChange: (value: T[]) => void
}

/** いくつでも選べる切り替え。 */
export const ToggleGroup = <T extends string>({
  label,
  options,
  value,
  onChange,
}: Props<T>) => (
  <div role="group" aria-label={label} className={css.group}>
    {options.map((option) => {
      const pressed = value.includes(option.value)
      return (
        <button
          key={option.value}
          type="button"
          aria-pressed={pressed}
          className={cx(shared.slant, css.cell)}
          onClick={() =>
            onChange(
              pressed
                ? value.filter((selected) => selected !== option.value)
                : [...value, option.value],
            )
          }
        >
          {pressed && <CheckMark />}
          {option.label}
        </button>
      )
    })}
  </div>
)

/** 太さと位置を字に左右されないよう、絵で描く */
const CheckMark = () => (
  <svg
    viewBox="0 0 14 14"
    width="14"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden
  >
    <path d="m2 7.5 3.5 3.5L12 3.5" />
  </svg>
)
