import { isObject, isSameJson } from '@/core/json'
import { readLegacy } from '@/core/legacy'
import {
  isOldCode,
  PASSPHRASE_LENGTH,
  passphraseFrom,
  readPassphrase,
} from '@/core/passphrase'
import { joinRecords, mergeRecords, parseRecords } from '@/core/records'
import { fetchOldRecords, hasOwnOldSync } from '@/platform/oldSync'
import {
  clearOldRecords,
  onSavedElsewhere,
  randomBytes,
  readOldText,
  readSaved,
  save,
} from '@/platform/storage'
import {
  callSync,
  problemOf,
  SyncError,
  type SyncProblem,
} from '@/platform/syncApi'

import { createStore } from '@/store'
import { rollStore } from './catalog'
import { placeStore } from './nav'
import { isUnfinished, roundStore } from './quiz'
import {
  hasUnsynced,
  markSynced,
  readRecords,
  resetRecords,
  updateRecords,
} from './records'

/**
 * 端末どうしの記録の同期。
 *
 * 手元の記録が常に正で、同期は裏で追いかける。つながらなくても遊べて、つながった
 * ときに合わせる。合わせ方は core/records.ts、サーバーは server/sync.ts。
 */

/** 端末に残す、同期のつなぎ先。 */
interface Link {
  /** 無ければ、同期していない。 */
  passphrase?: string
  /** 保存先を、まだ作っていない。 */
  fresh?: boolean
  /** 別々に使ってきた記録を、まだつないでいない。 */
  joining?: boolean
  /** 作り直した同期コード。サーバーに届いたと分かるまで、両方を持つ。 */
  next?: string
  lastSyncAt?: number
  /** 同期コードが使えなくなって、同期が止まった。 */
  ended?: 'moved' | 'deleted'
  /** 2.x の同期コード。旧同期先を読むのに使う。 */
  oldCode?: string
  oldReadAt?: number
}

const readLink = (): Link | null => {
  const raw = readSaved('sync')
  return isObject(raw) ? raw : null
}

export const linkStore = createStore<Link>(readLink() ?? {})

export type SyncStatus = 'idle' | 'syncing' | SyncProblem
export const syncStatusStore = createStore<SyncStatus>('idle')

const setLink = (link: Link) => {
  save('sync', link)
  linkStore.set(link)
}

const patchLink = (patch: Partial<Link>) => setLink({ ...readLink(), ...patch })

onSavedElsewhere('sync', () => linkStore.set(readLink() ?? {}))

/** つなぎ先が替わっても、旧同期先は読み続ける。 */
const oldSourceOf = (link: Link | null): Link => ({
  oldCode: link?.oldCode,
  oldReadAt: link?.oldReadAt,
})

/* ---- 1 回の同期 ---- */

/** 途中で同期をやめたか、同期コードが替わった。 */
class Cancelled extends Error {}

const stillLinkedTo = (passphrase: string): Link => {
  const link = readLink()
  if (link?.passphrase !== passphrase) {
    throw new Cancelled()
  }
  return link
}

/** 同期先の文書を、手元の記録に合わせる。返した記録が文書と違えば、送る。 */
const receive = (doc: unknown, joining = false) => {
  const remote = doc === null ? null : parseRecords(doc)
  if (typeof remote === 'string') {
    throw new SyncError(remote === 'newer' ? 'newer' : 'failed')
  }
  const records = updateRecords((mine) =>
    !remote
      ? mine
      : joining
        ? joinRecords(remote, mine)
        : mergeRecords(remote, mine),
  )
  if (!records) {
    throw new SyncError('newer')
  }
  return records
}

/** 作り直した同期コードを届ける。返事が届かなければ、次の同期でもう一度送る。 */
const finishRotation = async (): Promise<void> => {
  const { passphrase, next, fresh } = readLink() ?? {}
  if (!passphrase || !next) {
    return
  }
  if (fresh) {
    await callSync('open', passphrase)
  }
  await callSync('rotate', passphrase, { next })
  stillLinkedTo(passphrase)
  patchLink({ passphrase: next, next: undefined, fresh: undefined })
}

const CONFLICT_LIMIT = 5

