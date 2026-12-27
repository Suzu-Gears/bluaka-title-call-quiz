import type { IncomingMessage, ServerResponse } from 'node:http'

import type { Plugin } from 'vite'

import { handleSync, type Database } from '../../server/sync'

/** Node の http で来た要求を、同期 API に渡す。url は /api/sync/ より後ろ。 */
export const serveSync = async (
  request: IncomingMessage,
  response: ServerResponse,
  db: Database,
): Promise<void> => {
  const { pathname } = new URL(request.url ?? '/', 'http://localhost')
  const chunks: Buffer[] = []
  for await (const chunk of request) {
    chunks.push(chunk as Buffer)
  }
  const headers = new Headers()
  for (const [name, value] of Object.entries(request.headers)) {
    headers.set(name, String(value))
  }
  const hasBody = request.method !== 'GET' && request.method !== 'HEAD'
  const reply = await handleSync(
    new Request(`http://localhost${pathname}`, {
      method: request.method,
      headers,
      body: hasBody ? Buffer.concat(chunks) : undefined,
    }),
    pathname.split('/').at(-1) ?? '',
    db,
  )
  response.writeHead(reply.status, Object.fromEntries(reply.headers))
  response.end(await reply.text())
}

/**
 * 開発用のサーバーで同期 API を動かす。公開するときと同じ処理で、記録はメモリの
 * 中だけに置く。
 */
export const localSync = (): Plugin => ({
  name: 'local-sync',
  apply: 'serve',
  configureServer: async (server) => {
    // node:sqlite はビルドでは要らないので、使うときに読む
    const { openLocalD1 } = await import('./localD1')
    const db = openLocalD1()
    server.middlewares.use('/api/sync', (request, response, next) => {
      serveSync(request, response, db).catch(next)
    })
  },
})
