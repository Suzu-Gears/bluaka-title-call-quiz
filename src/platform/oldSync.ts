import { isObject } from '@/core/json'

import { readOldText } from './storage'

/**
 * 2.x の同期先（GAS とスプレッドシート）。読むだけで、書かない。
 *
 * 更新していない端末は、まだここへ保存している。同期コードを使っていた人の分を
 * ときどき読んで、記録に合わせる。
 */

/** 自分の GAS に保存していたか。 */
export const hasOwnOldSync = (): boolean =>
  Boolean(readOldText('syncEndpoint.v1')?.trim())

/** GAS は、混んでいると 20 秒待たせることがある。 */
const TIMEOUT = 30_000

/** シートにある記録。コードが無ければ null。読めなければ例外。 */
export const fetchOldRecords = async (code: string): Promise<unknown> => {
  const endpoint =
    readOldText('syncEndpoint.v1')?.trim() || import.meta.env.VITE_SYNC_ENDPOINT
  if (!endpoint) {
    return null
  }
  const url = new URL(endpoint)
  url.searchParams.set('code', code)
  const response = await fetch(url, {
    cache: 'no-store',
    signal: AbortSignal.timeout(TIMEOUT),
  })
  const data: unknown = await response.json()
  // 失敗しても HTTP 200 で返り、本文の error で知らせる
  if (!response.ok || !isObject(data) || data.error) {
    throw new Error('旧同期先を読めません')
  }
  if (!data.found) {
    return null
  }
  // コードを発行しただけで、まだ保存していない行は空
  return data.json ? JSON.parse(String(data.json)) : {}
}
