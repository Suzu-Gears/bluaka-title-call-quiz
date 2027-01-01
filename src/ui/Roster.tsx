import { Children, useLayoutEffect, useRef, type ReactNode } from 'react'

import { cx } from './cx'
import css from './Roster.module.css'
import { RosterTitle } from './RosterTitle'
import { fitRuling } from './ruling'

type Props = {
  /** 上の帯に置く RosterTools */
  tools: ReactNode
  /** 白いページの一番上に出す検索欄。閉じている間は渡さない */
  search?: ReactNode
  /** 白いページに並べる RosterCard。無ければ、いないことを文で出す */
  cards: ReactNode
  /** カードの並びを表す文字列。変わったら、先頭のカードから見せる */
  order: string
}

/**
 * 生徒リストの枠。帯とページの上端はスクロールしても残り、カードはその下で
 * 薄れて消える。
 */
export const Roster = ({ tools, search, cards, order }: Props) => {
  const rootRef = useRef<HTMLDivElement>(null)
  const topRef = useRef<HTMLDivElement>(null)
  const pageRef = useRef<HTMLDivElement>(null)
  const shownOrder = useRef(order)

  useLayoutEffect(() => {
    const root = rootRef.current
    const top = topRef.current
    const page = pageRef.current
    if (!root || !top || !page) return
    const rule = () => {
      const { gridTemplateColumns, fontSize } = getComputedStyle(page)
      const rem = getComputedStyle(document.documentElement).fontSize
      const scale = parseFloat(rem) / 16
      const { gap, row, slack } = fitRuling(
        parseFloat(gridTemplateColumns),
        parseFloat(fontSize),
        scale,
      )
      root.style.setProperty('--rule-gap', `${gap}px`)
      root.style.setProperty('--rule-up', `${Math.round(11 * scale)}px`)
      root.style.setProperty('--row', `${row}px`)
      root.style.setProperty('--slack', `${slack}px`)
    }
    rule()
    // 幅の変わり目だけ知りたいので、罫線に合わせて高さが変わる page は見ない
    const observer = new ResizeObserver(rule)
    observer.observe(top)
    return () => observer.disconnect()
  }, [])

  useLayoutEffect(() => {
    const top = topRef.current
    const page = pageRef.current
    if (!top || !page || shownOrder.current === order) return
    shownOrder.current = order
    // 先頭のカードが、上に残る帯の後ろに隠れているときだけ戻す。いつも戻すと、
    // 横向きの iPhone で、打っている欄がキーボードの下に入る
    if (
      page.getBoundingClientRect().top <
      top.getBoundingClientRect().bottom - 1
    ) {
      window.scrollTo(0, 0)
    }
  }, [order])

  return (
    <div ref={rootRef} className={css.roster}>
      <div ref={topRef} className={css.top}>
        <div className={css.head}>
          <RosterTitle />
          <div className={css.tools}>{tools}</div>
        </div>
        <div className={cx(css.paper, css.edge)}>
          {search && <div className={css.search}>{search}</div>}
        </div>
      </div>
      <div ref={pageRef} className={cx(css.paper, css.page)}>
        {Children.count(cards) > 0 ? (
          cards
        ) : (
          <p role="status" className={css.empty}>
            条件に該当する生徒がいません
          </p>
        )}
      </div>
    </div>
  )
}
