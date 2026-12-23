import type { AppUpdateConfig } from 'pwa-app-update'

/**
 * PWA の更新の設定(pwa-app-update)。Vite プラグイン(vite.config.ts)と
 * ページ側(src/lib/appUpdate.ts)の両方がこれを読む。
 *
 * - アプリシェル(更新で入れ替えるもの): バンドル・フォント・final.json
 * - それ以外(音声・画像・アイコンなど)は「すべてダウンロード」や再生時に
 *   保存したものを更新でも消さない。<audio> の Range 要求にも応える
 * - passthrough は、これから足す API と生徒の一覧。keepAssets の対象から外して
 *   おかないと、一度取った応答をキャッシュから返し続ける。使い始める版より先に
 *   配っておき、更新していない端末でも古い応答をつかまないようにする
 * - cacheName と appId は移行前と同じ値。変えると端末のキャッシュと試行記録を失う
 */
export const appUpdateConfig: AppUpdateConfig = {
  appId: 'bluaka-title-call-quiz2',
  cacheName: 'bluaka-title-call-quiz-assets-v1',
  shell: { prefixes: ['assets/', 'fonts/'], paths: ['data/final.json'] },
  keepAssets: { prefixes: [''], rangeRequests: true },
  passthrough: { prefixes: ['api/'], paths: ['data/catalog.json'] },
}
