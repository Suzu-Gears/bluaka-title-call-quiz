import type { StudentKind } from '@/core/catalog'
import type { DrawMode, Mode } from '@/core/draw'
import { isObject, toCount } from '@/core/json'
import type { StudyTarget } from '@/core/records'
import { onSavedElsewhere, readOld, readSaved, save } from '@/platform/storage'

import { createStore } from '@/store'

/** 実装された順か、五十音順。 */
export type Sort = 'debut' | 'name'

export interface Settings {
  mode: Mode
  drawMode: DrawMode
  /** 学習で出す生徒。 */
  studyTargets: StudyTarget[]
  /** 出題する生徒。 */
  kinds: StudentKind[]
  /** 希望する問題数。出せる数がこれより少なくても、書き換えない。 */
  count: number
  /** 生徒リストの並べ方。 */
  sort: Sort
  descending: boolean
  /** 生徒リストに出す生徒。空なら、絞り込まずに全員を出す。 */
  listedKinds: StudentKind[]
  /** 答え合わせで、正解の生徒の正答率を出す。 */
  showRate: boolean
}

const MODES: readonly Mode[] = ['choice', 'input', 'blind']
const DRAW_MODES: readonly DrawMode[] = ['random', 'study']
const STUDY_TARGETS: readonly StudyTarget[] = ['uncleared', 'weak']
const KINDS: readonly StudentKind[] = ['normal', 'costume', 'collab']
const SORTS: readonly Sort[] = ['debut', 'name']

const DEFAULTS: Settings = {
  mode: 'choice',
  drawMode: 'random',
  studyTargets: ['uncleared', 'weak'],
  kinds: ['normal'],
  count: 10,
  sort: 'debut',
  descending: true,
  listedKinds: [],
  showRate: false,
}

const pick = <T>(known: readonly T[], value: unknown, otherwise: T): T =>
  known.includes(value as T) ? (value as T) : otherwise

const pickSome = <T>(
  known: readonly T[],
  value: unknown,
  otherwise: T[],
): T[] =>
  Array.isArray(value)
    ? known.filter((item) => value.includes(item))
    : otherwise

/** 知らない値は、始めの設定に戻す。 */
const parse = (raw: Record<string, unknown>): Settings => ({
  mode: pick(MODES, raw.mode, DEFAULTS.mode),
  drawMode: pick(DRAW_MODES, raw.drawMode, DEFAULTS.drawMode),
  studyTargets: pickSome(
    STUDY_TARGETS,
    raw.studyTargets,
    DEFAULTS.studyTargets,
  ),
  kinds: pickSome(KINDS, raw.kinds, DEFAULTS.kinds),
  count: toCount(raw.count) || DEFAULTS.count,
  sort: pick(SORTS, raw.sort, DEFAULTS.sort),
  descending: pick([true, false], raw.descending, DEFAULTS.descending),
  listedKinds: pickSome(KINDS, raw.listedKinds, DEFAULTS.listedKinds),
  showRate: raw.showRate === true,
})

/** 2.x の設定を、今の形に読み替える。 */
const fromOld = (raw: unknown): Record<string, unknown> => {
  const { quizSetup: quiz, cardList: list } = isObject(raw) ? raw : {}
  const kindsOf = ({
    normal,
    costume,
    collab,
  }: Record<StudentKind, unknown>): StudentKind[] | undefined =>
    typeof normal === 'boolean'
      ? KINDS.filter((kind) => ({ normal, costume, collab })[kind] === true)
      : undefined
  return {
    ...(isObject(quiz) && {
      mode: {
        'multiple-choice': 'choice',
        'name-input': 'input',
        'name-input-lunatic': 'blind',
      }[String(quiz.mode)],
      // 2.x の学習は未正解だけ、復習は苦手だけを出していた
      ...{
        learning: { drawMode: 'study', studyTargets: ['uncleared'] },
        review: { drawMode: 'study', studyTargets: ['weak'] },
      }[String(quiz.drawMode)],
      kinds: kindsOf({
        normal: quiz.includeNormal,
        costume: quiz.includeCostume,
        collab: quiz.includeCollaboration,
      }),
      count: quiz.questionCount,
    }),
    ...(isObject(list) && {
      sort: list.sortMode === 'name-order' ? 'name' : 'debut',
      descending: list.sortDirection !== 'asc',
      listedKinds: kindsOf({
        normal: list.showNormal,
        costume: list.showCostume,
        collab: list.showCollaboration,
      }),
    }),
  }
}

const read = (): Settings => {
  const saved = readSaved('settings')
  return parse(isObject(saved) ? saved : fromOld(readOld('ui-settings.v1')))
}

export const settingsStore = createStore(read())

export const changeSettings = (patch: Partial<Settings>): void => {
  const next = { ...settingsStore.get(), ...patch }
  save('settings', next)
  settingsStore.set(next)
}

onSavedElsewhere('settings', () => settingsStore.set(read()))
