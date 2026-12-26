import { formatVersionLabel } from 'pwa-app-update'
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ChangeEvent,
} from 'react'

import { masteryOf } from '@/core/records'
import { percentOf } from '@/core/round'
import { appUpdater, clearCaches } from '@/platform/appUpdate'
import { formatBytes } from '@/platform/assetCache'
import { clearStorage } from '@/platform/storage'
import {
  downloadStore,
  openDownloads,
  recheckDownloads,
  startDownload,
  stopDownload,
} from '@/state/downloads'
import { totalsStore } from '@/state/records'
import {
  addRecords,
  exportRecords,
  readRecords,
  type LoadedRecords,
} from '@/state/recordsFile'
import { changeSettings, settingsStore } from '@/state/settings'
import { linkStore, startFromZero } from '@/state/sync'
import { useStore } from '@/store'
import { Button } from '@/ui/Button'
import { CheckBox } from '@/ui/CheckBox'
import { FactRow } from '@/ui/FactRow'
import { ProgressBar } from '@/ui/ProgressBar'
import { SectionHead } from '@/ui/SectionHead'
import { TextField } from '@/ui/TextField'
import { useToast } from '@/ui/Toast'
import { Window } from '@/ui/Window'

import { Page } from './Page'
import { useRoll } from './roll'
import css from './Settings.module.css'
import { useUpdate } from './SettingsButton'
import { Sync } from './Sync'

export const Settings = () => (
  <Page title="設定" noSettings>
    <div className={css.settings}>
      <Records />
      <Sync />
      <QuizOptions />
      <Version />
      {appUpdater.isPwa && <Downloads />}
      <Repair />
    </div>
  </Page>
)

const Records = () => {
  const { voiced } = useRoll()
  const totals = useStore(totalsStore)
  const tallies = voiced.map(({ id }) => totals.get(id))
  const count = (test: (mastery: string) => boolean) =>
    tallies.filter((tally) => test(masteryOf(tally))).length
  const correct = tallies.reduce((sum, tally) => sum + (tally?.correct ?? 0), 0)
  const wrong = tallies.reduce((sum, tally) => sum + (tally?.wrong ?? 0), 0)
  const total = correct + wrong
  return (
    <section className={css.section}>
      <SectionHead>記録</SectionHead>
      <dl className={css.facts}>
        <FactRow
          label="正解した生徒"
          value={`${count((m) => m !== 'none')} / ${voiced.length}人`}
        />
        <FactRow
          label="名前入力で正解した生徒"
          value={`${count((m) => m === 'mastered')} / ${voiced.length}人`}
        />
        <FactRow label="答えた数" value={`${total.toLocaleString()}問`} />
        <FactRow
          label="正答率"
          value={total > 0 ? `${percentOf({ correct, total })}%` : '—'}
        />
      </dl>
      <RecordsFile />
    </section>
  )
}

