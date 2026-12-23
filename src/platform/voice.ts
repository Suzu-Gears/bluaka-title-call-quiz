import { WAVE_BARS, waveOf, type Wave } from '@/core/wave'
import { createStore } from '@/store'

import { assetUrl } from './assets'

/**
 * 声の再生。アプリ全体で 1 つだけ鳴らす。
 *
 * iPhone は、画面を押した処理の中で一度 play() した audio 要素だけを、後から
 * 自由に鳴らせる。だから要素は 1 つを使い回し、最初に押されたときに無音を鳴らして
 * おく。ファイルは自分で取ってきて渡す。iPhone は preload を無視するので、
 * 先読みにはこうするしかない。
 */

export interface VoiceState {
  /** 最後に鳴らそうとしたファイル。 */
  file: string | null
  /** failed は、取れないか鳴らせないとき。 */
  status: 'idle' | 'loading' | 'playing' | 'failed'
  /** 声のある範囲のうち、どこまで鳴ったか（0〜1）。 */
  progress: number
  levels?: readonly number[]
}

const LOAD_TIMEOUT = 8000
/** これより早く読めたときは、読み込み中の印を出さない。ちらつくだけなので。 */
const LOADING_DELAY = 300
/** 読んだ声を持っておく数。4 択の 1 問と、先読みの 2 問が入る。 */
const KEPT_VOICES = 12

const SILENT =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA'

interface Voice {
  url: string
  wave?: Wave
}

export const voiceStore = createStore<VoiceState>({
  file: null,
  status: 'idle',
  progress: 0,
})

const update = (patch: Partial<VoiceState>) =>
  voiceStore.set({ ...voiceStore.get(), ...patch })

const audio = new Audio()
/** 鳴らす・止めるたびに増やす。待っている間に次の操作が来たかを見分ける。 */
let turn = 0

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/* ---- 読む ---- */

const voices = new Map<string, Promise<Voice>>()

const waveIn = async (bytes: ArrayBuffer): Promise<Wave | undefined> => {
  try {
    // 形を見るだけなので、低い標本化で足りる
    const context = new OfflineAudioContext(1, 1, 22050)
    const decoded = await context.decodeAudioData(bytes)
    return waveOf(decoded.getChannelData(0))
  } catch {
    // 波形が無くても、鳴らすことはできる
    return undefined
  }
}

const fetchVoice = async (file: string): Promise<Voice> => {
  const response = await fetch(assetUrl(file), {
    signal: AbortSignal.timeout(LOAD_TIMEOUT),
  })
  if (!response.ok) {
    throw new Error(`${file}: ${response.status}`)
  }
  const bytes = await response.arrayBuffer()
  const url = URL.createObjectURL(new Blob([bytes], { type: 'audio/mpeg' }))
  // decodeAudioData は渡した中身を空にするので、URL を作った後に渡す
  return { url, wave: await waveIn(bytes) }
}

const load = (file: string): Promise<Voice> => {
  const voice = voices.get(file) ?? fetchVoice(file)
  // 入れ直して、使った順に並べる
  voices.delete(file)
  voices.set(file, voice)
  voice.catch(() => voices.delete(file))

  const oldest = [...voices.keys()].slice(0, -KEPT_VOICES)
  for (const key of oldest) {
    void voices.get(key)?.then(
      ({ url }) => URL.revokeObjectURL(url),
      () => {},
    )
    voices.delete(key)
  }
  return voice
}

/** 先に読んでおく。今鳴らす声の邪魔をしないよう、それが読めてから始める。 */
export const prepareVoices = async (files: readonly string[]) => {
  const current = voices.get(voiceStore.get().file ?? '')
  await current?.catch(() => {})
  await Promise.all(files.map((next) => load(next).catch(() => {})))
}

/* ---- 鳴らす ---- */

/** 鳴り終わるか、止められるまで、進み具合を伝える。 */
const follow = ({ wave }: Voice, mine: number) => {
  const step = () => {
    if (mine !== turn) {
      return
    }
    if (audio.error) {
      update({ status: 'failed', progress: 0 })
      return
    }
    if (audio.paused || audio.ended) {
      update({ status: 'idle', progress: 0 })
      return
    }
    const { from, to } = wave ?? { from: 0, to: 1 }
    const at = (audio.currentTime / audio.duration - from) / (to - from)
    // 棒 1 本ごとに進める。毎回描き直しても見た目は変わらない
    const progress = Math.ceil(Math.min(1, at) * WAVE_BARS) / WAVE_BARS
    if (progress > voiceStore.get().progress) {
      update({ progress })
    }
    requestAnimationFrame(step)
  }
  step()
}

/** 頭から鳴らす。delay は鳴らすまでの間（ms）。その間に読んでおく。 */
export const playVoice = async (file: string, delay = 0): Promise<void> => {
  const mine = ++turn
  const isLatest = () => mine === turn
  audio.pause()
  const { file: previous, levels } = voiceStore.get()
  voiceStore.set({
    file,
    status: 'playing',
    progress: 0,
    levels: previous === file ? levels : undefined,
  })
  const slow = setTimeout(
    () => isLatest() && update({ status: 'loading' }),
    Math.max(delay, LOADING_DELAY),
  )
  try {
    const [voice] = await Promise.all([
      load(file).finally(() => clearTimeout(slow)),
      wait(delay),
    ])
    if (!isLatest()) {
      return
    }
    audio.src = voice.url
    await audio.play()
    if (isLatest()) {
      update({ status: 'playing', levels: voice.wave?.levels })
      follow(voice, mine)
    }
  } catch (error) {
    if (!isLatest()) {
      return
    }
    // 開き直した直後など、まだ押されていない画面では鳴らせない。押せば鳴る
    const isBlocked =
      error instanceof DOMException && error.name === 'NotAllowedError'
    update({ status: isBlocked ? 'idle' : 'failed', progress: 0 })
  }
}

export const stopVoice = (): void => {
  turn++
  audio.pause()
  if (voiceStore.get().status !== 'idle') {
    update({ status: 'idle', progress: 0 })
  }
}

/** 起動時に 1 回呼ぶ。最初に押されたときに、後から鳴らせるようにする。 */
export const unlockOnFirstPress = (): void =>
  document.addEventListener(
    'click',
    () => {
      audio.src = SILENT
      audio.play().catch(() => {})
    },
    { once: true, capture: true },
  )
