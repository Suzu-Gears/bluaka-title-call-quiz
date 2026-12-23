import { cx } from './cx'
import { PlayIcon, RetryIcon, StopIcon } from './icons'
import css from './PlayButton.module.css'
import shared from './shared.module.css'
import { Waveform } from './Waveform'

export type PlayStatus = 'idle' | 'loading' | 'playing' | 'failed' | 'disabled'

const FACES = {
  idle: { label: '再生', Icon: PlayIcon },
  loading: { label: '読み込み中', Icon: PlayIcon },
  playing: { label: '停止', Icon: StopIcon },
  failed: { label: 'もう一度再生', Icon: RetryIcon },
  disabled: { label: '再生', Icon: PlayIcon },
} as const

type Props = {
  status: PlayStatus
  /** 再生した割合(0〜1) */
  progress?: number
  /** 読み込み中と、押せないときは呼ばない */
  onClick: () => void
}

/** 声の再生ボタン。左右に波形が付く。 */
export const PlayButton = ({ status, progress = 0, onClick }: Props) => {
  const { label, Icon } = FACES[status]
  const loading = status === 'loading'
  const playing = status === 'playing'
  return (
    <div className={css.root}>
      <Waveform side="left" moving={playing} />
      <button
        type="button"
        className={cx(css.button, shared.press)}
        aria-label={label}
        aria-busy={loading}
        // disabled にすると、読み込みのたびにフォーカスが外れる
        aria-disabled={loading}
        disabled={status === 'disabled'}
        onClick={loading ? undefined : onClick}
      >
        {(loading || playing) && (
          <svg
            className={cx(css.ring, loading && css.spin)}
            viewBox="0 0 78 78"
            aria-hidden
          >
            <circle
              cx="39"
              cy="39"
              r="37.5"
              pathLength="1"
              strokeDasharray={`${loading ? 0.25 : progress} 1`}
            />
          </svg>
        )}
        <Icon />
      </button>
      <Waveform side="right" moving={playing} />
    </div>
  )
}
