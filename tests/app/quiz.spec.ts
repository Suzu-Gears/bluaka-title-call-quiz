import { expect, test } from '@playwright/test'

import {
  answerOf,
  choices,
  countAnswers,
  goNext,
  message,
  openApp,
  press,
  readSaved,
  start,
  warning,
} from './app'

test('4択: 1回遊んで、結果まで進む', async ({ page }) => {
  await openApp(page, { settings: { count: 3 } })
  await start(page)

  // 1 問目は正解する
  await expect(message(page)).toHaveText('このタイトルコールは誰？')
  await choices(page)
    .filter({ hasText: await answerOf(page) })
    .click()
  await expect(message(page)).toContainText('正解！')
  await expect(
    page.getByRole('img', { name: '正解', exact: true }),
  ).toHaveCount(1)
  await goNext(page)

  // 2 問目は間違える
  const second = await answerOf(page)
  await choices(page).filter({ hasNotText: second }).first().click()
  await expect(message(page)).toContainText('不正解…')
  await goNext(page)

  // 3 問目は飛ばす。不正解になる
  await press(page, 'スキップ')
  await goNext(page, '結果を見る')

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('リザルト')
  await expect(page.getByText('33%')).toBeVisible()
  await expect(page.getByText('達成: 最後まで回答する')).toBeAttached()
  await expect(page.getByText('未達成: 半分以上正解する')).toBeAttached()
  await expect(page.getByRole('button', { name: '2人を復習' })).toBeVisible()
  expect(await countAnswers(page)).toBe(3)
})

test('選ぶ前は、波形で答えの手がかりを見せない', async ({ page }) => {
  await openApp(page, { settings: { count: 1 } })
  await start(page)
  const heights = () =>
    page
      .locator('main rect')
      .evaluateAll(
        (bars) => new Set(bars.map((bar) => bar.getAttribute('height'))).size,
      )
  await page.waitForTimeout(900)
  expect(await heights()).toBe(1)
  await choices(page).first().click()
  await expect.poll(heights).toBeGreaterThan(1)
})

test('答え合わせの後に押すと、その生徒の声を聴ける。記録は増えない', async ({
  page,
}) => {
  await openApp(page, { settings: { count: 1 } })
  await start(page)
  await choices(page).nth(0).click()
  await page.waitForTimeout(900)
  await choices(page).nth(1).click()
  await expect(page.getByRole('button', { name: '停止' })).toBeVisible()
  expect(await countAnswers(page)).toBe(1)
})

test('同じ場所の「スキップ」と「結果を見る」を続けて押しても、先へ進まない', async ({
  page,
}) => {
  await openApp(page, { settings: { count: 1 } })
  await start(page)
  await page.getByRole('button', { name: 'スキップ' }).dblclick()
  await expect(message(page)).toContainText('不正解…')
})

test('満点なら、ココナのはなまるが出る', async ({ page }) => {
  await openApp(page, { settings: { count: 1 } })
  await start(page)
  await choices(page)
    .filter({ hasText: await answerOf(page) })
    .click()
  await goNext(page, '結果を見る')
  await expect(page.getByText('100点満点、花丸です！')).toBeVisible()
  await expect(page.getByRole('button', { name: /人を復習/ })).toHaveCount(0)
})

test('間違えた生徒だけで、もう一度始められる', async ({ page }) => {
  await openApp(page, { settings: { count: 2 } })
  await start(page)
  const first = await answerOf(page)
  await press(page, 'スキップ')
  await goNext(page)
  await choices(page)
    .filter({ hasText: await answerOf(page) })
    .click()
  await goNext(page, '結果を見る')
  await press(page, '1人を復習')
  await expect(page.getByRole('banner')).toContainText('1 / 1')
  expect(await answerOf(page)).toBe(first)
})

test('出せる生徒が尽きたら、黙ってランダムに変えず、準備へ戻る', async ({
  page,
}) => {
  await openApp(page, { settings: { count: 1 } })
  await start(page)
  await press(page, 'スキップ')
  await goNext(page, '結果を見る')
  await press(page, '戻る')
  await page.getByRole('radio', { name: '苦手な生徒' }).click()

  // 苦手は、2 回続けて正解すると外れる
  for (const last of [false, true]) {
    await press(page, last ? 'もう一度' : 'クイズ開始')
    await choices(page)
      .filter({ hasText: await answerOf(page) })
      .click()
    await goNext(page, '結果を見る')
  }
  await expect(page.getByRole('button', { name: 'もう一度' })).toHaveCount(0)
  await press(page, '出題の準備へ')
  await expect(page.getByText('苦手な生徒はいません')).toBeVisible()
  await expect(page.getByRole('button', { name: 'クイズ開始' })).toBeDisabled()
})

