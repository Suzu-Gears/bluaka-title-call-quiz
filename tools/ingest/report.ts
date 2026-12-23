import type { StudentId } from '@/core/catalog'

import {
  formsOf,
  LEDGER_FILE,
  OVERRIDES_FILE,
  parseFile,
  type Ledger,
  type StudentRecord,
} from '../data/ledger'
import { SITE } from '../data/published'
import {
  applyChanges,
  idOf,
  needsReview,
  type Change,
  type Reviewed,
} from './change'
import type { Result } from './ingest'
import { imageUrl } from './schale'

/** 端末に出す文と、コミットの文。前提を知らなくても、何をすればよいかが分かるように書く。 */

type ChangeOf<K extends Change['kind']> = Extract<Change, { kind: K }>

const STUDENTS_URL = 'https://schaledb.com/data/jp/students.min.json'
const EDIT_URL =
  'https://github.com/Suzu-Gears/bluaka-title-call-quiz/edit/production'

const ofKind = <K extends Change['kind']>(changes: Change[], kind: K) =>
  changes.filter((change): change is ChangeOf<K> => change.kind === kind)

const findStudent = (ledger: Ledger, id: StudentId) =>
  ledger.students.find((student) => student.id === id)

/** 1 つずつの変更を、元のデータの場所と一緒に書く。 */
const detailsOf = (changes: Change[]): string[] => [
  ...[
    ...ofKind(changes, 'add').map(({ record }) => record),
    ...ofKind(changes, 'edit'),
  ].map(({ id, name, cv }) => `${name}（${id}、${cv}）`),
  ...ofKind(changes, 'voice').map(({ clip, url }) => `${clip.file} ← ${url}`),
  ...ofKind(changes, 'confirm').map(({ file }) => file),
]

const summaryOf = (ledger: Ledger, changes: Change[]): string => {
  const added = ofKind(changes, 'add').map(({ record }) => record)
  const edits = ofKind(changes, 'edit')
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
    ...phrase(edits.filter(needsReview), 'の名前か声優を更新'),
    // 確かめなくてよいのは、変わった所を全部、上書き表で固定してあるときだけ
    ...phrase(
      edits.filter((edit) => !needsReview(edit)),
      'の SchaleDB での名前か声優を記録（上書き表で固定してあるので、画面は変わらない）',
    ),
    ...(confirms.length > 0
      ? [
          `音声 ${confirms.length} 本の MD5 を記録（同じ録音なので、画面は変わらない）`,
        ]
      : []),
  ].join('、')
}

const recordsOf = (pending: StudentRecord[]): string[] =>
  pending.flatMap(({ id, name, cv, clips }) => [
    `${name}（${id}、${cv}）`,
    ...clips.map(({ file }) => file),
  ])

/** pending は、公開のビルドが取り込んで、まだ Git に無い分。 */
export const commitMessage = (
  ledger: Ledger,
  changes: Change[],
  pending: StudentRecord[] = [],
): string => {
  const summary = [
    ...(changes.length > 0 ? [summaryOf(ledger, changes)] : []),
    ...(pending.length > 0
      ? [`${pending.map(({ name }) => name).join('、')}を記録`]
      : []),
  ].join('、')
  return [
    `data: ${summary}`,
    '',
    ...[...detailsOf(changes), ...recordsOf(pending)].map(
      (line) => `- ${line}`,
    ),
    '',
  ].join('\n')
}

/** 確かめるときに開く所。current は、「足すもの」まで入れた目録での同じ生徒。 */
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
        `${change.clip.from === 'wiki' ? '音声のある wiki のページ' : '音声'} ${change.url}`,
        ...(current?.clips ?? []).map(({ file }) => `今の音声 ${SITE}/${file}`),
      ]
  }
}

const effectOf = (
  change: Reviewed,
  current: StudentRecord | undefined,
): string => {
  if (change.kind === 'add') {
    const { name, cv } = change.record
    return `一覧に「${name}」（${cv}）が増える`
  }
  if (change.kind === 'edit') {
    return `一覧とクイズで「${change.name}」（${change.cv}）になる`
  }
  const { ref, clipId } = parseFile(change.clip.file)
  const known = (current?.clips ?? []).map(({ file }) => parseFile(file))
  const previous = known.filter((clip) => clip.clipId === clipId).at(-1)
  if (previous) {
    return `出題には新しい音声（${ref}）が使われる。前の音声（${previous.ref}）も残るので、見分けられるように ${jsonLine('clips', previous.ref, { label: '初代' })} のように書く。声優が代わったのなら、前の声優の cv も書く`
  }
  return known.length > 0
    ? `今の音声に加えて、${ref} も出題される`
    : `${ref} が出題される`
}

