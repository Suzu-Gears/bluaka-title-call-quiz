import { readFileSync } from 'node:fs'

import { test as base, expect, type Page } from '@playwright/test'

import {
  closeWindow,
  countAnswers,
  goNext,
  hit,
  openApp,
  openItem,
  press,
  readSaved,
  start,
  type Options,
} from './app'

/**
 * 相手は、開発用のサーバーで動く本物の同期 API（tools/sync/plugin.ts）。
 * 保存先はほかの試験と共用なので、回数の制限に掛からないよう IP を分ける。
 */

const OLD = 'bluaka-title-call-quiz2.'
const NEW = 'bluaka-title-call-quiz/'

const ipOf = () =>
  Array.from({ length: 4 }, () => Math.floor(Math.random() * 256)).join('.')

const test = base.extend<{
  /** 別の端末で開く。correct は、そこに初めからある正解の数。 */
  openDevice: (correct: number, options?: Options) => Promise<Page>
}>({
  openDevice: async ({ browser }, use) => {
    const ip = ipOf()
    await use(async (correct, options) => {
      const context = await browser.newContext({
        extraHTTPHeaders: { 'CF-Connecting-IP': ip },
      })
      const page = await context.newPage()
      await openApp(page, {
        settings: { count: 1 },
        ...options,
        saved: {
          ...(correct > 0 && {
            [`${NEW}records`]: recordsOf(correct),
          }),
          ...options?.saved,
        },
      })
      return page
    })
  },
})

/** 数が違えば、違う生徒の記録になる。 */
const recordsOf = (correct: number) => ({
  records: {
    v: 3,
    epoch: 0,
    students: { [50100 + correct]: { correct, wrong: 0, named: 0, streak: 2 } },
  },
})

const synced = (page: Page) =>
  expect
    .poll(async () => (await readSaved(page, 'sync'))?.lastSyncAt ?? 0)
    .toBeGreaterThan(0)

const issue = async (page: Page): Promise<string> => {
  await press(page, '設定')
  await openItem(page, '同期')
  await press(page, '同期コードを発行')
  await synced(page)
  const passphrase = await page.locator('input[name=password]').inputValue()
  await closeWindow(page, '同期コード')
  return passphrase
}

const enter = async (page: Page, passphrase: string) => {
  await press(page, '同期コードを入力')
  await page.locator('input[name=password]').fill(passphrase)
  await press(page, '同期を始める')
}

const join = async (page: Page, passphrase: string) => {
  await press(page, '設定')
  await openItem(page, '同期')
  await enter(page, passphrase)
  await expect(page.getByText('同期を始めました')).toBeVisible()
}

const syncNow = async (page: Page) => {
  const before = (await readSaved(page, 'sync')).lastSyncAt ?? 0
  await press(page, '今すぐ同期')
  await expect
    .poll(async () => (await readSaved(page, 'sync')).lastSyncAt ?? 0)
    .toBeGreaterThan(before)
}

test('2 台をつなぐと記録が合わさり、クイズが終わると送られる', async ({
  openDevice,
}) => {
  const a = await openDevice(2)
  const b = await openDevice(3)
  const passphrase = await issue(a)
  expect(passphrase).toMatch(/^(\w{4}-){3}\w{4}$/)
  // 小文字で、ハイフンを打たなくても通る
  await join(b, passphrase.toLowerCase().replaceAll('-', ''))
  expect(await countAnswers(b)).toBe(5)

  await closeWindow(b, '同期')
  await press(b, '戻る')
  await start(b)
  await hit(b)
  await goNext(b, '結果を見る')
  await expect(b.getByRole('heading', { level: 1 })).toHaveText('リザルト')
  await expect
    .poll(async () => {
      await syncNow(a)
      return countAnswers(a)
    })
    .toBe(6)
})

