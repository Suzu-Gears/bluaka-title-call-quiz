import { ASSET_CACHE_NAME, fetchCacheManifest } from '@/lib/assetCache'
import { resolveAssetUrl } from '@/lib/assetPath'
import { readStorage, removeStorage, writeStorage } from '@/lib/safeStorage'

declare const __BUILD_STAMP__: string

/**
 * iOS の PWA などが抱え込む強いキャッシュを強制的に破棄して、
 * 最新ビルドへ更新する仕組み(MediaKeyLogger と同方式)。
 *
 * - ビルドごとに version.json のビルド識別子(ビルド時刻)が変わる
 * - 同じ識別子が JS へ __BUILD_STAMP__ として焼き込まれているので、
 *   「いま実際に動いているビルド」とサーバー上のビルドを直接比較できる
 * - 差があれば、新しいアプリシェルを Cache Storage へ先に揃えてから
 *   index.html を差し替え、リロードする(SW は解除しない。下記)
 * - それでも古いままなら、SW 解除 + アプリシェル削除 + リロードに一度だけ落とす
 * - 通常タブでは黙って適用、PWA では設定画面からの手動適用+バッジ表示
 * - オフライン・取得失敗時は何もしない(手元のキャッシュのまま動き続ける)
 *
 * 通常の更新で SW を解除しない理由:
 * - Chrome では SW 登録がオリジン単位で、PWA と通常タブが同じ SW を共有する。
 *   タブの自動更新で解除すると、PWA は次の起動まで SW を失い、オフラインで
 *   起動できなくなる。
 * - Safari 以外の WebKit(Linux の GNOME Web など)は、最後の SW 登録が
 *   消えると Cache Storage を丸ごと消す。「すべてダウンロード」した音声・
 *   画像が更新のたびに失われる(iOS の Safari では起きないことを確認済み)。
 */

const ATTEMPT_KEY = 'bluaka-title-call-quiz2.app-update-attempt.v1'
const FETCH_TIMEOUT_MS = 5000
/** この時間内に同じバージョンへの更新を再検知したら「反映失敗」とみなして諦める */
const ATTEMPT_TTL_MS = 10 * 60 * 1000

/** いま実行中のビルドの識別子(ビルド時刻のミリ秒文字列。開発時は dev 用の値)。 */
export const getRunningBuildStamp = (): string => __BUILD_STAMP__

export interface ServerVersionInfo {
  /** ビルド識別子(Date.now() の文字列) */
  version: string
  /** package.json のバージョン。旧ビルドの version.json には無いので null 許容 */
  appVersion: string | null
}

const fetchServerVersionInfo = async (): Promise<ServerVersionInfo | null> => {
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)
  try {
    const response = await fetch(
      `${resolveAssetUrl('version.json')}?t=${Date.now()}`,
      { cache: 'no-store', signal: controller.signal },
    )
    if (!response.ok) {
      return null
    }
    const data: unknown = await response.json()
    if (typeof data !== 'object' || data === null || !('version' in data)) {
      return null
    }
    const record = data as { version: unknown; appVersion?: unknown }
    return {
      version: String(record.version),
      appVersion:
        typeof record.appVersion === 'string' && record.appVersion.length > 0
          ? record.appVersion
          : null,
    }
  } catch {
    // オフライン・タイムアウト・パース失敗。すべて「更新なし」として扱う
    return null
  } finally {
    clearTimeout(timeoutId)
  }
}

/**
 * Service Worker を登録する(本番ビルドのみ)。PWA モードかどうかの判定は
 * 呼び出し側の責任。登録済みなら何もしないのと同じで、何度呼んでも安全。
 * キャッシュクリアで SW を解除した後の登録し直しにも使う。
 */
export const registerAppServiceWorker = (): void => {
  if (!import.meta.env.PROD) {
    return
  }
  if (!('serviceWorker' in navigator)) {
    return
  }
  navigator.serviceWorker
    .register(resolveAssetUrl('sw.js'), { updateViaCache: 'none' })
    .catch(() => {
      // 登録に失敗してもアプリ本体は普通に動く
    })
}

const unregisterServiceWorkers = async (): Promise<void> => {
  if (!('serviceWorker' in navigator)) {
    return
  }
  try {
    const registrations = await navigator.serviceWorker.getRegistrations()
    await Promise.all(
      registrations.map((registration) => registration.unregister()),
    )
  } catch {
    // 解除に失敗しても更新自体は続行する
  }
}

