import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { formatLedger, LEDGER_FILE, OVERRIDES_FILE } from './ledger'
import { md5 } from './md5'
import type { Bucket } from './r2'
import { bucketStore, openStore } from './store'
import { dataOf, student } from './testData'

const ichiko = student({ id: 10000 })
const mutsue = student({ id: 20065, name: 'ムツエ', clips: [] })
const data = dataOf([ichiko])
const ledgerJson = formatLedger(data.ledger)
const overridesJson = JSON.stringify(data.overrides)

describe('R2 のとき', () => {
  let files: Map<string, string>
  const put = vi.fn<Bucket['put']>()
  const bucket: Bucket = {
    list: async () => [],
    async get(key) {
      const text = files.get(key)
      if (text === undefined) {
        throw new Error('NoSuchKey')
      }
      return Buffer.from(text)
    },
    put,
  }
  const store = bucketStore(bucket)

  beforeEach(() => {
    files = new Map([
      [LEDGER_FILE, ledgerJson],
      [OVERRIDES_FILE, overridesJson],
    ])
    put.mockReset()
  })

  it('2 つのファイルを読む', async () => {
    expect(await store.read()).toEqual({
      data,
      json: { [LEDGER_FILE]: ledgerJson, [OVERRIDES_FILE]: overridesJson },
    })
  })

  it.each([LEDGER_FILE, OVERRIDES_FILE])(
    '%s が無いか壊れていれば、空とみなさずに失敗する',
    async (file) => {
      files.set(file, '{')
      await expect(store.read()).rejects.toThrow(file)
      files.delete(file)
      await expect(store.read()).rejects.toThrow(`${file} が読めません`)
    },
  )

  it('前の中身を残してから、読んだときのままであることを条件に書き換える', async () => {
    const text = formatLedger(dataOf([ichiko, mutsue]).ledger)
    await store.write(LEDGER_FILE, text, ledgerJson)
    const written = put.mock.calls.map(([file, bytes, , replacing]) => [
      file,
      Buffer.from(bytes).toString(),
      replacing,
    ])
    expect(written).toEqual([
      [
        expect.stringMatching(/^meta\/history\/students-\d{4}-[\w.-]+Z\.json$/),
        ledgerJson,
        undefined,
      ],
      [LEDGER_FILE, text, md5(ledgerJson)],
    ])
  })

  it('前の中身を残せなければ、書き換えない', async () => {
    put.mockRejectedValue(new Error('置けない'))
    await expect(
      store.write(LEDGER_FILE, ledgerJson, ledgerJson),
    ).rejects.toThrow()
    expect(put).toHaveBeenCalledOnce()
  })

  it('次に読めない形になるなら、何も置かない', async () => {
    const text = formatLedger(dataOf([ichiko, ichiko]).ledger)
    await expect(store.write(LEDGER_FILE, text, ledgerJson)).rejects.toThrow(
      '2 回',
    )
    expect(put).not.toHaveBeenCalled()
  })
})

it('MEDIA_DIR のときは、そのフォルダを読むだけで書かない', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'store-'))
  await mkdir(join(folder, 'meta'))
  await writeFile(join(folder, LEDGER_FILE), ledgerJson)
  await writeFile(join(folder, OVERRIDES_FILE), overridesJson)

  const store = openStore({ MEDIA_DIR: folder })
  expect((await store.read()).data).toEqual(data)
  await expect(
    store.write(LEDGER_FILE, ledgerJson, ledgerJson),
  ).rejects.toThrow()
  await rm(folder, { recursive: true })
})
