import { fileURLToPath, URL } from 'node:url'

import { pwaAppUpdate } from 'pwa-app-update/vite'
import { defineConfig, loadEnv } from 'vite'

import { appUpdateConfig } from './pwa-app-update.config'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return {
    base: env.BASE_PATH || '/',
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },
    // __BUILD_STAMP__ / __APP_VERSION__ の埋め込みと、version.json・
    // cache-manifest.json・sw.js の書き出しは pwa-app-update が行う
    plugins: [pwaAppUpdate({ config: appUpdateConfig })],
  }
})
