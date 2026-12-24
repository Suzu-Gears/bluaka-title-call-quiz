import {
  downloadAllAssets,
  fetchCacheManifest,
  readLocalCacheStatus,
} from '@/lib/assetCache'

import { createStore } from '@/store'

const UNKNOWN = '保存の状況が分かりません。通信を確かめてください'

/**
 * 音声と画像を全部保存して、通信なしで遊べるようにする。
 * 時間が掛かるので、設定の画面を離れても続ける。
 */

interface Download {
  /** 端末にある量と全部の量（バイト）。まだ分からなければ null。 */
  size: { saved: number; total: number } | null
  running: boolean
  note: string
}

export const downloadStore = createStore<Download>({
  size: null,
  running: false,
  note: '',
})

const patch = (next: Partial<Download>) =>
  downloadStore.set({ ...downloadStore.get(), ...next })

let abort: AbortController | undefined

/** 端末にどれだけあるかを調べ、全部の一覧を返す。 */
const measure = async () => {
  const manifest = await fetchCacheManifest()
  if (!manifest) {
    patch({ note: UNKNOWN })
    return null
  }
  const { cachedBytes } = await readLocalCacheStatus(manifest)
  const { note } = downloadStore.get()
  patch({
    size: { saved: cachedBytes, total: manifest.totalSize },
    note: note === UNKNOWN ? '' : note,
  })
  return manifest
}

/** 設定を開いたときに呼ぶ。保存の途中なら、進み具合がもう出ている。 */
export const openDownloads = (): void => {
  if (!downloadStore.get().running) {
    void measure()
  }
}

/** 保存したものを消した後に呼ぶ。 */
export const recheckDownloads = (): void => {
  if (!downloadStore.get().running) {
    patch({ note: '' })
    void measure()
  }
}

export const stopDownload = (): void => abort?.abort()

export const startDownload = async (): Promise<void> => {
  if (downloadStore.get().running) {
    return
  }
  patch({ running: true, note: '' })
  abort = new AbortController()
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
      abort.signal,
    )
    patch({
      note: aborted
        ? '途中で止めました。次は続きから保存します'
        : failedCount > 0
          ? `${failedCount}件を保存できませんでした。もう一度お試しください`
          : '全部保存しました',
    })
    await measure()
  } finally {
    patch({ running: false })
  }
}
