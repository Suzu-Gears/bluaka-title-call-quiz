import { describe, expect, it } from 'vitest'

import { byId, seeded, studentNamed, students } from '../../tests/fixtures'
import { drawQuestions, maxQuestions, type DrawRequest } from './draw'
import type { Question } from './round'
import { characterOf } from './studentName'

type Choice = Extract<Question, { kind: 'choice' }>

const normals = students.filter(({ kind }) => kind === 'normal')

const drawChoices = (request: Partial<DrawRequest>, seed: number): Choice[] => {
  const pool = request.pool ?? students
  return drawQuestions(
    { mode: 'choice', pool, targets: pool, count: 10, ...request },
    seeded(seed),
  ) as Choice[]
}

const characters = ({ options }: Choice) =>
  options.map((id) => characterOf(byId.get(id)!.name))

/** 同じキャラが 2 人以上並ぶ問題の、組になっている方のキャラ。 */
const pairedCharacter = (question: Choice): string | undefined =>
  characters(question).find((name, i, all) => all.indexOf(name) !== i)

describe('問題数の上限', () => {
  it('ランダムの 4 択は人数÷4、学習では対象の全員', () => {
    expect(maxQuestions('choice', 'random', 148, 148)).toBe(37)
    expect(maxQuestions('choice', 'study', 148, 148)).toBe(148)
    expect(maxQuestions('choice', 'study', 148, 5)).toBe(5)
    expect(maxQuestions('choice', 'study', 3, 3)).toBe(0)
    expect(maxQuestions('choice', 'study', 4, 3)).toBe(3)
    expect(maxQuestions('input', 'random', 148, 148)).toBe(148)
    expect(maxQuestions('blind', 'study', 3, 2)).toBe(2)
  })
})

