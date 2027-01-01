import { messages } from 'pwa-app-update'
import { useEffect, useState } from 'react'

import { appUpdater } from '@/platform/appUpdate'
import { openDownloads } from '@/state/downloads'
import { changeSettings, settingsStore } from '@/state/settings'
import { linkStore } from '@/state/sync'
import { useStore } from '@/store'
import { Button } from '@/ui/Button'
import { CheckBox } from '@/ui/CheckBox'
import { ListRow } from '@/ui/ListRow'

import { DownloadsWindow, useDownloadSummary } from './DownloadsWindow'
import { Page } from './Page'
import { RecordsWindow, useRecordSummary } from './RecordsWindow'
import { RepairWindow } from './RepairWindow'
import css from './Settings.module.css'
import { useUpdate } from './SettingsButton'
import { SyncWindow, useSyncSummary } from './SyncWindow'
import { VersionWindow } from './VersionWindow'

const WINDOWS = {
  records: RecordsWindow,
  sync: SyncWindow,
  downloads: DownloadsWindow,
  version: VersionWindow,
  repair: RepairWindow,
}

/** 設定。項目を選ぶと、その中身をウィンドウで開く。 */
export const Settings = () => {
  const { isPwa } = appUpdater
  const { offered, applying, latest, note } = useUpdate()
  const { ended } = useStore(linkStore)
  const { showRate } = useStore(settingsStore)
  const { solved } = useRecordSummary()
  const sync = useSyncSummary()
  const downloads = useDownloadSummary()
  const [opened, setOpened] = useState<keyof typeof WINDOWS>()
  const Opened = opened && WINDOWS[opened]

  useEffect(() => {
    if (isPwa) {
      void appUpdater.check()
      openDownloads()
    }
  }, [isPwa])

  return (
    <Page title="設定" noSettings>
      <div className={css.settings}>
        {offered && (
          <div className={css.update}>
            <p role="status">
              {!note || note === messages.available
                ? messages.badgeLabel
                : note}
              {latest && (
                <small>
                  {__APP_VERSION__} → {latest.appVersion}
                </small>
              )}
            </p>
            <Button
              variant="primary"
              size="sm"
              disabled={applying}
              onClick={() => void appUpdater.apply()}
            >
              更新する
            </Button>
          </div>
        )}
        <ListRow
          title="記録"
          note={`正解した生徒 ${solved}`}
          onClick={() => setOpened('records')}
        />
        <ListRow
          title="同期"
          note={sync}
          dot={ended !== undefined}
          onClick={() => setOpened('sync')}
        />
        {isPwa && (
          <ListRow
            title="オフライン用データ"
            note={downloads}
            onClick={() => setOpened('downloads')}
          />
        )}
        <ListRow
          title="バージョン"
          note={`${__APP_VERSION__}${isPwa && latest && !offered ? '（最新）' : ''}`}
          onClick={() => setOpened('version')}
        />
        <ListRow
          title="困ったとき"
          note="キャッシュクリア・データ初期化"
          onClick={() => setOpened('repair')}
        />
        <div className={css.checks}>
          <CheckBox
            label="答えた後に正答率を表示"
            checked={showRate}
            onChange={(showRate) => changeSettings({ showRate })}
          />
        </div>
        {!isPwa && (
          <p className={css.note}>
            ホーム画面に追加すると
            <wbr />
            オフラインでも遊べます。
          </p>
        )}
      </div>
      {Opened && <Opened onClose={() => setOpened(undefined)} />}
    </Page>
  )
}
