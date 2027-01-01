import { expect, it } from 'vitest'

import { inParallel } from './run'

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
