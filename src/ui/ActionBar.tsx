import { useLayoutEffect, useRef, type ReactNode } from 'react'

import css from './ActionBar.module.css'

/**
 * 画面の下の操作欄。中のボタンを等分に並べる。
 * 固定表示で場所を取らないので、出ている間は高さを `--action-bar-height` に
 * 入れておく。画面の下の余白と、知らせ(Toast)の位置に使う。
 */
export const ActionBar = ({ children }: { children: ReactNode }) => {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const bar = ref.current
    if (!bar) return
    const { style } = document.documentElement
    const observer = new ResizeObserver(() =>
      style.setProperty('--action-bar-height', `${bar.offsetHeight}px`),
    )
    observer.observe(bar, { box: 'border-box' })
    return () => {
      observer.disconnect()
      style.removeProperty('--action-bar-height')
    }
  }, [])
  return (
    <div ref={ref} className={css.bar}>
      {children}
    </div>
  )
}
