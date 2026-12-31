/** 写真と名前のあいだと、段と段のあいだ。Roster.module.css の値の合計 */
const GAPS = 13

/** 写真の上に入る余りの目標。段のあいだの 8px と合わせて 12px ほどに見せる */
const IDEAL_SLACK = 4

/**
 * 生徒リストの罫線の間隔と、1 段の高さ。1 段の高さを罫線の間隔の倍数に
 * すると、名前がどの画面幅でも罫線に乗る。間隔を 1 つに決めると余りが最大で
 * 罫線 1 本分になるので、名前の字より 4〜6px 広い 3 つの中から、余りが目標に
 * 近いものを選ぶ。scale は、広い画面で全体を拡大する倍率。
 *
 * どちらも整数にする。端数だと、長い一覧の下の方で名前とずれていく。
 */
export const fitRuling = (
  cardWidth: number,
  fontSize: number,
  scale: number,
) => {
  // 白い縁が 4px ずつ。絵は 200:226
  const photo = (cardWidth - 8 * scale) * 1.13 + 8 * scale
  const [best] = [4, 5, 6]
    .map((leading) => {
      const gap = Math.round(fontSize + leading * scale)
      const row = Math.ceil((photo + GAPS * scale) / gap) * gap
      return { gap, row, slack: row - GAPS * scale - photo }
    })
    .sort(
      (a, b) =>
        Math.abs(a.slack - IDEAL_SLACK * scale) -
        Math.abs(b.slack - IDEAL_SLACK * scale),
    )
  return best
}
