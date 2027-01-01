import type { Student, StudentId, StudentKind } from './catalog'
import type { NewAnswer } from './records'

/**
 * 1 回分のクイズ。
 *
 * 正解・音声・選択肢は始めるときに全問分を決める。途中で抽選しないので、音声の
 * 先読みも、続きからの再開も、結果からの挑戦状づくりも、この 1 つで済む。
 * 画面の段階は replies と at から計算し、別の印を持たない。
 */

export interface Voice {
  student: StudentId
  /** Clip.ref */
  clip: string
}

export type Question =
  | { kind: 'choice'; voice: Voice; options: StudentId[] }
  /** hints が false なら候補を出さない（EXTREME）。 */
  | { kind: 'input'; voice: Voice; hints: boolean }
  | { kind: 'match'; voices: Voice[]; cards: StudentId[] }

export type Reply =
  /**
   * 選んだ生徒。組み合わせでは voices と同じ順、ほかは 1 人。
   * null は、割り当てないまま飛ばした声か、いない名前を打った答え。
   * typed は、打ったいない名前。自分の答えとして見せる。
   */
  | { kind: 'pick'; students: (StudentId | null)[]; typed?: string }
  | { kind: 'skip' }
  /** 音声が鳴らなかった。成績にも記録にも数えない。 */
  | { kind: 'silent' }

export interface ChallengeSource {
  kind: 'challenge'
  code: string
  title: string
  /** 作った人の試し遊び。答えを知っているので、記録に入れない。 */
  trial?: true
}

export type Source =
  /** kinds は出題した生徒の種類。名前の候補を、この中から出す。 */
  | { kind: 'normal'; kinds: StudentKind[] }
  /** of は、挑戦状の復習のときの、元の挑戦状。 */
  | { kind: 'retry'; kinds: StudentKind[]; of?: ChallengeSource }
  | ChallengeSource

export interface Round {
  /** 保存に残る形の版。問題や答えの種類を増やすときも上げる。 */
  v: 1
  /** 2 つのタブで同じ続きを開いたとき、同じ問題を二重に数えないための印。 */
  id: string
  source: Source
  questions: Question[]
  replies: Reply[]
  /** 今出ている問題。questions の数と同じなら結果。 */
  at: number
}

export const startRound = (
  id: string,
  source: Source,
  questions: Question[],
): Round => ({ v: 1, id, source, questions, replies: [], at: 0 })

/** この回の元になった挑戦状。ふつうのクイズなら undefined。 */
export const challengeOf = ({ source }: Round): ChallengeSource | undefined =>
  source.kind === 'challenge'
    ? source
    : source.kind === 'retry'
      ? source.of
      : undefined

export type Phase = 'asking' | 'answered' | 'finished'

export const phaseOf = ({ questions, replies, at }: Round): Phase =>
  at >= questions.length
    ? 'finished'
    : replies.length > at
      ? 'answered'
      : 'asking'

/** 答える。もう答えた問題なら何も変えず、同じ round を返す。 */
export const answerWith = (round: Round, reply: Reply): Round =>
  phaseOf(round) === 'asking'
    ? { ...round, replies: [...round.replies, reply] }
    : round

/** 次の問題か、結果へ進む。まだ答えていなければ何も変えない。 */
export const goNext = (round: Round): Round =>
  phaseOf(round) === 'answered' ? { ...round, at: round.at + 1 } : round

export const voicesOf = (question: Question): Voice[] =>
  question.kind === 'match' ? question.voices : [question.voice]

/** 1 問の答え合わせ。記録に書き足す形で、声ごとに 1 件。 */
export const judge = (question: Question, reply: Reply): NewAnswer[] => {
  if (reply.kind === 'silent') {
    return []
  }
  const picks = reply.kind === 'pick' ? reply.students : []
  return voicesOf(question).map(({ student }, i) => ({
    student,
    ok: picks[i] === student,
    named: question.kind === 'input',
  }))
}

export type Result = 'correct' | 'wrong' | 'silent'

/** 1 問の結果。組み合わせの問題は、全部合って正解。 */
export const resultOf = (question: Question, reply: Reply): Result =>
  reply.kind === 'silent'
    ? 'silent'
    : judge(question, reply).every(({ ok }) => ok)
      ? 'correct'
      : 'wrong'

export interface Score {
  correct: number
  total: number
}

export const scoreOf = ({ questions, replies }: Round): Score => {
  const results = replies
    .map((reply, i) => resultOf(questions[i], reply))
    .filter((result) => result !== 'silent')
  return {
    correct: results.filter((result) => result === 'correct').length,
    total: results.length,
  }
}

/** 正答率（%）。1 問でも間違えていたら 100 にしない。 */
export const percentOf = ({ correct, total }: Score): number =>
  Math.floor((correct * 100) / total)

/** 間違えた生徒。「間違えた生徒だけもう一度」に使う。 */
export const missedStudents = ({ questions, replies }: Round): StudentId[] => [
  ...new Set(
    replies.flatMap((reply, i) =>
      judge(questions[i], reply)
        .filter(({ ok }) => !ok)
        .map(({ student }) => student),
    ),
  ),
]

/**
 * 保存しておいた続きを、今の生徒データで再開できる形にする。
 * 生徒や音声が無くなった問題は外す。残らないか、知らない形なら null。
 */
export const resumeRound = (
  saved: unknown,
  students: ReadonlyMap<StudentId, Student>,
): { round: Round; removed: number } | null => {
  const round = saved as Round | null
  if (
    round?.v !== 1 ||
    !Array.isArray(round.questions) ||
    !Array.isArray(round.replies) ||
    !(round.at <= round.replies.length)
  ) {
    return null
  }
  // 組み合わせの札は voices と同じ顔ぶれなので、別に見なくてよい
  const isPlayable = (question: Question): boolean =>
    voicesOf(question).every(({ student, clip }) =>
      students.get(student)?.clips.some(({ ref }) => ref === clip),
    ) &&
    (question.kind !== 'choice' ||
      question.options.every((id) => students.has(id)))
  const keep = round.questions.map(isPlayable)
  const questions = round.questions.filter((_, i) => keep[i])
  if (questions.length === 0) {
    return null
  }
  return {
    round: {
      ...round,
      questions,
      replies: round.replies.filter((_, i) => keep[i]),
      at: keep.slice(0, round.at).filter(Boolean).length,
    },
    removed: round.questions.length - questions.length,
  }
}
