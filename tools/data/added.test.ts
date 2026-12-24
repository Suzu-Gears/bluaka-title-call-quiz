import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  ADDED_FILE,
  bucketAdded,
  complete,
  openAdded,
  unrecorded,
} from './added'
import { formatLedger, type StudentRecord } from './ledger'
import { md5 } from './md5'
import type { Bucket } from './r2'
import { dataOf, student } from './testData'

const aru = student({ id: 10000 })
const waiting = student({ id: 10156, name: 'イクミ', clips: [] })
const voice = {
  file: 'audio/10156/ch0358_title.g1.mp3',
  from: 'schaledb',
} as const
const ikumi = { ...waiting, clips: [voice] }
const mami = student({
  id: 20065,
  name: 'マミ',
  since: '2026-12-24',
  clips: [{ file: 'audio/20065/ch0359_title.g1.mp3', from: 'wiki' }],
})

const jsonOf = (...students: StudentRecord[]) =>
  formatLedger({ schema: 1, students })

describe('Git の目録と、公開のビルドが取り込んだ分', () => {
  it('Git に無い分だけを分け、重ねると元に戻る', () => {
    const recorded = dataOf([aru, waiting])
    const { ledger } = dataOf([aru, ikumi, mami])
    const added = unrecorded(ledger, recorded.ledger)
    expect(added.students).toEqual([ikumi, mami])
    expect(complete(recorded, formatLedger(added)).ledger).toEqual(ledger)
  })

  it('Git に記録した後は、残っている分を重ねても何も変わらず、分けると空になる', () => {
    const recorded = dataOf([aru, ikumi, mami])
    expect(complete(recorded, jsonOf(ikumi, mami))).toEqual(recorded)
    expect(unrecorded(recorded.ledger, recorded.ledger).students).toEqual([])
  })

  it('同じ生徒と音声が両方にあれば、Git の方を使う', () => {
    const edited = {
      ...ikumi,
      cv: '直した声優',
      clips: [{ ...voice, from: 'manual' as const }],
    }
    const recorded = dataOf([aru, edited])
    expect(complete(recorded, jsonOf(ikumi)).ledger.students).toEqual([
      aru,
      edited,
    ])
  })

  it('Git で別の生徒の形態にした Id は、生徒として足さず、音声だけを移す', () => {
    const recorded = dataOf([{ ...aru, forms: [10000, 20065] }])
    const { ledger } = complete(recorded, jsonOf(mami))
    expect(ledger.students).toEqual([
      { ...aru, forms: [10000, 20065], clips: [...aru.clips, ...mami.clips] },
    ])
    expect(
      complete(recorded, formatLedger(unrecorded(ledger, recorded.ledger)))
        .ledger,
    ).toEqual(ledger)
  })

  it('上書き表で、いる生徒の新しい Id だと書いたものは足さない', () => {
    const recorded = dataOf([aru], {
      students: { 10000: { schaledbIds: [20065] } },
    })
    expect(complete(recorded, jsonOf(mami, ikumi)).ledger.students).toEqual([
      aru,
      ikumi,
    ])
  })

  it('取り込んだ分だけにいる生徒も止められる。どこにもいなければ例外', () => {
    const recorded = (...withhold: number[]) => dataOf([aru], { withhold })
    expect(
      complete(recorded(10000, 20065), jsonOf(mami)).overrides.withhold,
    ).toEqual([10000, 20065])
    expect(() => complete(recorded(20065), null)).toThrow(/withhold: 20065 は/)
  })

  it('壊れていれば、どのファイルかを添えて例外', () => {
    for (const json of ['', '{"schema":1}', jsonOf(mami, mami)]) {
      expect(() => complete(dataOf([aru]), json)).toThrow(`R2 の ${ADDED_FILE}`)
    }
  })
})

describe('R2 に置く所', () => {
  const bucket = {
    list: vi.fn<Bucket['list']>(),
    get: vi.fn<Bucket['get']>(),
    put: vi.fn<Bucket['put']>(),
  }
  const store = bucketAdded(bucket)
  beforeEach(() => vi.resetAllMocks())

  it('まだ無ければ null。あるのに読めなければ例外', async () => {
    bucket.list.mockResolvedValueOnce([
      { key: 'meta/audio-manifest.json', etag: '', size: 1 },
    ])
    expect(await store.read()).toBeNull()

    bucket.list.mockResolvedValue([{ key: ADDED_FILE, etag: '', size: 1 }])
    bucket.get.mockResolvedValueOnce(Buffer.from(jsonOf(mami)))
    expect(await store.read()).toBe(jsonOf(mami))

    bucket.get.mockRejectedValueOnce(new Error('読めない'))
    await expect(store.read()).rejects.toThrow('読めない')
  })

  it('初めは無いことを、次からは読んだときのままであることを、書く条件にする', async () => {
    await store.write('初め', null)
    expect(bucket.put.mock.lastCall?.[3]).toBeUndefined()
    await store.write('次', '初め')
    expect(bucket.put.mock.lastCall?.[3]).toBe(md5('初め'))
  })
})

describe('MEDIA_DIR のとき', () => {
  let folder: string
  beforeEach(async () => {
    folder = await mkdtemp(join(tmpdir(), 'added-'))
  })
  afterEach(() => rm(folder, { recursive: true }))

  it('そのフォルダに読み書きする', async () => {
    const store = openAdded({ MEDIA_DIR: folder })
    expect(await store.read()).toBeNull()
    await store.write('1 回目', null)
    await store.write('2 回目', '1 回目')
    expect(await store.read()).toBe('2 回目')
  })
})
