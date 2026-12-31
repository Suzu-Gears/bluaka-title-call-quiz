import { expect, test, type Locator, type Page } from '@playwright/test'

const box = async (locator: Locator) => {
  const rect = await locator.boundingBox()
  if (!rect) throw new Error('要素が見えない')
  return rect
}

const button = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true })

/** 知らせ(Toast)。声の板の文(p)も status なので、置き場所の div で分ける。 */
const toastIn = (scope: Page | Locator) => scope.locator('div[role="status"]')

test.beforeEach(async ({ page }) => {
  await page.goto('/parts.html?s=shell')
  await expect(
    page.getByRole('heading', { level: 1, name: 'クイズ', exact: true }),
  ).toBeVisible()
})

for (const width of [320, 375, 430]) {
  test(`幅 ${width}px で横にはみ出さない`, async ({ page }) => {
    await page.setViewportSize({ width, height: 812 })
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - innerWidth,
    )
    expect(overflow).toBeLessThanOrEqual(0)
  })
}

test('上の帯: 戻るは 48px の円で、帯の下へ 6px はみ出す', async ({ page }) => {
  const bar = page.getByRole('banner').first()
  const back = await box(bar.getByRole('button', { name: '戻る' }))
  const { y, height } = await box(bar)
  expect(back.width).toBe(48)
  expect(back.height).toBe(48)
  expect(back.y + back.height - (y + height)).toBe(6)
})

test('上の帯と操作欄は安全領域を空ける', async ({ page }) => {
  await page.addStyleTag({
    content: ':root { --sat: 50px; --sab: 34px; --sal: 20px; --sar: 20px }',
  })
  const bar = page.getByRole('banner').first()
  expect((await box(bar)).height).toBe(98)
  expect((await box(bar.getByRole('button', { name: '戻る' }))).x).toBe(32)
  const next = await box(button(page, '次へ'))
  expect(812 - (next.y + next.height)).toBe(46)
  expect(375 - (next.x + next.width)).toBe(32)
})

test('操作欄: 押せないときも、場所と大きさが変わらない', async ({ page }) => {
  await expect(button(page, '次へ')).toBeDisabled()
  const before = await box(button(page, '次へ'))
  const replay = await box(button(page, 'もう一度聴く'))
  expect(replay.width).toBe(before.width)
  await page.getByRole('radio', { name: '回答後' }).click()
  await expect(button(page, '次の問題へ')).toBeEnabled()
  expect(await box(button(page, '次の問題へ'))).toEqual(before)
})

test('フォーカスが移った先は、上の帯と操作欄に隠れない', async ({ page }) => {
  const target = button(page, 'ふつう')
  const scrollTo = (block: ScrollLogicalPosition) =>
    target.evaluate((element, block) => {
      const root = document.documentElement
      root.style.scrollPadding = '0px'
      element.scrollIntoView({ block })
      root.style.scrollPadding = ''
    }, block)

  await page.setViewportSize({ width: 375, height: 500 })
  await scrollTo('end')
  await target.focus()
  const bottom = (await box(button(page, '次へ'))).y - 12
  let rect = await box(target)
  expect(rect.y + rect.height).toBeLessThan(bottom)

  await target.blur()
  await scrollTo('start')
  await target.focus()
  rect = await box(target)
  expect(rect.y).toBeGreaterThan(48)
})