const RecordsFile = () => {
  const { names } = useRoll()
  const showToast = useToast()
  const [confirming, setConfirming] = useState(false)
  const [loading, setLoading] = useState(false)
  /** 読んだ記録。合わせてよいか、確かめている間だけある。 */
  const [loaded, setLoaded] = useState<LoadedRecords>()
  const { passphrase } = useStore(linkStore)
  const close = () => setConfirming(false)
  const closeLoaded = () => setLoaded(undefined)

  const add = ({ records, count }: LoadedRecords) => {
    closeLoaded()
    if (addRecords(records)) {
      showToast(`${count}人の記録を読み込みました`)
    } else {
      showToast('アプリを更新してから読み込んでください', { failed: true })
    }
  }

  return (
    <>
      <div className={css.buttons}>
        <Button variant="plain" onClick={exportRecords}>
          書き出す
        </Button>
        <Button variant="plain" onClick={() => setLoading(true)}>
          読み込む
        </Button>
        <Button variant="plain" onClick={() => setConfirming(true)}>
          0に戻す
        </Button>
      </div>
      <Window
        open={confirming}
        title="記録を0に戻す"
        onClose={close}
        actions={
          <>
            <Button variant="plain" size="md" onClick={close}>
              キャンセル
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                void startFromZero()
                close()
                showToast('記録を0に戻しました')
              }}
            >
              0に戻す
            </Button>
          </>
        }
      >
        <p>
          {passphrase
            ? '同期中のすべての端末の記録を消しますか？'
            : '記録をすべて消しますか？'}
          <br />
          元に戻せません。
        </p>
      </Window>
      {loading && (
        <LoadWindow
          onLoad={(records) => {
            setLoading(false)
            setLoaded(records)
          }}
          onClose={() => setLoading(false)}
        />
      )}
      {loaded && (
        <Window
          open
          title="記録の読み込み"
          onClose={closeLoaded}
          actions={
            <>
              <Button variant="plain" size="md" onClick={closeLoaded}>
                キャンセル
              </Button>
              <Button variant="secondary" onClick={() => add(loaded)}>
                読み込む
              </Button>
            </>
          }
        >
          <p>
            {loaded.count}人の記録を今の記録に追加しますか？
            <br />
            {passphrase && '同期中の端末にも追加されます。'}
            元に戻せません。
          </p>
          {loaded.unknown > 0 && (
            <p>名前が一致しない{loaded.unknown}人は追加されません。</p>
          )}
        </Window>
      )}
    </>
  )
}

/** 書き出したファイルか、2.x でコピーした文字から読む。 */
const LoadWindow = ({
  onLoad,
  onClose,
}: {
  onLoad: (records: LoadedRecords) => void
  onClose: () => void
}) => {
  const { names } = useRoll()
  const showToast = useToast()
  const inputRef = useRef<HTMLInputElement>(null)
  const [text, setText] = useState('')
  const [error, setError] = useState<string>()

  const loadFile = async ({ target }: ChangeEvent<HTMLInputElement>) => {
    const text = await target.files?.[0]?.text().catch(() => '')
    // 同じファイルを続けて選んでも、もう一度読めるようにする
    target.value = ''
    if (text !== undefined) {
      const result = readRecords(text, names)
      if (typeof result === 'string') {
        showToast(result, { failed: true })
      } else {
        onLoad(result)
      }
    }
  }

  const loadText = () => {
    const result = readRecords(text, names)
    if (typeof result === 'string') {
      setError(result)
    } else {
      onLoad(result)
    }
  }

  return (
    <Window
      open
      title="記録の読み込み"
      onClose={onClose}
      actions={
        <Button
          variant="secondary"
          disabled={text.trim() === ''}
          onClick={loadText}
        >
          読み込む
        </Button>
      }
    >
      <div className={css.window}>
        <Button variant="plain" onClick={() => inputRef.current?.click()}>
          ファイルを選ぶ
        </Button>
        <input
          ref={inputRef}
          type="file"
          accept=".json,application/json"
          aria-label="記録のファイル"
          hidden
          onChange={(event) => void loadFile(event)}
        />
        <TextField
          label="コピーした記録を貼り付ける"
          value={text}
          onChange={(value) => {
            setText(value)
            setError(undefined)
          }}
          error={error}
        />
      </div>
    </Window>
  )
}

const watchNetwork = (listener: () => void) => {
  window.addEventListener('online', listener)
  window.addEventListener('offline', listener)
  return () => {
    window.removeEventListener('online', listener)
    window.removeEventListener('offline', listener)
  }
}

const QuizOptions = () => {
  const { showRate } = useStore(settingsStore)
  return (
    <section className={css.section}>
      <SectionHead>クイズ</SectionHead>
      <div className={css.checks}>
        <CheckBox
          label="答えた後に正答率を表示"
          checked={showRate}
          onChange={(showRate) => changeSettings({ showRate })}
        />
      </div>
    </section>
  )
}

