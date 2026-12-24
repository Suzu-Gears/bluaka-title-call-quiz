/**
 * 端末への保存（localStorage）。
 *
 * 容量が足りない、保存が禁じられているなどで書けないときは、開いている間だけ
 * メモリに持つ。読む側は、どちらにあるかを気にしなくてよい。
 */

const PREFIX = 'bluaka-title-call-quiz/'

/** 2.x が使っていたキー。読むだけで、初期化のとき以外は消さない。 */
const OLD_PREFIX = 'bluaka-title-call-quiz2.'

type Key = 'records' | 'settings' | 'round' | 'firsts' | 'catalog'
type OldKey =
  | 'proficiency.v1'
  /** 同期やファイルの読み込みで、記録を合わせた日時。 */
  | 'proficiencyUpdatedAt.v1'
  | 'syncCode.v1'
  | 'ui-settings.v1'

const unsaved = new Map<string, string>()

const readText = (key: string): string | null => {
  try {
    return unsaved.get(key) ?? localStorage.getItem(key)
  } catch {
    return null
  }
}

const parse = (text: string | null): unknown => {
  try {
    return text === null ? null : JSON.parse(text)
  } catch {
    return null
  }
}

/** 無いか、JSON として読めなければ null。 */
export const readSaved = (key: Key): unknown => parse(readText(PREFIX + key))

export const readOldText = (key: OldKey): string | null =>
  readText(OLD_PREFIX + key)

export const readOld = (key: OldKey): unknown => parse(readOldText(key))

/** 端末に残せなければ false。開いている間は、書いた値がそのまま読める。 */
export const save = (key: Key, value: unknown): boolean => {
  const text = JSON.stringify(value)
  try {
    localStorage.setItem(PREFIX + key, text)
    unsaved.delete(PREFIX + key)
    return true
  } catch {
    unsaved.set(PREFIX + key, text)
    return false
  }
}

/** このアプリが保存したものを、2.x の分も含めて全部消す。 */
export const clearStorage = (): void => {
  unsaved.clear()
  try {
    Object.keys(localStorage)
      .filter((key) => key.startsWith(PREFIX) || key.startsWith(OLD_PREFIX))
      .forEach((key) => localStorage.removeItem(key))
  } catch {
    // 触れない環境では、残っているものも無い
  }
}

/** 別のタブが書き換えたら呼ぶ。 */
export const onSavedElsewhere = (key: Key, listener: () => void): void =>
  window.addEventListener('storage', (event) => {
    // 全部消したときは key が null になる
    if (event.key === PREFIX + key || event.key === null) {
      listener()
    }
  })

/** 端末や回を見分ける印。crypto.randomUUID は http では使えない。 */
export const newId = (): string =>
  Array.from(crypto.getRandomValues(new Uint8Array(8)), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('')
