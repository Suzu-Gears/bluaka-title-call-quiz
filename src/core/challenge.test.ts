import { describe, expect, it } from 'vitest'

import { crowdOf, seeded, students } from '../../tests/fixtures'
import urls from '../../tests/fixtures/challenges.json'
import { decodeSharedQuizPayload } from '../../tests/fixtures/v2'
import {
  challengeUrl,
  decodeChallenge,
  encodeChallenge,
  findChallengeCode,
  parseQuestion,
  type Challenge,
  type ChallengeQuestion,
} from './challenge'
import { planChallenge } from './challengePlan'

/** 5 人とも今の生徒データにいる。 */
const V1_STUDENTS = [10005, 10010, 13004, 13008, 23005]

/** 1 問も欠けずに開けた中身。 */
const open = async (text: string): Promise<Challenge> => {
  const decoded = await decodeChallenge(findChallengeCode(text) ?? '')
  if (typeof decoded === 'string' || decoded.unreadable !== 0) {
    throw new Error(JSON.stringify(decoded))
  }
  return decoded.challenge
}

const pack = (raw: unknown): string =>
  `0.${Buffer.from(JSON.stringify(raw)).toString('base64url')}`

describe('2.x で作った URL', () => {
  it.each([
    ['v1 multiple-choice', { t: 'c', o: [], r: 3 }],
    ['v1 name-input', { t: 'i' }],
    ['v1 name-input-lunatic', { t: 'i', lu: true }],
    ['v1 d3f24a5', { t: 'c', o: [], r: 3 }],
  ] as const)(
    '%s は、選んだ生徒を 1 問ずつ、毎回違う順で出す',
    async (key, form) => {
      const challenge = await open(urls[key])
      expect(challenge).toEqual({
        title: '対策委員会',
        shuffle: true,
        q: V1_STUDENTS.map((a) => ({ a, ...form })),
      })
      const { questions, missing, replaced } = planChallenge(
        challenge,
        students,
        seeded(1),
      )
      expect([questions.length, missing, replaced]).toEqual([5, 0, 0])
      for (const question of questions) {
        if (question.kind === 'choice') {
          expect(new Set(question.options).size).toBe(4)
          expect(question.options).toContain(question.voice.student)
        }
      }
    },
  )

  it.each(['v2 d3f24a5', 'v2 f5f34e1', 'v2 plain'] as const)(
    '%s は、2.1 と同じ中身で開く',
    async (key) => {
      const code = findChallengeCode(urls[key])!
      const { v, ...old } = (await decodeSharedQuizPayload(code))!
      expect(v).toBe(2)
      const challenge = await open(urls[key])
      expect(challenge).toEqual(old)
      expect(planChallenge(challenge, students, seeded(1))).toMatchObject({
        missing: 0,
        replaced: 0,
      })
    },
  )

  it('今の版で作った URL も、2.1 で同じ中身で開く', async () => {
    const challenge = await open(urls['v2 f5f34e1'])
    const code = await encodeChallenge(challenge)
    expect(await decodeSharedQuizPayload(code)).toEqual({ v: 2, ...challenge })
    expect(await open(challengeUrl('https://example.com/', code))).toEqual(
      challenge,
    )
  })

  it('v1 は、当時の上限の 300 人を選んだものでも、全問開ける', async () => {
    const ids = Array.from({ length: 300 }, (_, i) => 10000 + i)
    const { q } = await open(pack({ v: 1, mode: 'name-input', ids }))
    expect(q).toHaveLength(300)
  })

  it('一番大きく作っても開けて、値は URL にそのまま置ける字だけになる', async () => {
    const o = [1, 2, 3, 4, 5, 6, 7].map((n) => 90000 + n)
    const q: ChallengeQuestion[] = crowdOf(100)
      .slice(0, 100)
      .map(({ id, clips }) => ({ t: 'c', a: id, o, clip: clips[0].ref }))
    for (const end of ['a', 'aa', 'aaa']) {
      const challenge = {
        title: '題'.repeat(37) + end,
        author: '作'.repeat(20),
        desc: '説'.repeat(100),
        q,
      }
      const code = await encodeChallenge(challenge)
      expect(code).toMatch(/^1\.[\w-]+$/)
      expect(await open(code)).toEqual(challenge)
      expect(await open(pack({ v: 2, ...challenge }))).toEqual(challenge)
    }
  })
})

