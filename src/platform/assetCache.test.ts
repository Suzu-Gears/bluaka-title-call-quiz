import { expect, it } from 'vitest'

import { formatBytes, parseManifest } from './assetCache'

it('保存できないものと、作り直す前の画面だけが読むものは数えない', () => {
  const files = [
    { path: 'index.html', size: 1 },
    { path: 'image/10000.webp', size: 200 },
    { path: 'data/catalog.json', size: 300 },
    { path: 'data/final.json', size: 400 },
    { path: '404.html', size: 500 },
  ]
  expect(parseManifest({ version: '1', files })).toEqual(files.slice(0, 2))
})

it.each([null, {}, { files: 'x' }, { files: [] }, { files: [null] }])(
  '一覧として読めない: %j',
  (raw) => {
    expect(parseManifest(raw)).toBeNull()
  },
)

it.each([
  [0, '0 KB'],
  [2048, '2 KB'],
  [12.34 * 1024 * 1024, '12.3 MB'],
])('%d バイトは %s', (bytes, text) => {
  expect(formatBytes(bytes)).toBe(text)
})
