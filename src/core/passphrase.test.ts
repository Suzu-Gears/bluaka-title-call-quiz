import { expect, it } from 'vitest'

import { formatPassphrase, newPassphrase, readPassphrase } from './passphrase'

it('作った同期コードは、見せた形のまま打っても読める', () => {
  const passphrase = newPassphrase((length) =>
    Uint8Array.from({ length }, (_, i) => i * 17),
  )
  expect(passphrase).toHaveLength(16)
  expect(readPassphrase(formatPassphrase(passphrase))).toBe(passphrase)
  expect(readPassphrase(` ${passphrase.toUpperCase()} `)).toBe(passphrase)
})

it('数字だけ・英字だけの並びは発行しない', () => {
  const draws = [() => 3, () => 20, (i: number) => i]
  const passphrase = newPassphrase((length) => {
    const draw = draws.shift()!
    return Uint8Array.from({ length }, (_, i) => draw(i))
  })
  expect(passphrase).toBe('0123456789abcdef')
})

it('2.x の同期コードは、発行したときの形のまま読む', () => {
  expect(readPassphrase(' Ab3oil9xyu\n')).toBe('ab3oil9xyu')
  expect(formatPassphrase('ab3oil9xyu')).toBe('ab3oil9xyu')
})

it.each([
  '',
  'abc',
  '1234567890',
  'abcdefghij',
  '0000-1111-2222-3333',
  'abcd-efgh-jkmn-pqrs',
  '0000-1111-2222-333u',
  // 紛らわしい字は発行しない。0 や 1 に読み替えもしない
  'o123-4567-89ab-cdef',
  'i123-4567-89ab-cdef',
])('%o は同期コードではない', (text) => expect(readPassphrase(text)).toBeNull())
