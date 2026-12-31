import { formatBytes } from '@/platform/assetCache'
import { downloadStore, startDownload, stopDownload } from '@/state/downloads'
import { useStore } from '@/store'
import { Button } from '@/ui/Button'
import { ProgressBar } from '@/ui/ProgressBar'
import { Window } from '@/ui/Window'

import css from './Settings.module.css'

export const useDownloadSummary = () => {
  const { size, note } = useStore(downloadStore)
  if (!size) return note ? '確認できません' : '確認中'
  return size.saved < size.total
    ? `${formatBytes(size.saved)} / ${formatBytes(size.total)}`
    : 'ダウンロード済み'
}

/** 音声と画像を端末に入れておき、オフラインでも遊べるようにする。 */
export const DownloadsWindow = ({ onClose }: { onClose: () => void }) => {
  const { size, running, note } = useStore(downloadStore)
  return (
    <Window open title="オフライン用データ" onClose={onClose}>
      <div className={css.window}>
        <ProgressBar
          label="音声と画像"
          value={size?.saved ?? 0}
          max={size?.total ?? 1}
        />
        {(size || !note) && (
          <p className={css.note}>
            {size
              ? `${formatBytes(size.saved)} / ${formatBytes(size.total)}（Wi-Fi推奨）`
              : '確認中'}
          </p>
        )}
        <div className={css.buttons}>
          {running ? (
            <Button variant="plain" onClick={stopDownload}>
              中断する
            </Button>
          ) : (
            <Button
              variant="secondary"
              size="sm"
              disabled={size !== null && size.saved >= size.total}
              onClick={() => void startDownload()}
            >
              すべてダウンロード
            </Button>
          )}
        </div>
        <p role="status" className={css.note} hidden={!note}>
          {note}
        </p>
      </div>
    </Window>
  )
}
