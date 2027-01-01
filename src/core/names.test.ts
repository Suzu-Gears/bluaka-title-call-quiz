import { expect, it } from 'vitest'

import { crowdOf, names, studentNamed, students } from '../../tests/fixtures'
import { normalizeQuizAnswer } from '../../tests/fixtures/v2'
import type { Student } from './catalog'
import { indexNames } from './names'

const namesOf = (found: Student[]) => found.map(({ name }) => name)

it('全員が、書き方の違いを無くしても互いに区別できる', () => {
  for (const student of students) {
    expect(names.find(student.name)).toBe(student)
  }
})

it('2.1 で正解になる書き方は、すべて正解になる', () => {
  for (const student of students) {
    const { name } = student
    for (const input of [normalizeQuizAnswer(name), ` ${name} `]) {
      expect(names.find(input)).toBe(student)
    }
  }
})

it.each([
  ['よつば', 'ヨツバ'],
  ['ﾖﾂﾊﾞ', 'ヨツバ'],
  ['ヨツバ(水着)', 'ヨツバ（水着）'],
  ['よつば水着', 'ヨツバ（水着）'],
  ['ヨツバクロ', 'ヨツバ＊クロ'],
  ['ヨツバ*クロ', 'ヨツバ＊クロ'],
  ['しけんはなこ', '試験ハナコ'],
  ['かくう たろう', '架空太郎'],
  ['よつばみずぎ', 'ヨツバ（水着）'],
  ['ななせやかい', 'ナナセ（夜会）'],
])('「%s」は %s', (input, name) => {
  expect(names.find(input)?.name).toBe(name)
})

it.each(['', '　', '（', 'ヨツ', 'だれでもない'])(
  '「%s」はどの生徒でもない',
  (input) => {
    expect(names.find(input)).toBeUndefined()
  },
)

it('終わりの「ん」が、変換の途中の「n」でも答えられる', () => {
  const student = { ...studentNamed('イチコ'), reading: '見本リン' }
  const index = indexNames([student])
  expect(index.find('見本りn')).toBe(student)
  expect(index.find('見本り')).toBeUndefined()
})

it('以前の名前でも答えられる。ほかの生徒の今の名前が優先', () => {
  const [ichiko, yotsuba] = ['イチコ', 'ヨツバ'].map(studentNamed)
  const renamed = { ...ichiko, formerNames: ['旧イチコ', 'ヨツバ'] }
  const mixed = indexNames([yotsuba, renamed])
  expect(mixed.find('旧イチコ')).toBe(renamed)
  expect(mixed.find('ヨツバ')).toBe(yotsuba)
})

it('候補は、名前の頭が合うものを先に、五十音順で出す', () => {
  expect(namesOf(names.suggest('な'))).toEqual([
    'ナナセ',
    'ナナセ（夜会）',
    '試験ハナコ',
    'ニイナ',
  ])
  // 漢字の名前は読みで比べる
  expect(namesOf(names.suggest('ろう'))).toEqual([
    '架空太郎',
    '仮名三郎',
    'サンゴロウ',
    '見本次郎',
  ])
  // 読みの頭が合う漢字の名前も、途中が合うだけの名前より先
  const amita = { ...studentNamed('イチコ'), id: 1, name: 'アミタ' }
  expect(
    namesOf(indexNames([...students, amita]).suggest('み')).slice(0, 3),
  ).toEqual(['ミツエ', '見本次郎', 'アミタ'])
  expect(indexNames(crowdOf(20)).suggest('ななし')).toHaveLength(8)
  expect(names.suggest('（')).toEqual([])
})

it('打ちかけのローマ字は無視する', () => {
  expect(names.suggest('よつｋ')).toEqual(names.suggest('よつ'))
  expect(names.suggest('よつＫ')).toEqual(names.suggest('よつ'))
  expect(names.suggest('ｋ')).toEqual([])
})