describe('貼り付けた文から拾う', () => {
  const url = urls['v2 plain']
  const code = url.split('#c=')[1]

  it.each([
    ['投稿の文ごと', urls.post],
    ['文の途中', `これ解いてみて ${url} むずかしいよ`],
    ['すぐ後ろに文字', `「${url}」`],
    ['ほかの項目の後ろ', url.replace('#c=', '#x=1&c=')],
    ['? の後ろ', url.replace('#c=', '?c=')],
    ['# が %23 に変わった', encodeURIComponent(url)],
    ['値だけ', ` ${code}\n`],
    ['日付で始まる文の中', `2026.12.23 水曜日 10:12 すず ${url}`],
    ['小数で始まる文の中', `1.5時間かけて作った ${url}`],
  ])('%s', async (_, text) => {
    expect((await open(text)).title).toBe('似た声だけ集めた5問')
  })

  it.each(['', '3.5時間かかった', 'https://example.com/#abc=1.xyz', 'c=1.xyz'])(
    '「%s」には無い',
    (text) => {
      expect(findChallengeCode(text)).toBeNull()
    },
  )
})

describe('開けない理由', () => {
  const q = [{ t: 'i', a: 10005 }]
  it.each([
    ['空', '', 'broken'],
    ['途中で切れた URL', '1.q1YqU7Iy1FEqySzJ', 'broken'],
    ['でたらめ', '1.!!!', 'broken'],
    ['JSON ではない', '0.aGVsbG8', 'broken'],
    ['長すぎる', pack({ v: 2, q, more: 'x'.repeat(20_000) }), 'broken'],
    ['問題の欄が無い', pack({ v: 2, title: 'x' }), 'broken'],
    ['問題が無い', pack({ v: 2, title: 'x', q: [] }), 'broken'],
    ['全部壊れた問題', pack({ v: 2, q: [{ t: 'z' }] }), 'broken'],
    ['版が無い', pack({ q }), 'broken'],
    ['新しい版', pack({ v: 3, q }), 'newer'],
  ])('%s', async (_, code, reason) => {
    expect(await decodeChallenge(code)).toBe(reason)
  })

  it.each(['これ https://example.com/#c=2.ab-c_d 解いて', '2.ab-c_d'])(
    '新しい圧縮の挑戦状も拾い、更新が要ると分かる: %s',
    async (text) => {
      expect(await decodeChallenge(findChallengeCode(text)!)).toBe('newer')
    },
  )

  it('壊れた問題だけを捨てて、数を知らせる', async () => {
    const code = pack({
      v: 2,
      title: ' あ'.repeat(40),
      later: 1,
      q: [...q, { t: 'c', a: 10005, o: [] }, { t: 'i', a: -1 }, null],
    })
    expect(await decodeChallenge(code)).toMatchObject({
      challenge: { title: ' あ'.repeat(40).trim().slice(0, 40) },
      unreadable: 3,
    })
  })
})

it('題名を絵文字の途中で切っても、欠けた字を残さない', async () => {
  const q: Challenge['q'] = [{ t: 'i', a: 10005 }]
  const code = await encodeChallenge({ title: `あ${'😀'.repeat(20)}`, q })
  expect(await open(code)).toMatchObject({ title: `あ${'😀'.repeat(19)}` })
})

describe('問題の検査', () => {
  it.each([
    [
      { t: 'c', a: 1, o: [2, 2, 1, 'x', 3], r: 9 },
      { t: 'c', a: 1, o: [2, 3], r: 5 },
    ],
    [
      { t: 'c', a: 1, o: [2], clip: '../x.g1' },
      { t: 'c', a: 1, o: [2] },
    ],
    [
      { t: 'c', a: 1, o: [2, 3, 4, 5, 6, 7, 8, 9], r: 1 },
      { t: 'c', a: 1, o: [2, 3, 4, 5, 6, 7, 8] },
    ],
    [{ t: 'c', a: 1, o: [1] }, null],
    [{ t: 'm', e: [1, 1] }, null],
    [
      { t: 'm', e: [1, 2] },
      { t: 'm', e: [1, 2] },
    ],
    [
      { t: 'm', e: [1, 2, 3, 4, 5, 6] },
      { t: 'm', e: [1, 2, 3, 4, 5, 6] },
    ],
    [{ t: 'm', e: [1, 2, 3, 4, 5, 6, 7] }, null],
    [
      { t: 'i', a: 1, clip: 'x_title.g1' },
      { t: 'i', a: 1, clip: 'x_title.g1' },
    ],
    [
      { t: 'i', a: 1, lu: 'x', more: 1 },
      { t: 'i', a: 1 },
    ],
    [{ t: 'i', a: 1.5 }, null],
    ['x', null],
  ])('%j', (raw, expected) => {
    expect(parseQuestion(raw)).toEqual(expected)
  })
})
