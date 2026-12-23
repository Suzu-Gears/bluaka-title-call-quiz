import { beforeAll, describe, expect, it } from 'vitest'

import { decode, isSameRecording, measure, similarity, toMp3 } from './audio'
import { sound } from './testing'
import { Unreadable } from './web'

const noise = (seed: number, filter?: string) =>
  sound(seed, { format: 'ogg', seconds: 2, filter })

let ogg: Uint8Array
let wave: Float32Array
beforeAll(async () => {
  ogg = noise(1)
  wave = await decode(ogg)
})

describe('同じ録音か', () => {
  it('mp3 に変換しても同じ', async () => {
    const mp3 = await decode(await toMp3(ogg))
    expect(similarity(wave, mp3)).toBeGreaterThan(0.99)
    expect(isSameRecording(wave, mp3)).toBe(true)
  })

  it('頭の無音の長さや音量が違うだけなら同じ', async () => {
    const shifted = await decode(noise(1, 'adelay=60,volume=0.5'))
    expect(isSameRecording(wave, shifted)).toBe(true)
    expect(isSameRecording(shifted, wave)).toBe(true)
  })

  it('別の音は別', async () => {
    const other = await decode(noise(2))
    expect(isSameRecording(wave, other)).toBe(false)
  })

  it('長さが 0.5 秒より違えば、頭が同じでも別とみなす', () => {
    expect(isSameRecording(wave, wave.subarray(0, 12_000))).toBe(true)
    expect(isSameRecording(wave, wave.subarray(0, 11_999))).toBe(false)
  })

  it('無音はどの音とも同じにならない', () => {
    const silence = new Float32Array(wave.length)
    expect(isSameRecording(silence, wave)).toBe(false)
    expect(isSameRecording(silence, silence)).toBe(false)
  })
})

describe('長さと音量', () => {
  it('mp3 に変換しても、1 フレーム（26 ミリ秒）より長くならない', async () => {
    const mp3 = await decode(await toMp3(ogg))
    expect(measure(wave).seconds).toBe(2)
    expect(measure(mp3).seconds).toBeGreaterThanOrEqual(2)
    expect(measure(mp3).seconds).toBeLessThan(2.026)
  })

  it('音量は平均で測る', () => {
    const half = new Float32Array(8000).fill(0.5)
    expect(measure(half)).toEqual({ seconds: 1, db: expect.closeTo(-6.02) })
  })
})

describe('壊れた音声', () => {
  const garbage = () => Buffer.from('OggS これは音声ではない')
  const damaged = () => {
    const middle = Math.floor(ogg.length / 2)
    return Buffer.from(ogg).fill(0, middle, middle + 1000)
  }

  it.each([
    ['音声でないもの', garbage],
    ['途中が壊れたもの', damaged],
  ])('%sは読めなかったとして扱う', async (_, make) => {
    await expect(decode(make())).rejects.toThrow(Unreadable)
    await expect(toMp3(make())).rejects.toThrow(Unreadable)
  })
})
