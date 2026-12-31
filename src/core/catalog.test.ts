import { expect, it } from 'vitest'

import { byId, catalog, studentNamed } from '../../tests/fixtures'
import {
  indexById,
  latestClips,
  parseCatalog,
  sortByName,
  type Student,
} from './catalog'

it('五十音順は、漢字の名前を読みで並べ、同じキャラは実装順にする', () => {
  const names = sortByName(catalog.students).map(({ name }) => name)
  expect(names.slice(0, 3)).toEqual(['アオイロ', 'イチコ', 'イツコ'])
  const around = (name: string) =>
    [-1, 1].map((step) => names[names.indexOf(name) + step][0])
  expect(around('試験ハナコ')).toEqual(['サ', 'ト'])
  // 五十音なら（ドレス）が先になる
  expect(names.indexOf('ムツエ（水着）')).toBeLessThan(
    names.indexOf('ムツエ（ドレス）'),
  )
})

it('五十音順では、濁点の付く字も、付かない字と同じ所に並ぶ', () => {
  const [shin, jiko] = ['シン', 'ジコ'].map((name) => ({
    ...studentNamed('イチコ'),
    name,
  }))
  expect(sortByName([shin, jiko])).toEqual([jiko, shin])
})

it('形態の Id や以前の Id からも引ける', () => {
  expect(byId.get(60002)).toBe(studentNamed('ナナセ（夜会）'))
  expect(byId.get(1)).toBeUndefined()

  const renamed: Student = {
    ...studentNamed('イチコ'),
    otherIds: [studentNamed('ヨツバ').id, 9],
  }
  const mixed = indexById([studentNamed('ヨツバ'), renamed])
  expect(mixed.get(9)).toBe(renamed)
  // 今の Id が、ほかの生徒の以前の Id より優先
  expect(mixed.get(studentNamed('ヨツバ').id)?.name).toBe('ヨツバ')
})

it('知らない形の生徒データは読まない', () => {
  expect(parseCatalog(catalog)).toBe(catalog)
  expect(parseCatalog({ ...catalog, schema: 2 })).toBeNull()
  expect(parseCatalog({ schema: 1 })).toBeNull()
  expect(parseCatalog({ schema: 1, students: [] })).toBeNull()
  expect(parseCatalog(null)).toBeNull()
})

it('録り直しは、番号が一番大きいものだけを残す', () => {
  const clips = ['a.g9', 'a.g10', 'b.g1'].map((ref) => ({
    ref,
    file: '',
    image: 1,
  }))
  expect(latestClips(clips).map(({ ref }) => ref)).toEqual(['a.g10', 'b.g1'])
})
