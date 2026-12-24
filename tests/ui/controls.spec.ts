import { expect, test, type Locator, type Page } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.goto('/parts.html?s=controls')
  await expect(page.getByRole('button', { name: 'クイズ開始' })).toBeVisible()
})

for (const width of [320, 375, 430]) {
  test(`幅 ${width}px で、はみ出さず、押せる大きさと読める字を保つ`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 812 })
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width)
    const problems = await page.locator('main').evaluate((main) => {
      const found: string[] = []
      for (const element of main.querySelectorAll<HTMLElement>('*')) {
        const { width, height } = element.getBoundingClientRect()
        const name = `${element.tagName} ${element.textContent}`
        if (
          element.matches('button, a, input, [role="spinbutton"]') &&
          (width < 44 || height < 44)
        ) {
          found.push(`${name}: ${width}×${height}`)
        }
        const size = parseFloat(getComputedStyle(element).fontSize)
        if (size < (element.matches('input') ? 16 : 14)) {
          found.push(`${name}: ${size}px`)
        }
      }
      return found
    })
    expect(problems).toEqual([])
  })
}

test('白いボタンは、ウィンドウの中だけ見た目が変わる', async ({ page }) => {
  const look = (name: string) =>
    page
      .getByRole('button', { name, exact: true })
      .first()
      .evaluate((button) => [
        getComputedStyle(button, '::before').backgroundColor,
        getComputedStyle(button).color,
      ])
  expect(await look('スキップ')).toEqual([
    'rgb(243, 243, 243)',
    'rgb(45, 69, 98)',
  ])
  expect(await look('ウィンドウの中')).toEqual([
    'rgb(255, 255, 255)',
    'rgb(37, 90, 126)',
  ])
})

test('Segment は矢印キーで選び、Tab では 1 回で通り抜ける', async ({
  page,
}) => {
  const group = page.getByRole('radiogroup', { name: '表示する生徒' })
  const radio = (name: string) => group.getByRole('radio', { name })
  await radio('すべて').focus()
  await page.keyboard.press('ArrowLeft')
  await expect(radio('別衣装')).toBeFocused()
  await expect(radio('別衣装')).toBeChecked()
  await page.keyboard.press('ArrowRight')
  await expect(radio('すべて')).toBeFocused()
  await expect(radio('すべて')).toBeChecked()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: '通常' })).toBeFocused()
})

