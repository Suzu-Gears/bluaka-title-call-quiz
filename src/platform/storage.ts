/**
 * 端末への保存（localStorage）。
 *
 * 容量が足りない、保存が禁じられているなどで書けないときは、開いている間だけ
 * メモリに持つ。読む側は、どちらにあるかを気にしなくてよい。
 */

const PREFIX = 'bluaka-title-call-quiz/'

/** 2.x が使っていたキー。読み取り専用。削除するのは、記録を消すときだけ。 */
const OLD_PREFIX = 'bluaka-title-call-quiz2.'

type Key =
  | 'records'
  | 'settings'
  | 'round'
  | 'firsts'
  | 'catalog'
  | 'sync'
  /** 届いた挑戦状。 */
  | 'received'
  /** 作ったクイズ。書きかけも含む。 */
  | 'made'
type OldKey =
  | 'proficiency.v1'
  /** 同期やファイルの読み込みで、記録を合わせた日時。 */
  | 'proficiencyUpdatedAt.v1'
  | 'syncCode.v1'
  /** 自分の GAS に保存していた人の、その URL。 */
  | 'syncEndpoint.v1'
  | 'ui-settings.v1'
  | 'quiz-draft.v1'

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

/** 2.x の記録を消す。残すと、「0に戻す」の後に戻ってくる。 */
export const clearOldRecords = (): void => {
  const keys: OldKey[] = [
    'proficiency.v1',
    'proficiencyUpdatedAt.v1',
    'syncCode.v1',
  ]
  try {
    keys.forEach((key) => localStorage.removeItem(OLD_PREFIX + key))
  } catch {
    // 触れない環境では、残っているものも無い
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

export const randomBytes = (length: number): Uint8Array =>
  crypto.getRandomValues(new Uint8Array(length))

/** 回や作ったクイズを見分ける印。crypto.randomUUID は http では使えない。 */
export const newId = (): string =>
  Array.from(randomBytes(8), (byte) => byte.toString(16).padStart(2, '0')).join(
    '',
  )
