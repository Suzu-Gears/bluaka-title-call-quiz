import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createServer, type IncomingMessage, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { md5 } from './md5'
import { bucketMedia, folderMedia, previewMedia, type Media } from './media'
import { openBucket } from './r2'

const VOICE = 'audio/10000/ichiko_title.g1.mp3'
const NEW_VOICE = 'audio/10000/ichiko_title.g2.mp3'
const bytes = Buffer.from('音声')

let root: string
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'media-'))
})
afterEach(() => rm(root, { recursive: true }))

describe('フォルダ', () => {
  it('決まった形の名前だけを、中身の MD5 と一緒に並べる', async () => {
    const media = folderMedia(root)
    await media.put(VOICE, bytes)
    await writeFile(join(root, 'audio/10000/.DS_Store'), '')
    await writeFile(join(root, 'index.json'), '{}')
    expect(await media.list()).toEqual(new Map([[VOICE, md5(bytes)]]))
  })

  it('上書きしない', async () => {
    const media = folderMedia(root)
    await media.put(VOICE, bytes)
    await expect(media.put(VOICE, Buffer.from('別の音声'))).rejects.toThrow()
    expect(await media.get(VOICE)).toEqual(bytes)
  })

  it('フォルダの外や、決まった形でない名前には置かない', async () => {
    const media = folderMedia(root)
    for (const file of ['../a.mp3', 'audio/10000/../../a.g1.mp3', 'meta/a']) {
      await expect(media.put(file, bytes)).rejects.toThrow('置けない名前')
    }
  })
})

describe('試すときの置き場所', () => {
  let original: Media
  let preview: Media
  beforeEach(async () => {
    original = folderMedia(join(root, 'original'))
    preview = previewMedia(original, join(root, 'preview'))
    await original.put(VOICE, bytes)
  })

  it('置いたものはフォルダに出て読め、元の置き場所は変わらない', async () => {
    await preview.put(NEW_VOICE, Buffer.from('新しい音声'))
    expect(String(await preview.get(VOICE))).toBe('音声')
    expect(String(await preview.get(NEW_VOICE))).toBe('新しい音声')
    expect([...(await original.list()).keys()]).toEqual([VOICE])
  })
})

/** S3 の応答をまねるサーバーを手元に立てて、送ったものを見る。 */
describe('R2', () => {
  let server: Server
  let media: Media
  let puts: IncomingMessage[]

  const listing = (keys: string[], next?: string) =>
    `<?xml version="1.0"?><ListBucketResult>${keys
      .map(
        (key) =>
          `<Contents><Key>${key}</Key><ETag>&quot;${md5(bytes)}&quot;</ETag><Size>6</Size></Contents>`,
      )
      .join('')}<IsTruncated>${next !== undefined}</IsTruncated>${
      next ? `<NextContinuationToken>${next}</NextContinuationToken>` : ''
    }</ListBucketResult>`

  beforeEach(async () => {
    puts = []
    server = createServer((request, response) => {
      const url = new URL(request.url ?? '', 'http://localhost')
      if (request.method === 'PUT') {
        puts.push(request)
        response.statusCode = url.pathname.endsWith(VOICE) ? 412 : 200
        response.end()
      } else if (!url.searchParams.has('list-type')) {
        response.end(bytes)
      } else if (url.searchParams.has('continuation-token')) {
        response.end(listing([NEW_VOICE]))
      } else {
        response.end(listing([VOICE, 'meta/audio-labels.json'], 'つづき'))
      }
    })
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
    const { port } = server.address() as AddressInfo
    media = bucketMedia(
      openBucket({
        R2_ENDPOINT: `http://127.0.0.1:${port}`,
        R2_BUCKET_NAME: 'bucket',
        R2_ACCESS_KEY_ID: 'test',
        R2_SECRET_ACCESS_KEY: 'test',
      }),
    )
  })
  afterEach(() => {
    server.closeAllConnections()
    server.close()
  })

  it('一覧は最後のページまで読み、音声と画像だけを返す', async () => {
    expect(await media.list()).toEqual(
      new Map([
        [VOICE, md5(bytes)],
        [NEW_VOICE, md5(bytes)],
      ]),
    )
  })

  it('中身をそのまま返す', async () => {
    expect(Buffer.from(await media.get(VOICE))).toEqual(bytes)
  })

  it('既にあれば断られる形で置く', async () => {
    await media.put(NEW_VOICE, bytes)
    expect(puts[0].headers).toMatchObject({
      'if-none-match': '*',
      'content-type': 'audio/mpeg',
    })
    await expect(media.put(VOICE, Buffer.from('別の音声'))).rejects.toThrow()
  })

  it('同じ中身が先に置いてあれば、置けたことにする', async () => {
    await media.put(VOICE, bytes)
    expect(puts).toHaveLength(1)
  })
})

it('R2 の設定が足りなければ、足りない名前を出す', () => {
  const env = { R2_ENDPOINT: 'http://127.0.0.1', R2_BUCKET_NAME: 'bucket' }
  expect(() => openBucket(env)).toThrow(
    /R2_ACCESS_KEY_ID、R2_SECRET_ACCESS_KEY$/,
  )
})
