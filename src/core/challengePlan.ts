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

const idsOf = (students: readonly Student[]): StudentId[] =>
  students.map(({ id }) => id)

/** 挑むたびに、今の生徒データで問題を組む。 */
export const planChallenge = (
  { q, shuffle: reorder }: Challenge,
  students: readonly Student[],
  random: Random,
): Question[] => {
  const voiced = students.filter(hasVoice)
  const byId = indexById(voiced)
  const findAll = (ids: readonly StudentId[]): VoicedStudent[] =>
    [...new Set(ids.map((id) => byId.get(id)))].filter(
      (student) => student !== undefined,
    )

  const plan = (question: ChallengeQuestion): Question | null => {
    if (question.t === 'm') {
      const members = findAll(question.e)
      if (members.length < question.e.length) {
        return null
      }
      const voices = shuffle(members, random).map((s) => drawVoice(s, random))
      return { kind: 'match', voices, cards: idsOf(shuffle(members, random)) }
    }

    const answer = byId.get(question.a)
    if (!answer) {
      return null
    }
    const clip = answer.clips.find(({ ref }) => ref === question.clip)
    const voice = clip
      ? { student: answer.id, clip: clip.ref }
      : drawVoice(answer, random)
    if (question.t === 'i') {
      return { kind: 'input', voice, hints: !question.lu }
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
    return { kind: 'choice', voice, options }
  }

  return (reorder ? shuffle(q, random) : q)
    .map(plan)
    .filter((question) => question !== null)
}
