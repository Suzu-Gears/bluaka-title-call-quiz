import type { ReactNode } from 'react'

import { cx } from './cx'
import css from './SectionHead.module.css'
import shared from './shared.module.css'

type Props = {
  as?: 'h2' | 'h3'
  children: ReactNode
}

/** 見出し帯。 */
export const SectionHead = ({ as: Heading = 'h2', children }: Props) => (
  <Heading className={cx(shared.slant, shared.bold, css.head)}>
    {children}
  </Heading>
)
