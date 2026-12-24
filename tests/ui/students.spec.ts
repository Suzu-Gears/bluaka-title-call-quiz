import { expect, test, type Page } from '@playwright/test'

const part = (page: Page, name: string) =>
  page.getByRole('region', { name, exact: true })

const open = async (page: Page, width: number, height: number, query = '') => {
  await page.setViewportSize({ width, height })
  await page.goto(`/parts.html?s=students${query}`)
  await part(page, '結果').getByRole('button').first().waitFor()
  await page.evaluate(() => document.fonts.ready)
}

/** 名前が most 行を超えるか、置き場所(札か、台紙の下)からはみ出すものを集める */
const measureNames = (page: Page, partName: string, most = 2) =>
  part(page, partName).evaluate((section, most) => {
    const places = [
      ...section.querySelectorAll(
        'button :is([class*=_tag_], [class*=_caption_])',
      ),
    ]
    const spans: { left: number; right: number }[] = []
    const bad = places.flatMap((place) => {
      const texts = document.createTreeWalker(place, NodeFilter.SHOW_TEXT)
      const lines: { left: number; right: number; top: number }[] = []
      while (texts.nextNode()) {
        const text = texts.currentNode
        const range = document.createRange()
        range.selectNodeContents(text)
        // 括弧の外側の空きは、負の余白で詰めた分だけ字が無い
        const blank = -parseFloat(
          getComputedStyle(text.parentElement!).marginInlineStart,
        )
        for (const { left, right, top } of range.getClientRects()) {
          lines.push({ left: left + blank, right: right - blank, top })
        }
      }
      const box = place.getBoundingClientRect()
      const rows = new Set(lines.map(({ top }) => Math.round(top))).size
      const left = Math.min(...lines.map((line) => line.left))
      const right = Math.max(...lines.map((line) => line.right))
      spans.push({ left, right })
      const over = Math.max(box.left - left, right - box.right)
      // 札は斜めなので、1 行の名前は要素の幅いっぱいだと辺に触れる
      const limit = rows === 1 && place.matches('[class*=_tag_]') ? -0.5 : 0.6
      return rows > most || over > limit
        ? [`${place.textContent} ${rows}行 ${over.toFixed(1)}px`]
        : []
    })
    return { count: places.length, bad, spans }
  }, most)

for (const [width, height] of [
  [320, 568],
  [320, 900],
  [360, 800],
  [375, 812],
  [393, 852],
  [402, 874],
  [430, 932],
]) {
  test(`全員の名前が2行までに収まる ${width}×${height}`, async ({ page }) => {
    await open(page, width, height, '&all')
    const { entries } = await (
      await page.request.get('/data/final.json')
    ).json()
    for (const name of ['4択の状態', '生徒名簿', '生徒選択', '結果']) {
      expect(await measureNames(page, name), name).toMatchObject({
        count: entries.length,
        bad: [],
      })
    }
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - innerWidth,
    )
    expect(overflow, '横のはみ出し').toBe(0)
  })
}

/** 4択のほかに画面が使う高さ。上の帯 + 目盛り + 声の板 + 下の操作欄 */
const OTHERS = 48 + 26 + (84 + 12) + 76
const OTHERS_LOW = 48 + 26 + (58 + 12) + 76

for (const { width, height, sat, sab, others } of [
  { width: 375, height: 812, sat: 50, sab: 34, others: OTHERS },
  { width: 430, height: 932, sat: 59, sab: 34, others: OTHERS },
  { width: 375, height: 667, sat: 20, sab: 0, others: OTHERS_LOW },
  { width: 375, height: 629, sat: 0, sab: 0, others: OTHERS_LOW },
]) {
  test(`4択がスクロール無しで入る ${width}×${height}`, async ({ page }) => {
    await open(page, width, height)
    await page.evaluate(
      ([top, bottom]) => {
        const { style } = document.documentElement
        style.setProperty('--sat', `${top}px`)
        style.setProperty('--sab', `${bottom}px`)
      },
      [sat, sab],
    )
    const grid = await part(page, '4択').getByRole('group').boundingBox()
    expect(grid!.height).toBeLessThanOrEqual(height - sat - sab - others)
  })
}

test('4択は、選ぶ・答え合わせ・聴き比べまで押せる', async ({ page }) => {
  await open(page, 375, 812)
  const quiz = part(page, '4択')
  const card = (name: string) => quiz.getByRole('button', { name })

  await card('シロコ').click()
  await expect(card('シロコ')).toHaveAttribute('aria-pressed', 'true')
  await expect(card('ヒナ')).toHaveAttribute('aria-pressed', 'false')
  await card('シロコ').press('Enter')

  await expect(card('ヒナ')).toHaveAccessibleName('ヒナ 正解')
  await expect(card('シロコ')).toHaveAccessibleName('シロコ 不正解')
  await card('カリン').click()
  await expect(quiz.getByRole('status')).toContainText('カリン')
})

