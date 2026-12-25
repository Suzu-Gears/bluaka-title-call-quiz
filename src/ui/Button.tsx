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
  /** plain を青くして、効いていることを示す。読み上げには伝わらない */
  on?: boolean
}

export const Button = ({
  variant,
  size = variant === 'plain' ? 'sm' : 'md',
  on = false,
  onKeyDown,
  ...rest
}: Props) => (
  <button
    type="button"
    {...rest}
    onKeyDown={(event) => {
      // 押し続けた Enter で、次に出たボタンまで押さない
      if (event.key === 'Enter' && event.repeat) {
        event.preventDefault()
      }
      onKeyDown?.(event)
    }}
    className={cx(
      shared.slant,
      shared.press,
      css.button,
      css[size],
      css[variant],
      on && css.on,
    )}
  />
)