/** 設定画面の「キャッシュ削除」「初期化」用。音声・画像も含めて全部消す。 */
export const clearServiceWorkersAndCaches = async (): Promise<void> => {
  await unregisterServiceWorkers()
  if ('caches' in window) {
    try {
      const keys = await caches.keys()
      await Promise.all(keys.map((key) => caches.delete(key)))
    } catch {
      // 削除に失敗しても更新自体は続行する
    }
  }
}

const toPathname = (path: string): string =>
  new URL(resolveAssetUrl(path), window.location.href).pathname

const toAbsoluteUrl = (path: string): string =>
  new URL(resolveAssetUrl(path), window.location.href).toString()

/**
 * 更新で消す対象 = ビルドごとに差し替わるアプリシェル。
 *
 * 「残すものを選ぶ」のではなく「消すものを絞る」ことが重要。ここに挙げたものは
 * すべて、更新処理か SW の precacheAppShell で必ず取り直されるので、
 * 更新後に保存済み件数が目減りしない。逆に、消しても誰も取り直さないファイル
 * (アイコン・og-image・robots.txt・ビルド生成物の JSON など)を消してしまうと、
 * 「すべてダウンロード」をやり直すまで欠けたままになる。
 */
const SHELL_EXACT_PATHS = ['', 'index.html', 'data/final.json'].map(toPathname)
const SHELL_PATH_PREFIXES = ['assets/', 'fonts/'].map(toPathname)

const isAppShellPathname = (pathname: string): boolean =>
  SHELL_EXACT_PATHS.includes(pathname) ||
  SHELL_PATH_PREFIXES.some((prefix) => pathname.startsWith(prefix))

/**
 * 更新処理がネットワークから取り直すときに付けるクエリ。sw.js はこれを
 * 素通しする。素通ししない旧 SW はこの URL をキーにキャッシュへ保存して
 * しまうので、更新の最後に掃除する。
 */
const UPDATE_QUERY_PARAM = 'app-update'

/** 取り直しの同時実行数。対象はふつう数ファイル(初回や大きな更新で百前後)。 */
const SHELL_FETCH_CONCURRENCY = 6

/** cache-manifest.json 上のパスのうち、アプリシェルに当たるもの。 */
const isShellManifestPath = (path: string): boolean =>
  path.startsWith('assets/') ||
  path.startsWith('fonts/') ||
  path === 'data/final.json'

/**
 * ファイル名にハッシュが入っていて、同じ名前なら中身も同じとみなせるもの。
 * キャッシュ済みなら取り直さない。それ以外(fonts/・final.json・index.html)は
 * 名前が変わらないので毎回取り直す。
 */
const isHashedShellPath = (path: string): boolean => path.startsWith('assets/')

