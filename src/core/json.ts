/** JSON から読んだ値の検査。 */

export const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** 1 以上の整数でなければ 0。 */
export const toCount = (value: unknown): number =>
  typeof value === 'number' && value > 0 && Number.isSafeInteger(value)
    ? value
    : 0
