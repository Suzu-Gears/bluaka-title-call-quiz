import { describe, expect, it } from 'vitest'

import { seeded, studentNamed, students } from '../../tests/fixtures'
import type { Challenge, ChallengeQuestion } from './challenge'
import { planChallenge } from './challengePlan'
import type { Question } from './round'

const plan = (challenge: Challenge, seed = 1) =>
  planChallenge(challenge, students, seeded(seed))

const planOne = (question: ChallengeQuestion, seed = 1) => {
  const { questions, ...counts } = plan({ title: '', q: [question] }, seed)
  return { question: questions[0], ...counts }
}

describe('今の生徒データで組む', () => {
  const ichiko = studentNamed('イチコ').id
  const niina = studentNamed('ニイナ').id
  const itsuko = studentNamed('イツコ').id
  /** 形態が 2 つあり、60002 でも指せる。 */
  const nanase = studentNamed('ナナセ（夜会）').id

  const optionsOf = (question: Question) =>
    question.kind === 'choice' ? question.options : []

  it('決まった誤答はそのまま、残りは無作為に、位置は毎回変わる', () => {
    const places = new Set<number>()
    const seen = new Set<number>()
    for (let seed = 0; seed < 40; seed++) {
      const { question } = planOne(
        { t: 'c', a: ichiko, o: [niina], r: 2 },
        seed,
      )
      const options = optionsOf(question)
      expect(new Set(options).size).toBe(4)
      expect(options).toEqual(expect.arrayContaining([ichiko, niina]))
      places.add(options.indexOf(ichiko))
      options.forEach((id) => seen.add(id))
    }
    expect(places.size).toBe(4)
    expect(seen.size).toBeGreaterThan(15)
  })

  it('前の声でも、決まっていればその声だけが鳴る', () => {
    for (let seed = 0; seed < 20; seed++) {
      expect(
        planOne({ t: 'i', a: itsuko, clip: 'cherino_title.g1' }, seed),
      ).toMatchObject({
        question: { voice: { clip: 'cherino_title.g1' }, hints: true },
        replaced: 0,
      })
    }
  })

  it('決まっていなければ、今の声が鳴る', () => {
    const now = { student: itsuko, clip: 'cherino_title.g2' }
    for (let seed = 0; seed < 20; seed++) {
      expect(planOne({ t: 'i', a: itsuko }, seed)).toMatchObject({
        question: { voice: now },
      })
      const { question } = planOne({ t: 'm', e: [ichiko, itsuko] }, seed)
      expect(question.kind === 'match' && question.voices).toContainEqual(now)
    }
  })

  it('いない誤答や無くなった音声は補い、数を知らせる', () => {
    const { question, replaced } = planOne({
      t: 'c',
      a: ichiko,
      o: [niina, 1, 2],
    })
    expect(optionsOf(question)).toHaveLength(4)
    expect(replaced).toBe(1)
    const lostClip = { a: itsuko, clip: 'gone.g1' }
    const voice = { clip: 'cherino_title.g2' }
    expect(planOne({ t: 'i', lu: true, ...lostClip })).toMatchObject({
      question: { voice, hints: false },
      replaced: 1,
    })
    expect(planOne({ t: 'c', o: [niina], ...lostClip })).toMatchObject({
      question: { voice },
      replaced: 1,
    })
  })

  it('同じ生徒は 2 度並ばず、音声の無い生徒は使わない', () => {
    const mute = { ...studentNamed('ニイナ'), clips: [] }
    const few = [studentNamed('イチコ'), studentNamed('イツコ'), mute]
    const q: ChallengeQuestion[] = [
      { t: 'c', a: ichiko, o: [niina], r: 6 },
      { t: 'i', a: niina },
    ]
    for (let seed = 0; seed < 10; seed++) {
      const { questions, ...counts } = planChallenge(
        { title: '', q },
        few,
        seeded(seed),
      )
      expect(questions.map((question) => optionsOf(question).sort())).toEqual([
        [ichiko, itsuko].sort(),
      ])
      expect(counts).toEqual({ missing: 1, replaced: 1 })
    }
  })

  it('形態の Id が同じ生徒を指すなら、1 人だけにして別の生徒で補う', () => {
    for (const { a, o } of [
      { a: nanase, o: [60002, niina] },
      { a: ichiko, o: [nanase, 60002] },
    ]) {
      const options = optionsOf(planOne({ t: 'c', a, o }).question)
      expect(options).toHaveLength(3)
      expect(new Set(options).size).toBe(3)
    }
  })

  it('正解の生徒がいない問題は出さず、数を知らせる', () => {
    expect(
      plan({
        title: '',
        q: [
          { t: 'i', a: 1 },
          { t: 'm', e: [ichiko, niina, 1] },
          { t: 'm', e: [ichiko, nanase, 60002] },
          { t: 'i', a: ichiko },
        ],
      }),
    ).toMatchObject({ questions: [{ kind: 'input' }], missing: 3 })
  })

  it('組み合わせは、声と札が同じ顔ぶれで、並びが違う', () => {
    const e = [ichiko, niina, itsuko]
    const orders = new Set<string>()
    for (let seed = 0; seed < 30; seed++) {
      const { question } = planOne({ t: 'm', e }, seed)
      if (question.kind !== 'match') {
        throw new Error('組み合わせではない')
      }
      const voices = question.voices.map(({ student }) => student)
      expect([...voices].sort()).toEqual([...e].sort())
      expect([...question.cards].sort()).toEqual([...e].sort())
      orders.add(voices.map((id) => question.cards.indexOf(id)).join())
    }
    expect(orders.size).toBe(6)
  })

  it('順番を変えるのは、そう作られたものだけ', () => {
    const ids = students.slice(0, 20).map(({ id }) => id)
    const q = ids.map((a) => ({ t: 'i' as const, a }))
    const order = (challenge: Challenge) =>
      plan(challenge).questions.map((question) =>
        question.kind === 'input' ? question.voice.student : 0,
      )
    expect(order({ title: '', q })).toEqual(ids)
    expect(order({ title: '', shuffle: true, q })).not.toEqual(ids)
  })
})
