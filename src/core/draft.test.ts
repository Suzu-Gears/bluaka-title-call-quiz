import { describe, expect, it } from 'vitest'

import {
  byId,
  crowdOf,
  seeded,
  studentNamed,
  students,
} from '../../tests/fixtures'
import { indexById } from './catalog'
import { decodeChallenge, encodeChallenge } from './challenge'
import { planChallenge } from './challengePlan'
import {
  draftOf,
  isBlank,
  newQuestion,
  parseDraft,
  problemOf,
  toChallenge,
} from './draft'
import { drawQuestions } from './draw'
import type { Question } from './round'

const ichiko = studentNamed('イチコ').id
const niina = studentNamed('ニイナ').id

describe('下書き', () => {
  it('2.x の書きかけを、そのまま読む', () => {
    const draft = parseDraft({
      title: '便利屋',
      author: '',
      desc: '',
      shuffle: true,
      q: [
        { t: 'c', a: null, o: [niina], r: 2, clip: null },
        { t: 'm', e: [ichiko] },
        { t: 'i', a: ichiko, lu: true, clip: null },
        { t: 'x' },
      ],
    })
    expect(draft).toEqual({
      title: '便利屋',
      author: '',
      desc: '',
      shuffle: true,
      q: [
        { t: 'c', a: null, o: [niina], r: 2 },
        { t: 'm', e: [ichiko] },
        { t: 'i', a: ichiko, lu: true },
      ],
    })
    expect(draft.q.map(problemOf)).toEqual(['answer', 'pairs', null])
  })

  it('壊れていても、空の下書きとして読める', () => {
    for (const raw of [null, 'x', [], { q: 1 }, { q: [null, 3] }]) {
      expect(parseDraft(raw).q).toEqual([])
    }
  })

  it('正解だけを選べば、出せる問題になる', () => {
    for (const t of ['c', 'i'] as const) {
      const question = newQuestion(t)
      expect([isBlank(question), problemOf(question)]).toEqual([true, 'answer'])
      expect(
        problemOf({ ...question, a: ichiko } as typeof question),
      ).toBeNull()
    }
    expect(problemOf({ t: 'c', a: ichiko, o: [], r: 0 })).toBe('wrongs')
  })
})

describe('遊んだ回から作る', () => {
  const rebuild = async (questions: Question[]) => {
    const code = await encodeChallenge(toChallenge(draftOf(questions, byId)))
    const decoded = await decodeChallenge(code)
    if (typeof decoded === 'string') {
      throw new Error(decoded)
    }
    expect(decoded.unreadable).toBe(0)
    return planChallenge(decoded.challenge, students, seeded(9)).questions
  }

  /** 並びは毎回変わるので、顔ぶれで比べる。 */
  const sorted = (question: Question) =>
    question.kind === 'choice'
      ? { ...question, options: [...question.options].sort() }
      : question

  it.each(['choice', 'input', 'blind'] as const)(
    '%s: URL にして開いても、声も選択肢も同じ問題になる',
    async (mode) => {
      const questions = drawQuestions(
        { mode, pool: students, targets: students, count: 20 },
        seeded(3),
      )
      expect((await rebuild(questions)).map(sorted)).toEqual(
        questions.map(sorted),
      )
    },
  )

  it('100 問を超える分は入れない', () => {
    const crowd = crowdOf(120)
    const questions = drawQuestions(
      { mode: 'input', pool: crowd, targets: crowd, count: 120 },
      seeded(3),
    )
    expect(draftOf(questions, indexById(crowd)).q).toHaveLength(100)
  })
})
