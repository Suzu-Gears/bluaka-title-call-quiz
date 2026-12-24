import { useState } from 'react'

import css from './StudentImage.module.css'

type Props = {
  src: string
  /** 画面に入る前から読む。先頭の数枚だけに付ける */
  eager?: boolean
}

const FALLBACK = `${import.meta.env.BASE_URL}default-student-image.webp`

/**
 * 生徒の画像。元の比(200:226)のまま全体を見せる。顔を大きく見せたい所だけ、
 * SlantedImage で切り出す。生徒の名前は重ねない。
 * 名前は必ず隣に字で出すので、読み上げからは外す。
 */
export const StudentImage = ({ src, eager = false }: Props) => {
  const [failedSrc, setFailedSrc] = useState<string>()
  return (
    <img
      className={css.image}
      src={failedSrc === src ? FALLBACK : src}
      width={200}
      height={226}
      alt=""
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      draggable={false}
      onError={() => setFailedSrc(src)}
    />
  )
}
