import '@/ui/styles.css'

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import { setupAnalytics } from '@/platform/analytics'
import { appUpdater } from '@/platform/appUpdate'
import { resetVoice, stopVoice, unlockOnFirstPress } from '@/platform/voice'
import { openPending, takeLink } from '@/state/arrival'
import {
  adoptWaiting,
  openSavedCatalog,
  refreshCatalog,
  rollStore,
} from '@/state/catalog'
import { placeStore } from '@/state/nav'
import { openRound } from '@/state/quiz'
import { openRecords } from '@/state/records'
import { startSync } from '@/state/sync'

import { App } from './App'
import { heckleInspectors } from './consoleEasterEgg'

/** 裏に回ってからこの時間（ms）が過ぎて戻ったら、新しい生徒データを探す。 */
const RECHECK_AFTER = 60 * 60 * 1000

const isInQuiz = () => placeStore.get().screen === 'quiz'

unlockOnFirstPress()

// 生徒データがそろったとき、入れ替わったときに、記録と途中の回を開き直す
rollStore.subscribe(() => {
  const roll = rollStore.get()
  if (typeof roll !== 'string') {
    openRecords(roll.names)
    openRound()
    startSync()
    openPending()
  }
})

placeStore.subscribe(() => {
  heckleInspectors(isInQuiz())
  if (isInQuiz()) {
    return
  }
  if (placeStore.get().screen === 'settings') {
    // クイズに戻ることがある。声が鳴らなかったことを、覚えておく
    stopVoice()
  } else {
    resetVoice()
  }
  adoptWaiting()
})
// 出題中に読み直したとき
heckleInspectors(isInQuiz())

takeLink()
window.addEventListener('hashchange', takeLink)

openSavedCatalog()
void refreshCatalog(isInQuiz)

let hiddenAt = Infinity
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    hiddenAt = Date.now()
  } else if (Date.now() - hiddenAt > RECHECK_AFTER) {
    void refreshCatalog(isInQuiz)
  }
})

appUpdater.start()
setupAnalytics()

const root = document.getElementById('root')
if (!root) {
  throw new Error('#root がありません')
}
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
