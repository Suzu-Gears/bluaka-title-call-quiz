import { cx } from './cx'
import css from './HearButton.module.css'
import { PlayIcon } from './icons'
import shared from './shared.module.css'

type Props = {
  /** 誰の声か */
  name: string
  onClick: () => void
}

/** 写真の左上に載せる、声を聴くボタン。押せる範囲は、見える丸より広い。 */
export const HearButton = ({ name, onClick }: Props) => (
  <button
    type="button"
    className={cx(css.button, shared.press)}
    aria-label={`${name}の声を聴く`}
    onClick={onClick}
  >
    <span className={css.disc}>
      <PlayIcon width="1rem" />
    </span>
  </button>
)
