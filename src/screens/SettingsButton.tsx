import { useSyncExternalStore } from 'react'

import { appUpdater } from '@/platform/appUpdate'
import { go } from '@/state/nav'
import { linkStore } from '@/state/sync'
import { useStore } from '@/store'
import { IconButton } from '@/ui/IconButton'
import { GearIcon } from '@/ui/icons'
import { NotifyDot } from '@/ui/NotifyDot'

import css from './SettingsButton.module.css'

export const useUpdate = () =>
  useSyncExternalStore(appUpdater.subscribe, appUpdater.getState)

/** 設定を開く歯車。アプリの更新があるか、同期が止まったら点を付ける。 */
export const SettingsButton = () => {
  const { available } = useUpdate()
  const { ended } = useStore(linkStore)
  return (
    <span className={css.button}>
      <IconButton
        icon={<GearIcon />}
        label="設定"
        onClick={() => go('settings')}
      />
      {(available || ended) && (
        <span className={css.dot}>
          <NotifyDot />
        </span>
      )}
    </span>
  )
}
