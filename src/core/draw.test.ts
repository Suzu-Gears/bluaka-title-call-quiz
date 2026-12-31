import { describe, expect, it } from 'vitest'

import { crowdOf, seeded, studentNamed, students } from '../../tests/fixtures'
import { indexById } from './catalog'
import { drawQuestions, maxQuestions, type DrawRequest } from './draw'
import type { Question } from './round'
import { characterOf } from './studentName'

type Choice = Extract<Question, { kind: 'choice' }>

const crowd = crowdOf(100)
const normals = crowd.filter(({ kind }) => kind === 'normal')
const costumes = crowd.filter(({ kind }) => kind === 'costume')
const byId = indexById([...crowd, ...students])

const drawChoices = (request: Partial<DrawRequest>, seed: number): Choice[] => {
  const pool = request.pool ?? crowd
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
  /** 10 問の回を 400 回分。割合を見る試験で使い回す。 */
  const manyFrom = (pool: typeof crowd) =>
    Array.from({ length: 400 }, (_, seed) => drawChoices({ pool }, seed))
  const many = {
    全員: manyFrom(crowd).flat(),
    別衣装だけ: manyFrom(costumes).flat(),
  }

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
    const pair = [studentNamed('ヨツバ'), studentNamed('ヨツバ＊クロ')]
    const pool = [...normals, ...pair]
    const rounds = manyFrom(pool).filter((round) =>
      round.some(({ options }) => options.includes(pair[0].id)),
    )
    // 10 問で 40 人が出る。無作為なら、誰でも 40 / 人数の割合で出る
    const fair = 40 / pool.length
    expect(rounds.length / 400).toBeLessThan(fair + 0.08)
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
    const pool = students.filter(({ name }) => characterOf(name) === 'ヨツバ')
    expect(drawChoices({ pool, count: 1 }, 1)[0].options).toHaveLength(4)
  })

  it('取り違えた相手を並べる。もう出た生徒なら並べない', () => {
    const [first, second] = normals
    const confusedWith = (id: number) => (id === first.id ? [second.id] : [])
    for (let seed = 0; seed < 50; seed++) {
      const [question] = drawChoices({ targets: [first], confusedWith }, seed)
      expect(question.options).toContain(second.id)
      const both = drawChoices({ targets: [first, second], confusedWith }, seed)
      const shown = both.flatMap(({ options }) => options)
      expect(shown.filter((id) => id === second.id)).toHaveLength(1)
    }
  })

  it('4 人に足りなければ出さない', () => {
    expect(drawChoices({ pool: crowd.slice(0, 3) }, 1)).toEqual([])
    expect(drawChoices({ targets: [] }, 1)).toEqual([])
  })
})
