import { CheckBox } from './CheckBox'
import css from './CheckGroup.module.css'

type Props<T extends string> = {
  label: string
  options: readonly { value: T; label: string }[]
  value: readonly T[]
  onChange: (value: T[]) => void
  /** 1 つも選んでいなければ全部になる所で付ける。薄いチェックを出す */
  emptyIsAll?: boolean
}

/** いくつでも選べるチェックの並び。 */
export const CheckGroup = <T extends string>({
  label,
  options,
  value,
  onChange,
  emptyIsAll = false,
}: Props<T>) => (
  <div role="group" aria-label={label} className={css.group}>
    {options.map((option) => (
      <CheckBox
        key={option.value}
        label={option.label}
        checked={value.includes(option.value)}
        implied={emptyIsAll && value.length === 0}
        onChange={(checked) =>
          onChange(
            checked
              ? [...value, option.value]
              : value.filter((selected) => selected !== option.value),
          )
        }
      />
    ))}
  </div>
)
