import type { StudentId, VoicedStudent } from '@/core/catalog'
import { hasVoice } from '@/core/catalog'
import { drawQuestions, maxQuestions, type Mode } from '@/core/draw'
import { confusedWith, isWeak, masteryOf, type Totals } from '@/core/records'
import {
  answerWith,
  goNext,
  judge,
  missedStudents,
  phaseOf,
  resumeRound,
  scoreOf,
  startRound,
  voicesOf,
  type Question,
  type Reply,
  type Round,
  type Source,
  type Target,
} from '@/core/round'
import { studentImageUrl } from '@/platform/assets'
import { newId, onSavedElsewhere, readSaved, save } from '@/platform/storage'
import { playVoice, prepareVoices } from '@/platform/voice'

import { createStore } from '@/store'
import { rollStore } from './catalog'
import { recordAnswers, totalsStore } from './records'
import { settingsStore, type Settings } from './settings'

/** クイズの進行。Round を保存し、答えを記録し、声を鳴らす。 */

/** 出題中か、終わったばかりの回。 */
export const roundStore = createStore<Round | null>(null)

/** 問題が出てから声が鳴るまでの間（ms）。画面が切り替わったと分かる長さ。 */
const VOICE_DELAY = 500
/** 答えた直後の二度押しを、次の操作と取り違えないための時間（ms）。 */
const DOUBLE_PRESS = 350
const PERFECT_VOICE = 'kokona-hanamaru.mp3'
/** 1 問目を避ける生徒の数。続けて遊んでも、同じ声から始まらない。 */
const KEPT_FIRSTS = 5

/* ---- 出題する生徒を選ぶ ---- */

export interface Plan {
  mode: Mode
  target: Target
  /** 出てよい生徒。 */
  pool: VoicedStudent[]
  /** 正解になる生徒。 */
  targets: VoicedStudent[]
  /** 出せる問題の数。0 なら始められない。 */
  max: number
  count: number
}

export const planFor = (
  voiced: readonly VoicedStudent[],
  totals: Totals,
  { mode, target, kinds, count }: Settings,
): Plan => {
  const pool = voiced.filter(({ kind }) => kinds.includes(kind))
  const targets = pool.filter(
    ({ id }) =>
      target === 'all' ||
      (target === 'weak'
        ? isWeak(totals.get(id))
        : masteryOf(totals.get(id)) === 'none'),
  )
  const max = maxQuestions(mode, target, pool.length, targets.length)
  return { mode, target, pool, targets, max, count: Math.min(count, max) }
}

/* ---- 声と画像 ---- */

/** 問題の声のファイル。 */
export const voiceFileOf = (question: Question): string | undefined => {
  const roll = rollStore.get()
  const [{ student, clip }] = voicesOf(question)
  return typeof roll === 'string'
    ? undefined
    : roll.byId.get(student)?.clips.find(({ ref }) => ref === clip)?.file
}

/** 今の問題の声を鳴らし、次の 2 問を先に読む。 */
const present = ({ questions, at }: Round, delay: number) => {
  const file = voiceFileOf(questions[at])
  if (!file) {
    return
  }
  void playVoice(file, delay)
  const next = questions.slice(at + 1, at + 3)
  void prepareVoices(next.flatMap((question) => voiceFileOf(question) ?? []))
  for (const question of next) {
    const ids = question.kind === 'choice' ? question.options : []
    ids.forEach((id) => (new Image().src = studentImageUrl(id)))
  }
}

export const replayVoice = (): void => {
  const round = roundStore.get()
  const file = round && voiceFileOf(round.questions[round.at])
  if (file) {
    void playVoice(file)
  }
}

/* ---- 進める ---- */

const readRound = (): Round | null => {
  const roll = rollStore.get()
  return typeof roll === 'string'
    ? null
    : (resumeRound(readSaved('round'), roll.byId)?.round ?? null)
}

/**
 * 保存してある回が、画面に出ているのと同じ所か。別のタブで進んでいたら、
 * そちらに合わせる。続けると、同じ問題を二重に数えてしまう。
 */
const isInStep = (round: Round): boolean => {
  const saved = readRound()
  const same =
    saved?.id === round.id &&
    saved.at === round.at &&
    saved.replies.length === round.replies.length
  if (!same) {
    roundStore.set(saved)
  }
  return same
}

const keep = (round: Round) => {
  save('round', round)
  roundStore.set(round)
}

let answeredAt = 0

