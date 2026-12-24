import { useEffect } from 'react'

/**
 * 画面や問題が替わって、押したボタンが消えたら、見出しへフォーカスを移す。
 * 読み上げで替わったことが伝わり、次の Tab も画面の頭から始まる。
 */
export const useHeadingFocus = (place: unknown): void =>
  useEffect(() => {
    // 名前の欄など、ほかに移した先があれば邪魔をしない
    if (document.activeElement === document.body) {
      document.querySelector('h1')?.focus({ preventScroll: true })
    }
  }, [place])
