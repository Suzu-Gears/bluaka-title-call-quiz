import { useId } from 'react'

import { cx } from './cx'
import css from './ProgressBar.module.css'

type Props = {
  /** 棒の名前。左に出す */
  label: string
  /** 省くと、長さが分からない(読み込み中の)形になる */
  value?: number
  max?: number
  /** 右に「88 / 100」と出す */
  count?: boolean
}

/** 進み具合の棒。 */
export const ProgressBar = ({
  label,
  value,
  max = 100,
  count = false,
}: Props) => {
  const labelId = useId()
  const known = value !== undefined
  const ratio = known && max > 0 ? Math.min(value / max, 1) : 0
  return (
    <div className={css.row}>
      <span id={labelId}>{label}</span>
      <div
        role="progressbar"
        aria-labelledby={labelId}
        aria-valuenow={value}
        aria-valuemax={known ? max : undefined}
        aria-valuetext={known && count ? `${value} / ${max}` : undefined}
        className={cx(css.bar, !known && css.unknown)}
        style={known ? { backgroundSize: `${ratio * 100}% 100%` } : undefined}
      />
      {known && count && (
        <span className={css.count} aria-hidden>
          <b>{value}</b> / {max}
        </span>
      )}
    </div>
  )
}
