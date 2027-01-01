import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { compose } from './compose'
import type { Data } from './ledger'
import { waitUntilPublished } from './published'
import { dataOf, student } from './testData'

const ichiko = student({ id: 10000 })
const yotsuba = student({
  id: 10155,
  name: 'ヨツバ（マジカル）',
  clips: [{ file: 'audio/10155/ch0340_title.g1.mp3', from: 'wiki' }],
})
const data = dataOf([ichiko, yotsuba])
const waitingVoice = dataOf([ichiko, { ...yotsuba, clips: [] }])

const siteWith = ({ ledger, overrides }: Data) =>
  Response.json({ students: compose(ledger, overrides) })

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
    .mockResolvedValueOnce(siteWith(dataOf([ichiko])))
    .mockResolvedValueOnce(siteWith(waitingVoice))
    .mockResolvedValueOnce(new Response('', { status: 503 }))
    .mockResolvedValueOnce(new Response('<!doctype html>'))
    .mockResolvedValueOnce(siteWith(data))
  await waitUntilPublished(async () => data, wait)
  expect(wait).toHaveBeenCalledTimes(4)
  expect(fetched).toHaveBeenLastCalledWith(
    'https://bluaka-title-call-quiz.pages.dev/data/catalog.json',
    expect.anything(),
  )
})

it('違うまま 20 分たてば、違う生徒の名前を出して失敗する', async () => {
  fetched.mockImplementation(async () => siteWith(waitingVoice))
  await expect(waitUntilPublished(async () => data, wait)).rejects.toThrow(
    '1 人が違います（ヨツバ（マジカル））',
  )
  const waited = wait.mock.calls.reduce((sum, [ms]) => sum + ms, 0)
  expect(waited).toBe(20 * 60_000)
})

it('1 人増えただけなら、ほかの生徒は数えない', async () => {
  const ai = student({ id: 10156, name: 'アイ', clips: [] })
  const added = dataOf([ichiko, yotsuba, ai])
  fetched
    .mockResolvedValueOnce(siteWith(data))
    .mockResolvedValueOnce(siteWith(added))
  await waitUntilPublished(async () => added, wait)
  expect(console.log).toHaveBeenCalledExactlyOnceWith(
    'まだです: 1 人が違います（アイ）',
  )
})

it('声優だけを直したときも、出るまで待つ', async () => {
  const fixed = dataOf([ichiko, yotsuba], {
    students: { 10155: { cv: '声優B' } },
  })
  fetched
    .mockResolvedValueOnce(siteWith(data))
    .mockResolvedValueOnce(siteWith(fixed))
  await waitUntilPublished(async () => fixed, wait)
  expect(wait).toHaveBeenCalledTimes(1)
})

it('公開中のものに余計な生徒が残っている間も待つ', async () => {
  fetched
    .mockResolvedValueOnce(siteWith(data))
    .mockResolvedValueOnce(siteWith(dataOf([ichiko])))
  await waitUntilPublished(async () => dataOf([ichiko]), wait)
  expect(wait).toHaveBeenCalledTimes(1)
})

it('待つ間にビルドが取り込んだ生徒も数える。途中で読み直せなくても待ち続ける', async () => {
  const read = vi
    .fn<() => Promise<Data>>()
    .mockResolvedValueOnce(dataOf([ichiko]))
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
