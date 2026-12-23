import { cx } from './cx'
import css from './Waveform.module.css'

/** 棒の高さ(px)。描き直しても形が変わらないように決めておく */
const HEIGHTS = {
  left: [23, 42, 16, 31, 38, 12, 8, 38, 24],
  right: [22, 20, 38, 42, 38, 33, 17, 22, 17],
} as const

type Props = {
  side: keyof typeof HEIGHTS
  /** 声が流れている間だけ動かす */
  moving: boolean
}

/** 再生ボタンの左右に置く、飾りの波形。高さ 700px 以下の画面では出さない。 */
export const Waveform = ({ side, moving }: Props) => (
  <svg
    className={cx(css.wave, moving && css.moving)}
    viewBox="0 0 68 44"
    width="68"
    height="44"
    aria-hidden
  >
    {HEIGHTS[side].map((height, index) => (
      <rect
        key={index}
        x={index * 8}
        y={22 - height / 2}
        width="4"
        height={height}
      />
    ))}
  </svg>
)
