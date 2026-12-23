import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { inParallel, runMain } from './run'

describe('コマンドの入口', () => {
  const [node, script] = process.argv
  beforeEach(() => {
    process.argv[1] = fileURLToPath(import.meta.url)
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })
  afterEach(() => {
    process.argv = [node, script]
    process.exitCode = undefined
    vi.restoreAllMocks()
  })

  it('自分で書いた Error は文だけを出し、失敗として終わる', async () => {
    await runMain(import.meta.url, () => Promise.reject(new Error('理由')))
    expect(console.error).toHaveBeenCalledExactlyOnceWith('理由')
    expect(process.exitCode).toBe(1)
  })

  it('ほかの例外は、調べられるように全部出す', async () => {
    const error = new TypeError('fetch failed')
    await runMain(import.meta.url, () => Promise.reject(error))
    expect(console.error).toHaveBeenCalledExactlyOnceWith(error)
    expect(process.exitCode).toBe(1)
  })

  it('読み込まれただけなら動かさない', async () => {
    const main = vi.fn()
    await runMain(new URL('./run.ts', import.meta.url).href, main)
    expect(main).not.toHaveBeenCalled()
  })
})

it('並べて動かし、1 つ失敗したら残りは始めない', async () => {
  const started: number[] = []
  const items = Array.from({ length: 50 }, (_, index) => index)
  const job = async (item: number) => {
    started.push(item)
    await new Promise((resolve) => setTimeout(resolve, 1))
    if (item === 3) {
      throw new Error('失敗')
    }
  }
  await expect(inParallel(items, job)).rejects.toThrow('失敗')
  await new Promise((resolve) => setTimeout(resolve, 50))
  expect(started.length).toBeLessThan(20)

  started.length = 0
  await inParallel(items, async (item) => started.push(item))
  expect(started).toEqual(items)
})
