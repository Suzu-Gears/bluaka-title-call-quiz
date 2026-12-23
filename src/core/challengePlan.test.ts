import { describe, expect, it } from 'vitest'

import { seeded, studentNamed, students } from '../../tests/fixtures'
import type { Challenge, ChallengeQuestion } from './challenge'
import { planChallenge } from './challengePlan'

const plan = (challenge: Challenge, seed = 1) =>
  planChallenge(challenge, students, seeded(seed))

const planOne = (question: ChallengeQuestion, seed = 1) => {
  const { questions, ...counts } = plan({ title: '', q: [question] }, seed)
  return { question: questions[0], ...counts }
}

describe('今の目録で組む', () => {
  const aru = studentNamed('アル').id
  const hina = studentNamed('ヒナ').id
  const cherino = studentNamed('チェリノ').id

  it('決まった誤答はそのまま、残りは無作為に、位置は毎回変わる', () => {
    const places = new Set<number>()
    for (let seed = 0; seed < 40; seed++) {
      const { question } = planOne({ t: 'c', a: aru, o: [hina], r: 2 }, seed)
      const options = question.kind === 'choice' ? question.options : []
      expect(new Set(options).size).toBe(4)
      expect(options).toEqual(expect.arrayContaining([aru, hina]))
      places.add(options.indexOf(aru))
    }
    expect(places.size).toBe(4)
  })

  it('決まった音声だけが鳴る', () => {
    for (let seed = 0; seed < 20; seed++) {
      expect(
        planOne({ t: 'i', a: cherino, clip: 'cherino_title.g1' }, seed),
      ).toMatchObject({
        question: { voice: { clip: 'cherino_title.g1' }, hints: true },
        replaced: 0,
      })
    }
  })

  it('いない誤答や無くなった音声は補い、数を知らせる', () => {
    const { question, replaced } = planOne({ t: 'c', a: aru, o: [hina, 1, 2] })
    expect(question.kind === 'choice' && question.options).toHaveLength(4)
    expect(replaced).toBe(1)
    expect(
      planOne({ t: 'i', a: cherino, clip: 'gone.g1', lu: true }),
    ).toMatchObject({ question: { hints: false }, replaced: 1 })
  })

  it('形態の Id の誤答が正解と同じ生徒なら、別の生徒に替える', () => {
    const hoshino = studentNamed('ホシノ（臨戦）').id
    const { question } = planOne({ t: 'c', a: hoshino, o: [10099, hina] })
    const options = question.kind === 'choice' ? question.options : []
    expect(new Set(options).size).toBe(3)
  })

  it('正解の生徒がいない問題は出さず、数を知らせる', () => {
    expect(
      plan({
        title: '',
        q: [
          { t: 'i', a: 1 },
          { t: 'm', e: [aru, 1] },
          { t: 'i', a: aru },
        ],
      }),
    ).toMatchObject({ questions: [{ kind: 'input' }], missing: 2 })
  })

  it('組み合わせは、声と札が同じ顔ぶれで、並びが違う', () => {
    const e = [aru, hina, cherino]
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
