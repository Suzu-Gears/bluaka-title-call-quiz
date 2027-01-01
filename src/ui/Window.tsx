import { useId, useLayoutEffect, useRef, type ReactNode } from 'react'

import { cx } from './cx'
import { IconButton } from './IconButton'
import { CloseIcon, HelpIcon } from './icons'
import { useToastHost } from './Toast'
import css from './Window.module.css'

/**
 * 開いてからこの時間(ms)は、指やマウスで押せない。開くボタンを二度押しすると、
 * 2 回目が幕や、確認のウィンドウの実行するボタンに当たるため。
 */
const DOUBLE_PRESS = 400

/** 下がこれ(px)より大きく隠れたら、キーボードとみなす。アドレスバーの伸び縮みでは動かさない。 */
const KEYBOARD_MIN = 120

type Props = {
  open: boolean
  title: string
  /** ×・Escape・後ろの幕で呼ぶ。`open` を false にすること */
  onClose: () => void
  /** 渡すと、題の横に「？」のボタンを出す */
  onHelp?: () => void
  children: ReactNode
  /** 下に固定する操作。1つなら中央、2つなら等分に並ぶ */
  actions?: ReactNode
}

/** 画面に重ねて出すウィンドウ。長い中身は、ウィンドウの中だけがスクロールする。 */
export const Window = ({
  open,
  title,
  onClose,
  onHelp,
  children,
  actions,
}: Props) => {
  const ref = useRef<HTMLDialogElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  const pressedVeil = useRef(false)
  const titleId = useId()
  useToastHost(ref, open)

  // 部品ごと消えるときも、要素が残っているうちに閉じてフォーカスを戻す
  useLayoutEffect(() => {
    const dialog = ref.current
    if (!open || !dialog) return
    // 開いている間は後ろのスクロールを止める。スクロールバーが場所を取る
    // 環境では、消えた分だけ画面が横へずれるので、場所を残す
    // 重ねて開くときは、もう消えているので測り直さない
    if (!document.querySelector('dialog[open]')) {
      const root = document.documentElement
      const hasScrollbar = window.innerWidth > root.clientWidth
      root.style.scrollbarGutter = hasScrollbar ? 'stable' : ''
    }
    // iOS の Safari では、ウィンドウの中のボタンを押すと、ボタンでなく中身の
    // 全体にフォーカスが移る。その上に別のウィンドウを開くと、閉じたときに
    // 戻って輪が出るので、先に見出しへ移しておく
    const opener = document.activeElement
    if (opener?.classList.contains(css.body)) {
      opener.closest('dialog')?.querySelector('h2')?.focus()
    }
    dialog.showModal()
    // 任せると × に移り、iOS の Safari では指で開いても輪が出る
    titleRef.current?.focus()
    // 閉じても残る前回のスクロール位置を、先頭へ戻す
    bodyRef.current?.scrollTo(0, 0)
    dialog.style.pointerEvents = 'none'
    const timer = setTimeout(() => {
      dialog.style.pointerEvents = ''
    }, DOUBLE_PRESS)
    return () => {
      clearTimeout(timer)
      dialog.close()
    }
  }, [open])

  // iOS ではキーボードが画面に重なるので、残った範囲の真ん中へ置き直す
  useLayoutEffect(() => {
    const viewport = window.visualViewport
    const veil = ref.current
    if (!open || !viewport || !veil) return
    const fit = () => {
      const above = viewport.offsetTop
      const below = window.innerHeight - above - viewport.height
      // 指で拡大しているときは動かさない
      const covered = viewport.scale === 1 && below > KEYBOARD_MIN
      veil.style.setProperty('--above', covered ? `${above}px` : '0px')
      veil.style.setProperty('--below', covered ? `${below}px` : '0px')
    }
    fit()
    viewport.addEventListener('resize', fit)
    viewport.addEventListener('scroll', fit)
    return () => {
      viewport.removeEventListener('resize', fit)
      viewport.removeEventListener('scroll', fit)
    }
  }, [open])

  return (
    <dialog
      ref={ref}
      className={css.veil}
      aria-labelledby={titleId}
      onClose={(event) => {
        // Escape や Android の「戻る」では、ブラウザが先に閉じる
        if (open && !event.currentTarget.open) onClose()
      }}
      onPointerDown={(event) => {
        pressedVeil.current = event.target === event.currentTarget
      }}
      onClick={(event) => {
        // ウィンドウの中から字を選んで外で離したときは閉じない
        if (pressedVeil.current && event.target === event.currentTarget) {
          onClose()
        }
      }}
    >
      <div className={css.window}>
        <div className={css.head}>
          <h2 ref={titleRef} id={titleId} className={css.title} tabIndex={-1}>
            {title}
          </h2>
          {onHelp && (
            <div className={css.help}>
              <IconButton icon={<HelpIcon />} label="ヘルプ" onClick={onHelp} />
            </div>
          )}
          <div className={css.close}>
            <IconButton icon={<CloseIcon />} label="閉じる" onClick={onClose} />
          </div>
        </div>
        {/* 押せる物が無い長い文も、キーボードでスクロールできるようにする */}
        <div
          ref={bodyRef}
          className={css.body}
          role="group"
          aria-labelledby={titleId}
          tabIndex={0}
        >
          {children}
        </div>
        {actions && <div className={css.actions}>{actions}</div>}
      </div>
    </dialog>
  )
}
