import type { StudentKind } from '@/core/catalog'
import { Button } from '@/ui/Button'
import { CheckBox } from '@/ui/CheckBox'
import { Window } from '@/ui/Window'

import css from './FilterWindow.module.css'
import { KIND_OPTIONS } from './labels'

type Props = {
  open: boolean
  /** 選んでいる種類。空なら全員 */
  value: readonly StudentKind[]
  onChange: (value: StudentKind[]) => void
  onCancel: () => void
  onConfirm: () => void
}

/** 名簿に出す生徒を選ぶ。確認を押すまでは、名簿に反映しない。 */
export const FilterWindow = ({
  open,
  value,
  onChange,
  onCancel,
  onConfirm,
}: Props) => (
  <Window
    open={open}
    title="フィルター"
    onClose={onCancel}
    actions={
      <>
        <Button variant="plain" size="md" onClick={onCancel}>
          キャンセル
        </Button>
        <Button variant="secondary" onClick={onConfirm}>
          確認
        </Button>
      </>
    }
  >
    <h3 className={css.head}>表示する生徒</h3>
    <div role="group" aria-label="表示する生徒" className={css.options}>
      {KIND_OPTIONS.map((option) => (
        <CheckBox
          key={option.value}
          label={option.label}
          checked={value.includes(option.value)}
          implied={value.length === 0}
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
    <p className={css.note}>何も選ばなければ、全員を表示します</p>
  </Window>
)