/** ネットワークから取り直す。SW のキャッシュを通さず、リダイレクト情報も落とす。 */
const fetchFreshResponse = async (
  path: string,
  version: string,
): Promise<Response> => {
  const url = new URL(toAbsoluteUrl(path))
  url.searchParams.set(UPDATE_QUERY_PARAM, version)
  const response = await fetch(url, { cache: 'no-store' })
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}: ${path}`)
  }
  // リダイレクトを経由したレスポンスはナビゲーションに返せない(iOS が起動を
  // 拒否する)ので、本文とヘッダーだけで包み直して保存する。
  return new Response(await response.blob(), {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
  })
}

/** index.html が読み込む /assets/ のファイルを、マニフェストのパス形式で返す。 */
const listReferencedAssetPaths = (html: string): string[] => {
  const assetsPrefix = toPathname('assets/')
  const basePathname = toPathname('')
  const paths: string[] = []
  for (const match of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
    try {
      const { pathname } = new URL(match[1], window.location.href)
      if (pathname.startsWith(assetsPrefix)) {
        paths.push(pathname.slice(basePathname.length))
      }
    } catch {
      // URL として読めない属性は無視する
    }
  }
  return paths
}

const deleteUpdateQueryEntries = async (cache: Cache): Promise<void> => {
  const requests = await cache.keys()
  await Promise.all(
    requests
      .filter((request) =>
        new URL(request.url).searchParams.has(UPDATE_QUERY_PARAM),
      )
      .map((request) => cache.delete(request)),
  )
}

/**
 * SW を解除せずに、Cache Storage のアプリシェルを指定バージョンへ入れ替える。
 *
 * 1. 新しいシェルをすべてネットワークから取る(キャッシュはまだ触らない)
 * 2. index.html が参照するファイルが揃っていることを確かめる
 * 3. ファイル → final.json → index.html の順で保存する(起動の入口は最後)
 * 4. 新しいマニフェストに無い古いシェルを消す
 *
 * 途中で失敗したら何も変えずに false を返す(古いバージョンのまま動き続ける)。
 * 保存の途中で落ちても、入口の index.html が古いうちは古いシェルが揃っている。
 */
const swapAppShell = async (version: string): Promise<boolean> => {
  if (!('caches' in window)) {
    return false
  }
  try {
    const manifest = await fetchCacheManifest()
    // デプロイの途中など、マニフェストが目当てのバージョンと違うなら見送る
    if (manifest === null || manifest.version !== version) {
      return false
    }
    const cache = await caches.open(ASSET_CACHE_NAME)
    const cachedPathnames = new Set(
      (await cache.keys()).map((request) => new URL(request.url).pathname),
    )
    const shellPaths = manifest.files
      .map((file) => file.path)
      .filter(isShellManifestPath)
    const pathsToFetch = shellPaths.filter(
      (path) =>
        !isHashedShellPath(path) || !cachedPathnames.has(toPathname(path)),
    )

    const indexResponse = await fetchFreshResponse('', version)
    const indexHtml = await indexResponse.clone().text()
    const shellPathSet = new Set(shellPaths)
    if (
      listReferencedAssetPaths(indexHtml).some(
        (path) => !shellPathSet.has(path),
      )
    ) {
      // index.html とマニフェストが別のデプロイのもの
      return false
    }

    const fetched = new Map<string, Response>()
    const queue = [...pathsToFetch]
    const worker = async () => {
      for (let path = queue.shift(); path !== undefined; path = queue.shift()) {
        fetched.set(path, await fetchFreshResponse(path, version))
      }
    }
    await Promise.all(
      Array.from({ length: SHELL_FETCH_CONCURRENCY }, () => worker()),
    )

    const putOrder = [...fetched.keys()].sort(
      (a, b) =>
        Number(a === 'data/final.json') - Number(b === 'data/final.json'),
    )
    for (const path of putOrder) {
      await cache.put(toAbsoluteUrl(path), fetched.get(path) as Response)
    }
    // PWA の起動はスコープ("/")へのナビゲーションなので両方のキーで持つ
    await cache.put(toAbsoluteUrl('index.html'), indexResponse.clone())
    await cache.put(toAbsoluteUrl(''), indexResponse)

    const keepPathnames = new Set([
      ...shellPaths.map(toPathname),
      ...SHELL_EXACT_PATHS,
    ])
    const requests = await cache.keys()
    await Promise.all(
      requests
        .filter((request) => {
          const { pathname, search } = new URL(request.url)
          if (!isAppShellPathname(pathname)) {
            return false
          }
          // クエリ付きの入口("/?pwa" など。旧 SW が別キーで保存したもの)は
          // 古い版のまま残るので消す
          return !keepPathnames.has(pathname) || search !== ''
        })
        .map((request) => cache.delete(request)),
    )
    await deleteUpdateQueryEntries(cache)
    return true
  } catch {
    try {
      await deleteUpdateQueryEntries(await caches.open(ASSET_CACHE_NAME))
    } catch {
      // 掃除できなくても次回の更新で消える
    }
    return false
  }
}

/**
 * 最終手段: Service Worker を解除し、アプリシェル(HTML/JS/CSS・フォント・
 * final.json)だけを消す。入れ替えでも古いままだったときにだけ使う。
 * 「すべてダウンロード」で貯めた音声・画像(合わせて 9MB 超)やアイコン類は
 * 残す(ただし Safari 以外の WebKit は SW 解除でキャッシュを丸ごと消し、
 * そのとき使っていた URL は同じキャッシュへ保存し直せなくなる)。
 *
 * 音声・画像は録り直し(世代)や差し替えでファイル名自体が変わるため、
 * 古いエントリが残っても誤って配信されることはない。同名で中身だけ
 * 差し替えた場合に備え、設定画面の「キャッシュ削除」は全消しのまま残す。
 */
const resetAppShellCaches = async (): Promise<void> => {
  await unregisterServiceWorkers()
  if (!('caches' in window)) {
    return
  }
  try {
    const keys = await caches.keys()
    await Promise.all(
      keys.map(async (key) => {
        const cache = await caches.open(key)
        const requests = await cache.keys()
        await Promise.all(
          requests
            .filter((request) =>
              isAppShellPathname(new URL(request.url).pathname),
            )
            .map((request) => cache.delete(request)),
        )
      }),
    )
  } catch {
    // 削除に失敗しても更新自体は続行する
  }
}

export interface UpdateCheckResult {
  /** 取得できなかった場合は null(オフライン等) */
  info: ServerVersionInfo | null
  available: boolean
}

/** 手動更新用: 更新があるかだけを調べる(適用はしない)。 */
export const checkForUpdate = async (): Promise<UpdateCheckResult> => {
  if (!navigator.onLine) {
    return { info: null, available: false }
  }
  const info = await fetchServerVersionInfo()
  if (info === null) {
    return { info: null, available: false }
  }
  // 開発サーバーでは version.json がプレースホルダーなので常に「最新」とする
  if (import.meta.env.DEV) {
    return { info, available: false }
  }
  return { info, available: info.version !== __BUILD_STAMP__ }
}

/**
 * 同じバージョンへの更新を何段目まで試したか。リロードしても古いままの
 * 環境で無限リロードにならないよう、段を進めて最後は諦める。
 * - swap: シェルの入れ替え(SW に制御されたページ)
 * - reload: ただのリロード(SW に制御されていないページ。ネットワークから読み直す)
 * - reset: SW 解除 + シェル削除(最終手段)
 */
type UpdateStage = 'swap' | 'reload' | 'reset'

interface UpdateAttempt {
  version: string
  stage: UpdateStage
}

const readRecentAttempt = (version: string): UpdateAttempt | null => {
  const raw = readStorage(ATTEMPT_KEY)
  if (raw === null) {
    return null
  }
  try {
    const attempt = JSON.parse(raw) as {
      version?: unknown
      at?: unknown
      stage?: unknown
    }
    if (
      String(attempt.version) !== version ||
      typeof attempt.at !== 'number' ||
      Date.now() - attempt.at >= ATTEMPT_TTL_MS
    ) {
      return null
    }
    // stage の無い旧形式の記録は、旧方式(=reset)を試した後とみなす
    const stage =
      attempt.stage === 'swap' || attempt.stage === 'reload'
        ? attempt.stage
        : 'reset'
    return { version, stage }
  } catch {
    // 壊れた記録は無視して更新を試す
    return null
  }
}

const recordAttempt = (version: string, stage: UpdateStage): void => {
  writeStorage(ATTEMPT_KEY, JSON.stringify({ version, stage, at: Date.now() }))
}

export type ApplyUpdateResult =
  /** リロードを始めた(呼び出し元には基本的に戻らない) */
  | 'reloading'
  /** 取得に失敗した。何も変えていないので、後で試し直せる */
  | 'failed'
  /** すでに最新、または試せる手段を使い切った */
  | 'skipped'

const applyUpdateToVersion = async (
  version: string,
): Promise<ApplyUpdateResult> => {
  const previous = readRecentAttempt(version)
  if (previous?.stage === 'reset') {
    return 'skipped'
  }
  if (previous !== null) {
    // 入れ替え(または読み直し)をしたのに古いまま。最終手段に進む
    recordAttempt(version, 'reset')
    await resetAppShellCaches()
    window.location.reload()
    return 'reloading'
  }
  const controlled =
    'serviceWorker' in navigator && navigator.serviceWorker.controller !== null
  if (!controlled) {
    // キャッシュから配信されていないので、読み直せば新しいものが届く
    recordAttempt(version, 'reload')
    window.location.reload()
    return 'reloading'
  }
  if (!(await swapAppShell(version))) {
    return 'failed'
  }
  recordAttempt(version, 'swap')
  window.location.reload()
  return 'reloading'
}

/** 手動更新用: 最新ビルドのアプリシェルへ入れ替えてリロードする。 */
export const applyUpdateNow = async (): Promise<ApplyUpdateResult> => {
  const info = await fetchServerVersionInfo()
  if (info === null) {
    return 'failed'
  }
  if (info.version === __BUILD_STAMP__) {
    removeStorage(ATTEMPT_KEY)
    return 'skipped'
  }
  return applyUpdateToVersion(info.version)
}

/** 起動時に呼ぶ。更新があればページごとリロードする(戻ってこない場合がある)。 */
export const applyPendingAppUpdate = async (): Promise<void> => {
  if (import.meta.env.DEV) {
    return
  }
  if (!navigator.onLine) {
    return
  }
  const info = await fetchServerVersionInfo()
  if (info === null) {
    return
  }
  if (info.version === __BUILD_STAMP__) {
    removeStorage(ATTEMPT_KEY)
    return
  }
  await applyUpdateToVersion(info.version)
}