const jsonLine = (section: string, key: string | number, value: object) =>
  `"${section}" の中に "${key}": ${JSON.stringify(value)}`

/** SchaleDB は、どの形態の声も 1 つ目の形態の下に載せる。ほかの形態の声なら、人が書く行。 */
const ownersOf = (
  change: Reviewed,
  { forms = [] }: StudentRecord,
): string[] => {
  if (change.kind !== 'voice') {
    return []
  }
  const { folder, ref } = parseFile(change.clip.file)
  return forms
    .filter((id) => id !== folder)
    .map((id) => `${id} の声なら ${jsonLine('clips', ref, { owner: id })}`)
}

/** 次からも出さないために、overrides.json へ書く行。 */
const refusalsOf = (
  change: Reviewed,
  current: StudentRecord | undefined,
): string[] => {
  if (change.kind === 'add') {
    return [jsonLine('students', change.record.id, { skip: '載せない理由' })]
  }
  // まだ目録にいない生徒なら、skip だけで音声も断れる
  if (!current) {
    return []
  }
  if (change.kind === 'voice') {
    const { ref } = parseFile(change.clip.file)
    return [jsonLine('clips', ref, { exclude: '使わない理由' })]
  }
  const { id, name, cv } = current
  const fixed = {
    ...(name !== change.name && { name }),
    ...(cv !== change.cv && { cv }),
  }
  return [jsonLine('students', id, fixed)]
}

const section = (title: string, lines: string[]): string[] =>
  lines.length > 0
    ? [[title, ...lines.map((line) => `  ${line}`)].join('\n')]
    : []

/** ledger は「足すもの」まで入れた目録。 */
const reviewLines = (ledger: Ledger, reviewed: Reviewed[]): string[] => {
  const after = applyChanges(ledger, reviewed)
  return [...new Set(reviewed.map(idOf))].flatMap((id) => {
    const current = findStudent(ledger, id)
    const student = current ?? findStudent(after, id)!
    const changes = reviewed.filter((change) => idOf(change) === id)
    const labeled = (label: string, lines: string[]) =>
      [...new Set(lines)].map((line) => `  ${label}: ${line}`)
    return [
      `${id} ${student.name}`,
      ...labeled(
        '確かめること',
        changes.flatMap(({ review }) => review),
      ),
      ...labeled(
        '開いて確かめる',
        changes.flatMap((change) => sourcesOf(change, current)),
      ),
      ...labeled(
        '足すと',
        changes.map((change) => effectOf(change, current)),
      ),
      ...labeled(
        '声の主',
        changes.flatMap((change) => ownersOf(change, student)),
      ),
      ...labeled(
        '次からも出さないなら',
        changes.flatMap((change) => refusalsOf(change, current)),
      ),
    ]
  })
}

/** 見つかったことの全部。others は、目録には入らず R2 に置くだけのファイル。pending は commitMessage と同じ。 */
export const describeResult = (
  ledger: Ledger,
  { changes, notes, troubles }: Result,
  {
    others = [],
    pending = [],
  }: { others?: string[]; pending?: StudentRecord[] } = {},
): string => {
  const ready = changes.filter((change) => !needsReview(change))
  const reviewed = changes.filter(needsReview)
  const needsEdit = reviewed.length > 0 || troubles.length > 0
  return [
    ...section(`足すもの: ${summaryOf(ledger, ready)}`, detailsOf(ready)),
    ...section(
      'Git の目録に記録するもの（公開のビルドが取り込んだ分。画面は変わらない）',
      recordsOf(pending),
    ),
    ...section('R2 に置くだけのもの', others),
    ...section(
      '確かめてから足すもの',
      reviewLines(applyChanges(ledger, ready), reviewed),
    ),
    ...section('見てほしいこと', troubles),
    ...section('ほかに分かったこと', notes),
    ...(needsEdit
      ? section('書く所（GitHub の production。コミットすると公開される）', [
          `${EDIT_URL}/${OVERRIDES_FILE}`,
          `${EDIT_URL}/${LEDGER_FILE}（students.json と書いてあるものだけ）`,
          'students["10158"].cv は、"students" の中に "10158": {"cv":"…"} と書くという意味',
        ])
      : []),
    ...(changes.length + others.length + pending.length === 0
      ? ['足すものはありません']
      : []),
  ].join('\n\n')
}