test('○×は隣の画像に掛からず、隣のカードに隠れない', async ({ page }) => {
  await open(page, 375, 812)
  const quiz = part(page, '4択')
  // 左の列を不正解にして、右の列のカードとの重なりを見る
  await quiz.getByRole('button', { name: 'シロコ' }).dblclick()
  const mark = quiz.getByRole('img', { name: '不正解' })
  await expect(mark).toBeVisible()

  const { size, gap, onTop } = await mark.evaluate((element) => {
    const box = element.getBoundingClientRect()
    const next = element.closest('button')!.nextElementSibling!
    const hit = document.elementFromPoint(box.right - 1, box.top + 20)
    return {
      size: box.width,
      gap: next.querySelector('img')!.getBoundingClientRect().left - box.right,
      onTop: element.contains(hit),
    }
  })
  expect(size).toBe(40)
  expect(gap).toBeGreaterThan(0)
  expect(onTop).toBe(true)
})

test('名簿の切れ込みは画像に掛からない', async ({ page }) => {
  await open(page, 375, 812)
  const image = part(page, '生徒名簿').locator('img').first()
  await image.scrollIntoViewIfNeeded()
  const visible = await image.evaluate((element) => {
    const { right, bottom } = element.getBoundingClientRect()
    return document.elementFromPoint(right - 1, bottom - 1) === element
  })
  expect(visible).toBe(true)
})

test('生徒選択は、選んだ順の番号を付け、上限で残りを止める', async ({
  page,
}) => {
  await open(page, 375, 812)
  const card = (name: string) =>
    part(page, '生徒選択').getByRole('button', { name })

  for (const name of ['ミカ', 'ヒナ', 'アル', 'イオリ'])
    await card(name).click()
  await expect(card('イオリ')).toHaveAccessibleName('イオリ 4番目')
  await expect(card('ハナコ')).toBeDisabled()

  await card('ミカ').click()
  await expect(card('ミカ')).toHaveAttribute('aria-pressed', 'false')
  await expect(card('イオリ')).toHaveAccessibleName('イオリ 3番目')
  await expect(card('ハナコ')).toBeEnabled()
})

for (const width of [320, 375, 393, 402, 430]) {
  test(`間違えた問題は、並んだ 2 人の名前がつながらない ${width}`, async ({
    page,
  }) => {
    await open(page, width, 812, '&all')
    const missed = part(page, '間違えた問題')
    // 結果の画面では、画面と板の余白の分だけ、部品一覧より狭い
    await missed
      .getByRole('list')
      .evaluate((list) => (list.style.width = `${innerWidth - 52}px`))
    // 長い衣装名は、名前の後と衣装名の途中の 2 か所で折る
    const { bad, spans } = await measureNames(page, '間違えた問題', 3)
    expect(bad).toEqual([])
    const gaps = spans.flatMap(({ left }, index) =>
      index % 2 === 1 ? [left - spans[index - 1].right] : [],
    )
    expect(Math.min(...gaps)).toBeGreaterThan(2)

    // ○は、隣の自分の答えに掛からない
    const pair = missed.getByRole('listitem').first()
    const mark = (await pair.locator('[class*=_mark_]').first().boundingBox())!
    const mine = (await pair.locator('[class*=_board_]').last().boundingBox())!
    expect(mark.x + mark.width).toBeLessThan(mine.x)
  })
}

test('列の数', async ({ page }) => {
  const columns = (name: string) =>
    part(page, name)
      .getByRole('button')
      .evaluateAll((buttons) => {
        const top = buttons[0].getBoundingClientRect().top
        return buttons.filter((b) => b.getBoundingClientRect().top === top)
          .length
      })
  await open(page, 375, 812)
  expect(await columns('生徒名簿')).toBe(3)
  expect(await columns('生徒選択')).toBe(3)
  expect(await columns('結果')).toBe(4)
  expect(await columns('間違えた問題')).toBe(4)
  await open(page, 320, 568)
  expect(await columns('生徒名簿')).toBe(3)
  expect(await columns('間違えた問題')).toBe(2)
})

test('200% に拡大しても、4択と名簿が切れない', async ({ page }) => {
  await open(page, 188, 406, '&all')
  const quiz = await part(page, '4択').getByRole('group').boundingBox()
  const first = await part(page, '4択')
    .getByRole('button')
    .first()
    .boundingBox()
  expect(first!.x).toBeGreaterThanOrEqual(quiz!.x)
  expect((await measureNames(page, '生徒名簿')).bad).toEqual([])
})