const exchange = async (): Promise<void> => {
  await finishRotation()
  const { passphrase, fresh } = readLink() ?? {}
  if (!passphrase) {
    throw new Cancelled()
  }
  let reply = await callSync(fresh ? 'open' : 'pull', passphrase)
  for (let i = 0; i < CONFLICT_LIMIT; i++) {
    const { joining } = stillLinkedTo(passphrase)
    const doc: unknown = reply.doc ? JSON.parse(reply.doc) : null
    const records = receive(doc, joining)
    patchLink({ fresh: undefined, joining: undefined })
    if (isSameJson(records, doc)) {
      markSynced(records)
      return
    }
    reply = await callSync('push', passphrase, {
      rev: reply.rev,
      doc: JSON.stringify(records),
    })
    if (!reply.conflict) {
      stillLinkedTo(passphrase)
      markSynced(records)
      return
    }
  }
  throw new SyncError('busy')
}

/* ---- 旧同期先 ---- */

const DAY = 24 * 60 * 60 * 1000

/** 旧同期先を 1 日 1 回読む。読めなければ、次の機会に読む。 */
const readOldSync = async (): Promise<void> => {
  const { joining, oldCode, oldReadAt = 0 } = readLink() ?? {}
  const roll = rollStore.get()
  if (
    // つなぎ終わるまでは、同期先が 0 に戻した後かどうか分からない
    joining ||
    !oldCode ||
    typeof roll === 'string' ||
    Math.abs(Date.now() - oldReadAt) < DAY
  ) {
    return
  }
  try {
    const legacy = readLegacy(await fetchOldRecords(oldCode), roll.names.find)
    const now = readLink()
    if (now?.joining || now?.oldCode !== oldCode) {
      return
    }
    if (legacy) {
      updateRecords((mine) => mergeRecords(mine, legacy.records))
    }
    patchLink({ oldReadAt: Date.now() })
  } catch {
    // 旧同期先は、いずれ止まる。読めなくても、今の同期には関わらない
  }
}

/* ---- いつ同期するか ---- */

/** 失敗したときに、もう一度試すまでの間（ms）。続くたびに倍にする。 */
const RETRY_FIRST = 10_000
const RETRY_MAX = 5 * 60_000
/** 画面に戻ったとき、前の同期からこれより短ければ飛ばす（ms）。 */
const FRESH_FOR = 60_000

let running: Promise<void> | null = null
let again = false
let failures = 0
let retry: ReturnType<typeof setTimeout> | undefined

const syncOnce = async (): Promise<void> => {
  const before = readLink()?.passphrase
  try {
    await exchange()
    failures = 0
    patchLink({ lastSyncAt: Date.now() })
    syncStatusStore.set('idle')
  } catch (error) {
    if (error instanceof Cancelled) {
      syncStatusStore.set('idle')
      return
    }
    const problem = problemOf(error)
    if (problem === 'moved' || problem === 'deleted') {
      // この同期コードは、もう使えない。手元の記録は残す。
      // 返事を待つ間に別の同期コードにしていれば、そちらはそのまま使う
      const link = readLink()
      if (link?.passphrase === before) {
        setLink({
          ended: problem,
          joining: link?.joining,
          ...(problem === 'moved' && oldSourceOf(link)),
        })
      }
      syncStatusStore.set('idle')
      return
    }
    syncStatusStore.set(problem)
    if (problem === 'failed' || problem === 'busy') {
      const delay = Math.min(RETRY_MAX, RETRY_FIRST * 2 ** failures++)
      retry = setTimeout(() => void syncNow(), delay)
    }
  }
}

/** 今すぐ同期する。同期の途中なら、終わってからもう一度行う。 */
export const syncNow = (): Promise<void> => {
  clearTimeout(retry)
  if (!readLink()?.passphrase) {
    return Promise.resolve()
  }
  again = true
  running ??= (async () => {
    while (again) {
      again = false
      syncStatusStore.set('syncing')
      await syncOnce()
    }
  })().finally(() => (running = null))
  return running
}

const isInRound = () =>
  placeStore.get().screen === 'quiz' && isUnfinished(roundStore.get())

const syncUnsent = () => {
  if (linkStore.get().passphrase && hasUnsynced()) {
    void syncNow()
  }
}

/** 回が終わったときと、途中で離れたときに送る。1 問ごとには送らない。 */
const syncAfterRound = () => {
  if (!isInRound()) {
    syncUnsent()
  }
}

/** 2.x で同期していた人は、同じコードのまま続ける。 */
const takeOver = () => {
  const oldCode = readPassphrase(readOldText('syncCode.v1') ?? '')
  if (readLink() || !oldCode || !isOldCode(oldCode)) {
    return
  }
  setLink(
    // 自分のシートに保存していた人の記録は、断りなく別の所へ送らない
    hasOwnOldSync()
      ? { oldCode }
      : { oldCode, passphrase: oldCode, fresh: true },
  )
}