test('ToggleGroup は 1 つずつ入り切りし、印でも示す', async ({ page }) => {
  const collab = page.getByRole('button', { name: 'コラボ' })
  await expect(collab).toHaveAttribute('aria-pressed', 'false')
  await expect(collab.locator('svg')).toHaveCount(0)
  await collab.click()
  await expect(collab).toHaveAttribute('aria-pressed', 'true')
  await expect(collab.locator('svg')).toHaveCount(1)
  await expect(page.getByRole('button', { name: '通常' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
})

test.describe('Stepper', () => {
  const stepper = (page: Page, name = '人数') => {
    const group = page.getByRole('group', { name })
    return {
      value: group.getByRole('spinbutton'),
      minus: group.getByRole('button', { name: '減らす' }),
      plus: group.getByRole('button', { name: '増やす' }),
      max: group.getByRole('button', { name: 'MAX' }),
    }
  }
  const read = async (value: Locator) => Number(await value.inputValue())

  /** 本物の指と同じ順で pointer と click が起きるように、CDP で触る */
  const finger = async (page: Page, target: Locator) => {
    await target.scrollIntoViewIfNeeded()
    const box = (await target.boundingBox())!
    const x = box.x + box.width / 2
    const y = box.y + box.height / 2
    const cdp = await page.context().newCDPSession(page)
    const send = (
      type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel',
      points: { x: number; y: number }[],
    ) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points })
    return {
      down: () => send('touchStart', [{ x, y }]),
      moveOut: () => send('touchMove', [{ x: x - box.width * 2, y }]),
      up: () => send('touchEnd', []),
      cancel: () => send('touchCancel', []),
    }
  }

  const expectStopped = async (page: Page, value: Locator) => {
    const stopped = await read(value)
    await page.waitForTimeout(400)
    expect(await read(value)).toBe(stopped)
  }

  test('キーで動かし、範囲の外へ出ない', async ({ page }) => {
    const { value } = stepper(page)
    await value.focus()
    for (const [key, expected] of [
      ['ArrowUp', 2],
      ['PageUp', 12],
      ['PageDown', 2],
      ['ArrowDown', 1],
      ['ArrowDown', 1],
      ['End', 148],
      ['PageUp', 148],
      ['Home', 1],
    ] as const) {
      await page.keyboard.press(key)
      await expect(value).toHaveAttribute('aria-valuenow', String(expected))
    }
  })

  test('端に着いても、キーボードのフォーカスが外れない', async ({ page }) => {
    const { minus, max, plus } = stepper(page)
    await expect(minus).toBeDisabled()
    await max.focus()
    await page.keyboard.press('Enter')
    await expect(max).toBeFocused()
    await expect(plus).toBeDisabled()
  })

  test('数字を直接打てる。範囲の外は、打ち終えたときに直る', async ({
    page,
  }) => {
    const { value } = stepper(page)
    // 部品が親へ伝えた値
    const told = page.getByText('いまの値').locator('output')
    await value.click()
    // 触ると全部選ばれるので、消さずに打ち替えられる
    await page.keyboard.type('25')
    await expect(value).toHaveValue('25')
    await expect(told).toHaveText('25')
    await page.keyboard.type('00')
    await expect(value).toHaveValue('2500')
    await expect(told).toHaveText('148')
    await page.keyboard.press('Enter')
    await expect(value).not.toBeFocused()
    await expect(value).toHaveValue('148')
    await value.fill('0')
    await expect(told).toHaveText('1')
    await value.blur()
    await expect(value).toHaveValue('1')
  })

  test('空や数字でない字は、打ち終えると元の値に戻る', async ({ page }) => {
    const { value, plus } = stepper(page)
    await value.fill('30')
    for (const text of ['', 'abc', '-5', '1.5']) {
      await value.fill(text)
      await expect(value).toHaveValue(text)
      await expect(value).toHaveAttribute('aria-valuenow', '30')
      await value.press('Escape')
      await expect(value).toHaveValue('30')
    }
    // 打ちかけのまま + を押すと、最後に決まった値から動く
    await value.fill('')
    await plus.click()
    await expect(value).toHaveValue('31')
  })

  test('全角の数字を、変換の途中でも受け取る', async ({ page }) => {
    const { value } = stepper(page)
    await value.focus()
    const ime = await compose(page, '４２')
    await expect(value).toHaveValue('４２')
    await expect(value).toHaveAttribute('aria-valuenow', '42')
    await ime.enter()
    await expect(value).toBeFocused()
    await ime.commit()
    await expect(value).toHaveValue('４２')
    await value.blur()
    await expect(value).toHaveValue('42')
  })

  test('短く触ると 1 だけ動く', async ({ page }) => {
    const { value, plus } = stepper(page)
    const touch = await finger(page, plus)
    await touch.down()
    await page.waitForTimeout(100)
    await touch.up()
    await expect(value).toHaveValue('2')
    await expectStopped(page, value)
  })

  test('長押しで続けて動き、離すと止まる', async ({ page }) => {
    const { value, plus } = stepper(page)
    const touch = await finger(page, plus)
    await touch.down()
    await page.waitForTimeout(250)
    expect(await read(value)).toBe(1)
    await expect.poll(() => read(value)).toBeGreaterThan(5)
    await touch.up()
    await expectStopped(page, value)
  })

  test('マウスの長押しを離しても、余分に 1 つ動かない', async ({ page }) => {
    const { value, plus } = stepper(page)
    await plus.hover()
    await page.mouse.down()
    await expect.poll(() => read(value)).toBeGreaterThan(2)
    await value.evaluate((element: HTMLInputElement) =>
      document.addEventListener(
        'pointerup',
        () => (element.dataset.released = element.value),
        true,
      ),
    )
    await page.mouse.up()
    await page.waitForTimeout(200)
    expect(await value.inputValue()).toBe(
      await value.getAttribute('data-released'),
    )
  })

  test('長押しは、指がボタンから外れると止まる', async ({ page }) => {
    const { value, plus } = stepper(page)
    // スクロールに変わると pointercancel が先に来るので、起きないようにする
    await plus.evaluate((button) => (button.style.touchAction = 'none'))
    const touch = await finger(page, plus)
    await touch.down()
    await expect.poll(() => read(value)).toBeGreaterThan(2)
    await touch.moveOut()
    await expectStopped(page, value)
  })

  test('長押しは、触っている間にキャンセルされると止まる', async ({ page }) => {
    const { value, plus } = stepper(page)
    const touch = await finger(page, plus)
    await touch.down()
    await expect.poll(() => read(value)).toBeGreaterThan(2)
    await touch.cancel()
    await expectStopped(page, value)
  })

  test('長押しは端で止まる', async ({ page }) => {
    const { value, minus, max } = stepper(page, '問題数')
    await expect(value).toHaveValue('10')
    await minus.hover()
    await page.mouse.down()
    await expect(value).toHaveValue('1')
    await page.mouse.up()
    await expect(value).toHaveValue('1')
    await max.click()
    await expectStopped(page, value)
  })

  test('長押しの途中で部品が消えても止まる', async ({ page }) => {
    const { value, minus, plus } = stepper(page)
    const toggle = page.getByRole('button', { name: /^Stepper を/ })
    await plus.hover()
    await page.mouse.down()
    await expect.poll(() => read(value)).toBeGreaterThan(2)
    await toggle.focus()
    await page.keyboard.press('Enter')
    await expect(value).toHaveCount(0)
    await page.mouse.up()
    // 止め忘れたタイマーがあると、出し直して変えた値を前の値へ戻してしまう
    await page.keyboard.press('Enter')
    await value.focus()
    await page.keyboard.press('Home')
    await expect(minus).toBeDisabled()
    await expectStopped(page, value)
  })
})

/** 日本語の変換中の文字と Enter を送る */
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

const lastAction = (page: Page) =>
  page.locator('p', { hasText: '最後の操作' }).locator('output')

test.describe('TextField', () => {
  test('変換を確定する Enter では送らない', async ({ page }) => {
    const field = page.getByRole('textbox', { name: '生徒の名前' })
    await field.focus()
    const ime = await compose(page, 'みか')
    await ime.enter()
    await expect(field).toHaveValue('みか')
    await expect(lastAction(page)).toHaveText('なし')
    await ime.commit()
    await page.keyboard.press('Enter')
    await expect(lastAction(page)).toHaveText('検索「みか」')
  })

  test('消すボタンは、消したあと入力欄へ戻す', async ({ page }) => {
    const field = page.getByRole('textbox', { name: '生徒の名前' })
    const clear = page.getByRole('button', { name: '入力を消す' }).first()
    await field.fill('ミカ')
    await clear.click()
    await expect(field).toHaveValue('')
    await expect(field).toBeFocused()
  })

  test('誤りの説明を欄に結び付ける', async ({ page }) => {
    const field = page.getByRole('textbox', { name: '挑戦状の URL' })
    await expect(field).toHaveAttribute('aria-invalid', 'true')
    await expect(field).toHaveAccessibleDescription('URL を貼り付けてください')
    await field.fill('https://example.com')
    await expect(field).not.toHaveAttribute('aria-invalid')
    await expect(field).toHaveAccessibleDescription('')
  })
})

test.describe('NameField', () => {
  const nameField = (page: Page) => ({
    field: page.getByRole('combobox', { name: '名前で答える' }),
    options: page.getByRole('option'),
  })

  test('候補を矢印キーと Enter で選ぶ', async ({ page }) => {
    const { field, options } = nameField(page)
    await field.pressSequentially('ひな')
    await expect(field).toHaveAttribute('aria-expanded', 'true')
    const second = options.nth(1)
    const name = await second.innerText()
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ArrowDown')
    await expect(second).toHaveAttribute('aria-selected', 'true')
    await expect(field).toHaveAttribute(
      'aria-activedescendant',
      (await second.getAttribute('id'))!,
    )
    await page.keyboard.press('Enter')
    await expect(field).toHaveValue(name)
    await expect(field).toHaveAttribute('aria-expanded', 'false')
    await expect(lastAction(page)).toHaveText(`選択「${name}」`)
  })

  test('Enter を押しっぱなしにしても、候補を選んだあとに送らない', async ({
    page,
  }) => {
    const { field, options } = nameField(page)
    await field.pressSequentially('ひな')
    const name = await options.first().innerText()
    await page.keyboard.press('ArrowDown')
    await page.keyboard.down('Enter')
    await expect(field).toHaveValue(name)
    await page.keyboard.down('Enter')
    await expect(lastAction(page)).toHaveText(`選択「${name}」`)
  })

  test('候補を押しても、入力欄のフォーカスが外れない', async ({ page }) => {
    const { field, options } = nameField(page)
    await field.pressSequentially('ひな')
    await field.evaluate((input) =>
      input.addEventListener('blur', () => (input.dataset.blurred = 'yes')),
    )
    const box = (await options.first().boundingBox())!
    expect(box.height).toBe(48)
    await options.first().tap()
    await expect(options).toHaveCount(0)
    await expect(field).toBeFocused()
    await expect(field).not.toHaveAttribute('data-blurred')
  })

  // 変換中に値を差し替えると、iOS のキーボードは次の字を受け付けなくなる。
  // 指で使う端末(hover が無い)では閉じ、ほかでは入力を続けられるようにする
  for (const hasTouch of [false, true]) {
    test.describe(hasTouch ? '指の端末' : 'マウスの端末', () => {
      test.use({ hasTouch })

      test('変換中に候補を押すと、打ちかけの字を捨てて名前を入れる', async ({
        page,
      }) => {
        const { field, options } = nameField(page)
        await field.focus()
        await compose(page, 'ひな')
        const name = await options.first().innerText()
        await options.first().click()
        await expect(field).toHaveValue(name)
        await expect(options).toHaveCount(0)
        if (hasTouch) {
          await expect(field).not.toBeFocused()
        } else {
          await expect(field).toBeFocused()
        }
      })
    })
  }

  test('Escape は候補だけを閉じ、選ばない Enter は打った字を送る', async ({
    page,
  }) => {
    const { field, options } = nameField(page)
    await field.pressSequentially('ひな')
    await page.keyboard.press('Escape')
    await expect(options).toHaveCount(0)
    await expect(field).toHaveValue('ひな')
    await page.keyboard.press('Enter')
    await expect(lastAction(page)).toHaveText('送信「ひな」')
  })

  test('候補を渡さなければ、ただの入力欄になる', async ({ page }) => {
    const field = page.getByRole('textbox', {
      name: '名前で答える（候補なし）',
    })
    await field.pressSequentially('ひな')
    await expect(page.getByRole('option')).toHaveCount(0)
    await page.keyboard.press('Enter')
    await expect(lastAction(page)).toHaveText('送信「ひな」')
  })
})

test('目標は、星の色だけでなく字でも達成を伝える', async ({ page }) => {
  await expect(
    page.getByRole('listitem').filter({ hasText: '最後まで回答する' }).first(),
  ).toContainText(/^達成/)
  await expect(
    page.getByRole('listitem').filter({ hasText: '全問正解する' }).first(),
  ).toContainText(/^未達成/)
})

test('動きを減らす設定では、押しても縮まない', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  for (const name of ['クイズ開始', '設定', '届いた挑戦状']) {
    const button = page.getByRole('button', { name }).first()
    await button.hover()
    await page.mouse.down()
    expect(
      await button.evaluate((element) => getComputedStyle(element).transform),
    ).toBe('none')
    await page.mouse.up()
  }
})
