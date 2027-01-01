import { expect, test, type Page } from '@playwright/test'

/** 部品を組み合わせた画面の例。部品だけの試験では出ない、画面全体の収まりを見る */
const VIEWS = [
  'question',
  'answer',
  'roster',
  'pick',
  'setup',
  'window',
  'result',
]

const open = async (
  page: Page,
  view: string,
  width: number,
  height: number,
) => {
  await page.setViewportSize({ width, height })
  await page.goto(`/parts.html?s=screens&v=${view}`)
  await expect(page.getByRole('banner')).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
}

for (const view of VIEWS) {
  test(`${view}: 横にはみ出さない`, async ({ page }) => {
    for (const width of [320, 375, 430, 1024]) {
      await open(page, view, width, 812)
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - innerWidth,
      )
      expect(overflow, `幅 ${width}px`).toBeLessThanOrEqual(0)
    }
  })

  test(`${view}: ボタンの字は長押しで選ばれない`, async ({ page }) => {
    await open(page, view, 375, 812)
    const selectable = await page.getByRole('button').evaluateAll((buttons) =>
      buttons
        .flatMap((button) => [button, ...button.querySelectorAll('*')])
        .filter((el) => getComputedStyle(el).userSelect !== 'none')
        .map((el) => el.outerHTML.slice(0, 120)),
    )
    expect(selectable).toEqual([])
  })
}

test('名簿: 当てはまる生徒がいないときは、文で伝える', async ({ page }) => {
  await open(page, 'roster', 375, 812)
  await page.getByRole('button', { name: '検索' }).click()
  await page.getByRole('textbox').fill('該当なし')
  await expect(page.getByRole('status')).toHaveText(
    '条件に該当する生徒がいません',
  )
  await page.getByRole('button', { name: '入力を消す' }).click()
  await expect(page.getByRole('status')).toHaveCount(0)
})

for (const { width, height, sat, sab } of [
  { width: 375, height: 812, sat: 50, sab: 34 },
  { width: 375, height: 667, sat: 20, sab: 0 },
  // iPhone 13 mini の Safari で、上下の帯が出ているとき
  { width: 375, height: 629, sat: 0, sab: 0 },
]) {
  test(`クイズは縦のスクロール無しで入る ${width}×${height}`, async ({
    page,
  }) => {
    for (const view of ['question', 'answer']) {
      await open(page, view, width, height)
      const overflow = await page.evaluate(
        ([top, bottom]) => {
          const root = document.documentElement
          root.style.setProperty('--sat', `${top}px`)
          root.style.setProperty('--sab', `${bottom}px`)
          return root.scrollHeight - innerHeight
        },
        [sat, sab],
      )
      expect(overflow, view).toBeLessThanOrEqual(0)
    }
  })
}
