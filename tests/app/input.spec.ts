import { expect, test, type Page } from '@playwright/test'

import { countAnswers, message, openApp, press, start } from './app'

/** 日本語の変換中の字を送る。続けて、変換を確定する Enter と確定した字を送れる */
const compose = async (page: Page, text: string) => {
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Input.imeSetComposition', {
    text,
    selectionStart: text.length,
    selectionEnd: text.length,
  })
  return {
    enter: () =>
      cdp.send('Input.dispatchKeyEvent', {
        type: 'rawKeyDown',
        key: 'Enter',
        code: 'Enter',
        windowsVirtualKeyCode: 229,
      }),
    commit: () => cdp.send('Input.insertText', { text }),
  }
}

test.describe('問題数', () => {
  const field = (page: Page) => page.getByRole('spinbutton', { name: '問題数' })
  const read = async (page: Page) => Number(await field(page).inputValue())

  /** 本物の指と同じ順で pointer と click が起きるように、CDP で「増やす」に触る */
  const touchPlus = async (page: Page) => {
    const plus = page.getByRole('button', { name: '増やす' })
    await plus.scrollIntoViewIfNeeded()
    const { x, y, width, height } = (await plus.boundingBox())!
    const cdp = await page.context().newCDPSession(page)
    const send = (
      type: 'touchStart' | 'touchEnd',
      touchPoints: { x: number; y: number }[],
    ) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
    await send('touchStart', [{ x: x + width / 2, y: y + height / 2 }])
    return () => send('touchEnd', [])
  }

  const expectStopped = async (page: Page) => {
    const stopped = await read(page)
    await page.waitForTimeout(400)
    expect(await read(page)).toBe(stopped)
  }

  test.beforeEach(async ({ page }) => {
    // 通常の生徒は 13 人なので、13 問まで選べる
    await openApp(page, { settings: { mode: 'input', count: 1 } })
    await press(page, 'クイズ')
  })

  test('数字を直接打てて、範囲の外は直る', async ({ page }) => {
    const count = field(page)
    await count.click()
    // 触ると全部選ばれるので、消さずに打ち替えられる
    await page.keyboard.type('12')
    await expect(count).toHaveAttribute('aria-valuenow', '12')
    await page.keyboard.type('00')
    await expect(count).toHaveValue('1200')
    await page.keyboard.press('Enter')
    await expect(count).toHaveValue('13')
    await count.fill('0')
    await count.blur()
    await expect(count).toHaveValue('1')
  })

  test('全角の数字を、変換の途中でも受け取る', async ({ page }) => {
    const count = field(page)
    await count.focus()
    const ime = await compose(page, '１２')
    await expect(count).toHaveAttribute('aria-valuenow', '12')
    await ime.enter()
    await expect(count).toBeFocused()
    await ime.commit()
    await count.blur()
    await expect(count).toHaveValue('12')
  })

  test('短く触ると 1 だけ動く', async ({ page }) => {
    const release = await touchPlus(page)
    await page.waitForTimeout(100)
    await release()
    await expect(field(page)).toHaveValue('2')
    await expectStopped(page)
  })

  test('長押しで続けて動き、離すと止まる', async ({ page }) => {
    const release = await touchPlus(page)
    await expect.poll(() => read(page), { intervals: [50] }).toBeGreaterThan(3)
    await release()
    expect(await read(page)).toBeLessThan(13)
    await expectStopped(page)
  })
})

test('変換を確定する Enter では、答えを送らない', async ({ page }) => {
  await openApp(page, { settings: { mode: 'blind', count: 1 } })
  await start(page)
  const ime = await compose(page, 'だれか')
  await ime.enter()
  await expect(page.getByRole('textbox')).toHaveValue('だれか')
  expect(await countAnswers(page)).toBe(0)
  await ime.commit()
  await page.keyboard.press('Enter')
  await expect(message(page)).toContainText('不正解…')
})

test('候補を矢印キーと Enter で選ぶ。押し続けても送らない', async ({
  page,
}) => {
  await openApp(page, { settings: { mode: 'input', count: 1 } })
  await start(page)
  const field = page.getByRole('combobox')
  const second = page.getByRole('option', { name: 'ヨツバ＊クロ' })
  await field.pressSequentially('ヨツバ')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await expect(second).toHaveAttribute('aria-selected', 'true')
  await page.keyboard.down('Enter')
  await expect(field).toHaveValue('ヨツバ＊クロ')
  // 押したままの 2 回目からは、連打として届く
  await page.keyboard.down('Enter')
  expect(await countAnswers(page)).toBe(0)
  await page.keyboard.up('Enter')
  await page.keyboard.press('Enter')
  await expect.poll(() => countAnswers(page)).toBe(1)
})

// 変換中に値を差し替えると、iOS のキーボードは次の字を受け付けなくなる。
// 指で使う端末(hover が無い)では閉じ、ほかでは入力を続けられるようにする
for (const hasTouch of [false, true]) {
  test.describe(hasTouch ? '指の端末' : 'マウスの端末', () => {
    test.use({ hasTouch })

    test('変換中に候補を押すと、打ちかけの字を捨てる', async ({ page }) => {
      await openApp(page, { settings: { mode: 'input', count: 1 } })
      await start(page)
      const field = page.getByRole('combobox')
      await compose(page, 'よつば')
      await page.getByRole('option', { name: 'ヨツバ＊クロ' }).click()
      await expect(field).toHaveValue('ヨツバ＊クロ')
      await expect(page.getByRole('option')).toHaveCount(0)
      await expect(page.locator('input:focus')).toHaveCount(hasTouch ? 0 : 1)
    })
  })
}