const Version = () => {
  const { builtAt, students } = useRoll()
  const { latest, checked, available, checking, applying, note } = useUpdate()
  const online = useSyncExternalStore(watchNetwork, () => navigator.onLine)
  const { isPwa } = appUpdater
  useEffect(() => {
    if (isPwa) {
      void appUpdater.check()
    }
  }, [isPwa])
  return (
    <section className={css.section}>
      <SectionHead>アプリとデータ</SectionHead>
      <dl className={css.facts}>
        <FactRow
          label="ネットワーク"
          value={online ? 'オンライン' : 'オフライン'}
        />
        <FactRow label="アプリの版" value={appUpdater.runningVersionLabel} />
        {isPwa && (
          <FactRow
            label="最新の版"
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
      </dl>
      {isPwa ? (
        <div className={css.buttons}>
          <Button
            variant="plain"
            disabled={checking || applying}
            onClick={() => void appUpdater.check({ showResult: true })}
          >
            更新を確認
          </Button>
          {available && (
            <Button
              variant="secondary"
              size="sm"
              disabled={applying}
              onClick={() => void appUpdater.apply()}
            >
              更新する
            </Button>
          )}
        </div>
      ) : (
        <p className={css.note}>
          ホーム画面に追加するとオフラインでも遊べます。
        </p>
      )}
      {note && (
        <p role="status" className={css.note}>
          {note}
        </p>
      )}
    </section>
  )
}

const Downloads = () => {
  const { size, running, note } = useStore(downloadStore)
  useEffect(openDownloads, [])
  return (
    <section className={css.section}>
      <SectionHead>音声と画像の保存</SectionHead>
      <ProgressBar
        label="端末に保存済み"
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
            止める
          </Button>
        ) : (
          <Button
            variant="secondary"
            size="sm"
            disabled={size !== null && size.saved >= size.total}
            onClick={() => void startDownload()}
          >
            全部保存する
          </Button>
        )}
      </div>
      {note && (
        <p role="status" className={css.note}>
          {note}
        </p>
      )}
    </section>
  )
}

const Repair = () => {
  const showToast = useToast()
  const [busy, setBusy] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const { passphrase } = useStore(linkStore)
  /** 初期化をやめたか。通信を待っている間に、閉じたり離れたりしたらやめる。 */
  const cancelled = useRef(false)
  const cancel = () => {
    cancelled.current = true
  }
  useEffect(() => cancel, [])
  const close = () => {
    cancel()
    setConfirming(false)
  }

  /** 消せたら true。 */
  const clear = async (isCancelled = () => false) => {
    setBusy(true)
    const cleared = await clearCaches(isCancelled)
    setBusy(false)
    if (cleared) {
      recheckDownloads()
    } else if (!isCancelled()) {
      showToast('通信できないときは消せません', { failed: true })
    }
    return cleared
  }

  const clearOnly = async () => {
    if (await clear()) {
      showToast('キャッシュを消しました')
    }
  }

  const reset = async () => {
    cancelled.current = false
    const isCancelled = () => cancelled.current
    if ((await clear(isCancelled)) && !isCancelled()) {
      clearStorage()
      history.replaceState(null, '')
      location.reload()
    }
  }

  return (
    <section className={css.section}>
      <SectionHead>困ったとき</SectionHead>
      <p className={css.note}>キャッシュを消しても記録は残ります。</p>
      <div className={css.buttons}>
        <Button
          variant="plain"
          disabled={busy}
          onClick={() => void clearOnly()}
        >
          キャッシュを消す
        </Button>
        <Button
          variant="plain"
          disabled={busy}
          onClick={() => setConfirming(true)}
        >
          この端末を初期化
        </Button>
      </div>
      <Window
        open={confirming}
        title="この端末を初期化"
        onClose={close}
        actions={
          <>
            <Button variant="plain" size="md" onClick={close}>
              キャンセル
            </Button>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => void reset()}
            >
              初期化する
            </Button>
          </>
        }
      >
        <p>
          記録・設定・クイズをすべて消しますか？
          <br />
          元に戻せません。{passphrase && 'クラウドの記録は残ります。'}
        </p>
      </Window>
    </section>
  )
}
