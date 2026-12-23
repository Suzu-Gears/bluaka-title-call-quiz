import { describe, expect, it } from 'vitest'

import { students } from '../../tests/fixtures'
import { characterOf, longestNamePart, splitStudentName } from './studentName'

describe('splitStudentName', () => {
  it.each([
    ['ミカ', ['ミカ']],
    ['カリン（バニーガール）', ['カリン', '（バニーガール）']],
    ['シロコ＊テラー', ['シロコ＊', 'テラー']],
    ['御坂美琴', ['御坂美琴']],
  ])('%s', (name, parts) => {
    expect(splitStudentName(name)).toEqual(parts)
  })

  it('空の部分を作らず、つなぐと元に戻る', () => {
    for (const name of [
      '',
      '（水着）',
      'シロコ＊',
      '＊テラー',
      'ホシノ（水着）',
    ]) {
      const parts = splitStudentName(name)
      expect(parts.join('')).toBe(name)
      if (name) expect(parts.every(Boolean)).toBe(true)
    }
  })
})

describe('longestNamePart', () => {
  it('始めの括弧は数えない', () => {
    expect(longestNamePart('カリン（バニーガール）')).toBe(7)
    expect(longestNamePart('ミカ')).toBe(2)
    expect(longestNamePart('シロコ＊テラー')).toBe(4)
  })
})

it('別衣装と「＊」の付く生徒を、同じキャラにまとめる', () => {
  const names = students.map(({ name }) => name)
  expect(names.filter((name) => characterOf(name) === 'シロコ').sort()).toEqual(
    ['シロコ', 'シロコ（ライディング）', 'シロコ（水着）', 'シロコ＊テラー'],
  )
})
