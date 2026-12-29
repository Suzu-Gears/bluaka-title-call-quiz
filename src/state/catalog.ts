import {
  hasVoice,
  indexById,
  parseCatalog,
  type Catalog,
  type Student,
  type StudentId,
  type VoicedStudent,
} from '@/core/catalog'
import { indexNames, type NameIndex } from '@/core/names'
import { assetUrl } from '@/platform/assets'
import { readSaved, save } from '@/platform/storage'

import { createStore } from '@/store'

/** 生徒データと、そこから作る索引。 */
export interface Roll {
  builtAt: string
  /** 実装された順。音声の無い生徒もいる。 */
  students: Student[]
  /** 出題できる生徒。 */
  voiced: VoicedStudent[]
  byId: ReadonlyMap<StudentId, Student>
  names: NameIndex
}

export const rollStore = createStore<Roll | 'loading' | 'failed'>('loading')

/** 出題中に届いた生徒データ。生徒の並びが途中で変わらないよう、終わるまで待つ。 */
let waiting: Catalog | null = null

const adopt = ({ builtAt, students }: Catalog) =>
  rollStore.set({
    builtAt,
    students,
    voiced: students.filter(hasVoice),
    byId: indexById(students),
    names: indexNames(students),
  })

/** 待たせていた生徒データがあれば入れ替える。 */
export const adoptWaiting = (): void => {
  if (waiting) {
    adopt(waiting)
    waiting = null
  }
}

const fetchCatalog = async (): Promise<Catalog | null> => {
  try {
    const response = await fetch(assetUrl('data/catalog.json'), {
      // 名前が変わらないファイルなので、毎回サーバーに新しいかを聞く
      cache: 'no-cache',
      signal: AbortSignal.timeout(15_000),
    })
    return parseCatalog(await response.json())
  } catch {
    return null
  }
}

/** 今の生徒データを取りに行く。取れなければ、手元のものを使い続ける。 */
export const refreshCatalog = async (isBusy: () => boolean): Promise<void> => {
  const current = rollStore.get()
  if (current === 'failed') {
    rollStore.set('loading')
  }
  const catalog = await fetchCatalog()
  if (!catalog) {
    if (typeof current === 'string') {
      rollStore.set('failed')
    }
    return
  }
  save('catalog', catalog)
  if (typeof current !== 'string' && current.builtAt === catalog.builtAt) {
    return
  }
  waiting = catalog
  if (typeof rollStore.get() === 'string' || !isBusy()) {
    adoptWaiting()
  }
}

/** 手元の控えがあれば、通信を待たずに使い始める。 */
export const openSavedCatalog = (): void => {
  try {
    const saved = parseCatalog(readSaved('catalog'))
    if (saved) {
      adopt(saved)
    }
  } catch {
    // 中身が壊れた控えは使わず、通信の結果を待つ
  }
}
