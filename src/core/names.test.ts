import { expect, it } from 'vitest'

import { names, studentNamed, students } from '../../tests/fixtures'
import { normalizeQuizAnswer } from '../../tests/fixtures/v2'
import type { Student } from './catalog'
import { indexNames } from './names'

const namesOf = (found: Student[]) => found.map(({ name }) => name)

it('公開中の全員が、書き方の違いを無くしても互いに区別できる', () => {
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
  ['しろこ', 'シロコ'],
  ['ｼﾛｺ', 'シロコ'],
  ['シロコ(水着)', 'シロコ（水着）'],
  ['しろこ水着', 'シロコ（水着）'],
  ['シロコテラー', 'シロコ＊テラー'],
  ['シロコ*テラー', 'シロコ＊テラー'],
  ['はつねみく', '初音ミク'],
  ['みさか みこと', '御坂美琴'],
  ['しろこみずぎ', 'シロコ（水着）'],
  ['ほしのりんせん', 'ホシノ（臨戦）'],
])('「%s」は %s', (input, name) => {
  expect(names.find(input)?.name).toBe(name)
})

it.each(['', '　', '（', 'シロ', 'だれでもない'])(
  '「%s」はどの生徒でもない',
  (input) => {
    expect(names.find(input)).toBeUndefined()
  },
)

it('以前の名前でも答えられる。ほかの生徒の今の名前が優先', () => {
  const [aru, shiroko] = ['アル', 'シロコ'].map(studentNamed)
  const renamed = { ...aru, formerNames: ['旧アル', 'シロコ'] }
  const mixed = indexNames([shiroko, renamed])
  expect(mixed.find('旧アル')).toBe(renamed)
  expect(mixed.find('シロコ')).toBe(shiroko)
})

it('候補は、名前の頭が合うものを先に、五十音順で出す', () => {
  expect(namesOf(names.suggest('な'))).toEqual([
    'ナギサ',
    'ナギサ（水着）',
    'ナグサ',
    'ナグサ（水着）',
    'ナツ',
    'ナツ（バンド）',
    'アスナ',
    'アスナ（バニーガール）',
  ])
  // 漢字の名前は読みで比べる
  expect(namesOf(names.suggest('みさ'))).toEqual([
    '御坂美琴',
    'ミサキ',
    'ミサキ（水着）',
    '食蜂操祈',
  ])
  expect(names.suggest('（')).toEqual([])
})

it('打ちかけのローマ字は無視する', () => {
  expect(names.suggest('しろｋ')).toEqual(names.suggest('しろ'))
  expect(names.suggest('しろＫ')).toEqual(names.suggest('しろ'))
  expect(names.suggest('ｋ')).toEqual([])
})
