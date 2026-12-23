import { cx } from './cx'
import { PlayIcon, RetryIcon, StopIcon } from './icons'
import css from './PlayButton.module.css'
import shared from './shared.module.css'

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
  /** 読み込み中と、押せないときは呼ばない */
  onClick: () => void
}

export const PlayButton = ({ status, onClick }: Props) => {
  const { label, Icon } = FACES[status]
  const loading = status === 'loading'
  return (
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
      {loading && (
        <svg className={css.ring} viewBox="0 0 78 78" aria-hidden>
          <circle
            cx="39"
            cy="39"
            r="37"
            pathLength="1"
            strokeDasharray="0.25 1"
          />
        </svg>
      )}
      <Icon />
    </button>
  )
}
