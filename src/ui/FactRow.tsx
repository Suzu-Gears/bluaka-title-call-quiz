import type { ReactNode } from 'react'

import css from './FactRow.module.css'

type Props = {
  label: string
  value: ReactNode
}

/** 項目と値。dl の中に並べる。 */
export const FactRow = ({ label, value }: Props) => (
  <div className={css.row}>
    <dt className={css.label}>{label}</dt>
    <dd className={css.value}>{value}</dd>
  </div>
)
