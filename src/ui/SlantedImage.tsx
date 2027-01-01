import css from './SlantedImage.module.css'
import { StudentImage } from './StudentImage'

type Props = {
  /** 無ければ、絵の代わりに「？」を出す */
  src?: string
  eager?: boolean
}

/**
 * 生徒の画像を、ゲームの編成の一覧と同じ平行四辺形に切り抜く。上下が
 * 切れて正方形に近くなるので、同じ高さでも顔が大きく見える。
 */
export const SlantedImage = ({ src, eager }: Props) => (
  <span className={css.photo}>
    <span className={css.pane}>
      {src ? (
        <span className={css.image}>
          <StudentImage src={src} eager={eager} />
        </span>
      ) : (
        <span className={css.blank} aria-hidden>
          ？
        </span>
      )}
    </span>
  </span>
)