test('同期コードを打ち間違えても、空の保存先は作らない', async ({
  openDevice,
}) => {
  const page = await openDevice(0)
  await press(page, '設定')
  await openItem(page, '同期')
  await enter(page, 'abc')
  await expect(page.locator('form').getByRole('alert')).toHaveText(
    '同期コードが正しくありません',
  )
  for (const text of ['0000-1111-2222-333a', 'abcde12345']) {
    await page.locator('input[name=password]').fill(text)
    await press(page, '同期を始める')
    await expect(page.locator('form').getByRole('alert')).toHaveText(
      'この同期コードの記録は見つかりません',
    )
  }
  expect(await readSaved(page, 'sync')).toBeNull()
})

test('前に 0 に戻した端末で発行しても、つないだ端末の記録は消えない', async ({
  openDevice,
}) => {
  const { records } = recordsOf(2)
  const a = await openDevice(0, {
    saved: { [`${NEW}records`]: { records: { ...records, epoch: 5 } } },
  })
  const b = await openDevice(3)
  // 発行はできたが、記録を送る前に通信が切れる
  await a.route('**/api/sync/push', (route) => route.abort())
  await press(a, '設定')
  await openItem(a, '同期')
  await press(a, '同期コードを発行')
  const code = a.locator('input[name=password]')
  await expect(code).toHaveValue(/^(\w{4}-){3}\w{4}$/)
  await join(b, await code.inputValue())
  await closeWindow(a, '同期コード')
  await a.unroute('**/api/sync/push')
  await syncNow(a)
  expect(await countAnswers(a)).toBe(5)
  await syncNow(b)
  expect(await countAnswers(b)).toBe(5)
})

test('つながらない間も遊べ、つながったら送る', async ({ openDevice }) => {
  const page = await openDevice(1)
  await issue(page)
  await page.route('**/api/sync/**', (route) => route.abort())
  await press(page, '今すぐ同期')
  await expect(page.getByText('通信できません')).toBeVisible()
  await closeWindow(page, '同期')
  await press(page, '戻る')
  await start(page)
  await hit(page)
  await goNext(page, '結果を見る')
  expect(await countAnswers(page)).toBe(2)
  await page.unroute('**/api/sync/**')
  await press(page, '設定')
  await openItem(page, '同期')
  await syncNow(page)
  await expect(page.getByText('通信できません')).toBeHidden()
})

test('同期コードの作り直しは、返事が届かなくても、次の同期で終わる', async ({
  openDevice,
}) => {
  const a = await openDevice(2)
  const b = await openDevice(0)
  const old = await issue(a)
  await join(b, old)

  await a.route('**/api/sync/rotate', async (route) => {
    await route.fetch()
    await route.abort()
  })
  await press(a, '同期コード')
  await press(a, '作り直す')
  await press(a, '作り直す')
  await expect(a.getByText('オンラインになったら作り直します')).toBeVisible()
  await a.unroute('**/api/sync/rotate')
  await syncNow(a)
  await press(a, '同期コード')
  const fresh = await a.locator('input[name=password]').inputValue()
  expect(fresh).not.toBe(old)

  await press(b, '今すぐ同期')
  await expect(b.getByText('同期コードが変更されました')).toBeVisible()
  expect(await countAnswers(b)).toBe(2)
  await enter(b, fresh)
  await expect(b.getByText('同期を始めました')).toBeVisible()
  expect(await countAnswers(b)).toBe(2)
})

test('クラウドの記録を消すと、ほかの端末の同期も止まる。手元の記録は残る', async ({
  openDevice,
}) => {
  const a = await openDevice(2)
  const b = await openDevice(3)
  await join(b, await issue(a))
  await press(a, '同期をやめる')
  await a.getByLabel('クラウドの記録も削除').click()
  await a
    .getByRole('dialog', { name: '同期をやめる' })
    .getByRole('button', { name: '同期をやめる' })
    .click()
  await expect(a.getByText('同期をやめました')).toBeVisible()
  await press(b, '今すぐ同期')
  await expect(b.getByText('クラウドの記録は削除されました')).toBeVisible()
  expect(await countAnswers(a)).toBe(2)
  expect(await countAnswers(b)).toBe(5)
})

