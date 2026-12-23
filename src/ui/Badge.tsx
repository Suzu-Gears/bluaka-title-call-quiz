import css from './Badge.module.css'
import { cx } from './cx'
import shared from './shared.module.css'

type Props = {
  variant: 'info' | 'done' | 'strong'
  children: string
}

/** 小札。押せない目印にだけ使う。 */
export const Badge = ({ variant, children }: Props) => (
  <span className={cx(shared.slant, css.badge, css[variant])}>{children}</span>
)
