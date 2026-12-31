import {
  useEffect,
  useId,
  useRef,
  type ComponentPropsWithoutRef,
  type KeyboardEvent,
} from 'react'

import { cx } from './cx'
import { CloseIcon, SearchIcon } from './icons'
import shared from './shared.module.css'
import css from './TextField.module.css'

export type TextFieldProps = Omit<
  ComponentPropsWithoutRef<'input'>,
  'className' | 'style' | 'id' | 'type' | 'value' | 'onChange' | 'onSubmit'
> & {
  label: string
  /** 見出しなどで何の欄か分かる所では、label を読み上げだけにする */
  hideLabel?: boolean
  value: string
  onChange: (value: string) => void
  onSubmit?: () => void
  /** 検索の欄。左に虫眼鏡を出し、字を中央に寄せる */
  search?: boolean
  error?: string
}

/** 1 行の入力欄。onKeyDown と onSubmit は、日本語の変換中には呼ばない。 */
export const TextField = ({
  label,
  hideLabel = false,
  value,
  onChange,
  onKeyDown,
  onBlur,
  onSubmit,
  search = false,
  error,
  disabled,
  ...rest
}: TextFieldProps) => {
  const id = useId()
  const errorId = `${id}error`
  const inputRef = useRef<HTMLInputElement>(null)
  /** 変換中の字。変換中でなければ undefined */
  const composed = useRef<string>()
  /** 変換中のままフォーカスが外れたときの、スクロール位置 */
  const leftAt = useRef<number>()

  // 変換中に外から値を変えると(候補を選ぶ、消すなど)、iOS のキーボードは
  // 打ちかけの字を持ち続け、次に打った字が欄に入らない。すぐにフォーカスを
  // 戻しても直らないので、指で使う端末ではキーボードを閉じたままにする
  useEffect(() => {
    if (composed.current === undefined || composed.current === value) {
      return
    }
    composed.current = undefined
    inputRef.current?.blur()
    if (window.matchMedia('(hover: hover)').matches) {
      inputRef.current?.focus()
    }
  }, [value])

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    // Safari では、変換を確定する Enter が isComposing: false で届く。
    // そのときも keyCode は 229 になる
    if (event.nativeEvent.isComposing || event.keyCode === 229) {
      return
    }
    onKeyDown?.(event)
    // 押しっぱなしの Enter で、何度も送ったり、候補を選んだ勢いで送ったりしない
    if (event.key === 'Enter' && !event.repeat && !event.defaultPrevented) {
      onSubmit?.()
    }
  }

  return (
    <div className={css.field}>
      <label htmlFor={id} className={hideLabel ? shared.srOnly : css.label}>
        {label}
      </label>
      <div className={css.box}>
        <input
          // 欄の名前に「名前」が入ると、iOS は autoComplete が off でも
          // 連絡先の自動入力を勧める。検索の欄だと伝えて止める
          name="search"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          enterKeyHint={search ? 'search' : undefined}
          {...rest}
          ref={inputRef}
          id={id}
          type="text"
          value={value}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          className={cx(css.input, search && css.withIcon)}
          onChange={(event) => {
            const text = event.target.value
            const { isComposing } = event.nativeEvent as InputEvent
            // 欄を離れた後の確定で、iOS は字を消して同じ字を入れ直す。伝えると、
            // 押したボタンで出した知らせなどが消える
            if (isComposing && leftAt.current !== undefined) {
              return
            }
            composed.current = isComposing ? text : undefined
            onChange(text)
          }}
          onCompositionStart={() => (leftAt.current = undefined)}
          onBlur={(event) => {
            if (composed.current !== undefined) {
              leftAt.current = window.scrollY
            }
            onBlur?.(event)
          }}
          onCompositionEnd={() => {
            composed.current = undefined
            // iOS の Safari は、変換中にほかの所を押すと、欄へフォーカスを
            // 戻してから確定し、欄が見える所までスクロールする。見ていた
            // 場所を失うので、欄から離れたままにして、位置も戻す
            const top = leftAt.current
            if (top !== undefined) {
              leftAt.current = undefined
              inputRef.current?.blur()
              window.scrollTo(0, top)
            }
          }}
          onKeyDown={handleKeyDown}
        />
        {search && <SearchIcon className={css.searchIcon} />}
        {value !== '' && !disabled && (
          <button
            type="button"
            aria-label="入力を消す"
            className={css.clear}
            onClick={() => {
              onChange('')
              inputRef.current?.focus()
            }}
          >
            <CloseIcon width="1rem" />
          </button>
        )}
      </div>
      {error && (
        <p id={errorId} role="alert" className={css.error}>
          {error}
        </p>
      )}
    </div>
  )
}
