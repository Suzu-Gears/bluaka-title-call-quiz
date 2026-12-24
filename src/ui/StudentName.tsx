import { Fragment } from 'react'

import { longestNamePart, splitStudentName } from '@/core/studentName'

import { cx } from './cx'
import css from './StudentName.module.css'

type Props = {
  name: string
  /** 1 行に入る字数。これより長い部分は途中で折る */
  fit: number
  /** 入れ物の幅が 110px 未満のときに 1 行に入る字数 */
  fitNarrow?: number
}

/** 生徒の名前。2 行までに収まるように折り返す。 */
export const StudentName = ({ name, fit, fitNarrow = fit }: Props) => {
  const longest = longestNamePart(name)
  return (
    <span
      className={cx(
        css.name,
        longest > fit && css.wrap,
        longest > fitNarrow && css.wrapNarrow,
      )}
    >
      {splitStudentName(name).map((part, index) => (
        <Fragment key={index}>
          {index > 0 && <wbr />}
          <span className={cx(css.part, part.startsWith('（') && css.paren)}>
            {part}
          </span>
        </Fragment>
      ))}
    </span>
  )
}
