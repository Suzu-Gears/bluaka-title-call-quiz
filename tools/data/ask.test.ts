import { PassThrough } from 'node:stream'
import { expect, it } from 'vitest'

import { askOn } from './ask'

it.each([
  ['改行で終わる答え', 'y 20065\n', 'y 20065'],
  ['改行の無い答え', 'y 20065', 'y 20065'],
  ['Windows の改行', 'y\r\n', 'y'],
  ['空のまま閉じた入力', '', ''],
])('%s', async (_, text, expected) => {
  const input = new PassThrough()
  input.end(text)
  expect(await askOn(input, new PassThrough())('> ')).toBe(expected)
})
