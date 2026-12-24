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
  type Phase,
  type Question,
  type Reply,
  type Round,
  type Source,
  type Target,
} from '@/core/round'
import { studentImageUrl } from '@/platform/assets'
import { newId, onSavedElsewhere, readSaved, save } from '@/platform/storage'
import { playVoice, prepareVoices, resetVoice } from '@/platform/voice'

import { createStore } from '@/store'
import { rollStore } from './catalog'
import { recordAnswers, totalsStore } from './records'
import { settingsStore, type Settings } from './settings'

/** クイズの進行。Round を保存し、答えを記録し、声を鳴らす。 */

/** 出題中か、終わったばかりの回。 */
export const roundStore = createStore<Round | null>(null)

/** 問題が出てから声が鳴るまでの間（ms）。画面が切り替わったと分かる長さ。 */
const VOICE_DELAY = 500
/** 二度押しの 2 回目とみなす時間（ms）。声が鳴るより前に終わらせる。 */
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
const voiceFileOf = (question: Question): string | undefined => {
  const roll = rollStore.get()
  const [{ student, clip }] = voicesOf(question)
  return typeof roll === 'string'
    ? undefined
    : roll.byId.get(student)?.clips.find(({ ref }) => ref === clip)?.file
}

/** 今の問題の声を鳴らし、次の 2 問を先に読む。 */
const present = ({ questions, at }: Round) => {
  const file = voiceFileOf(questions[at])
  if (!file) {
    return
  }
  void playVoice(file, VOICE_DELAY)
  const next = questions.slice(at + 1, at + 3)
  void prepareVoices(next.flatMap((question) => voiceFileOf(question) ?? []))
  for (const question of next) {
    const ids = question.kind === 'choice' ? question.options : []
    ids.forEach((id) => (new Image().src = studentImageUrl(id)))
  }
}

/* ---- 保存と読み直し ---- */

/** 今の目録に無くて、続きの回から外した問題の数。 */
export const removedStore = createStore(0)

const readRound = (): ReturnType<typeof resumeRound> => {
  const roll = rollStore.get()
  try {
    return typeof roll === 'string'
      ? null
      : resumeRound(readSaved('round'), roll.byId)
  } catch {
    // 中身が壊れている。起動できなくなるより、続きをあきらめる
    return null
  }
}

/** 保存してある回を開く。目録が替わったときと、別のタブで進んだときも呼ぶ。 */
export const openRound = (): void => {
  const shown = roundStore.get()
  const saved = readRound()
  if (saved?.round.id !== shown?.id || saved?.round.at !== shown?.at) {
    // 前の問題の声を残すと、今の問題の声と取り違える
    resetVoice()
  }
  removedStore.set(saved?.removed ?? 0)
  roundStore.set(saved?.round ?? null)
}

/** 回が最後に動いた時刻。 */
let movedAt = -Infinity

const keep = (round: Round) => {
  save('round', round)
  removedStore.set(0)
  roundStore.set(round)
  movedAt = performance.now()
}

/* ---- 進める ---- */

/**
 * 問題が替わった直後か、答えた直後か。同じ場所のボタンが別の操作に替わるので、
 * 二度押しの 2 回目を無視するのに使う。
 */
export const isJustMoved = (): boolean =>
  performance.now() - movedAt < DOUBLE_PRESS

/**
 * 操作を受けてよいときだけ、今の回を返す。別のタブで進んでいたら、受けずに
 * そちらに合わせる。続けると、同じ問題を二重に数えてしまう。
 */
const takeRound = (phase: Phase): Round | null => {
  const round = roundStore.get()
  if (!round || phaseOf(round) !== phase || isJustMoved()) {
    return null
  }
  const saved = readRound()?.round
  if (
    saved?.id !== round.id ||
    saved.at !== round.at ||
    saved.replies.length !== round.replies.length
  ) {
    openRound()
    return null
  }
  return round
}

const settle = (round: Round, answer: Reply): Round => {
  const answered = answerWith(round, answer)
  // 回を先に書く。間で落ちても、続きから開いて同じ問題を二重に数えない
  keep(answered)
  recordAnswers(judge(round.questions[round.at], answer))
  return answered
}

const advance = (round: Round) => {
  const moved = goNext(round)
  keep(moved)
  window.scrollTo(0, 0)
  if (phaseOf(moved) === 'asking') {
    present(moved)
  } else if (isPerfect(moved)) {
    void playVoice(PERFECT_VOICE, VOICE_DELAY)
  } else {
    resetVoice()
  }
}

export const reply = (answer: Reply): void => {
  const round = takeRound('asking')
  if (round) {
    settle(round, answer)
  }
}

export const next = (): void => {
  const round = takeRound('answered')
  if (round) {
    advance(round)
  }
}

/** 声が鳴らない問題を、数えずに飛ばす。答えは見せず、すぐ次へ進む。 */
export const passSilent = (): void => {
  const round = takeRound('asking')
  if (round) {
    advance(settle(round, { kind: 'silent' }))
  }
}

/** 全問に正解した回か。1 問も鳴らなかった回は、満点とみなさない。 */
export const isPerfect = (round: Round): boolean => {
  const { correct, total } = scoreOf(round)
  return total > 0 && correct === total
}

export const playPerfectVoice = (): void => void playVoice(PERFECT_VOICE)

/* ---- 始める ---- */

const readFirsts = (): StudentId[] => {
  const saved = readSaved('firsts')
  return Array.isArray(saved) ? saved.map(Number) : []
}

const begin = (source: Source, questions: Question[]): boolean => {
  if (questions.length === 0 || isJustMoved()) {
    return false
  }
  const [{ student }] = voicesOf(questions[0])
  save('firsts', [student, ...readFirsts()].slice(0, KEPT_FIRSTS))
  const round = startRound(newId(), source, questions)
  keep(round)
  window.scrollTo(0, 0)
  present(round)
  return true
}

const draw = ({
  mode,
  pool,
  targets,
  count,
}: Pick<Plan, 'mode' | 'pool' | 'targets' | 'count'>): Question[] => {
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

/** 今の設定で始める。始められなければ false。 */
export const startQuiz = (): boolean => {
  const roll = rollStore.get()
  if (typeof roll === 'string') {
    return false
  }
  const settings = settingsStore.get()
  const { target, kinds } = settings
  const plan = planFor(roll.voiced, totalsStore.get(), settings)
  return begin({ kind: 'normal', target, kinds }, draw(plan))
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
  const kinds = [...new Set(appeared.map(({ kind }) => kind))]
  const targets = studentsOf(missedStudents(round))
  return begin(
    { kind: 'retry', kinds },
    draw({
      mode: modeOf(round.questions[0]),
      pool: roll.voiced.filter(({ kind }) => kinds.includes(kind)),
      targets,
      count: targets.length,
    }),
  )
}

/** 途中の回か。 */
export const isUnfinished = (round: Round | null): round is Round =>
  round !== null && phaseOf(round) !== 'finished'

/** つづきから。まだ答えていない問題なら声を鳴らす。 */
export const resumeQuiz = (): void => {
  const round = roundStore.get()
  movedAt = performance.now()
  if (round && phaseOf(round) === 'asking') {
    present(round)
  }
}

onSavedElsewhere('round', openRound)
