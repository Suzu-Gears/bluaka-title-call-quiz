import { describe, expect, it } from 'vitest'

import { crowdOf, seeded, studentNamed, students } from '../../tests/fixtures'
import { indexById } from './catalog'
import { drawQuestions, maxQuestions, type DrawRequest } from './draw'
import type { Question } from './round'

type Choice = Extract<Question, { kind: 'choice' }>

const crowd = crowdOf(100)
const normals = crowd.filter(({ kind }) => kind === 'normal')
const byId = indexById(crowd)

const drawChoices = (request: Partial<DrawRequest>, seed: number): Choice[] => {
  const pool = request.pool ?? crowd
  return drawQuestions(
    { mode: 'choice', pool, targets: pool, count: 10, ...request },
    seeded(seed),
  ) as Choice[]
}

describe('問題数の上限', () => {
  it('ランダムの 4 択は人数÷4、学習では対象の全員', () => {
    expect(maxQuestions('choice', 'random', 100, 100)).toBe(25)
    expect(maxQuestions('choice', 'study', 100, 100)).toBe(100)
    expect(maxQuestions('choice', 'study', 100, 5)).toBe(5)
    expect(maxQuestions('choice', 'study', 3, 3)).toBe(0)
    expect(maxQuestions('choice', 'study', 4, 3)).toBe(3)
    expect(maxQuestions('input', 'random', 100, 100)).toBe(100)
    expect(maxQuestions('blind', 'study', 3, 2)).toBe(2)
  })
})

describe('正解の選び方', () => {
  it('正解は重ならず、その生徒の音声が付く', () => {
    for (const mode of ['choice', 'input', 'blind'] as const) {
      const questions = drawQuestions(
        { mode, pool: crowd, targets: crowd, count: crowd.length },
        seeded(3),
      )
      expect(questions).toHaveLength(crowd.length)
      const answers = questions.map((question) => {
        if (question.kind === 'match') {
          throw new Error('組み合わせは出ない')
        }
        const { student, clip } = question.voice
        const refs = byId.get(student)?.clips.map(({ ref }) => ref)
        expect(refs).toContain(clip)
        return student
      })
      expect(new Set(answers).size).toBe(crowd.length)
      expect(questions[0]).toMatchObject(
        mode === 'choice' ? { kind: 'choice' } : { hints: mode === 'input' },
      )
    }
  })

  it('2 問目より後も、毎回違う生徒が出る', () => {
    const seconds = Array.from({ length: 100 }, (_, seed) => {
      const [, { voice }] = drawChoices({ count: 2 }, seed)
      return voice.student
    })
    expect(new Set(seconds).size).toBeGreaterThan(50)
  })

  it('声優が代わった生徒は今の声だけ、形態ごとに声がある生徒はどれも出る', () => {
    const voicesOf = (name: string) => {
      const targets = [studentNamed(name)]
      const clips = Array.from({ length: 50 }, (_, seed) => {
        const [question] = drawQuestions(
          { mode: 'input', pool: students, targets, count: 1 },
          seeded(seed),
        )
        return question.kind === 'input' ? question.voice.clip : ''
      })
      return [...new Set(clips)].sort()
    }
    expect(voicesOf('イツコ')).toEqual(['cherino_title.g2'])
    expect(voicesOf('ムツエ（水着）')).toEqual([
      'ch60003_title.g1',
      'ch60004_title.g1',
    ])
  })

  it('1 問目は最近の 1 問目を避ける。候補が足りなければ古い方から諦める', () => {
    const firsts = (targetCount: number) => {
      const targets = normals.slice(0, targetCount)
      const recentFirsts = targets.slice(0, 2).map(({ id }) => id)
      const seen = Array.from({ length: 100 }, (_, seed) => {
        const [question] = drawQuestions(
          { mode: 'input', pool: normals, targets, count: 3, recentFirsts },
          seeded(seed),
        )
        return targets.findIndex(
          ({ id }) =>
            question.kind === 'input' && question.voice.student === id,
        )
      })
      return [...new Set(seen)].sort()
    }
    expect(firsts(4)).toEqual([2, 3])
    expect(firsts(3)).toEqual([1, 2])
    expect(firsts(2)).toEqual([0, 1])
    expect(firsts(1)).toEqual([0])
  })
})

describe('4 択の選び方', () => {
  it('どの問題も、正解を含む違う 4 人。選んだ種類の外からは出さない', () => {
    const allowed = new Set(normals.map(({ id }) => id))
    for (let seed = 0; seed < 10; seed++) {
      for (const question of drawChoices({ pool: normals, count: 30 }, seed)) {
        expect(new Set(question.options).size).toBe(4)
        expect(question.options).toContain(question.voice.student)
        expect(question.options.every((id) => allowed.has(id))).toBe(true)
      }
    }
  })

  it('上限までなら、1 回の中で誰も 2 度出ない', () => {
    for (const pool of [crowd, normals, normals.slice(0, 8)]) {
      const count = maxQuestions('choice', 'random', pool.length, pool.length)
      for (let seed = 0; seed < 10; seed++) {
        const shown = drawChoices({ pool, count }, seed).flatMap(
          ({ options }) => options,
        )
        expect(shown).toHaveLength(count * 4)
        expect(new Set(shown).size).toBe(count * 4)
      }
    }
  })

  it('4 人に足りなければ出さない', () => {
    expect(drawChoices({ pool: crowd.slice(0, 3) }, 1)).toEqual([])
    expect(drawChoices({ targets: [] }, 1)).toEqual([])
  })
})
