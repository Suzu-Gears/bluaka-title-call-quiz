import { describe, expect, it } from 'vitest'

import { openLocalD1 } from '../tools/sync/localD1'
import { handleSync, type Database } from './sync'

const A = 'aaaa1111bbbb2222'
const B = 'cccc3333dddd4444'
const HOUR = 60 * 60 * 1000

const connect = (db: Database | undefined = openLocalD1()) => {
  const call = async (
    action: string,
    passphrase: string,
    body: object = {},
    { ip = '192.0.2.1', now = 0, method = 'POST' } = {},
  ) => {
    const response = await handleSync(
      new Request(`https://example.com/api/sync/${action}`, {
        method,
        headers: {
          Authorization: `Bearer ${passphrase}`,
          'CF-Connecting-IP': ip,
        },
        body: method === 'POST' ? JSON.stringify(body) : undefined,
      }),
      action,
      db,
      now,
    )
    const text = await response.text()
    return { status: response.status, ...(text ? JSON.parse(text) : {}) }
  }
  return { call, db }
}

describe('保存先', () => {
  it('作って、保存して、取れる。もう一度作っても中身は残る', async () => {
    const { call } = connect()
    expect(await call('open', A)).toEqual({ status: 200, rev: 0, doc: '' })
    expect(await call('push', A, { rev: 0, doc: 'x' })).toMatchObject({
      status: 200,
      rev: 1,
    })
    const saved = { status: 200, rev: 1, doc: 'x' }
    expect(await call('pull', A)).toEqual(saved)
    expect(await call('open', A)).toEqual(saved)
  })

  it('ほかの端末が先に保存していたら、保存せずに今の文書を返す', async () => {
    const { call } = connect()
    await call('open', A)
    await call('push', A, { rev: 0, doc: 'first' })
    expect(await call('push', A, { rev: 0, doc: 'second' })).toEqual({
      status: 409,
      rev: 1,
      doc: 'first',
    })
  })

  it('知らない同期コードでは、読むことも書くこともできない', async () => {
    const { call } = connect()
    for (const action of ['pull', 'push', 'rotate', 'delete']) {
      expect(await call(action, A, { rev: 0, doc: 'x', next: B })).toEqual({
        status: 401,
        error: 'unknown',
      })
    }
    expect((await call('open', 'short')).status).toBe(401)
  })

  it('同期コードそのものは、どこにも残さない', async () => {
    const { call, db } = connect()
    await call('open', A)
    const row = await db!.prepare('SELECT * FROM sync_docs').first()
    expect(JSON.stringify(row)).not.toContain(A)
  })

  it('空の文書や大きすぎる文書では、上書きしない', async () => {
    const { call } = connect()
    await call('open', A)
    await call('push', A, { rev: 0, doc: 'x' })
    expect((await call('push', A, { rev: 1, doc: '' })).status).toBe(400)
    const huge = 'x'.repeat(1_000_001)
    expect((await call('push', A, { rev: 1, doc: huge })).status).toBe(413)
    expect((await call('pull', A)).doc).toBe('x')
  })

  it('D1 が割り当てられていなければ、503 を返す', async () => {
    const response = await handleSync(
      new Request('https://example.com/', { method: 'POST' }),
      'pull',
      undefined,
    )
    expect(response.status).toBe(503)
  })

  it('GET では何もしない', async () => {
    const { call } = connect()
    expect((await call('pull', A, {}, { method: 'GET' })).status).toBe(405)
  })
})

describe('同期コードを替える', () => {
  it('文書は新しい同期コードへ移り、古い同期コードでは替わったと分かる', async () => {
    const { call } = connect()
    await call('open', A)
    await call('push', A, { rev: 0, doc: 'x' })
    expect((await call('rotate', A, { next: B })).status).toBe(200)
    expect(await call('pull', B)).toEqual({ status: 200, rev: 1, doc: 'x' })
    const moved = { status: 410, error: 'moved' }
    expect(await call('pull', A)).toEqual(moved)
    expect(await call('open', A)).toEqual(moved)
    expect(await call('push', A, { rev: 1, doc: 'y' })).toEqual(moved)
  })

  it('返事が届かずにもう一度送っても、同じ結果になる', async () => {
    const { call } = connect()
    await call('open', A)
    await call('push', A, { rev: 0, doc: 'x' })
    await call('rotate', A, { next: B })
    await call('push', B, { rev: 1, doc: 'newer' })
    expect((await call('rotate', A, { next: B })).status).toBe(200)
    expect((await call('pull', B)).doc).toBe('newer')
  })

  it('2 台が同時に替えたら、先の 1 台だけが通る', async () => {
    const { call } = connect()
    await call('open', A)
    await call('push', A, { rev: 0, doc: 'x' })
    await call('rotate', A, { next: B })
    const late = 'eeee5555ffff6666'
    expect(await call('rotate', A, { next: late })).toEqual({
      status: 410,
      error: 'moved',
    })
    expect((await call('pull', late)).status).toBe(401)
    expect((await call('pull', B)).doc).toBe('x')
  })

  it('もう使われている同期コードには替えられず、どちらの文書も残る', async () => {
    const { call } = connect()
    for (const [passphrase, doc] of [
      [A, 'a'],
      [B, 'b'],
    ]) {
      await call('open', passphrase)
      await call('push', passphrase, { rev: 0, doc })
    }
    for (const next of [A, B]) {
      expect((await call('rotate', A, { next })).status).toBe(409)
    }
    expect((await call('pull', A)).doc).toBe('a')
    expect((await call('pull', B)).doc).toBe('b')
  })
})

it('消した同期コードでは、消したと分かり、再発行できない', async () => {
  const { call, db } = connect()
  await call('open', A)
  await call('push', A, { rev: 0, doc: 'secret' })
  expect((await call('delete', A)).status).toBe(200)
  expect((await call('delete', A)).status).toBe(200)
  const deleted = { status: 410, error: 'deleted' }
  expect(await call('open', A)).toEqual(deleted)
  expect(await call('pull', A)).toEqual(deleted)
  expect(await call('rotate', A, { next: B })).toEqual(deleted)
  const row = await db!.prepare('SELECT * FROM sync_docs').first()
  expect(JSON.stringify(row)).not.toContain('secret')
})

describe('回数の制限', () => {
  it('同期コードを間違え続けた IP だけを、しばらく断る', async () => {
    const { call } = connect()
    await call('open', A)
    for (let i = 0; i < 20; i++) {
      expect((await call('pull', B)).status).toBe(401)
    }
    expect((await call('pull', A)).status).toBe(429)
    expect((await call('pull', A, {}, { ip: '192.0.2.2' })).status).toBe(200)
    expect((await call('pull', A, {}, { now: HOUR })).status).toBe(200)
  })

  it('1 時間に作れる保存先は 10 個まで。もうある保存先は数えない', async () => {
    const { call } = connect()
    const passphrases = Array.from({ length: 11 }, (_, i) =>
      `a${i}`.padStart(16, '0'),
    )
    for (const passphrase of passphrases.slice(0, 10)) {
      expect((await call('open', passphrase)).status).toBe(200)
      expect((await call('open', passphrase)).status).toBe(200)
    }
    expect((await call('open', passphrases[10])).status).toBe(429)
    const later = { now: 2 * HOUR }
    expect((await call('open', passphrases[10], {}, later)).status).toBe(200)
  })
})
