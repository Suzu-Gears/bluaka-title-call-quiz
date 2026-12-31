import { latestClips, type StudentId, type VoicedStudent } from './catalog'
import { sample, shuffle, type Random } from './random'
import type { Question, Voice } from './round'
import { characterOf } from './studentName'

/** NORMAL = choice、HARD = input、LUNATIC = blind（候補なしの入力）。 */
export type Mode = 'choice' | 'input' | 'blind'

/** ランダムか、未正解・苦手な生徒に絞る学習か。 */
export type DrawMode = 'random' | 'study'

const OPTION_COUNT = 4

/** 同じキャラの別衣装を並べようとする割合。相手がいなければ並ばない。 */
const COSTUME_PAIR_RATE = 1 / 3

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
  /** その生徒と取り違えたことのある生徒。 */
  confusedWith?: (id: StudentId) => readonly StudentId[]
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
 * 全問分の 4 択をまとめて選ぶ。
 *
 * 人数が足りる回では、正解も誤答も、1 回の中で誰も 2 度出さない。取り違えた
 * 相手や別衣装は、まだ出ていないときだけ優先する。
 *
 * 足りない回（学習で多くの問題を出すとき）は、誤答を無作為に選ぶ。
 * 出た回数を揃えようとすると、「初めて見る顔が正解」のような手がかりになる。
 */
const drawOptions = (
  answers: readonly VoicedStudent[],
  { pool, confusedWith }: DrawRequest,
  random: Random,
): StudentId[][] => {
  const character = new Map(
    pool.map((student) => [student, characterOf(student.name)]),
  )
  const isPair = (a: VoicedStudent, b: VoicedStudent) =>
    character.get(a) === character.get(b)
  const isRoomy = answers.length * OPTION_COUNT <= pool.length
  const used = new Set(answers)

  return answers.map((answer) => {
    const options = [answer]
    const candidates = () =>
      pool.filter(
        (student) =>
          !options.includes(student) && !(isRoomy && used.has(student)),
      )
    const addOneOf = (students: VoicedStudent[]) => {
      const student = sample(students, random)
      if (student) {
        options.push(student)
        used.add(student)
      }
      return student
    }
    const unpaired = (students: VoicedStudent[]) =>
      students.filter((student) => !options.some((o) => isPair(o, student)))

    const confused = confusedWith?.(answer.id) ?? []
    const rival = addOneOf(
      candidates().filter(({ id }) => confused.includes(id)),
    )

    if (!(rival && isPair(answer, rival)) && random() < COSTUME_PAIR_RATE) {
      // 正解の側だけに別衣装を並べると「組になっている方が正解」と分かるので、
      // 半分は誤答どうしの組にする
      const one = random() < 0.5 ? answer : addOneOf(unpaired(candidates()))
      if (one) {
        addOneOf(candidates().filter((student) => isPair(one, student)))
      }
    }

    while (options.length < OPTION_COUNT) {
      const others = unpaired(candidates())
      addOneOf(others.length > 0 ? others : candidates())
    }
    return shuffle(
      options.map(({ id }) => id),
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
  return drawOptions(answers, request, random).map((options, i) => ({
    kind: 'choice',
    voice: drawVoice(answers[i], random),
    options,
  }))
}
