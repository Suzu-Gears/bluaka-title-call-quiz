import { createAppUpdater } from 'pwa-app-update'

import { appUpdateConfig } from '../../pwa-app-update.config'

import { assetUrl } from './assets'

/**
 * アプリの更新(pwa-app-update。ソルバー・tsuzuki・MediaKeyLogger と共通)。
 *
 * - 通常のブラウザタブでは、起動時に黙って最新へ切り替える
 * - PWA(ホーム画面から起動)では SW を登録してキャッシュ優先で動かし、
 *   起動時と設定画面を開いたときに更新を確認して歯車にバッジを出す。
 *   適用は設定画面の「更新する」でだけ行う
 * - 更新は新しいアプリシェルを先に Cache Storage へ揃えてから入口を差し替える。
 *   SW は解除しないので、PWA のオフライン起動と保存済みの音声・画像は消えない
 *
 * 状態は appUpdater.getState() / subscribe() で読む(設定画面が表示に使う)。
 */
export const appUpdater = createAppUpdater({
  ...appUpdateConfig,
  buildStamp: __BUILD_STAMP__,
  appVersion: __APP_VERSION__,
  base: import.meta.env.BASE_URL,
  dev: import.meta.env.DEV,
})

/** サーバーに届くか。つながらない Wi-Fi でも、navigator.onLine は true になる。 */
const isReachable = async (): Promise<boolean> => {
  try {
    const response = await fetch(assetUrl('version.json'), {
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    })
    // ログインを求める Wi-Fi は、代わりに HTML を返す
    await response.json()
    return response.ok
  } catch {
    return false
  }
}

/**
 * キャッシュを消して、アプリを取り直す。通信できないときに消すと、次から
 * 開けなくなるので、何もせずに false を返す。確かめている間にやめたときも同じ。
 */
export const clearCaches = async (
  isCancelled = () => false,
): Promise<boolean> => {
  if (!(await isReachable()) || isCancelled()) {
    return false
  }
  await appUpdater.clearCaches()
  return true
}
