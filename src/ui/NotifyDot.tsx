import css from './NotifyDot.module.css'
import shared from './shared.module.css'

/** 通知の点。置く場所は、重ねる側が決める。 */
export const NotifyDot = () => (
  <span className={css.dot}>
    <span className={shared.srOnly}>新着あり</span>
  </span>
)
