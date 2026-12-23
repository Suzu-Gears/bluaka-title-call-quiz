import { expect, test } from '@playwright/test'

import {
  choices,
  countAnswers,
  message,
  openApp,
  press,
  readSaved,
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

test('生徒名簿: 探して、聴いて、初代と現行を聴き比べる', async ({ page }) => {
  await openApp(page)
  await press(page, /生徒名簿/)
  await page.getByRole('textbox').fill('ちぇりの')
  await press(page, 'チェリノ')
  await expect(message(page)).toHaveText('チェリノ CV.丹下桜')
  await page.getByRole('radio', { name: '現行' }).click()
  await expect(message(page)).toHaveText('チェリノ CV.矢野妃菜喜')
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
    for (const slantedCards of [false, true]) {
      test(`4択は縦のスクロール無しで入る ${width}×${height} ${slantedCards ? '平行四辺形' : '今の形'}`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height })
        await openApp(page, { settings: { count: 1, slantedCards } })
        await page.addStyleTag({
          content: `:root { --sat: ${sat}px !important; --sab: ${sab}px !important }`,
        })
        await start(page)
        const overflow = () =>
          page.evaluate(() => {
            const bar = document.documentElement.style.getPropertyValue(
              '--action-bar-height',
            )
            const cards = document
              .querySelector('[role="group"]')!
              .getBoundingClientRect()
            return cards.bottom - (innerHeight - parseFloat(bar))
          })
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
    await page.waitForTimeout(360)
    await press(page, '結果を見る')
    await check('結果')
  })
})
