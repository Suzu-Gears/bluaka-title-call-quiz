import { useSyncExternalStore } from 'react'

import { appUpdater } from '@/lib/appUpdate'
import { go } from '@/state/nav'
import { IconButton } from '@/ui/IconButton'
import { GearIcon } from '@/ui/icons'
import { NotifyDot } from '@/ui/NotifyDot'

import css from './SettingsButton.module.css'

export const useUpdate = () =>
  useSyncExternalStore(appUpdater.subscribe, appUpdater.getState)

/** 設定を開く歯車。アプリの更新があれば点を付ける。 */
export const SettingsButton = () => {
  const { available } = useUpdate()
  return (
    <span className={css.button}>
      <IconButton
        icon={<GearIcon />}
        label="設定"
        onClick={() => go('settings')}
      />
      {available && (
        <span className={css.dot}>
          <NotifyDot />
        </span>
      )}
    </span>
  )
}
