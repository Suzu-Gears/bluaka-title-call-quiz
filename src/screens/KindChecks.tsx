import type { StudentKind } from '@/core/catalog'
import { CheckBox } from '@/ui/CheckBox'

import css from './KindChecks.module.css'
import { KIND_OPTIONS } from './labels'

type Props = {
  label: string
  value: readonly StudentKind[]
  onChange: (value: StudentKind[]) => void
  /** 1 つも選んでいなければ全員になる所で付ける。薄いチェックを出す */
  emptyIsAll?: boolean
}

/** 生徒の種類を、いくつでも選ぶ。 */
export const KindChecks = ({
  label,
  value,
  onChange,
  emptyIsAll = false,
}: Props) => (
  <div role="group" aria-label={label} className={css.options}>
    {KIND_OPTIONS.map((option) => (
      <CheckBox
        key={option.value}
        label={option.label}
        checked={value.includes(option.value)}
        implied={emptyIsAll && value.length === 0}
        onChange={(checked) =>
          onChange(
            checked
              ? [...value, option.value]
              : value.filter((kind) => kind !== option.value),
          )
        }
      />
    ))}
  </div>
)
