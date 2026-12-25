import { defineConfig } from '@playwright/test'

/**
 * 部品一覧(parts.html)と、アプリの画面(index.html)を、実際のブラウザで
 * 確かめる試験。
 * 端末に入っている Chrome を使うので、ブラウザの取得は要らない。
 */
export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:5199',
    channel: 'chrome',
    viewport: { width: 375, height: 812 },
    deviceScaleFactor: 2,
    hasTouch: true,
    locale: 'ja-JP',
  },
  webServer: {
    command: 'npx vite --port 5199 --strictPort --host 127.0.0.1',
    url: 'http://127.0.0.1:5199/parts.html',
    reuseExistingServer: true,
  },
})
