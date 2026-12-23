import type { ComponentPropsWithoutRef } from 'react'

import css from './Button.module.css'
import { cx } from './cx'
import shared from './shared.module.css'

export type ButtonAttributes = Omit<
  ComponentPropsWithoutRef<'button'>,
  'className' | 'style'
>

type Props = ButtonAttributes & {
  /** primary は先へ進む決め手。1 画面に 1 つだけ置く */
  variant: 'primary' | 'secondary' | 'plain'
  size?: 'lg' | 'md' | 'sm'
}

export const Button = ({
  variant,
  size = variant === 'plain' ? 'sm' : 'md',
  ...rest
}: Props) => (
  <button
    type="button"
    {...rest}
    className={cx(
      shared.slant,
      shared.press,
      css.button,
      css[size],
      css[variant],
    )}
  />
)
