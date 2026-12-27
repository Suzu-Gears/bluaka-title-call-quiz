import type { KeyboardEvent, ReactNode } from 'react'

import { cx } from './cx'
import css from './Segment.module.css'
import shared from './shared.module.css'

type Props<T extends string> = {
  label: string
  options: readonly {
    value: T
    label: ReactNode
    /** 名前の下に小さく添える字。付けるなら、全部に付ける */
    note?: string
  }[]
  value: T
  onChange: (value: T) => void
}

/** 1 つだけ選ぶ切り替え。 */
export const Segment = <T extends string>({
  label,
  options,
  value,
  onChange,
}: Props<T>) => {
  // 保存した値が選択肢から消えていても、先頭には Tab で入れるようにする
  const current = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  )

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = {
      ArrowRight: 1,
      ArrowDown: 1,
      ArrowLeft: -1,
      ArrowUp: -1,
    }[event.key]
    // 修飾キー付きの矢印は、ブラウザの「戻る」などに使われる
    if (!step || event.altKey || event.ctrlKey || event.metaKey) {
      return
    }
    event.preventDefault()
    const next = (current + step + options.length) % options.length
    onChange(options[next].value)
    event.currentTarget.querySelectorAll('button')[next].focus()
  }

  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cx(css.group, options.some(({ note }) => note) && css.tall)}
      onKeyDown={handleKeyDown}
    >
      {options.map((option, index) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={option.value === value}
          tabIndex={index === current ? 0 : -1}
          className={cx(shared.slant, css.cell)}
          onClick={() => onChange(option.value)}
        >
          {option.label}
          {option.note && <span className={css.note}>{option.note}</span>}
        </button>
      ))}
    </div>
  )
}
