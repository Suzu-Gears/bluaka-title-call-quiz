import { formatVersionLabel } from 'pwa-app-update'

import { appUpdater } from '@/lib/appUpdate'
import {
  downloadAllAssets,
  fetchCacheManifest,
  formatBytes,
  readLocalCacheStatus,
  type CacheManifest,
} from '@/lib/assetCache'
import { closeOnBackdropClick } from '@/lib/uiState'

/** このアプリが localStorage に保存しているデータかどうか(初期化の対象判定)。 */
const isAppStorageKey = (key: string): boolean =>
  key.startsWith('bluaka-title-call-quiz')

const removeAllAppStorage = (): void => {
  try {
    const keys = Object.keys(localStorage).filter(isAppStorageKey)
    keys.forEach((key) => localStorage.removeItem(key))
  } catch {
    // ストレージにアクセスできない環境では何もしない
  }
}

/**
 * 設定画面(歯車)。ステータス確認・アップデート・全データダウンロード・
 * キャッシュ削除・初期化を手動で行えるようにする。更新とダウンロードは
 * PWA(ホーム画面から起動)のときだけ表示する(通常のタブは起動時に自動更新)。
 */
export const setupSettings = (): void => {
  const openButton = document.getElementById(
    'settings-open',
  ) as HTMLButtonElement | null
  const badge = document.getElementById('settings-badge')
  const dialog = document.getElementById(
    'settings-dialog',
  ) as HTMLDialogElement | null
  const closeButton = document.getElementById('settings-dialog-close')
  const networkState = document.getElementById('settings-network-state')
  const currentVersionText = document.getElementById('settings-current-version')
  const latestVersionText = document.getElementById('settings-latest-version')
  const updateNote = document.getElementById('settings-update-note')
  const downloadStatusText = document.getElementById('settings-download-status')
  const cacheStatusText = document.getElementById('settings-cache-status')
  const resetStatusText = document.getElementById('settings-reset-status')
  const checkUpdateButton = document.getElementById(
    'settings-check-update',
  ) as HTMLButtonElement | null
  const updateButtonBadge = document.getElementById(
    'settings-update-button-badge',
  )
  const applyUpdateButton = document.getElementById(
    'settings-apply-update',
  ) as HTMLButtonElement | null
  const cacheSizeLine = document.getElementById('settings-cache-size-line')
  const downloadProgress = document.getElementById('settings-download-progress')
  const downloadProgressBar = document.getElementById(
    'settings-download-progress-bar',
  ) as HTMLProgressElement | null
  const downloadProgressText = document.getElementById(
    'settings-download-progress-text',
  )
  const downloadAllButton = document.getElementById(
    'settings-download-all',
  ) as HTMLButtonElement | null
  const cancelDownloadButton = document.getElementById(
    'settings-cancel-download',
  ) as HTMLButtonElement | null
  const clearCacheButton = document.getElementById(
    'settings-clear-cache',
  ) as HTMLButtonElement | null
  const resetButton = document.getElementById(
    'settings-reset-app',
  ) as HTMLButtonElement | null

  if (!openButton || !dialog) {
    return
  }

  // 歯車は常時表示し、PWA(ホーム画面追加)でしか意味を持たないセクション
  // (更新・全データダウンロード)だけを出し分ける。Web版の通常タブは
  // 起動時に自動更新され、Service Worker も使わないため。
  const pwa = appUpdater.isPwa
  const { messages } = appUpdater
  openButton.hidden = false
  dialog.querySelectorAll<HTMLElement>('.pwa-only').forEach((element) => {
    element.hidden = !pwa
  })
  dialog.querySelectorAll<HTMLElement>('.web-only').forEach((element) => {
    element.hidden = pwa
  })
  // キャッシュ(Service Worker + Cache Storage)は PWA の仕組みなので、
  // Web版では通常不要。ただし SW 登録はオリジン単位のため、過去に PWA を
  // 使った端末では通常タブも残った SW に支配される。その残骸がある場合に
  // 限り、Web版でもクリア手段を見せる。
  if (!pwa) {
    dialog.querySelectorAll<HTMLElement>('.cache-section').forEach((el) => {
      el.hidden = true
    })
    void appUpdater.hasServiceWorkerOrCaches().then((leftovers) => {
      if (leftovers) {
        dialog.querySelectorAll<HTMLElement>('.cache-section').forEach((el) => {
          el.hidden = false
        })
      }
    })
  }

  const setElementText = (element: HTMLElement | null, message: string) => {
    if (element) {
      element.textContent = message
    }
  }
  // 操作結果は各セクションの直下に出す(最下部だと見えないため)
  const setDownloadStatus = (message: string) =>
    setElementText(downloadStatusText, message)
  const setCacheStatus = (message: string) =>
    setElementText(cacheStatusText, message)
  const setResetStatus = (message: string) =>
    setElementText(resetStatusText, message)

  const setUpdateNote = (message: string) => {
    if (updateNote) {
      updateNote.textContent = message
      updateNote.hidden = message.length === 0
    }
  }

  // --- ステータス欄 -------------------------------------------------------

  if (currentVersionText) {
    currentVersionText.textContent = appUpdater.runningVersionLabel
  }

  const renderNetworkState = () => {
    if (networkState) {
      networkState.textContent = navigator.onLine ? 'オンライン' : 'オフライン'
    }
  }
  renderNetworkState()
  window.addEventListener('online', renderNetworkState)
  window.addEventListener('offline', renderNetworkState)

  // --- アップデート -------------------------------------------------------

  // 確認・適用は pwa-app-update が行い、ここでは状態を表示するだけ
  const renderUpdateState = () => {
    const state = appUpdater.getState()
    if (latestVersionText) {
      latestVersionText.textContent = state.latest
        ? formatVersionLabel(state.latest.appVersion, state.latest.version)
        : state.checked
          ? messages.latestUnknown
          : messages.latestChecking
    }
    if (badge) {
      badge.hidden = !state.available
    }
    if (updateButtonBadge) {
      updateButtonBadge.hidden = !state.available
    }
    if (applyUpdateButton) {
      applyUpdateButton.hidden = !state.available
      applyUpdateButton.disabled = state.applying
    }
    if (checkUpdateButton) {
      checkUpdateButton.disabled = state.checking || state.applying
    }
    setUpdateNote(state.note)
  }
  appUpdater.subscribe(renderUpdateState)
  renderUpdateState()

  checkUpdateButton?.addEventListener('click', () => {
    void appUpdater.check({ showResult: true })
  })

  applyUpdateButton?.addEventListener('click', () => {
    // 成功するとリロードされる。失敗の文言は状態の note に入る
    void appUpdater.apply()
  })

  // --- データのダウンロード -----------------------------------------------

  let manifest: CacheManifest | null = null
  let isDownloading = false
  let downloadAbortController: AbortController | null = null

  const renderCacheSizeLine = async () => {
    if (!cacheSizeLine) {
      return
    }
    manifest ??= await fetchCacheManifest()
    if (!manifest) {
      cacheSizeLine.textContent =
        'データサイズを取得できませんでした（オフラインの可能性があります）。'
      return
    }
    const local = await readLocalCacheStatus(manifest)
    cacheSizeLine.textContent =
      `全データ: 約${formatBytes(manifest.totalSize)}（${manifest.files.length} ファイル） / ` +
      `端末に保存済み: ${formatBytes(local.cachedBytes)}（${local.cachedFileCount} ファイル）`
  }

  const setDownloadProgress = (
    doneBytes: number,
    totalBytes: number,
    visible: boolean,
  ) => {
    if (downloadProgress) {
      downloadProgress.hidden = !visible
    }
    if (!visible) {
      return
    }
    const ratio = totalBytes > 0 ? doneBytes / totalBytes : 0
    if (downloadProgressBar) {
      downloadProgressBar.value = Math.min(1, ratio)
    }
    if (downloadProgressText) {
      downloadProgressText.textContent = `${formatBytes(doneBytes)} / ${formatBytes(totalBytes)}（${Math.floor(ratio * 100)}%）`
    }
  }

  downloadAllButton?.addEventListener('click', () => {
    void (async () => {
      if (isDownloading) {
        return
      }
      manifest ??= await fetchCacheManifest()
      if (!manifest) {
        setDownloadStatus(
          'ファイル一覧を取得できませんでした。通信環境を確認してください。',
        )
        return
      }
      isDownloading = true
      downloadAllButton.disabled = true
      downloadAbortController = new AbortController()
      setDownloadStatus('保存状況を確認しています...')
      try {
        const result = await downloadAllAssets(
          manifest,
          (progress) => {
            // 不足分がある場合にだけ呼ばれる。ここで初めてバーとキャンセルを出す
            if (cancelDownloadButton?.hidden) {
              cancelDownloadButton.hidden = false
              cancelDownloadButton.disabled = false
              setDownloadStatus('ダウンロードしています...')
            }
            setDownloadProgress(progress.doneBytes, progress.totalBytes, true)
          },
          downloadAbortController.signal,
        )
        if (result.aborted) {
          setDownloadStatus(
            'ダウンロードをキャンセルしました。保存済みの分は残っており、次回は続きから再開します。',
          )
        } else if (result.plannedCount === 0) {
          setDownloadStatus('すべて保存済みです。')
        } else {
          setDownloadStatus(
            result.ok
              ? 'すべてのデータを保存しました。'
              : `${result.failedCount} 件のファイルを取得できませんでした。あとでもう一度お試しください。`,
          )
        }
      } finally {
        isDownloading = false
        downloadAbortController = null
        downloadAllButton.disabled = false
        if (cancelDownloadButton) {
          cancelDownloadButton.hidden = true
        }
        setDownloadProgress(0, 0, false)
        void renderCacheSizeLine()
      }
    })()
  })

  cancelDownloadButton?.addEventListener('click', () => {
    // 二度押し防止。ボタン自体はダウンロード終了処理(finally)で隠す
    cancelDownloadButton.disabled = true
    downloadAbortController?.abort()
  })

  // --- キャッシュ・初期化 ---------------------------------------------------

  clearCacheButton?.addEventListener('click', () => {
    void (async () => {
      clearCacheButton.disabled = true
      setCacheStatus(messages.clearingCache)
      // PWA ではオフラインで起動できるよう、その場で SW を登録し直す
      // (Web版は残骸の掃除が目的なので登録しない)
      await appUpdater.clearCaches()
      setCacheStatus(messages.cacheCleared)
      clearCacheButton.disabled = false
      void renderCacheSizeLine()
    })()
  })

  resetButton?.addEventListener('click', () => {
    const confirmed = window.confirm(
      '進捗(クイズの正答記録)や設定をこの端末からすべて削除して、初期状態に戻します。\nクラウドに保存した記録は消えません（同じ同期コードを入れると戻ります）。\nこの操作は取り消せません。よろしいですか？',
    )
    if (!confirmed) {
      return
    }
    void (async () => {
      resetButton.disabled = true
      setResetStatus('初期化しています...')
      removeAllAppStorage()
      await appUpdater.clearCaches()
      window.location.reload()
    })()
  })

  // --- 開閉 ----------------------------------------------------------------

  openButton.addEventListener('click', () => {
    setDownloadStatus('')
    setCacheStatus('')
    setResetStatus('')
    renderNetworkState()
    dialog.showModal()
    // showModal は最初のフォーカス可能要素(×ボタン)へフォーカスを移し、
    // iOS でフォーカスリングが表示されてしまうため、ダイアログ自体へ移す。
    dialog.focus({ preventScroll: true })
    // 開くたびに最新情報へ更新する(結果メッセージは出さない)
    if (pwa) {
      void appUpdater.check()
      void renderCacheSizeLine()
    }
  })
  closeButton?.addEventListener('click', () => {
    dialog.close()
  })
  // ダイアログの外(バックドロップ)をタップしたら閉じる。
  // 外側クリックは target がダイアログ自身になるため、座標が内容領域の
  // 外にあるときだけ閉じる(パディング部分のタップでは閉じない)。
  closeOnBackdropClick(dialog)

  // 起動時の更新の確認は main.ts の appUpdater.start() が行う
}
