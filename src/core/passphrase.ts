/**
 * 同期の合言葉。端末とサーバーの両方で使う。
 *
 * 16 文字（80 bit）の無作為な文字列で、知っている人だけが記録を読み書きできる。
 * 2.x の同期コード（10 文字）も、そのまま合言葉として使える。
 */

/** Crockford Base32。1 と紛らわしい i・l、0 と紛らわしい o と、u を除いてある。 */
const LETTERS = '0123456789abcdefghjkmnpqrstvwxyz'
export const PASSPHRASE_LENGTH = 16

/** 2.x と同じ形の検査。英字と数字の両方がある 10 文字。 */
const OLD_CODE = /^(?=.*[0-9])(?=.*[a-z])[0-9a-z]{10}$/

/** bytes は、PASSPHRASE_LENGTH 個の無作為な値。 */
export const passphraseFrom = (bytes: Uint8Array): string =>
  Array.from(bytes, (byte) => LETTERS[byte % LETTERS.length]).join('')

export const isOldCode = (passphrase: string): boolean =>
  OLD_CODE.test(passphrase)

/**
 * 打たれた合言葉を読む。空白・ハイフン・大文字と、紛らわしい字の打ち間違いを
 * 許す。旧コードには紛らわしい字も入り得るので、読み替えない。
 */
export const readPassphrase = (text: string): string | null => {
  const typed = text.toLowerCase().replace(/[\s-]/g, '')
  if (isOldCode(typed)) {
    return typed
  }
  const letters = typed.replace(/o/g, '0').replace(/[il]/g, '1')
  return letters.length === PASSPHRASE_LENGTH &&
    [...letters].every((letter) => LETTERS.includes(letter))
    ? letters
    : null
}

/** 見せるときの形。XXXX-XXXX-XXXX-XXXX。旧コードは、発行したときの形のまま。 */
export const formatPassphrase = (passphrase: string): string =>
  isOldCode(passphrase)
    ? passphrase
    : passphrase.toUpperCase().replace(/(.{4})(?=.)/g, '$1-')
