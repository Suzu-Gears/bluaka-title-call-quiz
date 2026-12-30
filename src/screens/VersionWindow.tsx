import { formatVersionLabel } from 'pwa-app-update'
import { useSyncExternalStore } from 'react'

import { appUpdater } from '@/platform/appUpdate'
import { Button } from '@/ui/Button'
import { FactRow } from '@/ui/FactRow'
import { Window } from '@/ui/Window'

import { useRoll } from './roll'
import css from './Settings.module.css'
import { useUpdate } from './SettingsButton'

const watchNetwork = (listener: () => void) => {
  window.addEventListener('online', listener)
  window.addEventListener('offline', listener)
  return () => {
    window.removeEventListener('online', listener)
    window.removeEventListener('offline', listener)
  }
}

/** 新しいバージョンに替える。無ければ何も出さない。 */
export const UpdateButton = () => {
  const { offered, applying } = useUpdate()
  return (
    offered && (
      <Button
        variant="primary"
        size="sm"
        disabled={applying}
        onClick={() => void appUpdater.apply()}
      >
        更新する
      </Button>
    )
  )
}

export const VersionWindow = ({ onClose }: { onClose: () => void }) => {
  const { builtAt, students } = useRoll()
  const { latest, checked, checking, applying, note } = useUpdate()
  const online = useSyncExternalStore(watchNetwork, () => navigator.onLine)
  const { isPwa, runningVersionLabel } = appUpdater
  return (
    <Window open title="バージョン" onClose={onClose}>
      <div className={css.window}>
        <dl className={css.facts}>
          <FactRow label="現在" value={runningVersionLabel} />
          {isPwa && (
            <FactRow
              label="最新"
              value={
                latest
                  ? formatVersionLabel(latest.appVersion, latest.version)
                  : checked
                    ? '確認できません'
                    : '確認中'
              }
            />
          )}
          <FactRow
            label="生徒のデータ"
            value={`${new Date(builtAt).toLocaleDateString('ja-JP')}（${students.length}人）`}
          />
          <FactRow
            label="ネットワーク"
            value={online ? 'オンライン' : 'オフライン'}
          />
        </dl>
        {isPwa && (
          <div className={css.buttons}>
            <Button
              variant="secondary"
              size="sm"
              disabled={checking || applying}
              onClick={() => void appUpdater.check({ showResult: true })}
            >
              更新を確認
            </Button>
            <UpdateButton />
          </div>
        )}
        <p role="status" className={css.note} hidden={!note}>
          {note}
        </p>
      </div>
    </Window>
  )
}
