import { useId } from 'react'

import css from './Star.module.css'

/** 目標の星。形と濃淡は、ゲームの達成の星を測って合わせた。 */
export const Star = ({ lit }: { lit: boolean }) => {
  const id = useId()
  return (
    <svg
      viewBox="0 0 24 24"
      width="1.25rem"
      aria-hidden
      className={lit ? css.lit : css.star}
    >
      <linearGradient id={id} x1=".22" y1=".2" x2=".72" y2=".85">
        <stop className={css.light} />
        <stop className={css.middle} offset=".5" />
        <stop className={css.deep} offset="1" />
      </linearGradient>
      <path
        fill={lit ? `url(#${id})` : undefined}
        strokeWidth="1.5"
        strokeLinejoin="round"
        d="M10.4 3Q12 .5 13.6 3L14.8 4.8Q16.3 7 18.9 7.7L21 8.3Q23.8 9.1 22 11.4L20.6 13.2Q19 15.2 19.1 17.9L19.2 20.1Q19.3 23 16.6 22L14.5 21.2Q12 20.3 9.5 21.2L7.4 22Q4.7 23 4.8 20.1L4.9 17.9Q5 15.2 3.4 13.2L2 11.4Q.2 9.1 3 8.3L5.1 7.7Q7.7 7 9.2 4.8Z"
      />
    </svg>
  )
}
