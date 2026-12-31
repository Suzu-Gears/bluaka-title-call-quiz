import { isObject } from '@/core/json'

/** 同期 API（server/sync.ts）との通信。 */

export type SyncProblem =
  /** 同期コードが、ほかの端末で作り直された。 */
  | 'moved'
  /** 記録が、ほかの端末で消された。 */
  | 'deleted'
  /** 知らない同期コード。 */
  | 'unknown'
  /** 新しい版のアプリが書いた記録がある。 */
  | 'newer'
  /** 間違いが続いたか、混み合っている。 */
  | 'busy'
  /** つながらないか、サーバーの不調。 */
  | 'failed'

export class SyncError extends Error {
  constructor(readonly problem: SyncProblem) {
    super(problem)
  }
}

export const problemOf = (error: unknown): SyncProblem =>
  error instanceof SyncError ? error.problem : 'failed'

type Action = 'open' | 'pull' | 'push' | 'rotate' | 'delete'

export interface Reply {
  /** 保存できなかった。rev と doc は、先に保存されていたもの。 */
  conflict: boolean
  rev: number
  /** まだ何も無ければ空。 */
  doc: string
}

const TIMEOUT = 15_000

const problemFor = (status: number, error: unknown): SyncProblem =>
  status === 410
    ? error === 'moved'
      ? 'moved'
      : 'deleted'
    : status === 401
      ? 'unknown'
      : status === 429
        ? 'busy'
        : 'failed'

export const callSync = async (
  action: Action,
  passphrase: string,
  body: object = {},
): Promise<Reply> => {
  const response = await fetch(
    `${import.meta.env.BASE_URL}api/sync/${action}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${passphrase}`,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT),
    },
  )
  const data: unknown = await response.json()
  if (!isObject(data)) {
    throw new SyncError('failed')
  }
  const conflict = action === 'push' && response.status === 409
  if (!response.ok && !conflict) {
    throw new SyncError(problemFor(response.status, data.error))
  }
  return {
    conflict,
    rev: Number(data.rev),
    doc: typeof data.doc === 'string' ? data.doc : '',
  }
}

/** ブラウザに「送信できた」と思わせるための、中身の無い送信。 */
export const pretendToSubmit = async (): Promise<boolean> => {
  try {
    const url = `${import.meta.env.BASE_URL}api/sync/saved`
    return (await fetch(url, { method: 'POST' })).ok
  } catch {
    return false
  }
}
