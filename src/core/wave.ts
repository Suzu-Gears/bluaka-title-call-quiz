/** 声の波形。画面に出す棒の高さを、音のデータから作る。 */

/** 棒の数。 */
export const WAVE_BARS = 40

export interface Wave {
  /** 声の大きさ（0〜1）。WAVE_BARS 個。 */
  levels: number[]
  /** 前後の無音を除いた、声のある範囲。音声全体を 1 とした割合。 */
  from: number
  to: number
}

/** 一番大きい所のこの割合より小さければ無音とみなす。 */
const SILENCE = 0.02

/**
 * 声のある範囲を棒の数に分け、それぞれの真ん中だけの大きさを測る。
 * 区切り全体で測ると、言葉の切れ目が均されて、どの声も同じ形に見える。
 */
export const waveOf = (samples: Float32Array): Wave | undefined => {
  const peak = samples.reduce((max, s) => Math.max(max, Math.abs(s)), 0)
  if (peak === 0) {
    return undefined
  }
  const isVoice = (sample: number) => Math.abs(sample) > peak * SILENCE
  const first = samples.findIndex(isVoice)
  let end = samples.length
  while (!isVoice(samples[end - 1])) {
    end--
  }
  const width = (end - first) / WAVE_BARS

  const loudness = Array.from({ length: WAVE_BARS }, (_, i) => {
    const part = samples.subarray(
      Math.floor(first + (i + 0.4) * width),
      Math.ceil(first + (i + 0.6) * width),
    )
    return Math.sqrt(part.reduce((sum, s) => sum + s * s, 0) / part.length)
  })
  const loudest = Math.max(...loudness)
  return {
    // 小さい音をより小さく見せて、強弱をはっきりさせる
    levels: loudness.map((level) => (level / loudest) ** 1.3),
    from: first / samples.length,
    to: end / samples.length,
  }
}
