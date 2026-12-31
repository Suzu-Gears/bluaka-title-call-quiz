import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
} from 'react'

import { cx } from './cx'
import { MinusIcon, PlusIcon } from './icons'
import shared from './shared.module.css'
import css from './Stepper.module.css'

type Props = {
  label: string
  value: number
  min: number
  max: number
  onChange: (value: number) => void
}

const HOLD_DELAY = 400
const HOLD_INTERVAL = 80
const PAGE_STEP = 10

/** 数を入れる。− と ＋ は、押し続けると連続で動く。数字を直接打ってもよい。 */
export const Stepper = ({ label, value, min, max, onChange }: Props) => {
  /** 打っている途中の字。範囲の外や空でも、打ち終えるまではそのまま見せる */
  const [draft, setDraft] = useState<string>()

  // 長押しの途中で描き直しても、いつも最新の値から動かす
  const latest = useRef({ value, min, max, onChange })
  useLayoutEffect(() => {
    latest.current = { value, min, max, onChange }
  })

  const timer = useRef<number>()
  const held = useRef(false)

  const stopHold = () => window.clearTimeout(timer.current)
  useEffect(() => stopHold, [])

  /** 範囲の中に収めて伝える。値が動いたら true、端にいて動かなければ false */
  const change = (target: number) => {
    const { value, min, max, onChange } = latest.current
    const next = Math.min(max, Math.max(min, target))
    if (next === value) {
      return false
    }
    onChange(next)
    return true
  }

  const moveTo = (target: number) => {
    setDraft(undefined)
    return change(target)
  }

  const moveBy = (step: number) => moveTo(latest.current.value + step)

  const holdProps = (step: number) => {
    const repeat = () => {
      held.current = true
      timer.current = window.setTimeout(repeat, HOLD_INTERVAL)
      if (!moveBy(step)) {
        stopHold()
      }
    }
    return {
      onPointerDown: (event: PointerEvent) => {
        stopHold()
        held.current = false
        if (event.button !== 0) {
          return
        }
        // 指は、離すまで触れた要素(中の絵のこともある)に結び付く。解かないと、
        // 指が外れても pointerleave が来ない
        const touched = event.target as Element
        touched.releasePointerCapture(event.pointerId)
        timer.current = window.setTimeout(repeat, HOLD_DELAY)
      },
      onPointerUp: stopHold,
      onPointerLeave: stopHold,
      onPointerCancel: stopHold,
      // 長押しでメニューが出ると、指を離した知らせが来ない
      onContextMenu: (event: MouseEvent) => event.preventDefault(),
      onClick: (event: MouseEvent) => {
        // 長押しを離したときの click では動かさない。キーボードの click
        // (detail が 0)は長押しと関係ないので、いつも動かす
        if (!held.current || event.detail === 0) {
          moveBy(step)
        }
      },
    }
  }

  const handleInput = (event: ChangeEvent<HTMLInputElement>) => {
    setDraft(event.target.value)
    const typed = event.target.value.normalize('NFKC').trim()
    if (/^\d+$/.test(typed)) {
      change(Number(typed))
    }
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    // 日本語の変換中のキー。Safari の確定の Enter は keyCode だけで分かる
    if (event.nativeEvent.isComposing || event.keyCode === 229) {
      return
    }
    if (event.key === 'Enter' || event.key === 'Escape') {
      event.currentTarget.blur()
      return
    }
    const target = {
      ArrowUp: value + 1,
      ArrowDown: value - 1,
      PageUp: value + PAGE_STEP,
      PageDown: value - PAGE_STEP,
      Home: min,
      End: max,
    }[event.key]
    if (target === undefined) {
      return
    }
    event.preventDefault()
    moveTo(target)
  }

  // disabled にすると、端に着いたときにフォーカスが外れる
  const atMin = value <= min
  const atMax = value >= max
  const cell = cx(shared.slant, shared.press, css.cell)

  return (
    <div role="group" aria-label={label} className={css.group}>
      <button
        type="button"
        aria-disabled={atMin}
        className={cell}
        onClick={() => moveTo(min)}
      >
        MIN
      </button>
      <button
        type="button"
        aria-label="減らす"
        aria-disabled={atMin}
        className={cx(cell, css.minus)}
        {...holdProps(-1)}
      >
        <MinusIcon width="1rem" />
      </button>
      <div className={cx(shared.slant, css.value)}>
        <input
          role="spinbutton"
          inputMode="numeric"
          enterKeyHint="done"
          autoComplete="off"
          aria-label={label}
          aria-valuenow={value}
          aria-valuemin={min}
          aria-valuemax={max}
          className={css.input}
          value={draft ?? value}
          onChange={handleInput}
          onKeyDown={handleKeyDown}
          onFocus={(event) => event.target.select()}
          onBlur={() => setDraft(undefined)}
        />
      </div>
      <button
        type="button"
        aria-label="増やす"
        aria-disabled={atMax}
        className={cx(cell, css.plus)}
        {...holdProps(1)}
      >
        <PlusIcon width="1rem" />
      </button>
      <button
        type="button"
        aria-disabled={atMax}
        className={cx(cell, css.max)}
        onClick={() => moveTo(max)}
      >
        MAX
      </button>
    </div>
  )
}
