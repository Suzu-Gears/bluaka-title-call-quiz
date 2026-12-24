import type { StudentKind } from '@/core/catalog'
import type { Mode } from '@/core/draw'
import { isObject, toCount } from '@/core/json'
import type { Target } from '@/core/round'
import { onSavedElsewhere, readOld, readSaved, save } from '@/platform/storage'

import { createStore } from '@/store'

/** 実装された順、その逆、五十音順。 */
export type Order = 'debut' | 'newest' | 'name'

export interface Settings {
  mode: Mode
  target: Target
  /** 出題する生徒。 */
  kinds: StudentKind[]
  /** 希望する問題数。出せる数がこれより少なくても、書き換えない。 */
  count: number
  /** 生徒名簿の並び。 */
  order: Order
  /** 生徒名簿に出す生徒。 */
  listedKinds: StudentKind[]
  /** 4択の写真を平行四辺形で切り出す。どちらの形にするか決まったら消す。 */
  slantedCards: boolean
}

const MODES: readonly Mode[] = ['choice', 'input', 'blind']
const TARGETS: readonly Target[] = ['all', 'uncleared', 'weak']
const KINDS: readonly StudentKind[] = ['normal', 'costume', 'collab']
const ORDERS: readonly Order[] = ['debut', 'newest', 'name']

const DEFAULTS: Settings = {
  mode: 'choice',
  target: 'all',
  kinds: ['normal'],
  count: 10,
  order: 'newest',
  listedKinds: [...KINDS],
  slantedCards: false,
}

const pick = <T>(known: readonly T[], value: unknown, otherwise: T): T =>
  known.includes(value as T) ? (value as T) : otherwise

const pickKinds = (value: unknown, otherwise: StudentKind[]): StudentKind[] =>
  Array.isArray(value)
    ? KINDS.filter((kind) => value.includes(kind))
    : otherwise

/** 知らない値は、始めの設定に戻す。 */
const parse = (raw: Record<string, unknown>): Settings => ({
  mode: pick(MODES, raw.mode, DEFAULTS.mode),
  target: pick(TARGETS, raw.target, DEFAULTS.target),
  kinds: pickKinds(raw.kinds, DEFAULTS.kinds),
  count: toCount(raw.count) || DEFAULTS.count,
  order: pick(ORDERS, raw.order, DEFAULTS.order),
  listedKinds: pickKinds(raw.listedKinds, DEFAULTS.listedKinds),
  slantedCards: raw.slantedCards === true,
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
      target: { random: 'all', learning: 'uncleared', review: 'weak' }[
        String(quiz.drawMode)
      ],
      kinds: kindsOf({
        normal: quiz.includeNormal,
        costume: quiz.includeCostume,
        collab: quiz.includeCollaboration,
      }),
      count: quiz.questionCount,
    }),
    ...(isObject(list) && {
      order:
        list.sortMode === 'name-order'
          ? 'name'
          : list.sortDirection === 'asc'
            ? 'debut'
            : 'newest',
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
