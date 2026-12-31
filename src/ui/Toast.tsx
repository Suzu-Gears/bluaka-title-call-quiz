import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react'
import { createPortal } from 'react-dom'

import { WrongIcon } from './icons'
import shared from './shared.module.css'
import css from './Toast.module.css'

type Options = {
  /** × の印を付け、読み上げに割り込む */
  failed?: boolean
  /** 右に置く操作。押すと知らせも閉じる */
  action?: { label: string; onClick: () => void }
}

type Item = Options & { id: number; message: string }

type ShowToast = (message: string, options?: Options) => void

const ShowContext = createContext<ShowToast>(() => {
  throw new Error('useToast は ToastProvider の中で使う')
})

/** ウィンドウが開いたときに呼ぶ。返した関数を、閉じるときに呼ぶ */
const EnterContext = createContext<(host: HTMLElement) => () => void>(
  () => () => {},
)

/** 知らせを出す関数を返す。`showToast('コピーしました')` のように使う。 */
export const useToast = () => useContext(ShowContext)

/**
 * ウィンドウが開いている間、知らせをウィンドウの要素の中へ出す。
 * 外に置いたままだとウィンドウの後ろに隠れ、読み上げも操作もできない。
 */
export const useToastHost = (
  ref: RefObject<HTMLElement | null>,
  open: boolean,
) => {
  const enter = useContext(EnterContext)
  useLayoutEffect(() => {
    const host = ref.current
    if (open && host) return enter(host)
  }, [ref, open, enter])
}

/** 知らせの置き場所。アプリ全体を 1 つで包む。知らせは 1 件ずつ順に出す。 */
export const ToastProvider = ({ children }: { children: ReactNode }) => {
  const [queue, setQueue] = useState<Item[]>([])
  const [hosts, setHosts] = useState<HTMLElement[]>([])
  /** 触れているか、フォーカスがある。その間は消さない */
  const [held, setHeld] = useState(false)
  const lastId = useRef(0)

  const show = useCallback<ShowToast>((message, options) => {
    const item = { ...options, id: ++lastId.current, message }
    // 同じ文は入れ替える。続けて押しても溜まらず、出し直したことも伝わる
    setQueue((queue) => [...queue.filter((i) => i.message !== message), item])
  }, [])

  const close = useCallback(
    (id: number) => setQueue((queue) => queue.filter((i) => i.id !== id)),
    [],
  )

  const enter = useCallback((host: HTMLElement) => {
    setHosts((hosts) => [...hosts, host])
    // 次の操作を始めたら「元に戻す」は引っ込める。開いたウィンドウで直している
    // 問題の番号などが、戻すとずれるため
    setQueue((queue) => queue.filter((i) => !i.action))
    return () => setHosts((hosts) => hosts.filter((h) => h !== host))
  }, [])

  const item = queue[0]
  const id = item?.id
  const duration = item?.action ? 6000 : 3000
  // 知らせの中で数えると、ウィンドウの開け閉めで置き場所が変わるたびに
  // 数え直しになり、いつまでも消えない
  useEffect(() => {
    if (id === undefined || held) return
    const timer = setTimeout(() => close(id), duration)
    return () => clearTimeout(timer)
  }, [id, held, duration, close])

  const toast = item && (
    <Toast key={item.id} item={item} onHold={setHeld} onClose={close} />
  )
  const places = [document.body, ...hosts]
  return (
    <ShowContext.Provider value={show}>
      <EnterContext.Provider value={enter}>
        {children}
        {/* 読み上げは先に置いてある要素の変化を拾うので、使わない場所にも
            空で置いておく。中身は、いちばん手前のウィンドウにだけ出す */}
        {places.map((place, index) => {
          const shown = index === places.length - 1 && toast
          return createPortal(
            <div className={css.place}>
              <div role="status">{!item?.failed && shown}</div>
              <div role="alert">{item?.failed && shown}</div>
            </div>,
            place,
            String(index),
          )
        })}
      </EnterContext.Provider>
    </ShowContext.Provider>
  )
}

type ToastProps = {
  item: Item
  onHold: (held: boolean) => void
  onClose: (id: number) => void
}

const Toast = ({ item, onHold, onClose }: ToastProps) => {
  const { id, message, failed, action } = item
  const [focused, setFocused] = useState(false)
  const [touched, setTouched] = useState(false)
  const focusedBefore = useRef<HTMLElement | null>(null)
  const held = focused || touched

  useEffect(() => {
    onHold(held)
    return () => onHold(false)
  }, [held, onHold])

  return (
    <div
      className={css.toast}
      onFocus={(event) => {
        setFocused(true)
        focusedBefore.current = event.relatedTarget as HTMLElement | null
      }}
      onBlur={() => setFocused(false)}
      // 指でも、触れると enter、離すと leave が来る
      onPointerEnter={() => setTouched(true)}
      onPointerLeave={() => setTouched(false)}
    >
      {failed && (
        <>
          <WrongIcon className={css.mark} />
          <span className={shared.srOnly}>失敗</span>
        </>
      )}
      <p className={css.message}>{message}</p>
      {action && (
        <button
          type="button"
          className={css.action}
          onClick={() => {
            // 押すとボタンごと消えるので、先にフォーカスを元へ戻す
            focusedBefore.current?.focus({ preventScroll: true })
            action.onClick()
            onClose(id)
          }}
        >
          {action.label}
        </button>
      )}
    </div>
  )
}
