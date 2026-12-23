import {
  useEffect,
  useLayoutEffect,
  useRef,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
} from 'react'

import { cx } from './cx'
import { MinusIcon, PlusIcon } from './icons'
import segment from './Segment.module.css'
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

/** 数を増減する。− と ＋ は、押し続けると連続で動く。 */
export const Stepper = ({ label, value, min, max, onChange }: Props) => {
  // 長押しの途中で描き直しても、いつも最新の値から動かす
  const latest = useRef({ value, min, max, onChange })
  useLayoutEffect(() => {
    latest.current = { value, min, max, onChange }
  })

  const timer = useRef<number>()
  const held = useRef(false)

  const stopHold = () => window.clearTimeout(timer.current)
  useEffect(() => stopHold, [])

  /** 値が動いたら true。端にいて動かなければ false */
  const moveTo = (target: number) => {
    const { value, min, max, onChange } = latest.current
    const next = Math.min(max, Math.max(min, target))
    if (next === value) {
      return false
    }
    onChange(next)
    return true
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

  const handleKeyDown = (event: KeyboardEvent) => {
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
  const cell = cx(shared.slant, segment.cell)

  return (
    <div role="group" aria-label={label} className={segment.group}>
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
        className={cell}
        {...holdProps(-1)}
      >
        <MinusIcon className={css.icon} />
      </button>
      <div
        role="spinbutton"
        tabIndex={0}
        aria-label={label}
        aria-valuenow={value}
        aria-valuemin={min}
        aria-valuemax={max}
        className={cx(shared.slant, css.value)}
        onKeyDown={handleKeyDown}
      >
        {value}
      </div>
      <button
        type="button"
        aria-label="増やす"
        aria-disabled={atMax}
        className={cell}
        {...holdProps(1)}
      >
        <PlusIcon className={css.icon} />
      </button>
      <button
        type="button"
        aria-disabled={atMax}
        className={cell}
        onClick={() => moveTo(max)}
      >
        MAX
      </button>
    </div>
  )
}
