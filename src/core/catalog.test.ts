import { expect, it } from 'vitest'

import { byId, catalog, studentNamed } from '../../tests/fixtures'
import { indexById, parseCatalog, sortByName, type Student } from './catalog'

it('公開中の全員を、欠けも重なりもなく目録に直す', () => {
  expect(catalog.students).toHaveLength(282)
  expect(new Set(catalog.students.map(({ id }) => id)).size).toBe(282)
  const refs = catalog.students.flatMap(({ clips }) => clips.map((c) => c.ref))
  expect(refs).toHaveLength(286)
  expect(new Set(refs).size).toBe(286)
})

it('五十音順は、漢字の名前を読みで並べ、同じキャラは実装順にする', () => {
  const names = sortByName(catalog.students).map(({ name }) => name)
  expect(names.slice(0, 3)).toEqual(['アイリ', 'アイリ（バンド）', 'アオバ'])
  const around = (name: string) =>
    [-1, 1].map((step) => names[names.indexOf(name) + step][0])
  expect(around('初音ミク')).toEqual(['ハ', 'ハ'])
  expect(names.indexOf('アル（正月）')).toBeLessThan(
    names.indexOf('アル（ドレス）'),
  )
  // 濁点は、付かない字と同じ所に並ぶ
  expect(names.indexOf('ジュリ')).toBeLessThan(names.indexOf('シュン'))
})

it('形態の Id や以前の Id からも引ける', () => {
  expect(byId.get(10099)).toBe(studentNamed('ホシノ（臨戦）'))
  expect(byId.get(1)).toBeUndefined()

  const renamed: Student = {
    ...studentNamed('アル'),
    otherIds: [studentNamed('シロコ').id, 9],
  }
  const mixed = indexById([studentNamed('シロコ'), renamed])
  expect(mixed.get(9)).toBe(renamed)
  // 今の Id が、ほかの生徒の以前の Id より優先
  expect(mixed.get(studentNamed('シロコ').id)?.name).toBe('シロコ')
})

it('知らない形の目録は読まない', () => {
  expect(parseCatalog(catalog)).toBe(catalog)
  expect(parseCatalog({ ...catalog, schema: 2 })).toBeNull()
  expect(parseCatalog({ schema: 1 })).toBeNull()
  expect(parseCatalog({ schema: 1, students: [] })).toBeNull()
  expect(parseCatalog(null)).toBeNull()
})