const catchUp = async () => {
  await syncNow()
  const before = readRecords()
  await readOldSync()
  if (!isSameJson(readRecords(), before)) {
    await syncNow()
  }
}

let started = false

/** 記録を開いた後に呼ぶ。2 回目からは何もしない。 */
export const startSync = (): void => {
  if (started) {
    return
  }
  started = true
  takeOver()
  placeStore.subscribe(syncAfterRound)
  roundStore.subscribe(syncAfterRound)
  window.addEventListener('online', () => void syncNow())
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      // 閉じられる前に、間に合えば送る。間に合わなければ、次に開いたとき
      syncUnsent()
    } else if (Date.now() - (linkStore.get().lastSyncAt ?? 0) > FRESH_FOR) {
      void catchUp()
    }
  })
  void catchUp()
}

/* ---- 設定の画面からの操作 ---- */

const newPassphrase = () => passphraseFrom(randomBytes(PASSPHRASE_LENGTH))

/**
 * 新しくつなぐ。「0に戻す」の回数は同期先ごとに数えるので、ここで 0 にする。
 * つなぐ前の回数を持ち込むと、回数の少ない端末の記録が消える。
 */
const connect = (link: Link) => {
  const wasReset = (readRecords()?.epoch ?? 0) > 0
  if (wasReset) {
    // 2.x の記録は 0 に戻す前のもの。回数を 0 にすると戻ってくるので、ここで手放す
    clearOldRecords()
  }
  updateRecords((records) => ({ ...records, epoch: 0 }))
  setLink({
    ...(!wasReset && oldSourceOf(readLink())),
    ...link,
    joining: true,
  })
}

/** 同期コードを発行して、同期を始める。つながらなければ、後で始まる。 */
export const issuePassphrase = async (): Promise<void> => {
  connect({ passphrase: newPassphrase(), fresh: true })
  await syncNow()
}

/** ほかの端末の同期コードでつなぐ。使えない同期コードなら、理由を返す。 */
export const joinWith = async (
  text: string,
): Promise<'malformed' | SyncProblem | null> => {
  const passphrase = readPassphrase(text)
  if (!passphrase) {
    return 'malformed'
  }
  const link: Link = {
    ...(isOldCode(passphrase) && { oldCode: passphrase, oldReadAt: undefined }),
    passphrase,
  }
  try {
    await callSync('pull', passphrase)
  } catch (error) {
    const problem = problemOf(error)
    if (problem !== 'unknown' || !isOldCode(passphrase)) {
      return problem
    }
    // 2.x の同期コードで、まだどの端末も新しい同期を始めていない。打ち間違いで
    // 空の保存先を作らないよう、旧同期先にあるときだけ作る
    try {
      if ((await fetchOldRecords(passphrase)) === null) {
        return 'unknown'
      }
    } catch {
      return 'failed'
    }
    link.fresh = true
  }
  connect(link)
  await catchUp()
  return null
}

/** 同期コードを作り直す。届いたと分かれば true。届かなければ、後で送り直す。 */
export const rotatePassphrase = async (): Promise<boolean> => {
  const next = readLink()?.next ?? newPassphrase()
  patchLink({ next })
  await syncNow()
  return readLink()?.passphrase === next
}

/** この端末の同期をやめる。手元の記録は残す。 */
export const quitSync = (): void => {
  clearTimeout(retry)
  setLink({})
  syncStatusStore.set('idle')
}

/** クラウドの記録も消して、同期をやめる。消せなければ、何も変えずに false。 */
export const deleteCloud = async (): Promise<boolean> => {
  try {
    await finishRotation()
    const { passphrase } = readLink() ?? {}
    if (passphrase) {
      await callSync('delete', passphrase)
    }
  } catch (error) {
    const problem = problemOf(error)
    if (problem !== 'deleted' && problem !== 'unknown') {
      return false
    }
  }
  quitSync()
  return true
}

/** 記録を 0 に戻す。同期していれば、ほかの端末の記録も 0 に戻る。 */
export const startFromZero = async (): Promise<void> => {
  resetRecords()
  if (readLink()) {
    // 旧同期先から戻ってこないようにする
    patchLink({ oldCode: undefined, oldReadAt: undefined })
  }
  await syncNow()
}