test.describe('名前入力', () => {
  test('いない名前は、数えずに打ち直せる', async ({ page }) => {
    await openApp(page, { settings: { mode: 'input', count: 1 } })
    await start(page)
    const field = page.getByRole('combobox')
    await expect(field).toBeFocused()
    await field.fill('だれでもない')
    await field.press('Enter')
    await expect(warning(page)).toHaveText('その名前の生徒はいません')
    expect(await countAnswers(page)).toBe(0)

    await field.fill(await answerOf(page))
    await press(page, '回答')
    await expect(message(page)).toContainText('正解！')
    expect(await countAnswers(page)).toBe(1)
  })

  test('候補を選ぶと欄に入り、Enter で答えて、Enter で次へ進む', async ({
    page,
  }) => {
    await openApp(page, { settings: { mode: 'input', count: 2 } })
    await start(page)
    await page.getByRole('combobox').fill('ヒナ')
    await page.getByRole('option').first().click()
    await expect(page.getByRole('combobox')).toHaveValue('ヒナ')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('button', { name: '次の問題へ' })).toBeFocused()
    await page.waitForTimeout(360)
    await page.keyboard.press('Enter')
    await expect(page.getByRole('banner')).toContainText('2 / 2')
    await expect(page.getByRole('combobox')).toBeFocused()
    await expect(page.getByRole('combobox')).toHaveValue('')
  })

  test('Lunatic は候補を出さない', async ({ page }) => {
    await openApp(page, { settings: { mode: 'blind', count: 1 } })
    await start(page)
    await page.getByRole('textbox').fill('ヒナ')
    await expect(page.getByRole('option')).toHaveCount(0)
  })
})

test.describe('つづきから', () => {
  test('読み込み直しても、ホームに戻っても、同じ問題から続けられる', async ({
    page,
  }) => {
    await openApp(page, { settings: { count: 3 } })
    await start(page)
    await press(page, 'スキップ')
    await goNext(page)
    const second = await answerOf(page)

    await page.reload()
    await expect(page.getByRole('banner')).toContainText('2 / 3')
    await press(page, '戻る')
    await press(page, '戻る')
    await expect(page.getByRole('heading', { level: 2 })).toHaveText(
      'つづきから2 / 3',
    )
    await press(page, 'つづける')
    expect(await answerOf(page)).toBe(second)
    expect(await countAnswers(page)).toBe(1)
  })

  test('2つのタブで同じ問題に答えても、記録は1回だけ増える', async ({
    page,
    context,
  }) => {
    await openApp(page, { settings: { count: 3 } })
    await start(page)
    const other = await context.newPage()
    await openApp(other)
    await press(other, 'つづける')
    await press(page, 'スキップ')
    // もう一方のタブも、答え合わせに進む
    await expect(message(other)).toContainText('不正解…')
    expect(await countAnswers(page)).toBe(1)
  })
})

test.describe('声が鳴らないとき', () => {
  test('数えずに次へ進め、結果にも入らない', async ({ page }) => {
    await openApp(page, { settings: { count: 2 } })
    let fail = true
    await page.route('**/audio/**', (route) =>
      fail ? route.abort() : route.fallback(),
    )
    await start(page)
    await expect(message(page)).toHaveText('音声を再生できません')
    // 聴かずに当てずっぽうで答えられないようにする
    await choices(page).first().click()
    expect(await countAnswers(page)).toBe(0)

    fail = false
    await press(page, '数えずに次へ')
    await expect(page.getByRole('banner')).toContainText('2 / 2')
    await choices(page)
      .filter({ hasText: await answerOf(page) })
      .click()
    await goNext(page, '結果を見る')
    await expect(page.getByText('100%')).toBeVisible()
    await expect(
      page.getByText('音声が鳴らなかった1問は数えていません'),
    ).toBeVisible()
    expect(await countAnswers(page)).toBe(1)
  })

  test('1問も鳴らなければ、満点にしない', async ({ page }) => {
    await openApp(page, { settings: { count: 1 } })
    await page.route('**/audio/**', (route) => route.abort())
    await start(page)
    await press(page, '数えずに次へ')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('リザルト')
    await expect(page.getByText('花丸')).toHaveCount(0)
  })

  test('もう一度聴くと、読み直す', async ({ page }) => {
    await openApp(page, { settings: { count: 1 } })
    let fail = true
    await page.route('**/audio/**', (route) =>
      fail ? route.abort() : route.fallback(),
    )
    await start(page)
    await expect(message(page)).toHaveText('音声を再生できません')
    fail = false
    await press(page, 'もう一度聴く')
    await expect(message(page)).toHaveText('このタイトルコールは誰？')
    expect((await readSaved(page, 'round')).replies).toHaveLength(0)
  })
})
