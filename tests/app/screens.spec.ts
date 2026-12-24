import { expect, test } from '@playwright/test'

import {
  answerOf,
  catalog,
  choices,
  countAnswers,
  message,
  openApp,
  press,
  readSaved,
  settle,
  start,
  warning,
} from './app'

const OLD = 'bluaka-title-call-quiz2.'

test('出題の準備: 出せる数が減っても、希望の問題数は書き換えない', async ({
  page,
}) => {
  await openApp(page, { settings: { count: 30 } })
  await press(page, 'クイズ開始')
  const count = page.getByRole('spinbutton', { name: '問題数' })
  await expect(count).toHaveValue('30')
  await press(page, 'コラボ')
  await press(page, '通常')
  // コラボだけの 4 択は、数問しか出せない
  await expect(count).not.toHaveValue('30')
  await press(page, 'コラボ')
  await expect(page.getByText('出題する生徒を選んでください')).toBeVisible()
  await expect(page.getByRole('button', { name: 'クイズ開始' })).toBeDisabled()
  await press(page, '通常')
  await expect(count).toHaveValue('30')
})

test('2.x の記録と設定を引き継ぐ。開き直しても増えない', async ({ page }) => {
  await openApp(page, {
    saved: {
      [`${OLD}proficiency.v1`]: {
        アル: { correct: 2, attempts: 3, streak: 1 },
        いない生徒: { correct: 1, attempts: 1, streak: 1 },
      },
      [`${OLD}ui-settings.v1`]: {
        quizSetup: {
          mode: 'name-input-lunatic',
          drawMode: 'review',
          includeNormal: true,
          includeCostume: true,
          includeCollaboration: false,
          questionCount: 7,
        },
      },
    },
  })
  expect(await countAnswers(page)).toBe(3)
  await page.reload()
  await expect(page.getByText('正解した生徒')).toBeVisible()
  expect(await countAnswers(page)).toBe(3)

  await press(page, 'クイズ開始')
  await expect(page.getByRole('radio', { name: 'Lunatic' })).toBeChecked()
  await expect(page.getByRole('radio', { name: '苦手な生徒' })).toBeChecked()
  await expect(page.getByText('最近間違えた1人から出します')).toBeVisible()
  // 旧版のデータは消さない
  const old = await page.evaluate(
    (key) => localStorage.getItem(key),
    `${OLD}proficiency.v1`,
  )
  expect(old).toContain('アル')
})

test('旧版で同期やファイルの読み込みをした記録は、混ざった記録として引き継ぐ', async ({
  page,
}) => {
  await openApp(page, {
    saved: {
      [`${OLD}proficiency.v1`]: { アル: { correct: 1, attempts: 1 } },
      [`${OLD}proficiencyUpdatedAt.v1`]: '2026-12-01T00:00:00.000Z',
    },
  })
  const { records } = await readSaved(page, 'records')
  expect(Object.keys(records.sheets)).toEqual(['v1'])
})

test('新しい版の記録があるときは、答えても表示の数が変わらない', async ({
  page,
}) => {
  await openApp(page, {
    settings: { count: 1 },
    saved: {
      [`${OLD}proficiency.v1`]: { アル: { correct: 1, attempts: 1 } },
      'bluaka-title-call-quiz/records': {
        device: 'a',
        records: { v: 3, epoch: 0, sheets: {} },
      },
    },
  })
  const progress = page.getByRole('progressbar', { name: '正解した生徒' })
  await expect(progress).toHaveAttribute('aria-valuenow', '1')
  await start(page)
  await press(page, 'スキップ')
  await press(page, '戻る')
  await press(page, '戻る')
  await expect(progress).toHaveAttribute('aria-valuenow', '1')
})

test('生徒名簿: 今の声優の声から聴かせ、初代と聴き比べられる', async ({
  page,
}) => {
  await openApp(page)
  await press(page, /生徒名簿/)
  await page.getByRole('textbox').fill('ちぇりの')
  await press(page, 'チェリノ')
  await expect(message(page)).toHaveText('チェリノ CV.矢野妃菜喜')
  await page.getByRole('radio', { name: '初代' }).click()
  await expect(message(page)).toHaveText('チェリノ CV.丹下桜')
})

