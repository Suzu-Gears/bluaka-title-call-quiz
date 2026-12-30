import type { Data, Overrides, StudentRecord } from './ledger'

/** テストで使う小さな生徒データ。違う所だけを渡して作る。 */

export const student = (
  part: Partial<StudentRecord> & { id: number },
): StudentRecord => ({
  name: 'イチコ',
  cv: '声優A',
  clips: [{ file: `audio/${part.id}/ichiko_title.g1.mp3`, from: 'schaledb' }],
  ...part,
})

export const dataOf = (
  students: StudentRecord[],
  overrides: Partial<Overrides> = {},
): Data => ({
  ledger: { schema: 1, students },
  overrides: {
    withhold: [],
    readings: {},
    students: {},
    clips: {},
    ...overrides,
  },
})
