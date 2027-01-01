import { expect, test, type Page } from '@playwright/test'

import { crowdOf } from '../fixtures/students'
import {
  answerOf,
  breakVoices,
  catalog,
  choices,
  closeWindow,
  countAnswers,
  goNext,
  hit,
  judged,
  message,
  openApp,
  press,
  readSaved,
  settle,
  start,
  warning,
} from './app'

test('4択: 1回遊んで、結果まで進む', async ({ page }) => {
  await openApp(page, { settings: { count: 3 } })
  await start(page)

  // 1 問目は正解する
  await expect(message(page)).toHaveText('このタイトルコールは誰？')
  await hit(page)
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

test('設定で選ぶと、答えた後に正答率が出る。カードは動かない', async ({
  page,
}) => {
  await openApp(page, { settings: { count: 2 } })
  await start(page)
  const rate = page.getByText(/の正答率/)
  await hit(page)
  await expect(message(page)).toContainText('正解！')
  await expect(rate).toHaveCount(0)
  await press(page, '設定')
  await page.getByLabel('答えた後に正答率を表示').check()
  await press(page, '戻る')
  await expect(rate).toHaveText(`${await answerOf(page)}の正答率 100%（1 / 1）`)
  await goNext(page)
  await expect(rate).toHaveCount(0)
  const before = await choices(page).last().boundingBox()
  await press(page, 'スキップ')
  await expect(rate).toHaveText(`${await answerOf(page)}の正答率 0%（0 / 1）`)
  expect(await choices(page).last().boundingBox()).toEqual(before)
})

test('準備の画面から、前回の結果をもう一度見られる', async ({ page }) => {
  await openApp(page, { settings: { count: 1 } })
  await press(page, 'クイズ')
  const last = page.getByRole('button', { name: '前回の結果' })
  await expect(page.getByRole('button', { name: 'クイズ開始' })).toBeVisible()
  await expect(last).toHaveCount(0)
  await press(page, 'クイズ開始')
  await settle(page)
  await press(page, 'スキップ')
  const name = await answerOf(page)
  await goNext(page, '結果を見る')
  await press(page, 'クイズ選択に戻る')
  await page.reload()
  // 二度押しの 2 回目は、同じ場所の「リストに戻る」を押したことにならない
  await last.dblclick()
  await settle(page)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('リザルト')
  await expect(
    page.getByRole('button', { name: judged('正解', name) }),
  ).toBeVisible()
  expect(await countAnswers(page)).toBe(1)

  // 次の回を始めたら、つづきのボタンに替わる
  await press(page, 'リストに戻る')
  await expect(
    page.getByRole('button', { name: '生徒リスト' }),
  ).toHaveAttribute('aria-current', 'page')
  await press(page, 'クイズ')
  await settle(page)
  await press(page, 'クイズ開始')
  await press(page, '戻る')
  await press(page, '中断する')
  await expect(page.getByRole('button', { name: 'つづける' })).toBeVisible()
  await expect(last).toHaveCount(0)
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

test('二度押しの2回目は、次の画面の操作にならない', async ({ page }) => {
  await openApp(page, { settings: { count: 2 } })
  const twice = (name: string) =>
    page.getByRole('button', { name, exact: true }).dblclick()
  await press(page, 'クイズ')
  await twice('クイズ開始')
  await expect(message(page)).toHaveText('このタイトルコールは誰？')
  await settle(page)
  await twice('スキップ')
  await expect(message(page)).toContainText('不正解…')
  await settle(page)
  await twice('次の問題へ')
  await expect(page.getByRole('banner')).toContainText('2 / 2')
  await expect(message(page)).toHaveText('このタイトルコールは誰？')
  expect(await countAnswers(page)).toBe(1)

  await settle(page)
  await press(page, 'スキップ')
  await settle(page)
  await twice('結果を見る')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('リザルト')
  await settle(page)
  await twice('クイズ選択に戻る')
  await settle(page)
  await expect(page.getByRole('button', { name: '前回の結果' })).toBeVisible()
  await press(page, 'クイズ開始')
  await expect(message(page)).toHaveText('このタイトルコールは誰？')
  expect(await countAnswers(page)).toBe(2)

  await press(page, '戻る')
  await press(page, '中断する')
  await twice('つづける')
  await expect(message(page)).toHaveText('このタイトルコールは誰？')
  expect(await countAnswers(page)).toBe(2)
})

test('飛ばした問題の正解には、○を付けない', async ({ page }) => {
  await openApp(page, { settings: { count: 1 } })
  await start(page)
  await press(page, 'スキップ')
  await expect(message(page)).toContainText('不正解…')
  await expect(
    page.getByRole('img', { name: '正解', exact: true }),
  ).toHaveCount(0)
})

test('飛ばした問題でも、正解のカードは読み上げで分かる', async ({ page }) => {
  await openApp(page, { settings: { count: 1 } })
  await start(page)
  const name = await answerOf(page)
  await press(page, 'スキップ')
  await expect(choices(page).getByText('正解')).toHaveCount(1)
  await expect(
    choices(page).filter({ hasText: name }).getByText('正解'),
  ).toHaveCount(1)
})

test('Enter を押し続けても、答え合わせを飛ばさない', async ({ page }) => {
  await openApp(page, { settings: { mode: 'input', count: 2 } })
  await start(page)
  await page.getByRole('combobox').fill(await answerOf(page))
  await page.keyboard.down('Enter')
  await settle(page)
  // 押したままの 2 回目からは、連打として届く
  await page.keyboard.down('Enter')
  await page.keyboard.up('Enter')
  await expect(message(page)).toContainText('正解！')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('banner')).toContainText('2 / 2')
})

test('聴き比べている間は、その生徒の名前と声優を出す', async ({ page }) => {
  await openApp(page, { settings: { count: 1 } })
  await start(page)
  await hit(page)
  await settle(page)
  const other = choices(page)
    .filter({ hasNotText: await answerOf(page) })
    .first()
  const name = (await other.textContent())!
  await other.click()
  await expect(message(page)).toContainText(`${name} `)
  await expect(message(page)).not.toContainText('正解！')
})

test('出題中に戻ると確かめ、中断しても続きから再開できる', async ({ page }) => {
  await openApp(page, { settings: { count: 2 } })
  await start(page)
  await press(page, 'スキップ')
  await goNext(page)
  await press(page, '戻る')
  await press(page, 'キャンセル')
  await expect(page.getByRole('banner')).toContainText('2 / 2')
  await press(page, '戻る')
  await press(page, '中断する')
  await press(page, 'つづける')
  await expect(page.getByRole('banner')).toContainText('2 / 2')
})

test('画面と問題が替わったら、フォーカスが見出しに移る', async ({ page }) => {
  await openApp(page, { settings: { count: 2 } })
  const heading = page.getByRole('heading', { level: 1 })
  await start(page)
  await expect(heading).toBeFocused()
  await choices(page).first().press('Enter')
  await settle(page)
  await page.getByRole('button', { name: '次の問題へ' }).press('Enter')
  await expect(page.getByRole('banner')).toContainText('2 / 2')
  await expect(heading).toBeFocused()
})

test('満点なら、ココナのはなまるが出る', async ({ page }) => {
  await openApp(page, { settings: { count: 1 } })
  await start(page)
  await hit(page)
  await goNext(page, '結果を見る')
  const stamp = page.getByRole('button', { name: /100点満点、花丸です！/ })
  await expect(stamp).toBeVisible()
  await expect(stamp).toHaveClass(/fresh/)
  // 印が一番大きいときも、横にはみ出さない
  const overflow = await page.evaluate(() => {
    for (const animation of document.getAnimations()) {
      animation.pause()
      animation.currentTime = 0
    }
    return document.documentElement.scrollWidth - innerWidth
  })
  expect(overflow).toBeLessThanOrEqual(0)
  await expect(page.getByRole('button', { name: /人を復習/ })).toHaveCount(0)
  await expect(page.getByRole('heading', { level: 2 })).toHaveText([
    '任務',
    '正解した問題',
  ])

  // 設定から戻ったときや、開き直したときは、声が鳴らないので動きも繰り返さない
  await press(page, '設定')
  await expect(stamp).toHaveCount(0)
  await page.goBack()
  await expect(stamp).toBeVisible()
  await expect(stamp).not.toHaveClass(/fresh/)
  await page.reload()
  await expect(stamp).toBeVisible()
  await expect(stamp).not.toHaveClass(/fresh/)
})

test('間違えた問題は、正解と自分の答えを並べて、聴き比べられる', async ({
  page,
}) => {
  await openApp(page, { settings: { count: 3 } })
  await start(page)

  // 1 問目は間違え、2 問目は飛ばし、3 問目は正解する
  const missed = await answerOf(page)
  await choices(page).filter({ hasNotText: missed }).first().click()
  const { replies } = await readSaved(page, 'round')
  const picked = catalog.students.find(
    ({ id }) => id === replies[0].students[0],
  )!
  await goNext(page)
  const passed = await answerOf(page)
  await press(page, 'スキップ')
  await goNext(page)
  const right = await answerOf(page)
  await hit(page)
  await goNext(page, '結果を見る')

  await expect(page.getByRole('heading', { level: 2 })).toHaveText([
    '任務',
    '間違えた問題',
    '正解した問題',
  ])
  const pairs = page.getByRole('listitem').filter({ hasText: '自分の答え' })
  await expect(pairs).toHaveCount(2)
  const cards = (index: number) => pairs.nth(index).getByRole('button')
  await expect(cards(0).first()).toHaveAccessibleName(judged('正解', missed))
  await expect(cards(0).last()).toHaveAccessibleName(
    judged('不正解', picked.name),
  )
  const asked = page.waitForRequest((request) =>
    picked.clips.some(({ file }) => request.url().endsWith(file)),
  )
  await page.reload()
  await cards(0).last().click()
  await asked
  // 飛ばした問題は、自分の答えのカードを押せない
  await expect(cards(1)).toHaveCount(1)
  await expect(cards(1)).toHaveAccessibleName(judged('正解', passed))
  await expect(pairs.last()).toContainText('スキップ')
  await expect(
    page.getByRole('button', { name: judged('正解', right) }),
  ).toBeVisible()

  // 文字を 200% にしたときの幅でも、横にはみ出さない
  await page.setViewportSize({ width: 188, height: 406 })
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - innerWidth,
  )
  expect(overflow).toBe(0)
})

test('間違えた生徒だけで、もう一度始められる', async ({ page }) => {
  await openApp(page, { settings: { count: 2 } })
  await start(page)
  const first = await answerOf(page)
  await press(page, 'スキップ')
  await goNext(page)
  await hit(page)
  await goNext(page, '結果を見る')
  await press(page, '1人を復習')
  await expect(page.getByRole('banner')).toContainText('1 / 1')
  expect(await answerOf(page)).toBe(first)
})

test('何回遊んでリストに戻っても、端末の「戻る」の履歴が増えない', async ({
  page,
}) => {
  await openApp(page, { settings: { count: 1 } })
  const lengths: number[] = []
  for (let i = 0; i < 2; i++) {
    await start(page)
    await press(page, 'スキップ')
    await goNext(page, '結果を見る')
    await press(page, 'リストに戻る')
    await expect(
      page.getByRole('button', { name: '生徒リスト' }),
    ).toHaveAttribute('aria-current', 'page')
    await settle(page)
    lengths.push(await page.evaluate(() => history.length))
  }
  expect(lengths[1]).toBe(lengths[0])
})

test('出せる生徒が尽きても、黙ってランダムに変えない', async ({ page }) => {
  await openApp(page, { settings: { count: 1 } })
  await start(page)
  await press(page, 'スキップ')
  await goNext(page, '結果を見る')
  await press(page, 'クイズ選択に戻る')
  await page.getByRole('radio', { name: '学習' }).click()
  await page.getByLabel('未正解').uncheck()

  // 苦手は、2 回続けて正解すると外れる
  for (let i = 0; i < 2; i++) {
    await settle(page)
    await press(page, 'クイズ開始')
    await settle(page)
    await hit(page)
    await goNext(page, '結果を見る')
    await press(page, 'クイズ選択に戻る')
  }
  await expect(page.getByText('苦手な生徒はいません')).toBeVisible()
  await expect(page.getByRole('button', { name: 'クイズ開始' })).toBeDisabled()
})

test.describe('名前入力', () => {
  test('いない名前は、不正解にせず打ち直せる', async ({ page }) => {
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

  test('設定を開いて戻っても、打ちかけの名前が残る', async ({ page }) => {
    await openApp(page, { settings: { mode: 'input', count: 1 } })
    await start(page)
    await page.getByRole('combobox').fill('ヒ')
    await press(page, '設定')
    await press(page, '戻る')
    await expect(page.getByRole('combobox')).toHaveValue('ヒ')
  })

  test('候補を選ぶと欄に入り、Enter で答えて、Enter で次へ進む', async ({
    page,
  }) => {
    await openApp(page, { settings: { mode: 'input', count: 2 } })
    await start(page)
    await page.getByRole('combobox').fill('ニイナ')
    await page.getByRole('option').first().click()
    await expect(page.getByRole('combobox')).toHaveValue('ニイナ')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('button', { name: '次の問題へ' })).toBeFocused()
    await settle(page)
    await page.keyboard.press('Enter')
    await expect(page.getByRole('banner')).toContainText('2 / 2')
    await expect(page.getByRole('combobox')).toBeFocused()
    await expect(page.getByRole('combobox')).toHaveValue('')
  })

  for (const [width, most] of [
    [375, 1],
    [360, 2],
    [320, 2],
    [300, 2],
  ]) {
    test(`長い衣装名の候補も、写真の横に ${most} 行までで収まる(幅 ${width}px)`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 812 })
      await openApp(page, {
        settings: { mode: 'input' },
        students: crowdOf(5)
          .slice(0, 5)
          .map((student, i) => ({
            ...student,
            kind: 'normal',
            name: `ナナ${'アイウエオ'[i]}（バニーガール）`,
          })),
      })
      await start(page)
      await page.getByRole('combobox').fill('バニーガール')
      const options = page.getByRole('option')
      await expect(options.first()).toBeVisible()
      const rows = await options.evaluateAll((rows) =>
        rows.map((row) => {
          const name = document.createRange()
          name.selectNodeContents(row.lastChild!)
          const tops = [...name.getClientRects()].map(({ top }) => top)
          const box = row.getBoundingClientRect()
          const photo = row.firstElementChild!.getBoundingClientRect()
          return {
            height: box.height,
            lines: new Set(tops.map((top) => Math.round(top))).size,
            photoFits: photo.top > box.top && photo.bottom < box.bottom,
            nameFits: row.scrollWidth <= row.clientWidth,
          }
        }),
      )
      expect(rows.length).toBeGreaterThan(3)
      for (const { lines, ...row } of rows) {
        expect(row).toEqual({ height: 48, photoFits: true, nameFits: true })
        expect(lines).toBeLessThanOrEqual(most)
      }
    })
  }

  test('結果に、打った名前の生徒を並べる', async ({ page }) => {
    await openApp(page, { settings: { mode: 'input', count: 1 } })
    await start(page)
    const typed = (await answerOf(page)) === 'イチコ' ? 'ニイナ' : 'イチコ'
    await page.getByRole('combobox').fill(typed)
    await press(page, '回答')
    await goNext(page, '結果を見る')
    await expect(page.getByRole('heading', { level: 2 })).toHaveText([
      '任務',
      '間違えた問題',
    ])
    await expect(
      page.getByRole('button', { name: judged('不正解', typed) }),
    ).toBeVisible()
  })

  test('Extreme は候補を出さず、いない名前を不正解にする', async ({ page }) => {
    await openApp(page, { settings: { mode: 'blind', count: 1 } })
    await start(page)
    const field = page.getByRole('textbox')
    await field.fill('ニイナ')
    await expect(page.getByRole('option')).toHaveCount(0)

    await field.fill('')
    await field.press('Enter')
    await expect(warning(page)).toHaveText('生徒の名前を入力してください')
    expect(await countAnswers(page)).toBe(0)

    await field.fill('だれでもない')
    await field.press('Enter')
    await expect(message(page)).toContainText('不正解…')
    await expect(page.getByRole('main')).toContainText('だれでもない')
    expect(await countAnswers(page)).toBe(1)

    await goNext(page, '結果を見る')
    await expect(
      page.getByRole('listitem').filter({ hasText: '自分の答え' }),
    ).toContainText('だれでもない')
  })
})

