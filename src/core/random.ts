/** 0 以上 1 未満を返す。試験では種つきのものに差し替える。 */
export type Random = () => number

export function sample<T>(items: readonly [T, ...T[]], random: Random): T
export function sample<T>(items: readonly T[], random: Random): T | undefined
export function sample<T>(items: readonly T[], random: Random): T | undefined {
  return items[Math.floor(random() * items.length)]
}

export const shuffle = <T>(items: readonly T[], random: Random): T[] => {
  const next = [...items]
  for (let i = next.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[next[i], next[j]] = [next[j], next[i]]
  }
  return next
}
