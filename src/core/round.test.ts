import { describe, expect, it } from 'vitest'

import { byId, studentNamed } from '../../tests/fixtures'
import {
  answerWith,
  goNext,
  judge,
  missedStudents,
  percentOf,
  phaseOf,
  resultOf,
  resumeRound,
  scoreOf,
  startRound,
  type Question,
  type Reply,
  type Round,
} from './round'

const voice = (name: string) => {
  const student = studentNamed(name)
  return { student: student.id, clip: student.clips[0].ref }
}
const [aru, hina, iori, shiroko] = ['アル', 'ヒナ', 'イオリ', 'シロコ'].map(
  voice,
)

const choice: Question = {
  kind: 'choice',
  voice: aru,
  options: [iori.student, aru.student, hina.student, shiroko.student],
}
const input: Question = { kind: 'input', voice: hina, hints: true }
const match: Question = {
  kind: 'match',
  voices: [aru, hina, iori],
  cards: [hina.student, iori.student, aru.student],
}
const pick = (...students: number[]): Reply => ({ kind: 'pick', students })

const play = (questions: Question[], replies: Reply[]): Round =>
  replies.reduce(
    (round, reply) => goNext(answerWith(round, reply)),
    startRound(
      'r',
      { kind: 'normal', target: 'all', kinds: ['normal'] },
      questions,
    ),
  )

describe('進み方', () => {
  it('答える → 答え合わせ → 次へ → 結果', () => {
    let round = startRound('r', { kind: 'retry', kinds: ['normal'] }, [
      choice,
      input,
    ])
    expect(phaseOf(round)).toBe('asking')
    expect(goNext(round)).toBe(round)
    round = answerWith(round, pick(aru.student))
    expect(phaseOf(round)).toBe('answered')
    round = goNext(round)
    expect([phaseOf(round), round.at]).toEqual(['asking', 1])
    round = goNext(answerWith(round, { kind: 'skip' }))
    expect(phaseOf(round)).toBe('finished')
    expect(goNext(round)).toBe(round)
    expect(answerWith(round, { kind: 'skip' })).toBe(round)
  })

  it('同じ問題に 2 度答えても、始めの答えだけが残る', () => {
    const once = answerWith(play([choice], []), pick(hina.student))
    expect(answerWith(once, pick(aru.student))).toBe(once)
  })
})

describe('答え合わせ', () => {
  it('正解と、取り違えた相手', () => {
    expect(judge(choice, pick(aru.student))).toEqual([
      { student: aru.student, ok: true, named: false, picked: aru.student },
    ])
    expect(judge(choice, pick(hina.student))).toEqual([
      { student: aru.student, ok: false, named: false, picked: hina.student },
    ])
  })

  it('名前の入力の正解は、その印を付ける', () => {
    expect(judge(input, pick(hina.student))).toEqual([
      { student: hina.student, ok: true, named: true, picked: hina.student },
    ])
  })

  it('スキップは不正解。相手は残さない', () => {
    expect(judge(match, { kind: 'skip' })).toEqual(
      [aru, hina, iori].map(({ student }) => ({
        student,
        ok: false,
        named: false,
      })),
    )
  })

  it('組み合わせを途中で飛ばしたら、割り当てた分だけ正解になる', () => {
    const part: Reply = { kind: 'pick', students: [aru.student, null, null] }
    expect(judge(match, part)).toEqual([
      { student: aru.student, ok: true, named: false, picked: aru.student },
      { student: hina.student, ok: false, named: false },
      { student: iori.student, ok: false, named: false },
    ])
    expect(resultOf(match, part)).toBe('wrong')
  })

  it('組み合わせは声ごとに記録し、全部合って 1 問の正解', () => {
    const half = pick(aru.student, iori.student, hina.student)
    expect(judge(match, half).map(({ ok, picked }) => [ok, picked])).toEqual([
      [true, aru.student],
      [false, iori.student],
      [false, hina.student],
    ])
    expect(resultOf(match, half)).toBe('wrong')
    const all = pick(aru.student, hina.student, iori.student)
    expect(resultOf(match, all)).toBe('correct')
  })

  it('鳴らなかった問題は、記録にも成績にも数えない', () => {
    const silent: Reply = { kind: 'silent' }
    expect(judge(choice, silent)).toEqual([])
    expect(resultOf(choice, silent)).toBe('silent')
    const round = play(
      [choice, input, match],
      [silent, pick(hina.student), { kind: 'skip' }],
    )
    expect(scoreOf(round)).toEqual({ correct: 1, total: 2 })
    expect(missedStudents(round)).toEqual([
      aru.student,
      hina.student,
      iori.student,
    ])
  })

  it('何度間違えた生徒も、「もう一度」では 1 回だけ', () => {
    const skip: Reply = { kind: 'skip' }
    expect(
      missedStudents(play([input, match, input], [skip, skip, skip])),
    ).toEqual([hina.student, aru.student, iori.student])
  })
})

describe('つづきから', () => {
  const gone: Question = {
    kind: 'input',
    voice: { student: 1, clip: 'gone.g1' },
    hints: true,
  }

  it('保存して読み直しても同じ所から始まる', () => {
    const round = play([choice, input, match], [pick(aru.student)])
    expect(resumeRound(JSON.parse(JSON.stringify(round)), byId)).toEqual({
      round,
      removed: 0,
    })
  })

  it('いなくなった生徒の問題を外しても、答えと成績がずれない', () => {
    const round = play(
      [gone, choice, input, gone, match],
      [{ kind: 'skip' }, pick(aru.student)],
    )
    const resumed = resumeRound(round, byId)
    expect(resumed?.removed).toBe(2)
    expect(resumed?.round).toEqual(
      play([choice, input, match], [pick(aru.student)]),
    )
  })

  it('答え合わせの途中の問題が外れたら、次の問題から始まる', () => {
    const round = answerWith(play([gone, choice], []), { kind: 'skip' })
    expect(resumeRound(round, byId)?.round).toEqual(play([choice], []))
  })

  it('正答率は、1 問でも間違えていたら 100 にしない', () => {
    const percents = [
      [199, 200],
      [200, 200],
      [1, 3],
      [29, 100],
    ].map(([correct, total]) => percentOf({ correct, total }))
    expect(percents).toEqual([99, 100, 33, 29])
  })

  it.each([
    null,
    'x',
    [],
    {},
    { v: 1 },
    { ...play([choice], []), v: 2 },
    { ...play([choice], []), at: 1 },
    { ...play([choice], []), at: undefined },
  ])('知らない形なら始めない: %j', (saved) => {
    expect(resumeRound(saved, byId)).toBeNull()
  })

  it('音声か選択肢が欠けた問題も外す。何も残らなければ null', () => {
    const noClip: Question = { ...choice, voice: { ...aru, clip: 'old.g1' } }
    const noOption: Question = { ...choice, options: [aru.student, 1] }
    expect(resumeRound(play([noClip, noOption], []), byId)).toBeNull()
    expect(
      resumeRound(play([noClip, input, noOption], []), byId)?.removed,
    ).toBe(2)
  })
})
