import type { StudentKind } from '@/core/catalog'
import { Button } from '@/ui/Button'
import { CheckGroup } from '@/ui/CheckGroup'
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
    <div className={css.options}>
      <CheckGroup
        label="表示する生徒"
        options={KIND_OPTIONS}
        value={value}
        onChange={onChange}
        emptyIsAll
      />
    </div>
  </Window>
)