test.describe('ウィンドウ', () => {
  test('キーボードで開くと中へ移り、Escape で閉じると元へ戻る', async ({
    page,
  }) => {
    await button(page, '短いウィンドウ').focus()
    await page.keyboard.press('Enter')
    const dialog = page.getByRole('dialog', { name: '記録の削除' })
    await expect(dialog).toBeVisible()
    await expect(dialog.getByRole('heading')).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(button(page, '閉じる')).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await expect(button(page, '短いウィンドウ')).toBeFocused()
    // 親の状態もそろっていて、もう一度開ける
    await page.keyboard.press('Enter')
    await expect(dialog).toBeVisible()
  })

  test('× と後ろの幕で閉じ、中から外へなぞっても閉じない', async ({ page }) => {
    const dialog = page.getByRole('dialog', { name: '記録の削除' })
    await button(page, '短いウィンドウ').click()
    await button(page, '閉じる').click()
    await expect(dialog).toBeHidden()

    // 開くボタンを二度押ししても、2 回目が幕に当たって閉じることはない
    await button(page, '短いウィンドウ').dblclick()
    await expect(dialog).toBeVisible()
    await page.waitForTimeout(450)
    const text = await box(page.getByText('すべての記録を削除しました。'))
    await page.mouse.move(text.x + 10, text.y + 5)
    await page.mouse.down()
    await page.mouse.move(100, 5)
    await page.mouse.up()
    await expect(dialog).toBeVisible()

    await page.mouse.click(100, 5)
    await expect(dialog).toBeHidden()
  })

  test('中身だけがスクロールし、後ろの画面は動かない', async ({ page }) => {
    await button(page, '長いウィンドウ').click()
    const dialog = page.getByRole('dialog', { name: 'お知らせ' })
    const body = dialog.getByRole('group')
    const pageTop = await page.evaluate(() => scrollY)
    const title = dialog.getByRole('heading')
    await expect
      .poll(async () => (await box(title)).y) // 下から出る動きが終わるまで
      .toBe(16)

    await body.hover()
    await page.mouse.wheel(0, 5000)
    await expect
      .poll(() => body.evaluate((e) => e.scrollTop))
      .toBeGreaterThan(0)
    await page.mouse.wheel(0, 5000)
    await page.mouse.move(100, 5)
    await page.mouse.wheel(0, -5000)
    await page.waitForTimeout(200)

    expect(await body.evaluate((e) => e.scrollTop)).toBeGreaterThan(0)
    expect(await page.evaluate(() => scrollY)).toBe(pageTop)
    expect((await box(title)).y).toBe(16)
    const close = await box(button(page, '閉じる'))
    expect(close.width).toBe(44)
    expect(close.height).toBe(44)

    // 開き直すと、先頭から始まる
    await page.keyboard.press('Escape')
    await button(page, '長いウィンドウ').click()
    expect(await body.evaluate((e) => e.scrollTop)).toBe(0)
  })
})

test.describe('知らせ', () => {
  // 時計を止める。動いたままだと、端末が重いときに待ち時間がずれる
  test.beforeEach(async ({ page }) => {
    await page.clock.install({ time: 0 })
    await page.clock.pauseAt(1000)
  })

  test('3秒で消え、操作欄に重ならない', async ({ page }) => {
    await button(page, 'ふつう').click()
    const toast = toastIn(page).getByText('保存しました')
    await expect(toast).toBeVisible()
    const { y, height } = await box(toastIn(page))
    expect(y + height).toBeLessThan((await box(button(page, '次へ'))).y - 12)
    await page.clock.runFor(2900)
    await expect(toast).toBeVisible()
    await page.clock.runFor(200)
    await expect(toast).toBeHidden()
  })

  test('1件ずつ順に出し、失敗は alert で出す', async ({ page }) => {
    await button(page, 'ふつう').click()
    await button(page, '失敗').click()
    const failed = page.getByText(/音声を読み込めませんでした/)
    await page.mouse.move(0, 0)
    await expect(failed).toBeHidden()
    await page.clock.runFor(3100)
    await expect(page.getByText('保存しました')).toBeHidden()
    await expect(failed).toBeVisible()
    await expect(page.getByRole('alert').filter({ has: failed })).toHaveCount(1)
  })

  test('操作付きは6秒。フォーカス中と、触れている間は消えない', async ({
    page,
  }) => {
    await button(page, '操作付き').click()
    await page.mouse.move(0, 0)
    const undo = button(page, '元に戻す')
    await page.clock.runFor(5000)
    await undo.focus()
    await page.clock.runFor(10_000)
    await expect(undo).toBeVisible()

    await undo.hover()
    await undo.blur()
    await page.clock.runFor(10_000)
    await expect(undo).toBeVisible()

    await page.mouse.move(0, 0)
    await page.clock.runFor(5900)
    await expect(undo).toBeVisible()
    await page.clock.runFor(200)
    await expect(undo).toBeHidden()
  })

  test('操作をキーボードで押すと、フォーカスが前の場所へ戻る', async ({
    page,
  }) => {
    await button(page, '操作付き').click()
    const undo = button(page, '元に戻す')
    await button(page, 'もう一度聴く').focus()
    await page.keyboard.press('Tab')
    await expect(undo).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(toastIn(page)).toHaveText('元に戻しました')
    await expect(button(page, 'もう一度聴く')).toBeFocused()
  })

  test('ウィンドウが開いている間は、ウィンドウの中に出す', async ({ page }) => {
    const outside = await toastIn(page).elementHandle()
    await button(page, '入力のウィンドウ').click()
    const dialog = page.getByRole('dialog', { name: 'データの引き継ぎ' })
    // 開いた直後は、二度押しを防ぐために押せない
    await page.clock.runFor(400)
    await button(page, 'コピー').click()
    await expect(toastIn(dialog)).toHaveText('コピーしました')
    await page.clock.runFor(2000)
    await button(page, 'OK').click()
    await expect(toastIn(page)).toHaveText('コピーしました')
    // 要素ごと作り直すと、読み上げられないことがある
    expect(await outside?.textContent()).toBe('コピーしました')
    // ウィンドウを閉じても、数え直さない
    await page.clock.runFor(1100)
    await expect(toastIn(page)).toBeEmpty()
  })
})

