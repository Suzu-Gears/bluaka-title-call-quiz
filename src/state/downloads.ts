import { measureSavings, saveFiles } from '@/platform/assetCache'

import { createStore } from '@/store'

const UNKNOWN = 'ダウンロードの状況を確認できません。通信状況を確認してください'

/**
 * 音声と画像を端末に全部入れて、通信なしで遊べるようにする。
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

const measure = async () => {
  const savings = await measureSavings()
  if (!savings) {
    patch({ note: UNKNOWN })
    return null
  }
  const { saved, total } = savings
  const { note } = downloadStore.get()
  patch({ size: { saved, total }, note: note === UNKNOWN ? '' : note })
  return savings
}

/** 設定を開いたときに呼ぶ。保存の途中なら、進み具合がもう出ている。 */
export const openDownloads = (): void => {
  if (!downloadStore.get().running) {
    void measure()
  }
}

export const stopDownload = (): void => abort?.abort()

/** 保存したものを消した後に呼ぶ。 */
export const recheckDownloads = (): void => {
  if (downloadStore.get().running) {
    // 続けると、消えた分が抜けたまま「ダウンロードしました」になる
    stopDownload()
  } else {
    patch({ note: '' })
    void measure()
  }
}

export const startDownload = async (): Promise<void> => {
  if (downloadStore.get().running) {
    return
  }
  patch({ running: true, note: '' })
  const { signal } = (abort = new AbortController())
  try {
    const savings = await measure()
    if (!savings) {
      return
    }
    const { saved, total, missing } = savings
    const failed = await saveFiles(
      missing,
      (bytes) => patch({ size: { saved: saved + bytes, total } }),
      signal,
    )
    patch({
      note: signal.aborted
        ? '中断しました。次は続きからダウンロードします'
        : failed > 0
          ? `${failed}件をダウンロードできませんでした。もう一度お試しください`
          : 'ダウンロードしました',
    })
    await measure()
  } finally {
    patch({ running: false })
  }
}
