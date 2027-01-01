import type { AppUpdateConfig } from 'pwa-app-update'

/**
 * PWA の更新の設定(pwa-app-update)。Vite プラグイン(vite.config.ts)と
 * ページ側(src/platform/appUpdate.ts)の両方がこれを読む。
 *
 * - アプリシェル(更新で入れ替えるもの)はバンドルだけ
 * - それ以外(音声・画像・残りの字のフォントなど)は、使ったときと「すべてダウンロード」で
 *   保存し、更新でも消さない。<audio> の Range 要求にも応える
 * - passthrough は、Service Worker に保存させないもの。生徒データの控えは、画面が
 *   localStorage に持つ
 * - cacheName と appId は変えない。変えると端末のキャッシュと試行記録を失う
 */
export const appUpdateConfig: AppUpdateConfig = {
  appId: 'bluaka-title-call-quiz2',
  cacheName: 'bluaka-title-call-quiz-assets-v1',
  shell: { prefixes: ['assets/'] },
  keepAssets: { prefixes: [''], rangeRequests: true },
  passthrough: { prefixes: ['api/'], paths: ['data/catalog.json'] },
}
