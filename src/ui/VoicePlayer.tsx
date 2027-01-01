import type { CSSProperties, ReactNode } from 'react'

import { ActionBar } from './ActionBar'
import { cx } from './cx'
import { PlayButton, type PlayStatus } from './PlayButton'
import { textLength } from './textLength'
import css from './VoicePlayer.module.css'
import { Waveform } from './Waveform'

type VoiceProps = {
  status: PlayStatus
  /**
   * 声の大きさ(0〜1)を 40 個。渡さなければ点の列になる。
   * 形が答えの手がかりになるので、出題中は渡さない
   */
  levels?: readonly number[]
  /** 聴いた割合(0〜1)。再生中だけ見せる */
  progress?: number
  onClick: () => void
}

/** 再生ボタンと波形。ゲームのモモコールを横に並べた形。 */
const Voice = ({ status, levels, progress = 0, onClick }: VoiceProps) => (
  <>
    <PlayButton status={status} onClick={onClick} />
    <Waveform levels={levels} progress={status === 'playing' ? progress : 0} />
  </>
)

/** 問いや正誤の文。1 行に入るまで字を小さくする。 */
const Message = ({ children }: { children: string }) => (
  <div className={css.line}>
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
)

/** 声を聴く板。波形の下に文を出す。 */
export const VoicePlayer = ({
  children,
  ...voice
}: VoiceProps & { children: string }) => (
  <div className={cx(css.board, css.player)}>
    <Voice {...voice} />
    <Message>{children}</Message>
  </div>
)

/** 文だけの板。声は VoiceBar で聴く。 */
export const VoiceMessage = ({ children }: { children: string }) => (
  <div className={cx(css.board, css.ask)}>
    <Message>{children}</Message>
  </div>
)

/** 画面の下で声を聴く操作欄。波形の右にボタンを 1 つ置く。 */
export const VoiceBar = ({
  children,
  ...voice
}: VoiceProps & { children: ReactNode }) => (
  <ActionBar>
    <div className={css.bar}>
      <Voice {...voice} />
      <div className={css.action}>{children}</div>
    </div>
  </ActionBar>
)
