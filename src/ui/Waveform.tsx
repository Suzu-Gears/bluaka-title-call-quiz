import { cx } from './cx'
import css from './Waveform.module.css'

const BARS = 40
const PITCH = 6
const WIDTH = 3
const HEIGHT = 42
/** 音の無い所も点として残す */
const MIN_HEIGHT = 4.5

const SILENCE: readonly number[] = Array(BARS).fill(0)

type Props = {
  /** 声の大きさ(0〜1)を 40 個。無ければ点の列 */
  levels?: readonly number[]
  /** 聴いた割合(0〜1) */
  progress: number
}

/** 声の波形。聴いた所まで色が付く。 */
export const Waveform = ({ levels = SILENCE, progress }: Props) => (
  <svg
    className={css.wave}
    viewBox={`0 0 ${BARS * PITCH - (PITCH - WIDTH)} ${HEIGHT}`}
    // 置く所の幅と高さが変わっても、端から端まで広げる
    preserveAspectRatio="none"
    aria-hidden
  >
    {levels.map((level, index) => {
      const height = Math.max(MIN_HEIGHT, level * HEIGHT)
      return (
        <rect
          key={index}
          className={cx(index < progress * BARS && css.heard)}
          x={index * PITCH}
          y={(HEIGHT - height) / 2}
          width={WIDTH}
          height={height}
          rx={WIDTH / 2}
        />
      )
    })}
  </svg>
)
