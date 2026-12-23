import { mergeProficiency, type ProficiencyMap } from '@/lib/quizProgress'
import type { SyncPayload } from '@/lib/syncClient'

/**
 * クラウドとの合わせ方。
 *
 * 必ず「クラウドを読む → 手元と合わせる → 手元に書き戻す → 足りなければ送る」の
 * 順に進める。読まずに送ると、別の端末が保存した記録を丸ごと上書きしてしまう。
 * 読めなかったときは何も送らず、次の機会に回す。
 */

export interface ProgressSyncDeps {
  /** クラウドの記録。まだ保存が無ければ null。読めなければ例外。 */
  fetchRemote: () => Promise<SyncPayload | null>
  pushRemote: (payload: SyncPayload) => Promise<void>
  getLocal: () => ProficiencyMap
  setLocal: (map: ProficiencyMap) => void
  /**
   * 通信を待つ間に、同期コードの変更や初期化が無かったか。
   * false なら、手元にもクラウドにも何も書かずに終える。
   */
  isCurrent: () => boolean
  now: () => string
}

export type ProgressSyncResult =
  | { status: 'cancelled' }
  | {
      status: 'done'
      /** クラウドにあった記録の更新時刻。記録が無かったら null。 */
      remoteUpdatedAt: string | null
      changedLocal: boolean
      /** 送ったときの更新時刻。送らなかったら null。 */
      pushedAt: string | null
    }

/** 回答の記録がある生徒だけを比べる。0 件の行の有無は差とみなさない。 */
export function hasSameRecords(a: ProficiencyMap, b: ProficiencyMap): boolean {
  const names = new Set([...Object.keys(a), ...Object.keys(b)])
  for (const name of names) {
    const x = a[name]
    const y = b[name]
    if (
      (x?.attempts ?? 0) !== (y?.attempts ?? 0) ||
      (x?.correct ?? 0) !== (y?.correct ?? 0) ||
      (x?.streak ?? 0) !== (y?.streak ?? 0)
    ) {
      return false
    }
  }
  return true
}

export async function syncProgress(
  deps: ProgressSyncDeps,
  options: {
    push: boolean
    /**
     * 送るときに、クラウドにあった更新時刻をそのまま使う。
     * 2.0.x の端末は、クラウドの時刻が手元より新しいと、手元の記録を丸ごと
     * 置き換えようとする。新しい回答が無いのに時刻だけ進めないためのもの。
     */
    keepUpdatedAt?: boolean
  },
): Promise<ProgressSyncResult> {
  const remote = await deps.fetchRemote()
  if (!deps.isCurrent()) {
    return { status: 'cancelled' }
  }

  // 待っている間に答えた分も入るよう、手元の記録は通信の後で読む。
  const local = deps.getLocal()
  const merged = remote ? mergeProficiency(local, remote.proficiency) : local
  const changedLocal = !hasSameRecords(local, merged)
  if (changedLocal) {
    deps.setLocal(merged)
  }

  const needsPush =
    options.push && !hasSameRecords(merged, remote?.proficiency ?? {})
  let pushedAt: string | null = null
  if (needsPush) {
    pushedAt = (options.keepUpdatedAt && remote?.updatedAt) || deps.now()
    await deps.pushRemote({ updatedAt: pushedAt, proficiency: merged })
  }
  return {
    status: 'done',
    remoteUpdatedAt: remote?.updatedAt ?? null,
    changedLocal,
    pushedAt,
  }
}
