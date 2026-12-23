/**
 * JSON.parse は、同じキーが 2 回あると後の方だけを残し、何も言わない。公開停止の指定を
 * 書き足したつもりの行が、黙って消える。
 */
const assertNoRepeatedKeys = (json: string, where: string) => {
  const boxes: Set<string>[] = []
  const tokens = json.matchAll(
    /("(?:[^"\\]|\\.)*")\s*:|"(?:[^"\\]|\\.)*"|[{}]/g,
  )
  for (const [token, key] of tokens) {
    if (token === '{') {
      boxes.push(new Set())
    } else if (token === '}') {
      boxes.pop()
    } else if (key) {
      const box = boxes.at(-1)!
      if (box.has(key)) {
        throw new Error(
          `${where}: ${key} が 2 回出てきます。1 つにまとめてください`,
        )
      }
      box.add(key)
    }
  }
}

/** 人も書く JSON を読む。 */
export const parseJson = (json: string, where: string): unknown => {
  let value: unknown
  try {
    value = JSON.parse(json)
  } catch (cause) {
    throw new Error(
      `${where}: JSON として読めません（${String(cause)}）。多くは、その場所のすぐ前か、1 つ前の行の終わりに , が無いか、余っています`,
      { cause },
    )
  }
  assertNoRepeatedKeys(json, where)
  return value
}
