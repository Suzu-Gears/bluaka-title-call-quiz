import { useEffect, useRef, useState } from 'react'

import { clearCaches } from '@/platform/appUpdate'
import { clearStorage } from '@/platform/storage'
import { recheckDownloads } from '@/state/downloads'
import { linkStore } from '@/state/sync'
import { useStore } from '@/store'
import { Button } from '@/ui/Button'
import { ConfirmWindow } from '@/ui/ConfirmWindow'
import { useToast } from '@/ui/Toast'
import { Window } from '@/ui/Window'

import css from './Settings.module.css'

/** 直らないときに、入れ直す手段。 */
export const RepairWindow = ({ onClose }: { onClose: () => void }) => {
  const showToast = useToast()
  const [busy, setBusy] = useState(false)
  const [confirming, setConfirming] = useState<'cache' | 'data'>()
  const { passphrase } = useStore(linkStore)
  /** やめたか。通信を待っている間に、閉じたり離れたりしたらやめる。 */
  const cancelled = useRef(false)
  const cancel = () => {
    cancelled.current = true
  }
  useEffect(() => cancel, [])
  const close = () => {
    cancel()
    setConfirming(undefined)
  }

  /** 消せたら true。消し始めた後にやめても、キャッシュは戻らないので true。 */
  const clear = async () => {
    cancelled.current = false
    const isCancelled = () => cancelled.current
    setBusy(true)
    const cleared = await clearCaches(isCancelled)
    setBusy(false)
    if (cleared) {
      recheckDownloads()
    } else if (!isCancelled()) {
      showToast('通信できないため削除できません', { failed: true })
    }
    return cleared
  }

  const clearOnly = async () => {
    if (await clear()) {
      close()
      showToast('キャッシュを削除しました')
    }
  }

  const reset = async () => {
    if (!(await clear())) return
    if (cancelled.current) {
      showToast('キャッシュを削除しました')
      return
    }
    clearStorage()
    history.replaceState(null, '')
    location.reload()
  }

  return (
    <>
      <Window open title="困ったとき" onClose={onClose}>
        <div className={css.window}>
          <div className={css.buttons}>
            <Button
              variant="secondary"
              size="sm"
              disabled={busy}
              onClick={() => setConfirming('cache')}
            >
              キャッシュクリア
            </Button>
            <Button
              variant="plain"
              disabled={busy}
              onClick={() => setConfirming('data')}
            >
              データ初期化
            </Button>
          </div>
        </div>
      </Window>
      <ConfirmWindow
        open={confirming === 'cache'}
        title="キャッシュクリア"
        action="OK"
        disabled={busy}
        onConfirm={() => void clearOnly()}
        onClose={close}
      >
        <p>
          キャッシュデータを削除し
          <br />
          必要なデータを
          <wbr />
          再度ダウンロードします。
          <br />
          （記録や設定は削除されません）
        </p>
        <small>
          ※オフライン用データも
          <wbr />
          削除されます。
        </small>
        <p>実行しますか？</p>
      </ConfirmWindow>
      <ConfirmWindow
        open={confirming === 'data'}
        title="データ初期化"
        action="OK"
        disabled={busy}
        onConfirm={() => void reset()}
        onClose={close}
      >
        <p>
          記録・設定・挑戦状・{passphrase && <br />}
          作ったクイズ{passphrase && '・同期コード'}を
          <br />
          この端末から削除します。
          <br />
          元に戻せません。
          {passphrase && (
            <>
              <br />
              （クラウドの記録は削除されません）
            </>
          )}
        </p>
        {passphrase && (
          <small>
            ※同期の再開には
            <wbr />
            同期コードが必要です。
          </small>
        )}
        <p>実行しますか？</p>
      </ConfirmWindow>
    </>
  )
}
