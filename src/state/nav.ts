import { isObject } from '@/core/json'

import { createStore } from '@/store'

/**
 * 画面の移動。ブラウザの履歴に載せるので、端末の「戻る」がそのまま効く。
 * 挑戦状のリンクと混ざらないよう、URL は変えない。
 */

const SCREENS = ['students', 'setup', 'quiz', 'settings'] as const
export type Screen = (typeof SCREENS)[number]

interface Place {
  screen: Screen
  /** この画面を開いた画面。直接開いたときは無い。 */
  from?: Screen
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

window.addEventListener('popstate', () => placeStore.set(read()))

export const go = (screen: Screen): void => {
  const place: Place = { screen, from: placeStore.get().screen }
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
