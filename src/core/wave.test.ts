import { describe, expect, it } from 'vitest'

import { WAVE_BARS, waveOf } from './wave'

/** 前後に無音があり、真ん中に切れ目のある声。 */
const voice = Float32Array.from({ length: 10_000 }, (_, i) => {
  const spoken = (i >= 2000 && i < 4000) || (i >= 6000 && i < 8000)
  return spoken ? Math.sin(i / 3) * (i < 4000 ? 0.8 : 0.4) : 0
})

describe('waveOf', () => {
  it('前後の無音を除いた範囲を返す', () => {
    const wave = waveOf(voice)
    expect(wave?.from).toBeCloseTo(0.2, 2)
    expect(wave?.to).toBeCloseTo(0.8, 2)
  })

  it('一番大きい所を 1 にし、切れ目は 0 になる', () => {
    const levels = waveOf(voice)?.levels ?? []
    expect(levels).toHaveLength(WAVE_BARS)
    expect(Math.max(...levels)).toBe(1)
    expect(levels[WAVE_BARS / 2]).toBe(0)
    expect(levels.at(-2)).toBeCloseTo(0.5 ** 1.3, 1)
  })

  it('ずっと無音なら作らない', () => {
    expect(waveOf(new Float32Array(100))).toBeUndefined()
  })

  it('棒の数より短くても、数にならない値を返さない', () => {
    const levels = waveOf(Float32Array.of(0.1, 0.5, 0.2))?.levels ?? []
    expect(levels.every(Number.isFinite)).toBe(true)
  })
})
