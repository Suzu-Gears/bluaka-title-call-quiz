/** JSON から読んだ値の検査。 */

export const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** 1 以上の整数でなければ 0。 */
export const toCount = (value: unknown): number =>
  typeof value === 'number' && value > 0 && Number.isSafeInteger(value)
    ? value
    : 0

/** JSON として同じ値か。項目の順は問わず、undefined の項目は無いとみなす。 */
export const isSameJson = (a: unknown, b: unknown): boolean => {
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((x, i) => isSameJson(x, b[i]))
  }
  if (!isObject(a) || !isObject(b)) {
    return a === b
  }
  const keys = new Set([...Object.keys(a), ...Object.keys(b)])
  return [...keys].every((key) => isSameJson(a[key], b[key]))
}
