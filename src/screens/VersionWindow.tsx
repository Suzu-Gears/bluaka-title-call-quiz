import { useSyncExternalStore } from 'react'

import { appUpdater } from '@/platform/appUpdate'
import { FactRow } from '@/ui/FactRow'
import { Window } from '@/ui/Window'

import { useRoll } from './roll'
import css from './Settings.module.css'

const watchNetwork = (listener: () => void) => {
  window.addEventListener('online', listener)
  window.addEventListener('offline', listener)
  return () => {
    window.removeEventListener('online', listener)
    window.removeEventListener('offline', listener)
  }
}

export const VersionWindow = ({ onClose }: { onClose: () => void }) => {
  const { builtAt, students } = useRoll()
  const online = useSyncExternalStore(watchNetwork, () => navigator.onLine)
  return (
    <Window open title="バージョン" onClose={onClose}>
      <div className={css.window}>
        <dl className={css.facts}>
          <FactRow label="アプリ" value={appUpdater.runningVersionLabel} />
          <FactRow
            label="生徒のデータ"
            value={`${new Date(builtAt).toLocaleDateString('ja-JP')}（${students.length}人）`}
          />
          <FactRow
            label="ネットワーク"
            value={online ? 'オンライン' : 'オフライン'}
          />
        </dl>
      </div>
    </Window>
  )
}
