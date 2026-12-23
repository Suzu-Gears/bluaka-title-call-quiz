import type { Clip, Student, StudentKind } from '@/core/catalog'

import {
  formsOf,
  imageFile,
  parseFile,
  type ClipRecord,
  type Ledger,
  type Overrides,
  type StudentRecord,
} from './ledger'

const isWithheld = ({ withhold }: Overrides, { id }: StudentRecord) =>
  withhold === 'all' || withhold.includes(id)

const listed = (ledger: Ledger, overrides: Overrides) =>
  ledger.students.filter(({ id }) => !overrides.students[id]?.skip)

const readingOf = (name: string, readings: Overrides['readings']) => {
  const reading = Object.entries(readings).reduce(
    (text, [word, kana]) => text.replace(word, kana),
    name,
  )
  return reading === name ? undefined : reading
}

const kindOf = (record: StudentRecord, name: string): StudentKind => {
  if (record.collab) {
    return 'collab'
  }
  return name.includes('（') ? 'costume' : 'normal'
}

const toClip = ({ file }: ClipRecord, overrides: Overrides): Clip[] => {
  const { ref, folder } = parseFile(file)
  const { exclude, owner, label, cv } = overrides.clips[ref] ?? {}
  return exclude ? [] : [{ ref, file, image: owner ?? folder, label, cv }]
}

const unlessEmpty = <T>(list: T[]) => (list.length > 0 ? list : undefined)

const toStudent = (record: StudentRecord, overrides: Overrides): Student => {
  const fix = overrides.students[record.id] ?? {}
  const name = fix.name ?? record.name
  const forms = formsOf(record)
  return {
    id: record.id,
    name,
    reading: readingOf(name, overrides.readings),
    kind: kindOf(record, name),
    cv: fix.cv ?? record.cv,
    clips: isWithheld(overrides, record)
      ? []
      : record.clips.flatMap((clip) => toClip(clip, overrides)),
    images: forms,
    otherIds: unlessEmpty(
      [...forms, ...(fix.schaledbIds ?? [])].filter((id) => id !== record.id),
    ),
    formerNames: unlessEmpty(
      [...(record.formerNames ?? []), record.name].filter(
        (former) => former !== name,
      ),
    ),
  }
}

/** 目録に、人が書いた直しを重ねる。 */
export const compose = (ledger: Ledger, overrides: Overrides): Student[] =>
  listed(ledger, overrides).map((record) => toStudent(record, overrides))

/** 成果物に入れるファイル。出題から外した音声も、更新前の PWA のために含む。 */
export const filesToServe = (ledger: Ledger, overrides: Overrides): string[] =>
  listed(ledger, overrides)
    .filter((record) => !isWithheld(overrides, record))
    .flatMap((record) => [
      ...formsOf(record).map(imageFile),
      ...record.clips.map(({ file }) => file),
    ])
