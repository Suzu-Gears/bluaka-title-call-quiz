import type { CSSProperties } from 'react'

import { PlayButton, type PlayStatus } from './PlayButton'
import { textLength } from './textLength'
import css from './VoicePlayer.module.css'
import { Waveform } from './Waveform'

type Props = {
  status: PlayStatus
  /**
   * 声の大きさ(0〜1)を 40 個。渡さなければ点の列になる。
   * 形が答えの手がかりになるので、出題中は渡さない
   */
  levels?: readonly number[]
  /** 聴いた割合(0〜1)。再生中だけ見せる */
  progress?: number
  /** 波形の下に出す文。問いや正誤。1 行に入るまで字を小さくする */
  children: string
  onClick: () => void
}

/** 声を聴く板。ゲームのモモコールを横に並べた形。 */
export const VoicePlayer = ({
  status,
  levels,
  progress = 0,
  children,
  onClick,
}: Props) => (
  <div className={css.panel}>
    <PlayButton status={status} onClick={onClick} />
    <div className={css.side}>
      <Waveform
        levels={levels}
        progress={status === 'playing' ? progress : 0}
      />
      <p
        role="status"
        className={css.message}
        // 12 字より短い文では、字を大きくしない
        style={
          {
            '--length': Math.max(12, textLength(children)),
          } as CSSProperties
        }
      >
        {children}
      </p>
    </div>
  </div>
)
