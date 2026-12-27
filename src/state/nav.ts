import { isObject } from '@/core/json'

import { createStore } from '@/store'

/**
 * 画面の移動。ブラウザの履歴に載せるので、端末の「戻る」がそのまま効く。
 * 挑戦状のリンクと混ざらないよう、画面ごとの URL は作らない。
 */

const SCREENS = [
  'students',
  'setup',
  'challenges',
  'maker',
  'quiz',
  'settings',
] as const
export type Screen = (typeof SCREENS)[number]

interface Place {
  screen: Screen
  /** この画面を開いた画面。直接開いたときは無い。 */
  from?: Screen
  /** maker で作っているクイズの id。 */
  quiz?: string
}

/** 起動したときの画面。 */
const FIRST: Place = { screen: 'students' }

const read = (): Place => {
  const state: unknown = history.state
  return isObject(state) && SCREENS.includes(state.screen as Screen)
    ? (state as unknown as Place)
    : FIRST
}

export const placeStore = createStore<Place>(read())

/** 履歴を戻した後に開く画面。戻った先と違えば、そこを置き換える。 */
let leavingTo: Screen | undefined

window.addEventListener('popstate', () => {
  const place = read()
  const screen = leavingTo ?? place.screen
  leavingTo = undefined
  placeStore.set(place)
  if (screen !== place.screen) {
    replace(screen)
  }
})

export const go = (screen: Screen, quiz?: string): void => {
  const place: Place = { screen, from: placeStore.get().screen, quiz }
  history.pushState(place, '')
  placeStore.set(place)
  window.scrollTo(0, 0)
}

/** 履歴を増やさずに、今の画面を置き換える。 */
export const replace = (screen: Screen): void => {
  const place: Place = { ...placeStore.get(), screen }
  history.replaceState(place, '')
  placeStore.set(place)
  window.scrollTo(0, 0)
}

export const back = (): void => {
  if (placeStore.get().from) {
    history.back()
  } else {
    replace('students')
  }
}

/**
 * 行き先を決めて離れる。違う画面から来たときも、履歴は 1 つ戻す。戻さないと、
 * 遊ぶたびに履歴が増えて、端末の「戻る」でアプリを出られなくなる。
 */
export const leaveTo = (screen: Screen): void => {
  if (placeStore.get().from) {
    leavingTo = screen
    history.back()
  } else {
    replace(screen)
  }
}

/** リンクで開かれた。読み直しても同じリンクを開かないよう、# から後ろを消す。 */
export const enterByLink = (screen: Screen): void => {
  const place: Place = { screen }
  history.replaceState(place, '', location.pathname + location.search)
  placeStore.set(place)
}