describe('正解の選び方', () => {
  it('正解は重ならず、その生徒の音声が付く', () => {
    for (const mode of ['choice', 'input', 'blind'] as const) {
      const questions = drawQuestions(
        { mode, pool: students, targets: students, count: 282 },
        seeded(3),
      )
      expect(questions).toHaveLength(282)
      const answers = questions.map((question) => {
        if (question.kind === 'match') {
          throw new Error('組み合わせは出ない')
        }
        const { student, clip } = question.voice
        const refs = byId.get(student)?.clips.map(({ ref }) => ref)
        expect(refs).toContain(clip)
        return student
      })
      expect(new Set(answers).size).toBe(282)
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

  it('音声が 2 つある生徒は、どちらも出る', () => {
    const cherino = studentNamed('チェリノ')
    const clips = Array.from({ length: 50 }, (_, seed) => {
      const [question] = drawQuestions(
        { mode: 'input', pool: students, targets: [cherino], count: 1 },
        seeded(seed),
      )
      return question.kind === 'input' ? question.voice.clip : ''
    })
    expect(new Set(clips).size).toBe(2)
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
  /** 10 問の回を 400 回分。割合を見る試験で使い回す。 */
  const manyFrom = (pool: typeof students) =>
    Array.from({ length: 400 }, (_, seed) => drawChoices({ pool }, seed))
  const costumes = students.filter(({ kind }) => kind === 'costume')
  const many = {
    全員: manyFrom(students).flat(),
    別衣装だけ: manyFrom(costumes).flat(),
  }

  it('どの問題も、正解を含む違う 4 人。選んだ種類の外からは出さない', () => {
    const allowed = new Set(normals.map(({ id }) => id))
    for (let seed = 0; seed < 10; seed++) {
      for (const question of drawChoices({ pool: normals, count: 37 }, seed)) {
        expect(new Set(question.options).size).toBe(4)
        expect(question.options).toContain(question.voice.student)
        expect(question.options.every((id) => allowed.has(id))).toBe(true)
      }
    }
  })

  it('上限までなら、1 回の中で誰も 2 度出ない', () => {
    for (const pool of [students, normals, normals.slice(0, 8)]) {
      const count = maxQuestions('choice', 'random', pool.length, pool.length)
      for (let seed = 0; seed < 10; seed++) {
        const shown = drawChoices(
          { pool, count, confusedWith: () => pool.map(({ id }) => id) },
          seed,
        ).flatMap(({ options }) => options)
        expect(shown).toHaveLength(count * 4)
        expect(new Set(shown).size).toBe(count * 4)
      }
    }
  })

  it('絞った長い回でも、初めて見る顔が正解とは限らない', () => {
    let alone = 0
    let hits = 0
    for (let seed = 0; seed < 50; seed++) {
      const seen = new Set<number>()
      for (const question of drawChoices({ pool: normals, count: 60 }, seed)) {
        const fresh = question.options.filter((id) => !seen.has(id))
        if (fresh.length === 1) {
          alone += 1
          hits += Number(fresh[0] === question.voice.student)
        }
        question.options.forEach((id) => seen.add(id))
      }
    }
    // 正解はその回で初めてのことが多いので、無作為でも半分ほどになる
    expect(alone).toBeGreaterThan(300)
    expect(hits / alone).toBeLessThan(0.65)
  })

  it('正解の位置が偏らない', () => {
    const places = [0, 0, 0, 0]
    for (const { options, voice } of many.全員) {
      places[options.indexOf(voice.student)] += 1
    }
    for (const count of places) {
      expect(count / 4000).toBeCloseTo(0.25, 1)
    }
  })

  it.each([
    ['全員', many.全員],
    ['別衣装だけ', many.別衣装だけ],
  ])('%s: 別衣装の組は時々出て、正解の手がかりにならない', (_, questions) => {
    const paired = questions.filter(pairedCharacter)
    const answerInPair = paired.filter(({ options, voice }) => {
      const answer = byId.get(voice.student)!
      return options.some((id) => {
        const { name } = byId.get(id)!
        return (
          id !== answer.id && characterOf(name) === characterOf(answer.name)
        )
      })
    })
    expect(paired.length / questions.length).toBeGreaterThan(0.1)
    expect(paired.length / questions.length).toBeLessThan(0.36)
    // 4 人のうち 2 人が組なので、手がかりにならなければ半分になる
    expect(answerInPair.length / paired.length).toBeCloseTo(0.5, 1)
  })

  it('組になれる人が 2 人だけでも、その 2 人ばかり出ない', () => {
    const shiroko = studentNamed('シロコ').id
    const rounds = manyFrom(normals).filter((round) =>
      round.some(({ options }) => options.includes(shiroko)),
    )
    // 10 問で 40 人が出るので、148 人の誰でも 27% ほど
    expect(rounds.length / 400).toBeLessThan(0.35)
  })

  it('同じキャラが並ぶのは 1 問に 1 組、2 人まで', () => {
    const confusedWith = (id: number) =>
      costumes
        .filter((s) => characterOf(s.name) === characterOf(byId.get(id)!.name))
        .map((s) => s.id)
    const confused = Array.from({ length: 40 }, (_, seed) =>
      drawChoices({ confusedWith }, seed),
    ).flat()
    for (const question of [...many.全員, ...confused]) {
      expect(new Set(characters(question)).size).toBeGreaterThanOrEqual(3)
    }
  })

  it('同じキャラしか残っていなければ、それで 4 人にする', () => {
    const pool = students.filter(({ name }) => characterOf(name) === 'シロコ')
    expect(drawChoices({ pool, count: 1 }, 1)[0].options).toHaveLength(4)
  })

  it('取り違えた相手を並べる。もう出た生徒なら並べない', () => {
    const [aru, hina] = ['アル', 'ヒナ'].map(studentNamed)
    const confusedWith = (id: number) => (id === aru.id ? [hina.id] : [])
    for (let seed = 0; seed < 50; seed++) {
      const [question] = drawChoices({ targets: [aru], confusedWith }, seed)
      expect(question.options).toContain(hina.id)
      const both = drawChoices({ targets: [aru, hina], confusedWith }, seed)
      const shown = both.flatMap(({ options }) => options)
      expect(shown.filter((id) => id === hina.id)).toHaveLength(1)
    }
  })

  it('4 人に足りなければ出さない', () => {
    expect(drawChoices({ pool: students.slice(0, 3) }, 1)).toEqual([])
    expect(drawChoices({ targets: [] }, 1)).toEqual([])
  })
})
