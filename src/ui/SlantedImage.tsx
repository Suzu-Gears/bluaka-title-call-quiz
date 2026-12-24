import css from './SlantedImage.module.css'
import { StudentImage } from './StudentImage'

type Props = {
  src: string
  eager?: boolean
}

/**
 * 生徒の画像を、ゲームの編成の一覧と同じ、平行四辺形の窓から見せる。上下が
 * 切れて正方形に近くなるので、同じ高さでも顔が大きく見える。
 */
export const SlantedImage = ({ src, eager }: Props) => (
  <span className={css.photo}>
    <span className={css.pane}>
      <span className={css.image}>
        <StudentImage src={src} eager={eager} />
      </span>
    </span>
  </span>
)
