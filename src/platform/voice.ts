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
  /** このファイルを一度でも聴けたか。鳴らしてみるまでは undefined。 */
  heard?: boolean
}

const NOTHING: VoiceState = { file: null, status: 'idle', progress: 0 }

const LOAD_TIMEOUT = 8000
/** 通話中の iPhone などでは、play() がいつまでも返事をしないことがある。 */
const START_TIMEOUT = 3000
/** これより早く読めたときは、読み込み中の印を出さない。ちらつくだけなので。 */
const LOADING_DELAY = 300
/** 読んだ声を持っておく数。6 人の組み合わせの 1 問と、先読みの 2 問が入る。 */
const KEPT_VOICES = 18

const SILENT =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA'

interface Voice {
  url: string
  wave?: Wave
}

export const voiceStore = createStore<VoiceState>(NOTHING)

/** 押されてから、鳴り終わるまで。 */
export const isSounding = (): boolean => {
  const { status } = voiceStore.get()
  return status === 'loading' || status === 'playing'
}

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

const fetchVoice = async (file: string, afresh: boolean): Promise<Voice> => {
  const response = await fetch(assetUrl(file), {
    cache: afresh ? 'reload' : 'default',
    signal: AbortSignal.timeout(LOAD_TIMEOUT),
  })
  // 置き場所に無いファイルには、200 でトップページが返ることがある
  const type = response.headers.get('content-type')
  if (!response.ok || type?.includes('text/html')) {
    throw new Error(`${file}: ${response.status} ${type}`)
  }
  const bytes = await response.arrayBuffer()
  const url = URL.createObjectURL(new Blob([bytes], { type: 'audio/mpeg' }))
  // decodeAudioData は渡した中身を空にするので、URL を作った後に渡す
  return { url, wave: await waveIn(bytes) }
}

/** afresh なら、ブラウザのキャッシュも使わずに取り直す。 */
const load = (file: string, afresh = false): Promise<Voice> => {
  const voice = voices.get(file) ?? fetchVoice(file, afresh)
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

const startAudio = () =>
  Promise.race([
    audio.play(),
    wait(START_TIMEOUT).then(() => {
      throw new Error('鳴り始めない')
    }),
  ])

/** 頭から鳴らす。delay は鳴らすまでの間（ms）。その間に読んでおく。 */
export const playVoice = async (file: string, delay = 0): Promise<void> => {
  const mine = ++turn
  const isLatest = () => mine === turn
  audio.pause()
  const last = voiceStore.get()
  const { levels, heard } = last.file === file ? last : NOTHING
  voiceStore.set({ file, status: 'playing', progress: 0, levels, heard })
  const slow = setTimeout(
    () => isLatest() && update({ status: 'loading' }),
    Math.max(delay, LOADING_DELAY),
  )
  try {
    const [voice] = await Promise.all([
      load(file, heard === false).finally(() => clearTimeout(slow)),
      wait(delay),
    ])
    if (!isLatest()) {
      return
    }
    audio.src = voice.url
    await startAudio()
    if (isLatest()) {
      update({ status: 'playing', levels: voice.wave?.levels, heard: true })
      follow(voice, mine)
    }
  } catch (error) {
    if (!isLatest()) {
      return
    }
    // 開き直した直後など、まだ押されていない画面では鳴らせない。押せば鳴る
    if (error instanceof DOMException && error.name === 'NotAllowedError') {
      update({ status: 'idle', progress: 0 })
      return
    }
    // 後から急に鳴り出したり、壊れた中身を使い回したりしないようにする
    audio.pause()
    voices.delete(file)
    update({ status: 'failed', progress: 0, heard: heard ?? false })
  }
}

export const stopVoice = (): void => {
  turn++
  audio.pause()
  if (voiceStore.get().status !== 'idle') {
    update({ status: 'idle', progress: 0 })
  }
}

/** 止めて、何を聴いていたかも忘れる。問題や画面が替わるときに使う。 */
export const resetVoice = (): void => {
  stopVoice()
  voiceStore.set(NOTHING)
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
