import { describe, expect, it } from 'vitest'

import { openWeb, Unreadable } from './web'

const PAGE = 'https://a.example/page'

/** 答えを順に返す相手。行った先と、待った時間を記録する。 */
const talkTo = (...answers: (Response | Error)[]) => {
  const requests: string[] = []
  const waits: number[] = []
  const web = openWeb({
    fetch: async (url, init) => {
      requests.push(`${init?.method} ${url}`)
      const answer = answers.shift() ?? new Error('予定より多く来た')
      if (answer instanceof Error) {
        throw answer
      }
      return answer
    },
    sleep: async (ms) => {
      waits.push(ms)
    },
  })
  return { web, requests, waits }
}
const status = (code: number, headers?: Record<string, string>) =>
  new Response(null, { status: code, headers })

describe('無いと、読めなかったを分ける', () => {
  it('404 は無い。リトライしない', async () => {
    const { web, requests } = talkTo(status(404))
    expect(await web.get(PAGE)).toBeNull()
    expect(requests).toHaveLength(1)
  })

  it('5xx は 5 秒後と 20 秒後にリトライし、それでも駄目なら読めなかった', async () => {
    const { web, waits } = talkTo(status(500), status(502), status(503))
    await expect(web.get(PAGE)).rejects.toThrow(Unreadable)
    expect(waits).toEqual([1500, 5000, 20_000])
  })

  it('リトライして読めれば、その中身を返す', async () => {
    const { web } = talkTo(status(503), new Response('ok'))
    const reply = await web.get(PAGE)
    expect(new TextDecoder().decode(reply?.bytes)).toBe('ok')
  })

  it('タイムアウトや切断もリトライし、駄目なら本当の理由を添えて読めなかった', async () => {
    const { web, requests } = talkTo(
      new DOMException('timeout', 'TimeoutError'),
      new TypeError('fetch failed'),
      new TypeError('fetch failed', { cause: new Error('ECONNRESET') }),
    )
    await expect(web.get(PAGE)).rejects.toThrow(
      new Unreadable(`読めません（ECONNRESET）: ${PAGE}`),
    )
    expect(requests).toHaveLength(3)
  })
})

describe('断られたとき', () => {
  it.each([403, 429])(
    '%i の後は、リトライせず、その相手にはもう行かない。ほかの相手には行く',
    async (code) => {
      const { web, requests } = talkTo(status(code), new Response('ok'))
      await expect(web.get(PAGE)).rejects.toThrow(Unreadable)
      await expect(web.get('https://a.example/x')).rejects.toThrow(Unreadable)
      await expect(web.etag('https://a.example/y')).rejects.toThrow(Unreadable)
      expect(await web.get('https://b.example/')).not.toBeNull()
      expect(requests).toEqual([`GET ${PAGE}`, 'GET https://b.example/'])
    },
  )
})

describe('応答しないとき', () => {
  const timeout = () => new DOMException('timeout', 'TimeoutError')

  it('3 回ともタイムアウトなら、その相手にはもう行かない', async () => {
    const { web, requests } = talkTo(timeout(), timeout(), timeout())
    await expect(web.get(PAGE)).rejects.toThrow('timeout')
    await expect(web.get('https://a.example/x')).rejects.toThrow('応答しない')
    expect(requests).toHaveLength(3)
  })

  it('503 が混じっていれば、次の 1 件は試す', async () => {
    const { web, requests } = talkTo(
      ...[timeout(), status(503), timeout()],
      new Response('ok'),
    )
    await expect(web.get(PAGE)).rejects.toThrow(Unreadable)
    expect(await web.get('https://a.example/x')).not.toBeNull()
    expect(requests).toHaveLength(4)
  })
})

describe('ETag', () => {
  it('リトライしない。タイムアウトなら、その相手にはもう行かない', async () => {
    const { web, requests, waits } = talkTo(
      status(503),
      new DOMException('timeout', 'TimeoutError'),
    )
    await expect(web.etag(PAGE)).rejects.toThrow('503')
    await expect(web.etag(PAGE)).rejects.toThrow('timeout')
    await expect(web.etag(PAGE)).rejects.toThrow('応答しない')
    expect(requests).toHaveLength(2)
    expect(waits).toEqual([200, 200])
  })

  it('中身を取らずに、引用符と W/ を除いた値を返す', async () => {
    const { web, requests } = talkTo(
      status(200, { etag: '"0e47"' }),
      status(200, { etag: 'W/"0e47"' }),
    )
    expect(await web.etag(PAGE)).toBe('0e47')
    expect(await web.etag(PAGE)).toBe('0e47')
    expect(requests).toEqual([`HEAD ${PAGE}`, `HEAD ${PAGE}`])
  })

  it('404 は無い', async () => {
    expect(await talkTo(status(404)).web.etag(PAGE)).toBeNull()
  })
})
