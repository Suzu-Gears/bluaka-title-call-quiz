import type { KeyboardEvent } from 'react'

/** 押し続けた Enter で、次に出たボタンや、戻った先のボタンまで押さない。 */
export const ignoreHeldEnter = (event: KeyboardEvent) => {
  if (event.key === 'Enter' && event.repeat) {
    event.preventDefault()
  }
}