export const reply = (answer: Reply): void => {
  const round = roundStore.get()
  if (!round || phaseOf(round) !== 'asking' || !isInStep(round)) {
    return
  }
  answeredAt = performance.now()
  // 回を先に書く。間で落ちても、続きから開いて同じ問題を二重に数えない
  keep(answerWith(round, answer))
  recordAnswers(judge(round.questions[round.at], answer))
}

/** 全問に正解した回か。1 問も鳴らなかった回は、満点とみなさない。 */
export const isPerfect = (round: Round): boolean => {
  const { correct, total } = scoreOf(round)
  return total > 0 && correct === total
}

/** 答えた直後か。二度押しの 2 回目を無視するのに使う。 */
export const isJustAnswered = (): boolean =>
  performance.now() - answeredAt < DOUBLE_PRESS

export const next = (): void => {
  const round = roundStore.get()
  if (!round || phaseOf(round) !== 'answered' || isJustAnswered()) {
    return
  }
  if (!isInStep(round)) {
    return
  }
  const moved = goNext(round)
  keep(moved)
  window.scrollTo(0, 0)
  if (phaseOf(moved) === 'asking') {
    present(moved, VOICE_DELAY)
  } else if (isPerfect(moved)) {
    void playVoice(PERFECT_VOICE, VOICE_DELAY)
  }
}

/** 声が鳴らない問題を、数えずに飛ばす。答えは見せず、すぐ次へ進む。 */
export const passSilent = (): void => {
  reply({ kind: 'silent' })
  answeredAt = 0
  next()
}

export const playPerfectVoice = (): void => void playVoice(PERFECT_VOICE)

/* ---- 始める ---- */

const readFirsts = (): StudentId[] => {
  const saved = readSaved('firsts')
  return Array.isArray(saved) ? saved.map(Number) : []
}

const begin = (source: Source, questions: Question[]): boolean => {
  if (questions.length === 0) {
    return false
  }
  const [{ student }] = voicesOf(questions[0])
  save('firsts', [student, ...readFirsts()].slice(0, KEPT_FIRSTS))
  const round = startRound(newId(), source, questions)
  keep(round)
  window.scrollTo(0, 0)
  present(round, VOICE_DELAY)
  return true
}

const draw = ({ mode, pool, targets, count }: Plan): Question[] => {
  const totals = totalsStore.get()
  return drawQuestions(
    {
      mode,
      pool,
      targets,
      count,
      recentFirsts: readFirsts(),
      confusedWith: (id) => confusedWith(totals, id),
    },
    Math.random,
  )
}

/** 今の設定で始める。出せる問題が無ければ false。 */
export const startQuiz = (): boolean => {
  const roll = rollStore.get()
  if (typeof roll === 'string') {
    return false
  }
  const plan = planFor(roll.voiced, totalsStore.get(), settingsStore.get())
  return begin({ kind: 'normal', target: plan.target }, draw(plan))
}

const modeOf = (question: Question): Mode =>
  question.kind !== 'input' ? 'choice' : question.hints ? 'input' : 'blind'

/** 間違えた生徒だけで、もう一度始める。答え方は元の回と同じにする。 */
export const retryMissed = (round: Round): boolean => {
  const roll = rollStore.get()
  if (typeof roll === 'string') {
    return false
  }
  const studentsOf = (ids: readonly StudentId[]) =>
    ids.flatMap((id) => roll.byId.get(id) ?? []).filter(hasVoice)
  const appeared = studentsOf(
    round.questions.flatMap((question) => [
      ...voicesOf(question).map(({ student }) => student),
      ...(question.kind === 'choice' ? question.options : []),
    ]),
  )
  const kinds = new Set(appeared.map(({ kind }) => kind))
  const targets = studentsOf(missedStudents(round))
  return begin(
    { kind: 'retry' },
    draw({
      mode: modeOf(round.questions[0]),
      target: 'weak',
      pool: roll.voiced.filter(({ kind }) => kinds.has(kind)),
      targets,
      max: targets.length,
      count: targets.length,
    }),
  )
}

/** 保存してある回を開く。目録が替わったときも呼ぶ。 */
export const openRound = (): void => roundStore.set(readRound())

/** 途中の回か。 */
export const isUnfinished = (round: Round | null): round is Round =>
  round !== null && phaseOf(round) !== 'finished'

/** つづきから。まだ答えていない問題なら声を鳴らす。 */
export const resumeQuiz = (): void => {
  const round = roundStore.get()
  if (round && phaseOf(round) === 'asking') {
    present(round, VOICE_DELAY)
  }
}

onSavedElsewhere('round', openRound)
