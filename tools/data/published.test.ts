import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { compose } from './compose'
import { toEntries } from './final'
import type { Data } from './ledger'
import { waitUntilPublished } from './published'
import { dataOf, student } from './testData'

const aru = student({ id: 10000 })
const shimiko = student({
  id: 10155,
  name: 'シミコ（マジカル）',
  clips: [{ file: 'audio/10155/ch0340_title.g1.mp3', from: 'wiki' }],
})
const data = dataOf([aru, shimiko])
const waitingVoice = dataOf([aru, { ...shimiko, clips: [] }])

const siteWith = ({ ledger, overrides }: Data) =>
  Response.json({ entries: toEntries(compose(ledger, overrides)) })

const fetched = vi.fn<(url: string) => Promise<Response>>()
const wait = vi.fn(async (_ms: number) => {})

beforeEach(() => {
  vi.stubGlobal('fetch', fetched)
  vi.spyOn(console, 'log').mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  fetched.mockReset()
  wait.mockClear()
})

it('同じになるまで待ち、同じになれば終わる', async () => {
  fetched
    .mockResolvedValueOnce(siteWith(dataOf([aru])))
    .mockResolvedValueOnce(siteWith(waitingVoice))
    .mockResolvedValueOnce(new Response('', { status: 503 }))
    .mockResolvedValueOnce(new Response('<!doctype html>'))
    .mockResolvedValueOnce(siteWith(data))
  await waitUntilPublished(async () => data, wait)
  expect(wait).toHaveBeenCalledTimes(4)
  expect(fetched).toHaveBeenLastCalledWith(
    'https://bluaka-title-call-quiz.pages.dev/data/final.json',
    expect.anything(),
  )
})

it('違うまま 20 分たてば、違う生徒の名前を出して失敗する', async () => {
  fetched.mockImplementation(async () => siteWith(waitingVoice))
  await expect(waitUntilPublished(async () => data, wait)).rejects.toThrow(
    '1 人が違います（シミコ（マジカル））',
  )
  const waited = wait.mock.calls.reduce((sum, [ms]) => sum + ms, 0)
  expect(waited).toBe(20 * 60_000)
})

it('1 人増えただけなら、並びの番号がずれたほかの生徒は数えない', async () => {
  const ai = student({ id: 10156, name: 'アイ', clips: [] })
  const added = dataOf([aru, shimiko, ai])
  fetched
    .mockResolvedValueOnce(siteWith(data))
    .mockResolvedValueOnce(siteWith(added))
  await waitUntilPublished(async () => added, wait)
  expect(console.log).toHaveBeenCalledExactlyOnceWith(
    'まだです: 1 人が違います（アイ）',
  )
})

it('公開中のものに余計な生徒が残っている間も待つ', async () => {
  fetched
    .mockResolvedValueOnce(siteWith(data))
    .mockResolvedValueOnce(siteWith(dataOf([aru])))
  await waitUntilPublished(async () => dataOf([aru]), wait)
  expect(wait).toHaveBeenCalledTimes(1)
})

it('待つ間にビルドが取り込んだ生徒も数える。途中で読み直せなくても待ち続ける', async () => {
  const read = vi
    .fn<() => Promise<Data>>()
    .mockResolvedValueOnce(dataOf([aru]))
    .mockRejectedValueOnce(new Error('読めない'))
    .mockResolvedValue(data)
  fetched
    .mockResolvedValueOnce(siteWith(dataOf([])))
    .mockImplementation(async () => siteWith(data))
  await waitUntilPublished(read, wait)
  expect(wait).toHaveBeenCalledTimes(2)
})

it('初めから読めなければ、待たずに失敗する', async () => {
  const read = () => Promise.reject(new Error('書き間違い'))
  await expect(waitUntilPublished(read, wait)).rejects.toThrow('書き間違い')
  expect(wait).not.toHaveBeenCalled()
})
