import type { CSSProperties } from 'react'

import cards from './cards.module.css'
import { cx } from './cx'
import { SwapIcon } from './icons'
import css from './RosterCard.module.css'
import shared from './shared.module.css'
import { StudentImage } from './StudentImage'
import { StudentName } from './StudentName'
import { textLength } from './textLength'

type Props = {
  name: string
  image: string
  /** 声優。ゲームがレベルを書く帯に出す */
  cv: string
  /** 声がまだ無い生徒。名前の横に 🔇 を付ける */
  mute?: boolean
  playing?: boolean
  onClick: () => void
  /** 声が複数あるときに渡す。今の声の呼び名と、別の声に替える操作 */
  version?: { label: string; onSwitch: () => void }
}

/** 生徒リストの 1 枚。ノートに貼った写真の見立て。 */
export const RosterCard = ({
  name,
  image,
  cv,
  mute = false,
  playing = false,
  onClick,
  version,
}: Props) => (
  <div className={css.card}>
    <button
      type="button"
      className={cx(
        shared.press,
        cards.captioned,
        css.button,
        playing && css.playing,
      )}
      // 絵の上の帯が名前より先にあるので、読み上げの順を直す
      aria-label={`${name} CV.${cv}${mute ? ' 音声なし' : ''}`}
      aria-current={playing || undefined}
      onClick={onClick}
    >
      <span className={css.photo}>
        <span className={css.paper}>
          <StudentImage src={image} />
          <span
            className={css.cv}
            style={{ '--length': textLength(cv) } as CSSProperties}
          >
            <span>CV.{cv}</span>
          </span>
        </span>
      </span>
      <span className={cx(cards.caption, css.caption)}>
        <span className={css.marker}>
          {/* 🔇 の分だけ、1 行に入る字数が減る */}
          <StudentName
            name={name}
            fit={mute ? 6 : 7}
            fitNarrow={mute ? 5 : 6}
          />
        </span>
        {mute && <span className={css.mute}>🔇</span>}
      </span>
    </button>
    {version && (
      <button
        type="button"
        className={css.version}
        aria-label={`${version.label} ${name}の声を切り替える`}
        onClick={version.onSwitch}
      >
        <span className={css.versionLabel}>
          {version.label}
          <SwapIcon />
        </span>
      </button>
    )}
  </div>
)