test('記録を 0 に戻すと、ほかの端末でも 0 に戻り、2.x の記録も戻らない', async ({
  openDevice,
}) => {
  const saved = {
    [`${OLD}proficiency.v1`]: { イチコ: { correct: 4, attempts: 4 } },
  }
  const a = await openDevice(0, { saved })
  const b = await openDevice(3, { saved })
  await join(b, await issue(a))
  expect(await countAnswers(b)).toBe(7)
  await closeWindow(a, '同期')
  await openItem(a, '記録')
  await press(a, '0に戻す')
  await a
    .getByRole('dialog', { name: '記録を0に戻す' })
    .getByRole('button', { name: '0に戻す' })
    .click()
  await expect(a.getByText('記録を0に戻しました')).toBeVisible()
  await closeWindow(a, '記録')
  await openItem(a, '同期')
  await syncNow(a)
  await syncNow(b)
  expect(await countAnswers(b)).toBe(0)
  await a.reload()
  await synced(a)
  expect(await countAnswers(a)).toBe(0)
  // 0 になった端末でつなぎ直しても戻らない
  await press(b, '同期をやめる')
  await b
    .getByRole('dialog', { name: '同期をやめる' })
    .getByRole('button', { name: '同期をやめる' })
    .click()
  await press(b, '同期コードを発行')
  await synced(b)
  await b.reload()
  await openItem(b, '同期')
  await syncNow(b)
  expect(await countAnswers(b)).toBe(0)
})

test('2.x で同期していた人は、何もしなくても、同じコードで続く', async ({
  openDevice,
}) => {
  const code = `a1${Math.random().toString(36).slice(2).padEnd(8, '0').slice(0, 8)}`
  const saved = {
    [`${OLD}syncCode.v1`]: code,
    [`${OLD}proficiency.v1`]: { イチコ: { correct: 4, attempts: 5 } },
  }
  const a = await openDevice(0, { saved })
  await synced(a)
  // 同じ記録を持つ 2 台目が加わっても、二重に数えない
  const b = await openDevice(0, { saved })
  await synced(b)
  expect(await countAnswers(b)).toBe(5)
  const c = await openDevice(1)
  await join(c, code.toUpperCase())
  expect(await countAnswers(c)).toBe(6)
})

test('3.0.3 までの記録は、端末にもクラウドにもあるまま、同じ数で引き継ぐ', async ({
  openDevice,
}) => {
  const last = [{ at: 1_800_000_000, ok: false, picked: 50003 }]
  const phone = { 50001: { correct: 2, wrong: 1, named: 1, last } }
  const pc = { 50001: { correct: 3, wrong: 0, named: 0, last: [] } }
  const doc = { v: 2, epoch: 1, sheets: { phone, pc } }
  const passphrase = 'eeee5555ffff6666'
  const open = (mine: object) =>
    openDevice(0, {
      saved: {
        [`${NEW}records`]: { device: 'phone', records: mine, sending: [] },
        [`${NEW}sync`]: { passphrase },
      },
    })
  const api = async (page: Page, action: string, data = {}) => {
    const reply = await page.request.post(`/api/sync/${action}`, {
      headers: { Authorization: `Bearer ${passphrase}` },
      data,
    })
    return reply.json()
  }
  const setup = await openDevice(0)
  const { rev } = await api(setup, 'open')
  await api(setup, 'push', { rev, doc: JSON.stringify(doc) })

  // 片方は、もう片方の分をまだ受け取っていない
  for (const mine of [doc, { ...doc, sheets: { phone } }]) {
    const page = await open(mine)
    await synced(page)
    expect(await countAnswers(page)).toBe(6)
    const kept = JSON.parse((await api(page, 'pull')).doc)
    expect(kept).toEqual({
      v: 3,
      epoch: 1,
      students: { 50001: { correct: 5, wrong: 1, named: 1, streak: 0 } },
    })
    expect(await readSaved(page, 'records')).toEqual({
      records: kept,
      synced: true,
    })
  }
})

