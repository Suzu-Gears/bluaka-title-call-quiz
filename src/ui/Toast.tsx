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

/** 知らせの置き場所。アプリ全体を 1 つで包む。新しい知らせは、前の知らせと入れ替わる。 */
export const ToastProvider = ({ children }: { children: ReactNode }) => {
  const [item, setItem] = useState<Item>()
  const [hosts, setHosts] = useState<HTMLElement[]>([])
  const lastId = useRef(0)

  const show = useCallback<ShowToast>((message, options) => {
    setItem({ ...options, id: ++lastId.current, message })
  }, [])

  const enter = useCallback((host: HTMLElement) => {
    setHosts((hosts) => [...hosts, host])
    // 次の操作を始めたら「元に戻す」は引っ込める。開いたウィンドウで直している
    // 問題の番号などが、戻すとずれるため
    setItem((item) => (item?.action ? undefined : item))
    return () => setHosts((hosts) => hosts.filter((h) => h !== host))
  }, [])

  // 知らせの中で数えると、ウィンドウの開け閉めで置き場所が変わるたびに
  // 数え直しになり、いつまでも消えない
  useEffect(() => {
    if (!item) return
    const timer = setTimeout(
      () => setItem(undefined),
      item.action ? 6000 : 3000,
    )
    return () => clearTimeout(timer)
  }, [item])

  const toast = item && (
    // 同じ文を続けて出しても読み上げるように、毎回作り直す
    <Toast key={item.id} {...item} onClose={() => setItem(undefined)} />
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

type ToastProps = Omit<Item, 'id'> & { onClose: () => void }

const Toast = ({ message, failed, action, onClose }: ToastProps) => (
  <div className={css.toast}>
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
          onClose()
          action.onClick()
        }}
      >
        {action.label}
      </button>
    )}
  </div>
)
