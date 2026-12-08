import { createAppUpdater } from 'pwa-app-update'

import { appUpdateConfig } from '../../pwa-app-update.config'

/**
 * アプリの更新(pwa-app-update。ソルバー・tsuzuki・MediaKeyLogger と共通)。
 *
 * - 通常のブラウザタブでは、起動時に黙って最新へ切り替える
 * - PWA(ホーム画面から起動)では SW を登録してキャッシュ優先で動かし、
 *   起動時と設定画面を開いたときに更新を確認して歯車にバッジを出す。
 *   適用は設定画面の「更新を適用」でだけ行う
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
