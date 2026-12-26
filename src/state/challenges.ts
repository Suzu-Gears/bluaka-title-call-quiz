import { parseDraft, type Draft } from '@/core/draft'
import { isObject, toCount } from '@/core/json'
import type { Score } from '@/core/round'
import {
  newId,
  onSavedElsewhere,
  readOld,
  readSaved,
  save,
} from '@/platform/storage'

import { createStore } from '@/store'

/** 届いた挑戦状と、作ったクイズの一覧。この端末にだけ残す。 */

export interface Received {
  code: string
  title: string
  author: string
  /** 問題の数。 */
  count: number
  /** 前回の成績。まだ最後まで遊んでいなければ無い。 */
  score?: Score
}

export interface Made extends Draft {
  id: string
}

/** 届いた挑戦状を残す数。 */
const KEPT_RECEIVED = 50

const readList = (key: 'received' | 'made'): Record<string, unknown>[] => {
  const saved = readSaved(key)
  return Array.isArray(saved) ? saved.filter(isObject) : []
}

const readReceived = (): Received[] =>
  readList('received').flatMap(({ code, title, author, count, score }) =>
    typeof code === 'string'
      ? {
          code,
          title: String(title ?? ''),
          author: String(author ?? ''),
          count: toCount(count),
          ...(isObject(score) &&
            toCount(score.total) > 0 && {
              score: {
                correct: toCount(score.correct),
                total: toCount(score.total),
              },
            }),
        }
      : [],
  )

const readMade = (): Made[] => {
  if (readSaved('made') === null) {
    // 2.x の書きかけは 1 つだけ
    const draft = parseDraft(readOld('quiz-draft.v1'))
    return draft.title || draft.q.length > 0 ? [{ id: newId(), ...draft }] : []
  }
  return readList('made').flatMap(({ id, ...draft }) =>
    typeof id === 'string' ? { id, ...parseDraft(draft) } : [],
  )
}

export const receivedStore = createStore(readReceived())
export const madeStore = createStore(readMade())

const keepReceived = (list: Received[]) => {
  save('received', list)
  receivedStore.set(list)
}

const keepMade = (list: Made[]) => {
  save('made', list)
  madeStore.set(list)
}

/** 一番上に置く。前に届いたものなら、成績は残す。 */
export const receive = (item: Received): void => {
  const list = receivedStore.get()
  const { score } = list.find(({ code }) => code === item.code) ?? {}
  keepReceived(
    [
      { ...item, ...(score && { score }) },
      ...list.filter(({ code }) => code !== item.code),
    ].slice(0, KEPT_RECEIVED),
  )
}

export const noteScore = (code: string, score: Score): void =>
  keepReceived(
    receivedStore
      .get()
      .map((item) => (item.code === code ? { ...item, score } : item)),
  )

/** 1 つ抜いた一覧と、元の場所へ戻す関数。その間に増えたものは残す。 */
const takeOut = <T>(
  list: readonly T[],
  test: (item: T) => boolean,
): [T[], (now: readonly T[]) => T[]] => {
  const at = list.findIndex(test)
  return [
    list.filter((_, i) => i !== at),
    (now) =>
      at < 0 || now.some(test)
        ? [...now]
        : [...now.slice(0, at), list[at], ...now.slice(at)],
  ]
}

/** 消す。返した関数を呼ぶと、元に戻る。 */
export const forgetReceived = (code: string): (() => void) => {
  const [rest, putBack] = takeOut(
    receivedStore.get(),
    (item) => item.code === code,
  )
  keepReceived(rest)
  return () => keepReceived(putBack(receivedStore.get()))
}

/** 書き換える。まだ無ければ、一番上に足す。 */
export const saveMade = (quiz: Made): void => {
  const list = madeStore.get()
  keepMade(
    list.some(({ id }) => id === quiz.id)
      ? list.map((other) => (other.id === quiz.id ? quiz : other))
      : [quiz, ...list],
  )
}

/** 一覧に足して、その id を返す。 */
export const addMade = (draft: Draft): string => {
  const id = newId()
  saveMade({ id, ...draft })
  return id
}

/** 消す。返した関数を呼ぶと、元に戻る。 */
export const removeMade = (id: string): (() => void) => {
  const [rest, putBack] = takeOut(madeStore.get(), (quiz) => quiz.id === id)
  keepMade(rest)
  return () => keepMade(putBack(madeStore.get()))
}

onSavedElsewhere('received', () => receivedStore.set(readReceived()))
onSavedElsewhere('made', () => madeStore.set(readMade()))
