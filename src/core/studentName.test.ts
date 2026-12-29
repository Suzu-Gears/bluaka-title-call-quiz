import { describe, expect, it } from 'vitest'

import { students } from '../../tests/fixtures'
import { characterOf, longestNamePart, splitStudentName } from './studentName'

describe('splitStudentName', () => {
  it.each([
    ['ヤエコ', ['ヤエコ']],
    ['カリン（バニーガール）', ['カリン', '（バニーガール）']],
    ['ヨツバ＊クロ', ['ヨツバ＊', 'クロ']],
    ['架空太郎', ['架空太郎']],
  ])('%s', (name, parts) => {
    expect(splitStudentName(name)).toEqual(parts)
  })

  it('空の部分を作らず、つなぐと元に戻る', () => {
    for (const name of [
      '',
      '（水着）',
      'ヨツバ＊',
      '＊クロ',
      'ナナセ（水着）',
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
    expect(longestNamePart('ヤエコ')).toBe(3)
    expect(longestNamePart('ヨツバ＊クロ')).toBe(4)
  })
})

it('別衣装と「＊」の付く生徒を、同じキャラにまとめる', () => {
  const names = students.map(({ name }) => name)
  expect(names.filter((name) => characterOf(name) === 'ヨツバ').sort()).toEqual(
    ['ヨツバ', 'ヨツバ（サイクリング）', 'ヨツバ（水着）', 'ヨツバ＊クロ'],
  )
})
