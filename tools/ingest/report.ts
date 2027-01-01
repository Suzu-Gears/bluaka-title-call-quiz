import type { StudentId } from '@/core/catalog'

import {
  formsOf,
  parseFile,
  type Ledger,
  type StudentRecord,
} from '../data/ledger'
import {
  applyChanges,
  idOf,
  needsReview,
  type Change,
  type Reviewed,
} from './change'
import type { Result } from './ingest'
import { imageUrl } from './schale'

/** 端末とビルドのログに出す文。直し方や断り方は README の 11 章にある。 */

type ChangeOf<K extends Change['kind']> = Extract<Change, { kind: K }>

const SITE = 'https://bluaka-title-call-quiz.pages.dev'
const STUDENTS_URL = 'https://schaledb.com/data/jp/students.min.json'

const ofKind = <K extends Change['kind']>(changes: Change[], kind: K) =>
  changes.filter((change): change is ChangeOf<K> => change.kind === kind)

const findStudent = (ledger: Ledger, id: StudentId) =>
  ledger.students.find((student) => student.id === id)

/** 1 つずつの変更を、元のデータの場所と一緒に書く。 */
const detailsOf = (changes: Change[]): string[] => [
  ...ofKind(changes, 'add').map(
    ({ record: { id, name, cv } }) => `${name}（${id}、${cv}）`,
  ),
  ...ofKind(changes, 'voice').map(({ clip, url }) => `${clip.file} ← ${url}`),
  ...ofKind(changes, 'confirm').map(({ file }) => file),
]

const summaryOf = (ledger: Ledger, changes: Change[]): string => {
  const added = ofKind(changes, 'add').map(({ record }) => record)
  const confirms = ofKind(changes, 'confirm')
  const voiced = applyChanges(ledger, changes).students.filter(
    ({ id }) =>
      ofKind(changes, 'voice').some((voice) => voice.id === id) &&
      !added.some((record) => record.id === id),
  )
  const phrase = (students: { name: string }[], what: string) =>
    students.length > 0
      ? [`${students.map(({ name }) => name).join('、')}${what}`]
      : []
  return [
    ...phrase(added, 'を追加'),
    ...phrase(voiced, 'の音声を追加'),
    ...(confirms.length > 0
      ? [
          `音声 ${confirms.length} 本の MD5 を記録（同じ録音なので、画面は変わらない）`,
        ]
      : []),
  ].join('、')
}

/** 確かめるときに開く所。current は、「足すもの」まで入れた一覧での同じ生徒。 */
const sourcesOf = (
  change: Reviewed,
  current: StudentRecord | undefined,
): string[] => {
  switch (change.kind) {
    case 'add':
      return formsOf(change.record).map((id) => `画像 ${imageUrl(id)}`)
    case 'edit':
      return [`生徒データ ${STUDENTS_URL}`]
    case 'voice':
      return [
        `${change.clip.from === 'wiki' ? '音声のある wiki のページ' : '音声'}（${parseFile(change.clip.file).ref}） ${change.url}`,
        ...(current?.clips ?? []).map(({ file }) => `今の音声 ${SITE}/${file}`),
      ]
  }
}

const section = (title: string, lines: string[]): string[] =>
  lines.length > 0
    ? [[title, ...lines.map((line) => `  ${line}`)].join('\n')]
    : []

/** ledger は「足すもの」まで入れた一覧。 */
const reviewLines = (ledger: Ledger, reviewed: Reviewed[]): string[] => {
  const after = applyChanges(ledger, reviewed)
  return [...new Set(reviewed.map(idOf))].flatMap((id) => {
    const current = findStudent(ledger, id)
    const { name } = current ?? findStudent(after, id)!
    const changes = reviewed.filter((change) => idOf(change) === id)
    const labeled = (label: string, lines: string[]) =>
      [...new Set(lines)].map((line) => `  ${label}: ${line}`)
    return [
      `${id} ${name}`,
      ...labeled(
        '確かめること',
        changes.flatMap(({ review }) => review),
      ),
      ...labeled(
        '開いて確かめる',
        changes.flatMap((change) => sourcesOf(change, current)),
      ),
    ]
  })
}

/** 見つかったことの全部。 */
export const describeResult = (
  ledger: Ledger,
  { changes, notes, troubles }: Result,
): string => {
  const ready = changes.filter((change) => !needsReview(change))
  const reviewed = changes.filter(needsReview)
  return [
    ...section(`足すもの: ${summaryOf(ledger, ready)}`, detailsOf(ready)),
    ...section(
      '確かめてから足すもの',
      reviewLines(applyChanges(ledger, ready), reviewed),
    ),
    ...section('見てほしいこと', troubles),
    ...section('ほかに分かったこと', notes),
    ...(changes.length === 0 ? ['足すものはありません'] : []),
  ].join('\n\n')
}