test('自分のシートに保存していた人の記録は読み取り専用にし、クラウドへは送らない', async ({
  browser,
}) => {
  const page = await (await browser.newContext()).newPage()
  const sent: string[] = []
  page.on('request', (request) => {
    if (request.url().includes('/api/sync')) {
      sent.push(request.url())
    }
  })
  await page.route('https://sheet.example/**', (route) => {
    expect(route.request().method()).toBe('GET')
    return route.fulfill({
      headers: { 'Access-Control-Allow-Origin': '*' },
      json: {
        found: true,
        json: JSON.stringify({
          updatedAt: '2026-12-01T00:00:00.000Z',
          proficiency: { イチコ: { correct: 7, attempts: 9, streak: 1 } },
        }),
      },
    })
  })
  await openApp(page, {
    saved: {
      [`${OLD}syncCode.v1`]: 'abcde12345',
      [`${OLD}syncEndpoint.v1`]: 'https://sheet.example/exec',
      [`${OLD}proficiency.v1`]: { イチコ: { correct: 2, attempts: 2 } },
    },
  })
  await expect.poll(() => countAnswers(page)).toBe(9)
  await press(page, '設定')
  await openItem(page, '同期')
  await expect(
    page.getByRole('button', { name: '同期コードを発行' }),
  ).toBeVisible()
  expect(sent).toEqual([])
})

test('書き出したファイルを読み込むと記録が合わさり、何度読んでも増えない', async ({
  openDevice,
}) => {
  const a = await openDevice(2)
  await press(a, '設定')
  await openItem(a, '記録')
  const [download] = await Promise.all([
    a.waitForEvent('download'),
    press(a, '書き出す'),
  ])
  const buffer = readFileSync(await download.path())
  const b = await openDevice(3)
  await press(b, '設定')
  await openItem(b, '記録')
  const choose = async (content: Buffer) => {
    await press(b, '読み込む')
    await b.locator('input[type=file]').setInputFiles({
      name: 'a.json',
      mimeType: 'application/json',
      buffer: content,
    })
  }
  const confirm = b.getByRole('dialog', { name: '記録の読み込み' })
  const load = async (content: Buffer, question: string) => {
    await choose(content)
    await expect(confirm).toContainText(question)
    await confirm.getByRole('button', { name: '読み込む' }).click()
    await expect(b.getByText('1人の記録を読み込みました')).toBeVisible()
  }
  await choose(buffer)
  await confirm.getByRole('button', { name: 'キャンセル' }).click()
  await expect(confirm).toHaveCount(0)
  expect(await countAnswers(b)).toBe(3)
  await load(buffer, '1人の記録を今の記録に追加しますか？')
  await load(buffer, '1人の記録を今の記録に追加しますか？')
  expect(await countAnswers(b)).toBe(5)

  // 2.x で書き出したファイル
  const old = {
    formatVersion: 1,
    proficiency: {
      イチコ: { correct: 1, attempts: 1 },
      いない生徒: { correct: 1, attempts: 1 },
    },
  }
  await load(
    Buffer.from(JSON.stringify(old)),
    '名前が一致しない1人は追加されません',
  )
  expect(await countAnswers(b)).toBe(6)
  await choose(Buffer.from('{}'))
  await expect(b.getByText('記録を読み込めません')).toBeVisible()

  // 2.x の画面でコピーした文字。改行も入っている
  const pasted = confirm.getByLabel('コピーした記録を貼り付ける')
  await pasted.fill('イチコ')
  await confirm.getByRole('button', { name: '読み込む' }).click()
  await expect(pasted).toHaveAccessibleDescription('記録を読み込めません')
  await pasted.fill(
    JSON.stringify(
      { proficiency: { ニイナ: { correct: 2, attempts: 2 } } },
      null,
      2,
    ),
  )
  await confirm.getByRole('button', { name: '読み込む' }).click()
  await expect(confirm).toContainText('1人の記録を今の記録に追加しますか？')
  await confirm.getByRole('button', { name: '読み込む' }).click()
  await expect(confirm).toHaveCount(0)
  expect(await countAnswers(b)).toBe(8)
})

test('パスワードに保存した後も、同期コードを見て控えられる', async ({
  page,
}) => {
  await page.goto('/')
  const passphrase = await issue(page)
  await press(page, '同期コード')
  await press(page, 'パスワードに保存')
  await expect(page.locator('input[name=password]')).toHaveCount(0)
  await press(page, '同期コードを表示')
  await expect(page.getByText(passphrase)).toBeVisible()
})
