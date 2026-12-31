import { fileURLToPath, URL } from 'node:url'
import { stripVTControlCharacters } from 'node:util'

import react from '@vitejs/plugin-react'
import type { Plugin } from 'postcss'
import { pwaAppUpdate } from 'pwa-app-update/vite'
import { createLogger, loadEnv, type Logger } from 'vite'
import { defineConfig } from 'vitest/config'

import { appUpdateConfig } from './pwa-app-update.config'
import { localSync } from './tools/sync/plugin'

/**
 * Cloudflare Pages のビルドログは色の制御文字(ESC[32m など)を解釈せず
 * 文字のまま表示するため、ファイル一覧が文字化けのように見える。
 * Cloudflare 上(CF_PAGES=1)でだけ制御文字を取り除く。手元の色はそのまま。
 */
function plainLogger(): Logger | undefined {
  if (!process.env.CF_PAGES) {
    return undefined
  }
  const logger = createLogger()
  for (const level of ['info', 'warn', 'warnOnce', 'error'] as const) {
    const original = logger[level].bind(logger)
    logger[level] = (msg, options) =>
      original(stripVTControlCharacters(msg), options)
  }
  return logger
}

/**
 * CSS の px を rem に置き換える。広い画面では html の字を大きくして(base.css)、
 * 全体を同じ倍率で拡大する。@media と @container の条件は px のまま。
 */
const pxToRem: Plugin = {
  postcssPlugin: 'px-to-rem',
  Declaration(decl) {
    const { parent } = decl
    // rem の大きさを決めている所
    if (parent && 'selector' in parent && parent.selector === 'html') return
    decl.value = decl.value.replace(
      /(?<![\w.])(\d*\.?\d+)px\b/g,
      (_, size) => `${Number(size) / 16}rem`,
    )
  },
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return {
    base: env.BASE_PATH || '/',
    customLogger: plainLogger(),
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },
    css: { postcss: { plugins: [pxToRem] } },
    // __BUILD_STAMP__ / __APP_VERSION__ の埋め込みと、version.json・
    // cache-manifest.json・sw.js の書き出しは pwa-app-update が行う
    plugins: [react(), pwaAppUpdate({ config: appUpdateConfig }), localSync()],
    test: {
      environment: 'node',
      // ffmpeg と git を動かすので、ほかの仕事と重なると既定の 5 秒を超えることがある
      testTimeout: 30_000,
      hookTimeout: 30_000,
      include: ['{src,server,tools}/**/*.test.ts'],
    },
  }
})
