import { expect, it } from 'vitest'

import { formatPassphrase, passphraseFrom, readPassphrase } from './passphrase'

it('作った同期コードは、見せた形のまま打っても読める', () => {
  const bytes = Uint8Array.from({ length: 16 }, (_, i) => i * 17)
  const passphrase = passphraseFrom(bytes)
  expect(passphrase).toHaveLength(16)
  expect(readPassphrase(formatPassphrase(passphrase))).toBe(passphrase)
  expect(readPassphrase(` ${passphrase.toUpperCase()} `)).toBe(passphrase)
})

it('紛らわしい字は読み替える。2.x の同期コードでは読み替えない', () => {
  expect(readPassphrase('OOOO-IIII-LLLL-2222')).toBe('0000111111112222')
  expect(readPassphrase(' Ab3oil9xyu\n')).toBe('ab3oil9xyu')
  expect(formatPassphrase('ab3oil9xyu')).toBe('ab3oil9xyu')
})

it.each(['', 'abc', '1234567890', 'abcdefghij', '0000-1111-2222-333u'])(
  '%o は同期コードではない',
  (text) => expect(readPassphrase(text)).toBeNull(),
)
