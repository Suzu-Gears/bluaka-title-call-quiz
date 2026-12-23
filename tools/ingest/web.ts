/** この 1 件だけ読めなかった。ほかの仕事は続け、最後に知らせる。これ以外の例外は、何も書かずに全体を止める。 */
export class Unreadable extends Error {}

export interface Reply {
  bytes: Uint8Array
  /** 引用符と W/ を除いたもの。応答に無ければ空。 */
  etag: string
}

export interface Web {
  /** 404 なら null。それ以外の失敗は Unreadable。 */
  get: (url: string) => Promise<Reply | null>
  /** 中身は取らずに確かめる。1 度に何百件も聞くので、リトライしない。 */
  etag: (url: string) => Promise<string | null>
}

/** 相手の負担にならないように、どのリクエストの前にも空ける。2 つ目からは、失敗した後のリトライ。 */
const GET_DELAYS = [1500, 5000, 20_000]
/** HEAD はヘッダーしか返らないので軽い。生徒の一覧を 1 度開くより少ない数で済む。 */
const HEAD_DELAYS = [200]
const TIMEOUT = 60_000

const wait = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms))

const toReply = async (response: Response): Promise<Reply> => ({
  bytes: new Uint8Array(await response.arrayBuffer()),
  etag: (response.headers.get('etag') ?? '').replace(/^W\/|"/g, ''),
})

/** fetch の例外は「fetch failed」としか言わず、本当の理由は cause にある。 */
const reasonOf = (error: unknown): string => {
  if (!(error instanceof Error)) {
    return String(error)
  }
  return error.cause ? reasonOf(error.cause) : error.message
}

export const openWeb = ({
  fetch = globalThis.fetch,
  sleep = wait,
} = {}): Web => {
  /** 断られた相手（403・429）と、応答しない相手には、この回はもう行かない。 */
  const avoided = new Set<string>()

  const ask = async (url: string, method: 'GET' | 'HEAD') => {
    const response = await fetch(url, {
      method,
      headers: { 'user-agent': 'student-data-updater/1.0' },
      signal: AbortSignal.timeout(TIMEOUT),
    })
    if (response.status === 404) {
      return null
    }
    if (response.status === 403 || response.status === 429) {
      avoided.add(new URL(url).host)
    }
    if (!response.ok) {
      throw new Error(String(response.status))
    }
    return toReply(response)
  }

  const request = async (
    url: string,
    method: 'GET' | 'HEAD',
    delays: number[],
  ) => {
    const { host } = new URL(url)
    let reason =
      'このサイトは拒否したか応答しないので、今回はもうリクエストしない'
    let timeouts = 0
    for (const delay of delays) {
      if (avoided.has(host)) {
        break
      }
      await sleep(delay)
      try {
        return await ask(url, method)
      } catch (error) {
        reason = reasonOf(error)
        if (error instanceof Error && error.name === 'TimeoutError') {
          timeouts++
        }
      }
    }
    // 応答しない相手に 1 件ずつ待つと、いつまでも終わらない
    if (timeouts === delays.length) {
      avoided.add(host)
    }
    throw new Unreadable(`読めません（${reason}）: ${url}`)
  }

  return {
    get: (url) => request(url, 'GET', GET_DELAYS),
    etag: async (url) =>
      (await request(url, 'HEAD', HEAD_DELAYS))?.etag ?? null,
  }
}
