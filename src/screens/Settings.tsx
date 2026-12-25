import { formatVersionLabel } from 'pwa-app-update'
import { useEffect, useRef, useState, type ChangeEvent } from 'react'

import { masteryOf } from '@/core/records'
import { percentOf } from '@/core/round'
import { appUpdater } from '@/platform/appUpdate'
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
import { exportRecords, importRecords } from '@/state/recordsFile'
import { linkStore, startFromZero } from '@/state/sync'
import { useStore } from '@/store'
import { Button } from '@/ui/Button'
import { FactRow } from '@/ui/FactRow'
import { ProgressBar } from '@/ui/ProgressBar'
import { SectionHead } from '@/ui/SectionHead'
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
          label="名前の入力で正解した生徒"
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
  const inputRef = useRef<HTMLInputElement>(null)
  const [confirming, setConfirming] = useState(false)
  const { passphrase } = useStore(linkStore)
  const close = () => setConfirming(false)

  const load = async ({ target }: ChangeEvent<HTMLInputElement>) => {
    const file = target.files?.[0]
    // 同じファイルを続けて選んでも、もう一度読めるようにする
    target.value = ''
    if (file) {
      const { message, failed } = await importRecords(file, names)
      showToast(message, { failed })
    }
  }

  return (
    <div className={css.buttons}>
      <Button variant="plain" onClick={exportRecords}>
        書き出す
      </Button>
      <Button variant="plain" onClick={() => inputRef.current?.click()}>
        読み込む
      </Button>
      <Button variant="plain" onClick={() => setConfirming(true)}>
        0に戻す
      </Button>
      <input
        ref={inputRef}
        type="file"
        accept=".json,application/json"
        aria-label="記録のファイル"
        hidden
        onChange={(event) => void load(event)}
      />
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
            ? '同期しているすべての端末の記録を消します。元には戻せません。'
            : '記録を全部消します。設定は残ります。元には戻せません。'}
        </p>
      </Window>
    </div>
  )
}

const Version = () => {
  const { builtAt, students } = useRoll()
  const { latest, checked, available, checking, applying, note } = useUpdate()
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
        <FactRow label="アプリの版" value={appUpdater.runningVersionLabel} />
        {isPwa && (
          <FactRow
            label="最新の版"
            value={
              latest
                ? formatVersionLabel(latest.appVersion, latest.version)
                : checked
                  ? '確かめられません'
                  : '確かめています'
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
            更新を確かめる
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
          ホーム画面に追加すると、音声と画像を端末に保存して、通信なしで遊べます。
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
            ? `${formatBytes(size.saved)} / ${formatBytes(size.total)}。Wi-Fiでの保存をおすすめします。`
            : '確かめています'}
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
  const close = () => setConfirming(false)

  const clearCaches = async () => {
    setBusy(true)
    await appUpdater.clearCaches()
    recheckDownloads()
    setBusy(false)
    showToast('キャッシュを消しました')
  }

  const reset = async () => {
    setBusy(true)
    clearStorage()
    await appUpdater.clearCaches()
    history.replaceState(null, '')
    location.reload()
  }

  return (
    <section className={css.section}>
      <SectionHead>困ったとき</SectionHead>
      <p className={css.note}>
        表示や音声がおかしいときは、キャッシュを消してください。記録は消えません。
      </p>
      <div className={css.buttons}>
        <Button
          variant="plain"
          disabled={busy}
          onClick={() => void clearCaches()}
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
          この端末にある記録と設定、挑戦状、作ったクイズを全部消して、始めの状態に戻します。元には戻せません。
          {passphrase && 'クラウドの記録は残ります。'}
        </p>
      </Window>
    </section>
  )
}