test('生徒名簿: 形態が2つある生徒は、絵ごとに声を聴ける', async ({ page }) => {
  await openApp(page)
  await press(page, /生徒名簿/)
  await page.getByRole('textbox').fill('シュン（水着）')
  const cards = page.getByRole('button').filter({ hasText: 'シュン（水着）' })
  await expect(cards).toHaveCount(2)
  const files: string[] = []
  page.on('request', (request) => {
    if (request.url().includes('/audio/')) files.push(request.url())
  })
  await cards.nth(0).click()
  await expect.poll(() => files.length).toBe(1)
  await cards.nth(1).click()
  await expect.poll(() => files.length).toBe(2)
  expect(files[0]).toContain('/10143/')
  expect(files[1]).toContain('/10144/')
})

test('生徒名簿: 成績と、取り違えた生徒を見せる', async ({ page }) => {
  await openApp(page, { settings: { count: 1 } })
  await start(page)
  const name = await answerOf(page)
  const wrong = choices(page).filter({ hasNotText: name }).first()
  const picked = (await wrong.textContent())!
  await wrong.click()
  await press(page, '戻る')
  await press(page, '戻る')
  await press(page, /生徒名簿/)
  await page.getByRole('textbox').fill(name)
  await page.getByRole('button', { name, exact: true }).click()
  await expect(page.getByText('正解 0・不正解 1 / 苦手')).toBeVisible()
  await expect(page.getByText(`取り違えた生徒: ${picked}`)).toBeVisible()
})

test('目録を読み直せたら、フォーカスが見出しに移る', async ({ page }) => {
  let broken = true
  await openApp(page)
  await page.route('**/data/catalog.json', (route) =>
    broken ? route.abort() : route.fallback(),
  )
  await page.evaluate(() => localStorage.clear())
  await page.reload()
  const retry = page.getByRole('button', { name: 'もう一度読み込む' })
  await retry.focus()
  broken = false
  await retry.press('Enter')
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
})

test.describe('音声と画像の保存', () => {
  test.beforeEach(({ page }) =>
    // ホーム画面から開いたときだけ出る
    page.addInitScript(() =>
      Object.defineProperty(navigator, 'standalone', { value: true }),
    ),
  )
  // 開発サーバーには一覧が無いので、ここで用意する
  const LIST = {
    files: ['a', 'b'].map((name) => ({
      path: `images/${name}.webp`,
      size: 1024 * 1024,
    })),
  }

  test('状況が分かったら、分からなかったという文を消す', async ({ page }) => {
    await openApp(page)
    let online = false
    await page.route('**/cache-manifest.json*', (route) =>
      online ? route.fulfill({ json: LIST }) : route.abort(),
    )
    await press(page, '設定')
    const unknown = page.getByText('保存の状況が分かりません')
    await expect(unknown).toBeVisible()
    online = true
    await press(page, '戻る')
    await press(page, '設定')
    await expect(page.getByText('0 B / 2.0 MB')).toBeVisible()
    await expect(unknown).toHaveCount(0)
  })

  test('キャッシュを消したら、量を調べ直す', async ({ page }) => {
    await openApp(page)
    await page.route('**/cache-manifest.json*', (route) =>
      route.fulfill({ json: LIST }),
    )
    await page.route(/images\/[ab]\.webp/, (route) =>
      route.fulfill({ body: 'x', contentType: 'image/webp' }),
    )
    await press(page, '設定')
    await press(page, '全部保存する')
    await expect(page.getByText('全部保存しました')).toBeVisible()
    await expect(page.getByText('2.0 MB / 2.0 MB')).toBeVisible()
    await press(page, 'キャッシュを消す')
    await expect(page.getByText('0 B / 2.0 MB')).toBeVisible()
    await expect(page.getByText('全部保存しました')).toHaveCount(0)
    await expect(
      page.getByRole('button', { name: '全部保存する' }),
    ).toBeEnabled()
  })
})

