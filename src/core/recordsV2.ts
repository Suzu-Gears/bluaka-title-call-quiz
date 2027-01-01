import { isObject, toCount } from './json'

/**
 * 3.0.3 までの記録の形（v: 2）。端末ごとに列を分け、生徒ごとに直近 2 回の回答を
 * 持っていた。全部の列を足して、今の形に直す。
 */

interface Answer {
  /** 答えた時刻（秒）。 */
  at: number
  ok: boolean
}

interface OldTally {
  correct: number
  wrong: number
  named: number
  /** 直近の回答。新しい順。 */
  last: Answer[]
}

type Sheet = Record<string, unknown>

const KEPT_ANSWERS = 2

/** 同時刻なら不正解を新しいとみなす。苦手の印が消えない側に倒す。 */
const newestOf = (answers: Answer[]): Answer[] =>
  answers
    .filter(
      ({ at, ok }, i) =>
        answers.findIndex((a) => a.at === at && a.ok === ok) === i,
    )
    .sort((a, b) => b.at - a.at || Number(a.ok) - Number(b.ok))
    .slice(0, KEPT_ANSWERS)

const parseTally = (raw: unknown): OldTally => {
  const { correct, wrong, named, last } = isObject(raw) ? raw : {}
  return {
    correct: toCount(correct),
    wrong: toCount(wrong),
    named: Math.min(toCount(named), toCount(correct)),
    last: newestOf(
      (Array.isArray(last) ? last : []).flatMap((answer) =>
        isObject(answer) && typeof answer.ok === 'boolean' && toCount(answer.at)
          ? [{ at: toCount(answer.at), ok: answer.ok }]
          : [],
      ),
    ),
  }
}

/** 列どうしを、生徒ごとに join で合わせる。 */
const unite = (
  sheets: unknown[],
  join: (a: number, b: number) => number,
): Record<string, OldTally> => {
  const all = new Map<string, OldTally>()
  for (const [id, raw] of sheets.filter(isObject).flatMap(Object.entries)) {
    const a = all.get(id) ?? parseTally(null)
    const b = parseTally(raw)
    all.set(id, {
      correct: join(a.correct, b.correct),
      wrong: join(a.wrong, b.wrong),
      named: join(a.named, b.named),
      last: newestOf([...a.last, ...b.last]),
    })
  }
  return Object.fromEntries(all)
}

const add = (a: number, b: number) => a + b

/**
 * 2.x から引き継いだ分は v1 か v1@（端末の Id）の列にある。v1 はほかの端末の分と
 * 混ざった記録で、v1@ の分を含むことがあるので、足さずに多い方を採る。
 */
export const sumSheets = (sheets: Record<string, unknown>): Sheet => {
  const pick = (test: (id: string) => boolean) =>
    Object.keys(sheets)
      .filter(test)
      .map((id) => sheets[id])
  const isAlone = (id: string) => id.startsWith('v1@')
  const legacy = unite([sheets.v1, unite(pick(isAlone), add)], Math.max)
  const played = pick((id) => id !== 'v1' && !isAlone(id))
  return Object.fromEntries(
    Object.entries(unite([legacy, ...played], add)).map(
      ([id, { last, ...counts }]) => {
        const missed = last.findIndex(({ ok }) => !ok)
        return [id, { ...counts, streak: missed < 0 ? last.length : missed }]
      },
    ),
  )
}
