/**
 * 同期コード。端末とサーバーの両方で使う。
 *
 * 16 文字（80 bit）の無作為な文字列で、知っている人だけが記録を読み書きできる。
 * 2.x で発行した 10 文字のコードも、そのまま使える。
 */

/** Crockford Base32。1 と紛らわしい i・l、0 と紛らわしい o と、u を除いてある。 */
const LETTERS = '0123456789abcdefghjkmnpqrstvwxyz'
export const PASSPHRASE_LENGTH = 16

/** 2.x と同じく、英字と数字の両方があるものだけを同期コードとする。 */
const PASSPHRASE = new RegExp(
  `^(?=.*[0-9])(?=.*[a-z])[${LETTERS}]{${PASSPHRASE_LENGTH}}$`,
)
const OLD_CODE = /^(?=.*[0-9])(?=.*[a-z])[0-9a-z]{10}$/

/** 英字と数字が混ざるまで引き直す。 */
export const newPassphrase = (
  randomBytes: (length: number) => Uint8Array,
): string => {
  for (;;) {
    const passphrase = Array.from(
      randomBytes(PASSPHRASE_LENGTH),
      (byte) => LETTERS[byte % LETTERS.length],
    ).join('')
    if (PASSPHRASE.test(passphrase)) {
      return passphrase
    }
  }
}

export const isOldCode = (passphrase: string): boolean =>
  OLD_CODE.test(passphrase)

/** 打たれた同期コードを読む。空白・ハイフン・大文字は許す。 */
export const readPassphrase = (text: string): string | null => {
  const typed = text.toLowerCase().replace(/[\s-]/g, '')
  return isOldCode(typed) || PASSPHRASE.test(typed) ? typed : null
}

/** 見せるときの形。XXXX-XXXX-XXXX-XXXX。旧コードは、発行したときの形のまま。 */
export const formatPassphrase = (passphrase: string): string =>
  isOldCode(passphrase)
    ? passphrase
    : passphrase.toUpperCase().replace(/(.{4})(?=.)/g, '$1-')
