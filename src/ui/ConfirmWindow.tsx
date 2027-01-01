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
  /** 実行しない方のボタンの文。 */
  cancel?: string
  /** 実行しない方のボタンで、閉じた後にすること。 */
  onCancel?: () => void
  /** 実行を始めたら取り消せない操作で、始めた後に立てる。 */
  cancelDisabled?: boolean
  onConfirm: () => void
  onClose: () => void
  onHelp?: () => void
  /** 中央に揃えて出す。段落は `<p>`、補足は `<small>` で渡す。 */
  children: ReactNode
}

/** 実行してよいかを確認するウィンドウ。 */
export const ConfirmWindow = ({
  open = true,
  title,
  action,
  disabled,
  cancel = 'キャンセル',
  cancelDisabled,
  onConfirm,
  onClose,
  onCancel,
  onHelp,
  children,
}: Props) => (
  <Window
    open={open}
    title={title}
    onClose={onClose}
    onHelp={onHelp}
    actions={
      <>
        <Button
          variant="plain"
          size="md"
          disabled={cancelDisabled}
          onClick={() => {
            onClose()
            onCancel?.()
          }}
        >
          {cancel}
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
