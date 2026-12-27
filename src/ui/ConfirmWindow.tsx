import type { ReactNode } from 'react'

import { Button } from './Button'
import css from './ConfirmWindow.module.css'
import { Window } from './Window'

type Props = {
  open?: boolean
  title: string
  /** 実行するボタンの文。 */
  action: string
  disabled?: boolean
  onConfirm: () => void
  onClose: () => void
  /** 中央に揃えて出す。段落は `<p>`、補足は `<small>` で渡す。 */
  children: ReactNode
}

/** 実行してよいかを確認するウィンドウ。 */
export const ConfirmWindow = ({
  open = true,
  title,
  action,
  disabled,
  onConfirm,
  onClose,
  children,
}: Props) => (
  <Window
    open={open}
    title={title}
    onClose={onClose}
    actions={
      <>
        <Button variant="plain" size="md" onClick={onClose}>
          キャンセル
        </Button>
        <Button variant="secondary" disabled={disabled} onClick={onConfirm}>
          {action}
        </Button>
      </>
    }
  >
    <div className={css.text}>{children}</div>
  </Window>
)
