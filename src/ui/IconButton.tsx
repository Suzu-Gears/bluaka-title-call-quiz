import type { ReactNode } from 'react'

import type { ButtonAttributes } from './Button'
import { cx } from './cx'
import css from './IconButton.module.css'
import shared from './shared.module.css'

type Props = Omit<ButtonAttributes, 'children' | 'aria-label'> & {
  icon: ReactNode
  label: string
}

/** 絵だけのボタン。 */
export const IconButton = ({ icon, label, ...rest }: Props) => (
  <button
    type="button"
    {...rest}
    aria-label={label}
    className={cx(shared.press, css.button)}
  >
    {icon}
  </button>
)
