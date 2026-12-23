import { execFile } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import ffmpegPath from 'ffmpeg-static'

import { Unreadable } from './web'

const RATE = 8000

const ffmpeg = (input: Uint8Array, args: string[]) =>
  new Promise<Buffer>((resolve, reject) => {
    const child = execFile(
      ffmpegPath!,
      ['-v', 'error', '-i', 'pipe:0', '-ac', '1', ...args],
      { encoding: 'buffer', maxBuffer: 2 ** 26 },
      (error, out, complaint) => {
        // code が文字列なのは ffmpeg を動かせなかったときで、音声のせいではない
        if (typeof error?.code === 'string') {
          reject(error)
        }
        // 途中が壊れた音声は、そこを飛ばした短い音になるだけで、正常に終わる
        else if (error || complaint.length > 0) {
          reject(new Unreadable('音声として読めないか、途中が壊れています'))
        } else {
          resolve(out)
        }
      },
    )
    // 読み終わる前に ffmpeg が終わると、ここにもエラー（EPIPE など）が来る。理由は上で分かる
    child.stdin!.on('error', () => {})
    child.stdin!.end(input)
  })

/** 比べるための波形（8kHz、モノラル）。読めなければ Unreadable。 */
export const decode = async (bytes: Uint8Array): Promise<Float32Array> => {
  const raw = await ffmpeg(bytes, [
    '-ar',
    String(RATE),
    '-f',
    'f32le',
    'pipe:1',
  ])
  return new Float32Array(new Uint8Array(raw).buffer)
}

export const measure = (wave: Float32Array) => ({
  seconds: wave.length / RATE,
  db: 10 * Math.log10(wave.reduce((sum, v) => sum + v * v, 0) / wave.length),
})

const correlationAt = (a: Float32Array, b: Float32Array, shift: number) => {
  const end = Math.min(a.length, b.length + shift)
  let ab = 0
  let aa = 0
  let bb = 0
  for (let i = Math.max(0, shift); i < end; i++) {
    const u = a[i]
    const v = b[i - shift]
    ab += u * v
    aa += u * u
    bb += v * v
  }
  return ab / Math.sqrt(aa * bb || 1)
}

/** 前後の無音の長さが違ってもよいように、±100 ミリ秒ずらした中で一番高い相関。 */
export const similarity = (a: Float32Array, b: Float32Array): number => {
  const reach = RATE / 10
  let best = 0
  for (let shift = -reach; shift <= reach; shift++) {
    best = Math.max(best, correlationAt(a, b, shift))
  }
  return best
}

/** 公開中の 286 本を総当たりにすると、同じ録音は 1.000、別の録音は高くても 0.57。 */
export const isSameRecording = (a: Float32Array, b: Float32Array): boolean =>
  Math.abs(a.length - b.length) <= RATE / 2 && similarity(a, b) >= 0.9

/** iOS の古い Safari が ogg を再生できないので mp3 にする。設定は SchaleDB の mp3 に合わせてある。 */
export const toMp3 = async (ogg: Uint8Array): Promise<Uint8Array> => {
  // 標準出力へ書くと、長さの情報（Xing ヘッダー）が入らず、前後に無音が付く
  const folder = await mkdtemp(join(tmpdir(), 'voice-'))
  try {
    const file = join(folder, 'voice.mp3')
    await ffmpeg(ogg, [
      '-codec:a',
      'libmp3lame',
      '-ar',
      '44100',
      '-qscale:a',
      '5',
      file,
    ])
    return await readFile(file)
  } finally {
    await rm(folder, { recursive: true })
  }
}
