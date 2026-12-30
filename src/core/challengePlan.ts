import {
  hasVoice,
  indexById,
  type Student,
  type StudentId,
  type VoicedStudent,
} from './catalog'
import type { Challenge, ChallengeQuestion } from './challenge'
import { drawVoice } from './draw'
import { shuffle, type Random } from './random'
import type { Question } from './round'

export interface ChallengePlan {
  questions: Question[]
  /** 正解の生徒が今の生徒データにいなくて、出せない問題の数。 */
  missing: number
  /** 誤答の生徒や指定の音声が無くて、ほかのもので補った問題の数。 */
  replaced: number
}

const idsOf = (students: readonly Student[]): StudentId[] =>
  students.map(({ id }) => id)

/** 挑むたびに、今の生徒データで問題を組む。 */
export const planChallenge = (
  { q, shuffle: reorder }: Challenge,
  students: readonly Student[],
  random: Random,
): ChallengePlan => {
  const voiced = students.filter(hasVoice)
  const byId = indexById(voiced)
  const findAll = (ids: readonly StudentId[]): VoicedStudent[] =>
    [...new Set(ids.map((id) => byId.get(id)))].filter(
      (student) => student !== undefined,
    )

  const plan = (
    question: ChallengeQuestion,
  ): { question: Question; replaced: boolean } | null => {
    if (question.t === 'm') {
      const members = findAll(question.e)
      if (members.length < question.e.length) {
        return null
      }
      const voices = shuffle(members, random).map((s) => drawVoice(s, random))
      const cards = idsOf(shuffle(members, random))
      return { question: { kind: 'match', voices, cards }, replaced: false }
    }

    const answer = byId.get(question.a)
    if (!answer) {
      return null
    }
    const clip = answer.clips.find(({ ref }) => ref === question.clip)
    const voice = clip
      ? { student: answer.id, clip: clip.ref }
      : drawVoice(answer, random)
    const lostClip = question.clip !== undefined && !clip
    if (question.t === 'i') {
      return {
        question: { kind: 'input', voice, hints: !question.lu },
        replaced: lostClip,
      }
    }

    const chosen = [
      answer,
      ...findAll(question.o).filter((student) => student !== answer),
    ]
    const lost = question.o.length + 1 - chosen.length
    const filler = shuffle(
      voiced.filter((student) => !chosen.includes(student)),
      random,
    ).slice(0, (question.r ?? 0) + lost)
    const options = idsOf(shuffle([...chosen, ...filler], random))
    return {
      question: { kind: 'choice', voice, options },
      replaced: lostClip || lost > 0,
    }
  }

  const plans = (reorder ? shuffle(q, random) : q)
    .map(plan)
    .filter((planned) => planned !== null)
  return {
    questions: plans.map(({ question }) => question),
    missing: q.length - plans.length,
    replaced: plans.filter(({ replaced }) => replaced).length,
  }
}
