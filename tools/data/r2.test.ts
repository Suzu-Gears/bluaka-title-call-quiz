import { createServer, type RequestListener } from 'node:http'
import type { AddressInfo } from 'node:net'

import { afterEach, describe, expect, it } from 'vitest'

import { openBucket } from './r2'

let stop = () => {}
afterEach(() => stop())

/** 答えを順に返す、にせの R2。 */
const bucketOf = async (...answers: RequestListener[]) => {
  const server = createServer((request, response) =>
    answers.shift()!(request, response),
  )
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  stop = () => {
    server.closeAllConnections()
    server.close()
  }
  const { port } = server.address() as AddressInfo
  return openBucket({
    R2_ENDPOINT: `http://127.0.0.1:${port}`,
    R2_BUCKET_NAME: 'bucket',
    R2_ACCESS_KEY_ID: 'id',
    R2_SECRET_ACCESS_KEY: 'secret',
  })
}

/** 長さだけを先に約束して、途中で切る。 */
const cut: RequestListener = (_, response) => {
  response.writeHead(200, { 'content-length': 10 })
  response.write('12345', () => response.destroy())
}

describe('R2 から取るとき', () => {
  it('ボディが途中で切れたら、リトライする', async () => {
    const bucket = await bucketOf(cut, cut, (_, response) => {
      response.end('1234567890')
    })
    const bytes = await bucket.get('image/10000.webp')
    expect(new TextDecoder().decode(bytes)).toBe('1234567890')
  })

  it('3 回とも切れたら、あきらめる', async () => {
    const bucket = await bucketOf(cut, cut, cut)
    await expect(bucket.get('image/10000.webp')).rejects.toThrow()
  })
})

describe('R2 に置くとき', () => {
  it.each([
    ['新しく置くなら、まだ無いこと', undefined, ['*', undefined]],
    ['上書きするなら、前の中身のままであること', 'abc', [undefined, '"abc"']],
  ])('%sを条件にする', async (_, replacing, expected) => {
    let headers: unknown
    const bucket = await bucketOf((request, response) => {
      headers = [request.headers['if-none-match'], request.headers['if-match']]
      request.resume().on('end', () => response.end())
    })
    await bucket.put('meta/a.json', Buffer.from('{}'), 'text/plain', replacing)
    expect(headers).toEqual(expected)
  })
})
