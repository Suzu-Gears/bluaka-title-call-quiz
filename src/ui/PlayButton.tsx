import { cx } from './cx'
import { PlayIcon, RetryIcon } from './icons'
import css from './PlayButton.module.css'
import shared from './shared.module.css'

export type PlayStatus = 'idle' | 'loading' | 'playing' | 'failed'

const LABELS = {
  idle: '再生',
  loading: '読み込み中',
  playing: '再生',
  failed: 'もう一度再生',
} as const

type Props = {
  status: PlayStatus
  /** 読み込み中は呼ばない */
  onClick: () => void
}

export const PlayButton = ({ status, onClick }: Props) => {
  const loading = status === 'loading'
  return (
    <button
      type="button"
      className={cx(css.button, shared.press)}
      aria-label={LABELS[status]}
      aria-busy={loading}
      // disabled にすると、読み込みのたびにフォーカスが外れる
      aria-disabled={loading}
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
      {status === 'failed' ? <RetryIcon /> : <PlayIcon />}
    </button>
  )
}
