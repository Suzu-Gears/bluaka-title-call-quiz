/**
 * 人も書く JSON の形の検査。合えば値をそのまま返し、違えば、どこがどう違うかを
 * 書いた例外にする。
 */
export type Shape<T> = (value: unknown, where: string) => T

export const wrong = (
  where: string,
  expected: string,
  value: unknown,
): never => {
  const now =
    value === undefined
      ? 'ありません'
      : `今は ${JSON.stringify(value).slice(0, 60)} です`
  throw new Error(`${where}: ${expected}が要ります（${now}）`)
}

export const text: Shape<string> = (value, where) =>
  typeof value === 'string' && value.trim() !== ''
    ? value
    : wrong(where, '空でない文字列', value)

export const matching =
  (pattern: RegExp, expected: string): Shape<string> =>
  (value, where) =>
    typeof value === 'string' && pattern.test(value)
      ? value
      : wrong(where, expected, value)

export const positiveInteger: Shape<number> = (value, where) =>
  typeof value === 'number' && Number.isInteger(value) && value > 0
    ? value
    : wrong(where, '正の整数', value)

export const oneOf =
  <const T>(...choices: T[]): Shape<T> =>
  (value, where) =>
    choices.find((choice) => choice === value) ??
    wrong(where, choices.map((each) => JSON.stringify(each)).join('か'), value)

export const optional =
  <T>(shape: Shape<T>): Shape<T | undefined> =>
  (value, where) =>
    value === undefined ? undefined : shape(value, where)

export const listOf =
  <T>(item: Shape<T>): Shape<T[]> =>
  (value, where) =>
    Array.isArray(value)
      ? value.map((each, index) => item(each, `${where}[${index}]`))
      : wrong(where, '配列', value)

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

export const recordOf =
  <T>(key: Shape<string>, item: Shape<T>): Shape<Record<string, T>> =>
  (value, where) => {
    if (!isRecord(value)) {
      return wrong(where, '{ } の形', value)
    }
    for (const [name, each] of Object.entries(value)) {
      key(name, `${where} のキー`)
      item(each, `${where} > ${name}`)
    }
    return value as Record<string, T>
  }

export const objectOf =
  <T>(shapes: { [K in keyof T]-?: Shape<T[K]> }): Shape<T> =>
  (value, where) => {
    if (!isRecord(value)) {
      return wrong(where, '{ } の形', value)
    }
    const unknown = Object.keys(value).find(
      (name) => !Object.hasOwn(shapes, name),
    )
    if (unknown !== undefined) {
      const known = Object.keys(shapes).join('、')
      throw new Error(
        `${where}: 知らない項目「${unknown}」があります（使えるのは ${known}）`,
      )
    }
    for (const name in shapes) {
      shapes[name](value[name], `${where} > ${name}`)
    }
    return value as T
  }
