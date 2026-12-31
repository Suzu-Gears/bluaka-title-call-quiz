import { latestClips, type StudentId, type VoicedStudent } from './catalog'
import { sample, shuffle, type Random } from './random'
import type { Question, Voice } from './round'

/** NORMAL = choice、HARD = input、LUNATIC = blind（候補なしの入力）。 */
export type Mode = 'choice' | 'input' | 'blind'

/** ランダムか、未正解・苦手な生徒に絞る学習か。 */
export type DrawMode = 'random' | 'study'

const OPTION_COUNT = 4

/**
 * 出せる問題の数。ランダムの 4 択は、1 回の中で同じ生徒が 2 度出ない数まで。
 * 学習では、対象の全員を出せる（誤答は重なる）。
 */
export const maxQuestions = (
  mode: Mode,
  drawMode: DrawMode,
  poolSize: number,
  targetCount: number,
): number => {
  if (mode !== 'choice') {
    return targetCount
  }
  if (poolSize < OPTION_COUNT) {
    return 0
  }
  return drawMode === 'random'
    ? Math.floor(poolSize / OPTION_COUNT)
    : targetCount
}

/** 形態ごとに声が分かれる生徒は、どれか 1 つ。 */
export const drawVoice = (student: VoicedStudent, random: Random): Voice => ({
  student: student.id,
  clip: sample(latestClips(student.clips), random).ref,
})

export interface DrawRequest {
  mode: Mode
  /** 出てよい生徒。4 択の誤答もここから選ぶ。 */
  pool: readonly VoicedStudent[]
  /** 正解になる生徒。pool の中から選んだもの。 */
  targets: readonly VoicedStudent[]
  /** maxQuestions まで。 */
  count: number
  /** 最近の回の 1 問目。新しい順。続けて同じ生徒から始まらないようにする。 */
  recentFirsts?: readonly StudentId[]
}

const drawAnswers = (
  { targets, count, recentFirsts = [] }: DrawRequest,
  random: Random,
): VoicedStudent[] => {
  let avoided = recentFirsts
  const candidates = () => targets.filter(({ id }) => !avoided.includes(id))
  while (avoided.length > 0 && candidates().length < 2) {
    avoided = avoided.slice(0, -1)
  }
  const first = sample(candidates(), random)
  if (first === undefined) {
    return []
  }
  const others = targets.filter((student) => student !== first)
  return [first, ...shuffle(others, random)].slice(0, count)
}

/**
 * 全問分の 4 択をまとめて選ぶ。誤答は無作為。
 *
 * 人数が足りる回では、正解も誤答も、1 回の中で誰も 2 度出さない。足りない回
 * （学習で多くの問題を出すとき）は重なる。出た回数を揃えようとすると、「初めて
 * 見る顔が正解」のような手がかりになる。
 */
const drawOptions = (
  answers: readonly VoicedStudent[],
  pool: readonly VoicedStudent[],
  random: Random,
): StudentId[][] => {
  const wrongCount = OPTION_COUNT - 1
  const unused = shuffle(
    pool.filter((student) => !answers.includes(student)),
    random,
  )
  const isRoomy = unused.length >= answers.length * wrongCount
  return answers.map((answer) => {
    const wrongs = isRoomy
      ? unused.splice(0, wrongCount)
      : shuffle(
          pool.filter((student) => student !== answer),
          random,
        ).slice(0, wrongCount)
    return shuffle(
      [answer, ...wrongs].map(({ id }) => id),
      random,
    )
  })
}

/** 1 回分の問題を選ぶ。 */
export const drawQuestions = (
  request: DrawRequest,
  random: Random,
): Question[] => {
  const answers = drawAnswers(request, random)
  if (request.mode !== 'choice') {
    return answers.map((student) => ({
      kind: 'input',
      voice: drawVoice(student, random),
      hints: request.mode === 'input',
    }))
  }
  if (request.pool.length < OPTION_COUNT) {
    return []
  }
  return drawOptions(answers, request.pool, random).map((options, i) => ({
    kind: 'choice',
    voice: drawVoice(answers[i], random),
    options,
  }))
}