test('生徒名簿: 取り違えた生徒の名前が長くても、下の欄が画面に収まる', async ({
  page,
}) => {
  const [student, ...mixed] = catalog.students
    .filter(({ clips }) => clips.length > 0)
    .sort((a, b) => b.name.length - a.name.length)
  const last = mixed
    .slice(0, 2)
    .map(({ id }, i) => ({ at: 2 - i, ok: false, picked: id }))
  await openApp(page, {
    saved: {
      'bluaka-title-call-quiz/records': {
        device: 'a',
        records: {
          v: 2,
          epoch: 0,
          sheets: {
            a: { [student.id]: { correct: 0, wrong: 2, named: 0, last } },
          },
        },
      },
    },
  })
  await press(page, /生徒名簿/)
  await page.getByRole('textbox').fill(student.name)
  await page.getByRole('button').filter({ hasText: student.name }).click()
  const mixedUp = page.getByText('取り違えた生徒: ')
  for (const width of [320, 375, 1280]) {
    await page.setViewportSize({ width, height: 700 })
    for (const part of [mixedUp, message(page)]) {
      const { x, width: wide } = (await part.boundingBox())!
      expect(x).toBeGreaterThanOrEqual(0)
      expect(x + wide).toBeLessThanOrEqual(width)
    }
  }
})

test('設定: 初期化すると、記録も旧版の記録も消える', async ({ page }) => {
  await openApp(page, {
    settings: { count: 1 },
    saved: { [`${OLD}proficiency.v1`]: { アル: { correct: 1, attempts: 1 } } },
  })
  expect(await countAnswers(page)).toBe(1)
  await press(page, '設定')
  await press(page, 'この端末を初期化')
  await press(page, '初期化する')
  await expect(page.getByRole('button', { name: 'クイズ開始' })).toBeVisible()
  expect(await countAnswers(page)).toBe(0)
  expect(await readSaved(page, 'settings')).toBeNull()
})

test('保存できない端末では、そのことを伝え、最後まで遊べる', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('full', 'QuotaExceededError')
    }
  })
  await openApp(page)
  await expect(warning(page)).toContainText('記録を保存できません')
  await start(page)
  await choices(page).first().click()
  await expect(message(page)).toContainText('正解')
})

test('目録を読めないときは、読み直せる', async ({ page }) => {
  let fail = true
  await page.route('**/data/catalog.json', (route) =>
    fail ? route.fulfill({ body: '<!doctype html>' }) : route.continue(),
  )
  await page.goto('/app.html')
  await expect(warning(page)).toBeVisible()
  fail = false
  await press(page, 'もう一度読み込む')
  await expect(page.getByRole('button', { name: 'クイズ開始' })).toBeVisible()
})

test.describe('画面の収まり', () => {
  for (const [width, height, sat, sab] of [
    [375, 812, 50, 34],
    [375, 667, 20, 0],
    [375, 629, 0, 0],
  ]) {
    for (const [slantedCards, count] of [
      [false, 10],
      [true, 10],
      [false, 30],
      [true, 30],
    ] as const) {
      test(`4択は縦のスクロール無しで入る ${width}×${height} ${slantedCards ? '平行四辺形' : '今の形'} ${count}問`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height })
        await openApp(page, { settings: { count, slantedCards } })
        await page.addStyleTag({
          content: `:root { --sat: ${sat}px !important; --sab: ${sab}px !important }`,
        })
        await start(page)
        const overflow = () =>
          page.evaluate(
            () => document.documentElement.scrollHeight - innerHeight,
          )
        await expect.poll(overflow).toBeLessThanOrEqual(0)
        await choices(page).first().click()
        await expect.poll(overflow).toBeLessThanOrEqual(0)
      })
    }
  }

  test('どの画面も、横にはみ出さない', async ({ page }) => {
    await openApp(page, { settings: { count: 1 } })
    const check = async (name: string) => {
      for (const width of [320, 375, 1024]) {
        await page.setViewportSize({ width, height: 812 })
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - innerWidth,
        )
        expect(overflow, `${name} 幅 ${width}px`).toBeLessThanOrEqual(0)
      }
    }
    await check('ホーム')
    await press(page, '設定')
    await check('設定')
    await press(page, '戻る')
    await press(page, /生徒名簿/)
    await press(page, 'アル')
    await check('生徒名簿')
    await press(page, '戻る')
    await start(page)
    await check('出題')
    await press(page, 'スキップ')
    await settle(page)
    await press(page, '結果を見る')
    await check('結果')
  })
})