test.describe('つづきから', () => {
  test('読み込み直しても、クイズを閉じても、同じ問題から続けられる', async ({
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
    await press(page, '中断する')
    await press(page, 'つづける')
    expect(await answerOf(page)).toBe(second)
    expect(await countAnswers(page)).toBe(1)
  })

  test('別のタブで進むと、こちらも同じ所へ進む', async ({ page, context }) => {
    await openApp(page, { settings: { count: 3 } })
    await start(page)
    const other = await context.newPage()
    await openApp(other)
    await press(other, 'クイズ')
    await press(other, 'つづける')
    await press(page, 'スキップ')
    await expect(message(other)).toContainText('不正解…')
  })

  test('2つのタブで同じ問題に答えても、記録は1回だけ増える', async ({
    page,
    context,
  }) => {
    await openApp(page, { settings: { count: 3 } })
    await start(page)
    const other = await context.newPage()
    // 進んだことがまだ伝わっていないタブで、同じ問題に答えさせる
    await other.addInitScript(() =>
      addEventListener('storage', (e) => e.stopImmediatePropagation(), true),
    )
    await openApp(other)
    await press(other, 'クイズ')
    await press(other, 'つづける')
    await settle(other)
    await press(page, 'スキップ')
    await expect(message(other)).toHaveText('このタイトルコールは誰？')
    await press(other, 'スキップ')
    await expect(message(other)).toContainText('不正解…')
    expect(await countAnswers(page)).toBe(1)
  })

  test('生徒データの控えが無くても、途中のクイズを開ける', async ({ page }) => {
    await openApp(page, { settings: { count: 3 } })
    await start(page)
    await page.evaluate(() =>
      localStorage.removeItem('bluaka-title-call-quiz/catalog'),
    )
    await page.reload()
    await expect(page.getByRole('banner')).toContainText('1 / 3')
  })

  test('途中の回の中身が壊れていても、起動できる', async ({ page }) => {
    await openApp(page, { settings: { count: 3 } })
    await start(page)
    await page.evaluate(() =>
      localStorage.setItem(
        'bluaka-title-call-quiz/round',
        '{"v":1,"id":"x","at":0,"replies":[],"questions":[{"kind":"choice"}]}',
      ),
    )
    await page.reload()
    await expect(page.getByRole('button', { name: 'クイズ開始' })).toBeVisible()
  })

  test('準備で生徒の種類を変えても、候補は元の回の種類から出す', async ({
    page,
  }) => {
    await openApp(page, {
      settings: { mode: 'input', kinds: ['costume'], count: 1 },
    })
    await start(page)
    const name = await answerOf(page)
    await press(page, '戻る')
    await press(page, '中断する')
    await page.getByLabel('通常').click()
    await page.getByLabel('別衣装').click()
    await press(page, 'つづける')
    await page.getByRole('combobox').fill(name)
    await expect(page.getByRole('option', { name })).toBeVisible()
  })
})

test.describe('声が鳴らないとき', () => {
  /** 鳴らせなかったときに、自分から開くウィンドウ。 */
  const silentWindow = (page: Page) =>
    page.getByRole('dialog', { name: '再生エラー' })

  test('採点対象にせず次へ進め、結果にも入らない', async ({ page }) => {
    await openApp(page, { settings: { count: 2 } })
    const repair = await breakVoices(page)
    await start(page)
    await expect(message(page)).toHaveText('音声を再生できません')
    // 聴かずに当てずっぽうで答えられないようにする
    await expect(choices(page).first()).toBeDisabled()
    await closeWindow(page, '再生エラー')
    await expect(silentWindow(page)).toBeHidden()
    await choices(page).first().click({ force: true })
    expect(await countAnswers(page)).toBe(0)

    repair()
    // 閉じても、ボタンで開き直せる
    await press(page, '次の問題へ')
    await silentWindow(page).getByRole('button', { name: '次の問題へ' }).click()
    await expect(page.getByRole('banner')).toContainText('2 / 2')
    await settle(page)
    await hit(page)
    await goNext(page, '結果を見る')
    await expect(page.getByText('100%')).toBeVisible()
    await expect(
      page.getByText('再生できなかった1問は採点対象外です'),
    ).toBeVisible()
    await expect(page.getByText('間違えた問題')).toHaveCount(0)
    expect(await countAnswers(page)).toBe(1)
  })

  test('1問も鳴らなければ、満点にしない', async ({ page }) => {
    await openApp(page, { settings: { count: 1 } })
    await breakVoices(page)
    await start(page)
    await silentWindow(page).getByRole('button', { name: '結果を見る' }).click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('リザルト')
    await expect(page.getByText('花丸')).toHaveCount(0)
  })

  test('もう一度聴くと、読み直す', async ({ page }) => {
    await openApp(page, { settings: { count: 1 } })
    const repair = await breakVoices(page)
    await start(page)
    await expect(message(page)).toHaveText('音声を再生できません')
    const listen = silentWindow(page).getByRole('button', {
      name: 'もう一度聴く',
    })
    // また鳴らせなければ、開き直る
    await listen.click()
    await expect(silentWindow(page)).toBeVisible()
    repair()
    await listen.click()
    await expect(silentWindow(page)).toBeHidden()
    await expect(message(page)).toHaveText('このタイトルコールは誰？')
    expect((await readSaved(page, 'round')).replies).toHaveLength(0)
  })

  test('読み直している間も、答えさせない', async ({ page }) => {
    await openApp(page, { settings: { count: 2 } })
    await breakVoices(page)
    await start(page)
    await expect(message(page)).toHaveText('音声を再生できません')
    // 返事が来ないまま待たされる
    await page.route('**/audio/**', () => {})
    await silentWindow(page)
      .getByRole('button', { name: 'もう一度聴く' })
      .click()
    await expect(page.getByRole('button', { name: '読み込み中' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'スキップ' })).toHaveCount(0)
    // 待っている間に開き直しても、「もう一度聴く」で閉じる
    await press(page, '次の問題へ')
    await silentWindow(page)
      .getByRole('button', { name: 'もう一度聴く' })
      .click()
    await expect(silentWindow(page)).toBeHidden()
    await press(page, '次の問題へ')
    await silentWindow(page).getByRole('button', { name: '次の問題へ' }).click()
    await expect(page.getByRole('banner')).toContainText('2 / 2')
    expect(await countAnswers(page)).toBe(0)
  })

  test('中断の確認を開いている間は、上に重ねない', async ({ page }) => {
    await openApp(page, { settings: { count: 1 } })
    let fail = () => {}
    const failed = new Promise<void>((resolve) => {
      fail = resolve
    })
    await page.route('**/audio/**', async (route) => {
      await failed
      await route.abort()
    })
    await start(page)
    await press(page, '戻る')
    fail()
    await expect(message(page)).toHaveText('音声を再生できません')
    await expect(silentWindow(page)).toBeHidden()
    await press(page, '中断する')
    await expect(page.getByRole('button', { name: 'つづける' })).toBeVisible()
  })

  test('音声でないものが返ってきたら、次に押したときに取り直す', async ({
    page,
  }) => {
    await openApp(page, { settings: { count: 1 } })
    let broken = true
    await page.route('**/audio/**', (route) =>
      broken
        ? route.fulfill({ body: '壊れた中身', contentType: 'audio/mpeg' })
        : route.fallback(),
    )
    await start(page)
    await expect(message(page)).toHaveText('音声を再生できません')
    broken = false
    await silentWindow(page)
      .getByRole('button', { name: 'もう一度聴く' })
      .click()
    await expect(message(page)).toHaveText('このタイトルコールは誰？')
  })

  test('鳴り始めないままなら、鳴らないとみなす', async ({ page }) => {
    await page.addInitScript(() => {
      HTMLMediaElement.prototype.play = () => new Promise(() => {})
    })
    await openApp(page, { settings: { count: 1 } })
    await start(page)
    await expect(message(page)).toHaveText('音声を再生できません', {
      timeout: 6000,
    })
  })

  test('結果のカードを押しても鳴らなければ、知らせる', async ({ page }) => {
    await openApp(page, { settings: { count: 1 } })
    await start(page)
    const name = await answerOf(page)
    await press(page, 'スキップ')
    await page.route('**/audio/**', (route) => route.abort())
    await page.reload()
    await goNext(page, '結果を見る')
    await press(page, judged('正解', name))
    await expect(
      page.getByRole('alert').getByText('音声を再生できません'),
    ).toBeVisible()
  })

  test('設定を開いて戻っても、鳴らなかった問題には答えさせない', async ({
    page,
  }) => {
    await openApp(page, { settings: { count: 1 } })
    await breakVoices(page)
    await start(page)
    await expect(message(page)).toHaveText('音声を再生できません')
    await closeWindow(page, '再生エラー')
    await press(page, '設定')
    await press(page, '戻る')
    await expect(message(page)).toHaveText('音声を再生できません')
    await expect(choices(page).first()).toBeDisabled()
    await expect(page.getByRole('button', { name: 'スキップ' })).toHaveCount(0)
  })

  test('一度聴けた問題は、聴き直せなくても答えられる', async ({ page }) => {
    await openApp(page, { settings: { count: 1 } })
    await start(page)
    await expect(
      page.getByRole('button', { name: '再生', exact: true }),
    ).toBeVisible()
    await page.evaluate(() => {
      HTMLMediaElement.prototype.play = () => Promise.reject(new Error())
    })
    await press(page, 'もう一度聴く')
    await expect(
      page.getByRole('alert').getByText('音声を再生できません'),
    ).toBeVisible()
    await expect(message(page)).toHaveText('このタイトルコールは誰？')
    await hit(page)
    await expect(message(page)).toContainText('正解！')
  })

  test('採点対象にせず進んだら、フォーカスは見出しに移る', async ({ page }) => {
    await openApp(page, { settings: { count: 3 } })
    const repair = await breakVoices(page)
    await start(page)
    const pass = silentWindow(page).getByRole('button', { name: '次の問題へ' })
    await pass.focus()
    repair()
    await pass.press('Enter')
    await expect(page.getByRole('banner')).toContainText('2 / 3')
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
    await settle(page)
    await page.keyboard.press('Enter')
    expect(await countAnswers(page)).toBe(0)
  })

  test('前に鳴らせなかった声でも、次の問題では初めから試す', async ({
    page,
  }) => {
    await openApp(page, { settings: { count: 1 } })
    await start(page)
    const name = await answerOf(page)
    await press(page, 'スキップ')
    const repair = await breakVoices(page)
    await page.reload()
    await goNext(page, '結果を見る')
    await press(page, judged('正解', name))
    await expect(
      page.getByRole('alert').getByText('音声を再生できません'),
    ).toBeVisible()
    repair()
    await press(page, '1人を復習')
    await expect(message(page)).toHaveText('このタイトルコールは誰？', {
      timeout: 200,
    })
  })

  test('聴き比べと、はなまるが鳴らないときも知らせる', async ({ page }) => {
    await openApp(page, { settings: { count: 1 } })
    await start(page)
    await hit(page)
    await settle(page)
    await breakVoices(page)
    await page.route('**/kokona-hanamaru.mp3', (route) => route.abort())
    const alert = page.getByRole('alert').getByText('音声を再生できません')
    await choices(page)
      .filter({ hasNotText: await answerOf(page) })
      .first()
      .click()
    await expect(alert).toBeVisible()
    await expect(alert).toBeHidden({ timeout: 10000 })
    await goNext(page, '結果を見る')
    await press(page, /100点満点/)
    await expect(alert).toBeVisible()
  })
})
