import { useId, useState } from 'react'

import { cx } from './cx'
import css from './SecretField.module.css'
import shared from './shared.module.css'
import field from './TextField.module.css'

type Props = {
  label: string
  value: string
  /** 無ければ、見せるだけの欄にする */
  onChange?: (value: string) => void
  error?: string
  placeholder?: string
  /** 入力欄にせず、字だけを同じ形で置く。パスワード管理は反応しない */
  plain?: boolean
}

/**
 * 人に見せない字の欄。ブラウザのパスワード管理が、保存と自動入力の対象にする。
 * form の中に置き、送信は form で受ける。
 */
export const SecretField = ({
  label,
  value,
  onChange,
  error,
  placeholder,
  plain = false,
}: Props) => {
  const id = useId()
  const errorId = `${id}error`
  const [shown, setShown] = useState(false)
  return (
    <div className={field.field}>
      {/* 何のパスワードかを、パスワード管理に伝える */}
      {!plain && (
        <input
          type="text"
          name="username"
          autoComplete="username"
          value="ブルアカタイトルコールクイズ"
          readOnly
          tabIndex={-1}
          aria-hidden
          className={shared.srOnly}
        />
      )}
      <label htmlFor={id} className={field.label}>
        {label}
      </label>
      <div className={field.box}>
        {plain ? (
          <output id={id} className={cx(field.input, css.plain)}>
            {shown ? value : '•'.repeat(value.length)}
          </output>
        ) : (
          // 見せるだけのときも readOnly にしない。iOS が保存を勧めなくなる
          <input
            id={id}
            type={shown ? 'text' : 'password'}
            name="password"
            autoComplete="current-password"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            placeholder={placeholder}
            value={value}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errorId : undefined}
            className={cx(field.input, css.input)}
            onChange={(event) => onChange?.(event.target.value)}
          />
        )}
        <button
          type="button"
          aria-pressed={shown}
          aria-label={`${label}を表示`}
          className={css.toggle}
          onClick={() => setShown(!shown)}
        >
          {shown ? '隠す' : '表示'}
        </button>
      </div>
      {error && (
        <p id={errorId} role="alert" className={field.error}>
          {error}
        </p>
      )}
    </div>
  )
}
