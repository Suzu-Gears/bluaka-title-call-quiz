import { formatVersionLabel } from 'pwa-app-update'
import { useEffect, useRef, useState } from 'react'

import { masteryOf } from '@/core/records'
import { appUpdater } from '@/lib/appUpdate'
import {
  downloadAllAssets,
  fetchCacheManifest,
  formatBytes,
  readLocalCacheStatus,
} from '@/lib/assetCache'
import { clearStorage } from '@/platform/storage'
import { totalsStore } from '@/state/records'
import { changeSettings, settingsStore } from '@/state/settings'
import { useStore } from '@/store'
import { Button } from '@/ui/Button'
import { FactRow } from '@/ui/FactRow'
import { ProgressBar } from '@/ui/ProgressBar'
import { SectionHead } from '@/ui/SectionHead'
import { Segment } from '@/ui/Segment'
import { useToast } from '@/ui/Toast'
import { Window } from '@/ui/Window'

import { Page } from './Page'
import { useRoll } from './roll'
import css from './Settings.module.css'
import { useUpdate } from './SettingsButton'

export const Settings = () => (
  <Page title="設定" noSettings>
    <div className={css.settings}>
      <CardShape />
      <Records />
      <Version />
      {appUpdater.isPwa && <Downloads />}
      <Repair />
    </div>
  </Page>
)

/** どちらの形にするか決まったら消す。 */
const CardShape = () => {
  const { slantedCards } = useStore(settingsStore)
  return (
    <section className={css.section}>
      <SectionHead>4択のカード（見比べ用）</SectionHead>
      <Segment
        label="4択のカードの形"
        options={[
          { value: 'upright', label: '今の形' },
          { value: 'slanted', label: '平行四辺形' },
        ]}
        value={slantedCards ? 'slanted' : 'upright'}
        onChange={(shape) =>
          changeSettings({ slantedCards: shape === 'slanted' })
        }
      />
    </section>
  )
}

const Records = () => {
  const { voiced } = useRoll()
  const totals = useStore(totalsStore)
  const tallies = voiced.map(({ id }) => totals.get(id))
  const count = (test: (mastery: string) => boolean) =>
    tallies.filter((tally) => test(masteryOf(tally))).length
  const correct = tallies.reduce((sum, tally) => sum + (tally?.correct ?? 0), 0)
  const wrong = tallies.reduce((sum, tally) => sum + (tally?.wrong ?? 0), 0)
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
        <FactRow
          label="答えた数"
          value={`${(correct + wrong).toLocaleString()}問`}
        />
        <FactRow
          label="正答率"
          value={
            correct + wrong > 0
              ? `${Math.round((correct / (correct + wrong)) * 100)}%`
              : '—'
          }
        />
      </dl>
    </section>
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

interface Download {
  /** 端末にある量と全部の量（バイト）。分からなければ null。 */
  size: { saved: number; total: number } | null
  running: boolean
  note: string
}

const Downloads = () => {
  const [{ size, running, note }, setState] = useState<Download>({
    size: null,
    running: false,
    note: '',
  })
  const patch = (next: Partial<Download>) =>
    setState((state) => ({ ...state, ...next }))
  const abort = useRef<AbortController>()

  const measure = async () => {
    const manifest = await fetchCacheManifest()
    if (!manifest) {
      patch({ note: '保存の状況が分かりません。通信を確かめてください' })
      return null
    }
    const { cachedBytes } = await readLocalCacheStatus(manifest)
    patch({ size: { saved: cachedBytes, total: manifest.totalSize } })
    return manifest
  }

  useEffect(() => {
    void measure()
    return () => abort.current?.abort()
  }, [])

  const download = async () => {
    patch({ running: true, note: '' })
    abort.current = new AbortController()
    try {
      const manifest = await measure()
      if (!manifest) {
        return
      }
      const { aborted, failedCount } = await downloadAllAssets(
        manifest,
        ({ doneBytes, totalBytes }) =>
          patch({
            size: {
              saved: manifest.totalSize - totalBytes + doneBytes,
              total: manifest.totalSize,
            },
          }),
        abort.current.signal,
      )
      patch({
        note: aborted
          ? '途中で止めました。次は続きから保存します'
          : failedCount > 0
            ? `${failedCount}件を保存できませんでした。もう一度お試しください`
            : '全部保存しました',
      })
      void measure()
    } finally {
      patch({ running: false })
    }
  }

  return (
    <section className={css.section}>
      <SectionHead>音声と画像の保存</SectionHead>
      <ProgressBar
        label="端末に保存済み"
        value={size?.saved ?? 0}
        max={size?.total ?? 1}
      />
      <p className={css.note}>
        {size
          ? `${formatBytes(size.saved)} / ${formatBytes(size.total)}。Wi-Fiでの保存をおすすめします。`
          : '確かめています'}
      </p>
      <div className={css.buttons}>
        {running ? (
          <Button variant="plain" onClick={() => abort.current?.abort()}>
            止める
          </Button>
        ) : (
          <Button
            variant="secondary"
            size="sm"
            disabled={size !== null && size.saved >= size.total}
            onClick={() => void download()}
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

  const clearCaches = async () => {
    setBusy(true)
    await appUpdater.clearCaches()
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
        onClose={() => setConfirming(false)}
        actions={
          <>
            <Button
              variant="plain"
              size="md"
              onClick={() => setConfirming(false)}
            >
              やめる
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
          この端末にある記録と設定を全部消して、始めの状態に戻します。元には戻せません。
        </p>
      </Window>
    </section>
  )
}
