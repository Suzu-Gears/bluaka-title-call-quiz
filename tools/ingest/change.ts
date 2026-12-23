import type { StudentId } from '@/core/catalog'

import type { ClipRecord, Ledger, StudentRecord } from '../data/ledger'

/** 目録の変え方。review に理由があれば、人が見る。 */
export type Change = { review: string[] } & (
  | { kind: 'add'; record: StudentRecord }
  | { kind: 'edit'; id: StudentId; name: string; cv: string }
  /** url は、人が元の音声を聴く所。 */
  | { kind: 'voice'; id: StudentId; clip: ClipRecord; url: string }
  | { kind: 'confirm'; id: StudentId; file: string; schaledbMd5: string }
)

/** MD5 の記録は確かめなくてよいので、人が見る変更には入らない。 */
export type Reviewed = Exclude<Change, { kind: 'confirm' }>

export const needsReview = (change: Change): change is Reviewed =>
  change.review.length > 0

/** どの生徒の変更か。 */
export const idOf = (change: Change): StudentId =>
  change.kind === 'add' ? change.record.id : change.id

const renamed = (
  student: StudentRecord,
  { name, cv }: { name: string; cv: string },
): StudentRecord => ({
  ...student,
  name,
  cv,
  ...(name !== student.name && {
    formerNames: [...(student.formerNames ?? []), student.name],
  }),
})

const applyChange = (
  students: StudentRecord[],
  change: Change,
): StudentRecord[] => {
  const update = (
    id: StudentId,
    edit: (student: StudentRecord) => StudentRecord,
  ) => students.map((each) => (each.id === id ? edit(each) : each))

  switch (change.kind) {
    case 'add':
      return [...students, change.record]
    case 'edit':
      return update(change.id, (student) => renamed(student, change))
    case 'voice':
      return update(change.id, (student) => ({
        ...student,
        clips: [...student.clips, change.clip],
      }))
    case 'confirm': {
      const { file, schaledbMd5 } = change
      return update(change.id, (student) => ({
        ...student,
        clips: student.clips.map((clip) =>
          clip.file === file ? { ...clip, schaledbMd5 } : clip,
        ),
      }))
    }
  }
}

export const applyChanges = (ledger: Ledger, changes: Change[]): Ledger => ({
  ...ledger,
  students: changes.reduce(applyChange, ledger.students),
})
