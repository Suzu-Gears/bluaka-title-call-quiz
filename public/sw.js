/**
 * PWA(ホーム画面起動)専用の Service Worker。
 * main.ts が PWA モードかつ本番ビルドのときだけ登録する。
 *
 * 戦略はキャッシュ優先で統一する。オンラインで起動しても手元のバージョンの
 * まま動き、更新は設定画面のバッジ→「更新を適用」(ページ側がアプリシェルを
 * 入れ替える。appUpdate.ts)でだけ反映される。version.json /
 * cache-manifest.json は更新判定に使うため常に素通しする。
 *
 * インストール時にはアプリの起動に必要な最小セット(index.html・JS/CSS・
 * final.json)を先行キャッシュし、音声・画像は「すべてダウンロード」または
 * 再生時のランタイムキャッシュに任せる。
 * キャッシュ名は設定画面の「すべてダウンロード」(assetCache.ts)と共有する。
 */

const CACHE_NAME = 'bluaka-title-call-quiz-assets-v1'

/** キャッシュに触らず常にネットワークへ流すパス(末尾一致)。 */
const PASSTHROUGH_SUFFIXES = ['/version.json', '/cache-manifest.json', '/sw.js']

/**
 * ページ側の更新処理(appUpdate.ts)が新しいアプリシェルを取り直すときに
 * 付けるクエリ。キャッシュを通さず、保存もしない(保存はページ側が正しい
 * キーで行う)。
 */
const UPDATE_QUERY_PARAM = 'app-update'

/**
 * リダイレクトを経由したレスポンスはナビゲーションへそのまま返せない
 * (iOS Safari は "Response served by service worker has redirections" で
 * 起動を拒否する)。ボディを包み直してリダイレクト情報を落とす。
 */
const stripRedirect = async (response) => {
  if (!response.redirected) {
    return response
  }
  const body = await response.blob()
  return new Response(body, {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
  })
}

const putInCache = async (cache, request, response) => {
  try {
    await cache.put(request, await stripRedirect(response))
  } catch {
    // 保存に失敗しても配信は続ける
  }
}

const scopeUrl = (path) => new URL(path, self.registration.scope).toString()

/** アプリの起動に必要な最小セットを先行キャッシュする。 */
const precacheAppShell = async () => {
  const cache = await caches.open(CACHE_NAME)
  try {
    // すでに入口(スコープ)があるなら上書きしない。sw.js 自体が更新されて
    // インストールし直されたときに、設定画面を通さず新しいバージョンへ
    // 切り替わってしまうのを防ぐ(バージョンの入れ替えはページ側の役目)。
    const hasShell = await cache.match(self.registration.scope)
    const response = hasShell
      ? null
      : await fetch(scopeUrl('index.html'), { cache: 'no-store' })
    if (response?.ok) {
      const shell = await stripRedirect(response)
      // PWA の起動は index.html ではなくスコープ("/")へのナビゲーションになる。
      // index.html だけを保存するとキーが一致せず毎回キャッシュミスして
      // ネットワークから最新を取ってしまい、「更新は設定画面から」という
      // バージョン固定が効かない(更新バッジが出ないまま勝手に更新される)。
      // 同じ内容を両方のキーで保存しておく。
      await cache.put(scopeUrl('index.html'), shell.clone())
      await cache.put(self.registration.scope, shell)
    }
  } catch {
    // 取れなくても登録自体は続ける(ランタイムキャッシュで補う)
  }
  try {
    const manifestResponse = await fetch(
      scopeUrl(`cache-manifest.json?t=${Date.now()}`),
      { cache: 'no-store' },
    )
    if (!manifestResponse.ok) {
      return
    }
    const manifest = await manifestResponse.json()
    const files = Array.isArray(manifest?.files) ? manifest.files : []
    const shellPaths = files
      .map((file) => file?.path)
      // fonts/ も含める。更新直後のページはまだ SW に制御されておらず、
      // フォントの preload はキャッシュを素通りするため、ここで入れないと
      // 「更新を適用」のたびに保存済みから 1 件欠けたままになる。
      .filter(
        (path) =>
          typeof path === 'string' &&
          (path.startsWith('assets/') ||
            path.startsWith('fonts/') ||
            path === 'data/final.json'),
      )
    await Promise.all(
      shellPaths.map(async (path) => {
        const url = scopeUrl(path)
        if (await cache.match(url)) {
          return
        }
        try {
          const response = await fetch(url)
          if (response.ok) {
            await cache.put(url, await stripRedirect(response))
          }
        } catch {
          // 個別の失敗は無視する
        }
      }),
    )
  } catch {
    // マニフェストが無い環境でも登録自体は続ける
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      await precacheAppShell()
      await self.skipWaiting()
    })(),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim())
})

/**
 * アプリの入口(スコープ直下・index.html)へのナビゲーションか。クエリは問わない。
 * 入口は 1 つのページなので、クエリ付き("/?pwa" や共有リンク)で開いても
 * スコープのキャッシュを返す。クエリごとに別キーで保存すると、更新で
 * 入口を差し替えても古い版が残り続けてしまう。
 */
const isEntryNavigation = (request) => {
  if (request.mode !== 'navigate') {
    return false
  }
  const { pathname } = new URL(request.url)
  const scopePath = new URL(self.registration.scope).pathname
  return pathname === scopePath || pathname === `${scopePath}index.html`
}

const cacheFirst = async (request) => {
  const cache = await caches.open(CACHE_NAME)
  const cacheKey = isEntryNavigation(request) ? self.registration.scope : null
  const cached = await cache.match(cacheKey ?? request)
  if (cached) {
    // 過去に保存したリダイレクト済みレスポンスにも備え、配信時にも包み直す
    return request.mode === 'navigate' ? stripRedirect(cached) : cached
  }
  try {
    // <audio> は Range 付きで要求し、サーバーは 206(部分応答)を返す。
    // 206 は Cache Storage に保存できない(cache.put が例外になる)ため、
    // Range を外して全体を取り、200 として保存・応答する。
    // 200 の全体応答は Range 要求への応答としても Chrome / Safari で再生できる。
    // タイトルコールは 1 本十数 KB なので、全体を待っても再生開始はほぼ変わらない。
    const isRangeRequest = request.headers.has('range')
    const response = isRangeRequest
      ? await fetch(request.url, { credentials: 'same-origin' })
      : await fetch(request)
    if (response.status === 200) {
      // キーは URL にする(Range ヘッダー付きの要求をキーとして残さない)
      void putInCache(
        cache,
        cacheKey ?? (isRangeRequest ? request.url : request),
        response.clone(),
      )
    }
    return response
  } catch (error) {
    // オフラインでの画面遷移(起動・リロード)はトップページのキャッシュで受ける
    if (request.mode === 'navigate') {
      const fallback = await cache.match(scopeUrl('index.html'))
      if (fallback) {
        return stripRedirect(fallback)
      }
    }
    throw error
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') {
    return
  }
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) {
    return
  }
  if (PASSTHROUGH_SUFFIXES.some((suffix) => url.pathname.endsWith(suffix))) {
    return
  }
  if (url.searchParams.has(UPDATE_QUERY_PARAM)) {
    return
  }
  event.respondWith(cacheFirst(request))
})
