import { openWeb, type Web } from '../web'

/** 通信しない Web。載っていない URL は 404 になる。 */
export const webOf = (pages: Record<string, () => Response>): Web =>
  openWeb({
    fetch: async (url) =>
      pages[String(url)]?.() ?? new Response(null, { status: 404 }),
    sleep: async () => {},
  })

export const broken = () => new Response(null, { status: 503 })

export const html = () => new Response('<!DOCTYPE html><html></html>')