test('目盛り: 読み上げの文が付き、21問からは棒になる', async ({ page }) => {
  await expect(
    page.getByRole('img', {
      name: '10問中3問目、正解1、不正解1',
      exact: true,
    }),
  ).toBeVisible()
  // 答え合わせの直後
  await expect(
    page.getByRole('img', { name: '10問中3問目、正解1、不正解2' }),
  ).toBeVisible()
  const spans = (name: string) =>
    page.getByRole('img', { name }).locator('span').count()
  expect(await spans('20問中8問目')).toBe(20)
  expect(await spans('21問中8問目')).toBeLessThan(20)
})

test('棒: 値が読み上げに出る。長さが分からないときは値を出さない', async ({
  page,
}) => {
  const known = page.getByRole('progressbar', { name: '正解した生徒' })
  await expect(known).toHaveAttribute('aria-valuenow', '88')
  await expect(known).toHaveAttribute('aria-valuetext', '88 / 100')
  const unknown = page.getByRole('progressbar', { name: '読み込み中' })
  await expect(unknown).toBeVisible()
  expect(await unknown.getAttribute('aria-valuenow')).toBeNull()
  await expect(page.getByText('通信が切れました')).toBeVisible()
})

test.describe('声の再生', () => {
  const heard = (quiz: Locator) =>
    quiz.locator('rect').evaluateAll((bars) => {
      const colors = bars.map((bar) => getComputedStyle(bar).fill)
      return colors.filter((color) => color !== colors.at(-1)).length
    })

  test('押すと、読み込み中、停止、再生の順に変わる', async ({ page }) => {
    const quiz = page.getByRole('region', { name: 'クイズ', exact: true })
    const play = quiz.getByRole('button')
    const size = await box(play)
    await play.focus()
    await page.keyboard.press('Enter')
    await expect(play).toHaveAccessibleName('読み込み中')
    await expect(play).toHaveAttribute('aria-busy', 'true')
    await expect(play).toHaveAccessibleName('停止')
    await expect(play).toBeFocused()
    await expect(play).toHaveAccessibleName('再生')
    expect(await box(play)).toEqual(size)
  })

  test('出題中は点の列にして、声の形を見せない', async ({ page }) => {
    const heights = (region: string) =>
      page
        .getByRole('region', { name: region, exact: true })
        .locator('rect')
        .evaluateAll((bars) => bars.map((bar) => bar.getAttribute('height')))
    expect(new Set(await heights('クイズ')).size).toBe(1)
    expect(new Set(await heights('声の再生')).size).toBeGreaterThan(5)
  })

  test('聴いた所まで色が付き、終わると元に戻る', async ({ page }) => {
    const quiz = page.getByRole('region', { name: 'クイズ', exact: true })
    expect(await heard(quiz)).toBe(0)
    await quiz.getByRole('button').click()
    await expect.poll(() => heard(quiz)).toBeGreaterThan(5)
    const before = await heard(quiz)
    await expect.poll(() => heard(quiz)).toBeGreaterThan(before)
    await expect(quiz.getByRole('button')).toHaveAccessibleName('再生')
    expect(await heard(quiz)).toBe(0)
  })

  test('読み込み中や失敗でも、板の大きさは変わらない', async ({ page }) => {
    const panels = page
      .getByRole('region', { name: '声の再生' })
      .getByRole('button')
      .locator('..')
    const sizes = await panels.evaluateAll((elements) =>
      elements.map((element) => {
        const { width, height } = element.getBoundingClientRect()
        return `${width}×${height}`
      }),
    )
    expect(sizes).toEqual(Array(3).fill('343×84'))
  })

  for (const [width, height] of [
    [320, 568],
    [375, 700],
    [375, 812],
    [900, 812],
  ]) {
    test(`問いが 1 行に入り、押せる大きさがある ${width}×${height}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height })
      const quiz = page.getByRole('region', { name: 'クイズ', exact: true })
      const { lines, size } = await quiz
        .getByText('このタイトルコールは誰？')
        .evaluate((element) => {
          const range = document.createRange()
          range.selectNodeContents(element)
          return {
            lines: range.getClientRects().length,
            size: parseFloat(getComputedStyle(element).fontSize),
          }
        })
      expect(lines).toBe(1)
      expect(size).toBeGreaterThanOrEqual(14)
      const { width: button } = await box(quiz.getByRole('button'))
      expect(button).toBeGreaterThanOrEqual(44)
    })
  }
})

test('動きを減らす設定では、波形・棒・ウィンドウが動かない', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await button(page, '短いウィンドウ').click()
  const running = await page.evaluate(() => document.getAnimations().length)
  expect(running).toBe(0)
})
