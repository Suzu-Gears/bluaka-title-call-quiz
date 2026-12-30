import { expect, test } from '@playwright/test'

import { crowdOf } from '../fixtures/students'
import {
  catalog,
  choices,
  closeWindow,
  countAnswers,
  message,
  openApp,
  openItem,
  press,
  readSaved,
  settle,
  start,
  warning,
} from './app'

const OLD = 'bluaka-title-call-quiz2.'

test('クイズのタブ: 出せる数が減っても、希望の問題数は書き換えない', async ({
  page,
}) => {
  await openApp(page, { settings: { count: 3 } })
  await press(page, 'クイズ')
  const count = page.getByRole('spinbutton', { name: '問題数' })
  await expect(count).toHaveValue('3')
  await page.getByLabel('コラボ').click()
  await page.getByLabel('通常').click()
  // コラボだけの 4 択は、1 問しか出せない
  await expect(count).not.toHaveValue('3')
  await page.getByLabel('コラボ').click()
  await expect(page.getByText('出題する生徒を選んでください')).toBeVisible()
  await expect(page.getByRole('button', { name: 'クイズ開始' })).toBeDisabled()
  await page.getByLabel('通常').click()
  await expect(count).toHaveValue('3')
})

test('2.x の記録と設定を引き継ぐ。開き直しても増えない', async ({ page }) => {
  await openApp(page, {
    saved: {
      [`${OLD}proficiency.v1`]: {
        イチコ: { correct: 2, attempts: 3, streak: 1 },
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
        cardList: {
          sortMode: 'name-order',
          sortDirection: 'asc',
          showNormal: false,
          showCostume: true,
          showCollaboration: false,
        },
      },
    },
  })
  expect(await countAnswers(page)).toBe(3)
  await page.reload()
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  expect(await countAnswers(page)).toBe(3)

  await press(page, 'クイズ')
  await expect(page.getByRole('radio', { name: 'Lunatic' })).toBeChecked()
  // 2.x の「復習」は、学習の苦手だけにあたる
  await expect(page.getByRole('radio', { name: '学習' })).toBeChecked()
  await expect(page.getByLabel('未正解')).not.toBeChecked()
  await expect(page.getByLabel('苦手 1人')).toBeChecked()
  await expect(page.getByRole('spinbutton', { name: '問題数' })).toHaveValue(
    '1',
  )
  await press(page, '生徒リスト')
  await expect(page.getByRole('button', { name: '昇順' })).toBeVisible()
  await expect(
    page.getByRole('button', { name: '並べ替え 名前順' }),
  ).toBeVisible()
  await press(page, 'フィルター（使用中）')
  await expect(page.getByRole('checkbox', { checked: true })).toHaveCount(1)
  await expect(page.getByLabel('別衣装')).toBeChecked()
  // 旧版のデータは消さない
  const old = await page.evaluate(
    (key) => localStorage.getItem(key),
    `${OLD}proficiency.v1`,
  )
  expect(old).toContain('イチコ')
})

test('旧版で同期やファイルの読み込みをした記録は、混ざった記録として引き継ぐ', async ({
  page,
}) => {
  await openApp(page, {
    saved: {
      [`${OLD}proficiency.v1`]: { イチコ: { correct: 1, attempts: 1 } },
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
    settings: { count: 1, drawMode: 'study' },
    saved: {
      [`${OLD}proficiency.v1`]: { イチコ: { correct: 1, attempts: 1 } },
      'bluaka-title-call-quiz/records': {
        device: 'a',
        records: { v: 3, epoch: 0, sheets: {} },
      },
    },
  })
  const progress = page.getByRole('progressbar', { name: '正解した生徒' })
  await press(page, 'クイズ')
  await expect(progress).toHaveAttribute('aria-valuenow', '1')
  await start(page)
  await press(page, 'スキップ')
  await press(page, '戻る')
  await press(page, '中断する')
  await expect(progress).toHaveAttribute('aria-valuenow', '1')
})

test('生徒リスト: 今の声優の声から聴かせ、初代の声に切り替えられる', async ({
  page,
}) => {
  await openApp(page)
  await press(page, '検索')
  await page.getByRole('textbox').fill('いつこ')
  const heard = page.waitForRequest(/cherino_title\.g2/)
  await press(page, 'イツコ CV.声優10017')
  await heard
  const first = page.waitForRequest(/cherino_title\.g1/)
  await press(page, '現行 イツコの声を切り替える')
  await first
  // 検索で一度消えても、カードを押しても、選んだ声のまま
  await page.getByRole('textbox').fill('イチコ')
  await page.getByRole('textbox').fill('いつこ')
  await press(page, 'イツコ CV.前の声優')
  await press(page, '初代 イツコの声を切り替える')
  await expect(
    page.getByRole('button', { name: 'イツコ CV.声優10017' }),
  ).toBeVisible()
})

test('生徒リスト: 形態が2つある生徒は、絵ごとに声を聴ける', async ({
  page,
}) => {
  await openApp(page)
  await press(page, '検索')
  await page.getByRole('textbox').fill('ムツエ（水着）')
  const cards = page.getByRole('button').filter({ hasText: 'ムツエ（水着）' })
  await expect(cards).toHaveCount(2)
  const files: string[] = []
  page.on('request', (request) => {
    if (request.url().includes('/audio/')) files.push(request.url())
  })
  await cards.nth(0).click()
  await expect.poll(() => files.length).toBe(1)
  await cards.nth(1).click()
  await expect.poll(() => files.length).toBe(2)
  expect(files[0]).toContain('/60003/')
  expect(files[1]).toContain('/60004/')
})

test('生徒リスト: 並べ替えると、下の方を見ていても先頭から出す', async ({
  page,
}) => {
  const { students } = catalog
  const first = page.getByRole('button', { name: / CV\./ }).first()
  const cardOf = ({ name, cv }: (typeof students)[number]) => `${name} CV.${cv}`
  await openApp(page)
  await expect(first).toHaveAccessibleName(cardOf(students.at(-1)!))
  await page.evaluate(() => window.scrollTo(0, 500))
  await press(page, '降順')
  await expect(first).toHaveAccessibleName(cardOf(students[0]))
  await expect(first).toBeInViewport({ ratio: 1 })
  await press(page, '並べ替え 実装順')
  await expect(first).toHaveAccessibleName(/^ア/)
  // 昇順・降順は、並べ替えを切り替えても変わらない
  await press(page, '昇順')
  await press(page, '並べ替え 名前順')
  await press(page, '並べ替え 実装順')
  await expect(page.getByRole('button', { name: '降順' })).toBeVisible()
})

test('生徒リスト: 絞り込みは確認で効き、何も選ばなければ全員に戻る', async ({
  page,
}) => {
  const cards = page.getByRole('button', { name: / CV\./ })
  const all = catalog.students.flatMap(({ images }) => images).length
  const collab = catalog.students
    .filter(({ kind }) => kind === 'collab')
    .flatMap(({ images }) => images).length
  await openApp(page)
  await expect(cards).toHaveCount(all)
  await press(page, 'フィルター')
  await page.getByLabel('コラボ').check()
  await press(page, 'キャンセル')
  await expect(cards).toHaveCount(all)
  await press(page, 'フィルター')
  await expect(page.getByLabel('コラボ')).not.toBeChecked()
  await page.getByLabel('コラボ').check()
  await press(page, '確認')
  await expect(cards).toHaveCount(collab)
  await page.reload()
  await expect(cards).toHaveCount(collab)
  await press(page, 'フィルター（使用中）')
  await page.getByLabel('コラボ').uncheck()
  await press(page, '確認')
  await expect(cards).toHaveCount(all)
})

test('生徒リスト: 帯のボタンへ Tab で移っても、見ている場所は動かない', async ({
  page,
}) => {
  await openApp(page)
  await page.evaluate(() => window.scrollTo(0, 500))
  await page
    .getByRole('button', { name: '検索' })
    .evaluate((button) => button.focus({ preventScroll: true }))
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: /並べ替え/ })).toBeFocused()
  expect(await page.evaluate(() => scrollY)).toBe(500)
})

test('生徒リスト: 横向きや拡大表示でも、帯のボタンとカードが隠れない', async ({
  page,
}) => {
  await openApp(page)
  for (const [width, height] of [
    [667, 375],
    // 幅 375px の 200%
    [188, 406],
  ]) {
    await page.setViewportSize({ width, height })
    const last = page.getByRole('button', { name: '降順' })
    for (const name of ['検索', 'フィルター', '並べ替え 実装順', '降順']) {
      const button = page.getByRole('button', { name, exact: true })
      await expect(button, `${name} 幅 ${width}px`).toBeInViewport({ ratio: 1 })
    }
    const tools = (await last.boundingBox())!
    const card = (await page
      .getByRole('button', { name: / CV\./ })
      .first()
      .boundingBox())!
    expect(card.y).toBeGreaterThan(tools.y + tools.height)
    const hit = await page.evaluate(
      ([x, y]) => document.elementFromPoint(x, y)?.closest('button')?.ariaLabel,
      [card.x + card.width / 2, card.y + 4],
    )
    expect(hit, `幅 ${width}px`).toContain(' CV.')
  }
})

test('生徒リスト: 検索欄を閉じると、検索も終わる', async ({ page }) => {
  const cards = page.getByRole('button', { name: / CV\./ })
  await openApp(page)
  const all = await cards.count()
  await press(page, '検索')
  await page.getByRole('textbox').fill('いつこ')
  await expect(cards).not.toHaveCount(all)
  await press(page, '検索')
  await expect(page.getByRole('textbox')).toHaveCount(0)
  await expect(cards).toHaveCount(all)
})

test('生徒リスト: ほかの画面から戻っても、検索と、選んだ声が残る', async ({
  page,
}) => {
  await openApp(page)
  await press(page, '検索')
  await page.getByRole('textbox').fill('いつこ')
  await press(page, '現行 イツコの声を切り替える')
  const cards = page.getByRole('button', { name: / CV\./ })
  const names = await cards.allInnerTexts()
  for (const [away, home] of [
    ['クイズ', '生徒リスト'],
    ['設定', '戻る'],
  ]) {
    await press(page, away)
    await press(page, home)
    await expect(page.getByRole('textbox')).toHaveValue('いつこ')
    expect(await cards.allInnerTexts()).toEqual(names)
    await expect(
      page.getByRole('button', { name: 'イツコ CV.前の声優' }),
    ).toBeVisible()
  }
})

test('生徒リスト: 押した瞬間に枠が付き、鳴り終わるか、外を押すと消える', async ({
  page,
}) => {
  const [{ name, cv }] = catalog.students
  await openApp(page)
  let deliver = () => {}
  const delivered = new Promise<void>((resolve) => (deliver = resolve))
  await page.route('**/audio/**', async (route) => {
    await delivered
    await route.fallback()
  })
  const card = page.getByRole('button', { name: `${name} CV.${cv}` })
  await card.click()
  await expect(card).toHaveAttribute('aria-current', 'true')
  await page.mouse.click(4, 400)
  await expect(card).not.toHaveAttribute('aria-current')
  await card.click()
  await expect(card).toHaveAttribute('aria-current', 'true')
  deliver()
  await expect(card).not.toHaveAttribute('aria-current')
})

test('生徒リスト: 声が鳴らないときと、まだ無いときは知らせる', async ({
  page,
}) => {
  const [failing, silent] = catalog.students
  await openApp(page)
  await page.route('**/audio/**', (route) => route.abort())
  await page.route('**/data/catalog.json', (route) =>
    route.fulfill({
      json: {
        ...catalog,
        students: catalog.students.map((student) =>
          student === silent ? { ...student, clips: [] } : student,
        ),
      },
    }),
  )
  await page.evaluate(() => localStorage.clear())
  await page.reload()
  await press(page, `${failing.name} CV.${failing.cv}`)
  await expect(page.getByText('音声を再生できません')).toBeVisible()
  await press(page, `${silent.name} CV.${silent.cv} 音声なし`)
  await expect(page.getByText(`${silent.name}の音声は準備中です`)).toBeVisible()
})

test('生徒データを読み直せたら、フォーカスが見出しに移る', async ({ page }) => {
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

test.describe('オフライン用データ', () => {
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
    const unknown = page.getByText('確認できません')
    await expect(unknown).toBeVisible()
    online = true
    await press(page, '戻る')
    await press(page, '設定')
    await expect(page.getByText('0 KB / 2.0 MB')).toBeVisible()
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
    await openItem(page, 'オフライン用データ')
    await press(page, 'すべてダウンロード')
    await expect(page.getByText('ダウンロードしました')).toBeVisible()
    await closeWindow(page, 'オフライン用データ')
    await expect(page.getByText('ダウンロード済み')).toBeVisible()
    await openItem(page, '困ったとき')
    await press(page, 'キャッシュクリア')
    await press(page, 'OK')
    await closeWindow(page, '困ったとき')
    await expect(page.getByText('0 KB / 2.0 MB')).toBeVisible()
    await openItem(page, 'オフライン用データ')
    await expect(page.getByText('ダウンロードしました')).toHaveCount(0)
    await expect(
      page.getByRole('button', { name: 'すべてダウンロード' }),
    ).toBeEnabled()
  })
})

test('設定: 初期化すると、記録も旧版の記録も消える', async ({ page }) => {
  await openApp(page, {
    settings: { count: 1 },
    saved: {
      [`${OLD}proficiency.v1`]: { イチコ: { correct: 1, attempts: 1 } },
    },
  })
  expect(await countAnswers(page)).toBe(1)
  await press(page, '設定')
  await openItem(page, '困ったとき')
  await press(page, 'データ初期化')
  await press(page, 'OK')
  await expect(page.getByRole('button', { name: '検索' })).toBeVisible()
  expect(await countAnswers(page)).toBe(0)
  expect(await readSaved(page, 'settings')).toBeNull()
})

test('設定: 「同期をやめる」を二度押ししても、確認のボタンに当たらない', async ({
  page,
}) => {
  await page.route('**/api/sync/**', (route) => route.abort())
  await page.setViewportSize({ width: 1024, height: 760 })
  const passphrase = '0000111122223333'
  await openApp(page, {
    saved: { 'bluaka-title-call-quiz/sync': { passphrase } },
  })
  await press(page, '設定')
  await openItem(page, '同期')
  await expect(page.getByText('通信できませんでした')).toBeVisible()
  const quit = page.getByRole('button', { name: '同期をやめる' })
  await quit.click({ trial: true })
  const { x, y, width, height } = (await quit.boundingBox())!
  await page.mouse.click(x + width / 2, y + height - 6)
  // 指で続けて押す間隔。ウィンドウが開く動きは、もう終わっている
  await page.waitForTimeout(150)
  await page.mouse.click(x + width / 2, y + height - 6)
  await settle(page)
  await expect(page.getByRole('dialog', { name: '同期をやめる' })).toBeVisible()
  expect(await readSaved(page, 'sync')).toMatchObject({ passphrase })
})

test('設定: 通信できないときは、アプリを開けなくならないよう、何も消さない', async ({
  page,
  context,
}) => {
  await openApp(page, { settings: { count: 1 } })
  await press(page, '設定')
  await openItem(page, 'バージョン')
  await expect(page.getByText('オンライン')).toBeVisible()
  await context.setOffline(true)
  await expect(page.getByText('オフライン', { exact: true })).toBeVisible()
  await closeWindow(page, 'バージョン')
  await openItem(page, '困ったとき')
  await press(page, 'データ初期化')
  await press(page, 'OK')
  await expect(page.getByText('通信できないため削除できません')).toBeVisible()
  expect(await readSaved(page, 'settings')).toMatchObject({ count: 1 })
})

test('設定: 初期化は、通信を待っている間にもやめられる', async ({ page }) => {
  await openApp(page, { settings: { count: 1 } })
  // 保存してある音声の代わり
  const cacheName = 'bluaka-title-call-quiz-assets-v1'
  await page.evaluate(
    async (name) => (await caches.open(name)).put('/声', new Response('')),
    cacheName,
  )
  let deliver = () => {}
  const delivered = new Promise<void>((resolve) => (deliver = resolve))
  await page.route('**/version.json*', async (route) => {
    await delivered
    await route.fallback()
  })
  await press(page, '設定')
  await openItem(page, '困ったとき')
  await press(page, 'データ初期化')
  await press(page, 'OK')
  await press(page, 'キャンセル')
  const clear = page.getByRole('button', {
    name: 'キャッシュクリア',
    exact: true,
  })
  await expect(clear).toBeDisabled()
  deliver()
  await expect(clear).toBeEnabled()
  expect(await readSaved(page, 'settings')).toMatchObject({ count: 1 })
  expect(await page.evaluate((n) => caches.has(n), cacheName)).toBe(true)
})

test('設定: キャッシュを消し始めた後にやめても、消えたことを伝える', async ({
  page,
}) => {
  await openApp(page)
  let started = () => {}
  const deleting = new Promise<void>((resolve) => (started = resolve))
  let deliver = () => {}
  const delivered = new Promise<void>((resolve) => (deliver = resolve))
  await page.exposeFunction('waitToDelete', () => {
    started()
    return delivered
  })
  await page.evaluate(() => {
    CacheStorage.prototype.delete = async () => {
      await (
        window as unknown as { waitToDelete(): Promise<void> }
      ).waitToDelete()
      return true
    }
  })
  await press(page, '設定')
  await openItem(page, '困ったとき')
  await press(page, 'キャッシュクリア')
  await press(page, 'OK')
  await deleting
  await press(page, 'キャンセル')
  deliver()
  await expect(page.getByText('キャッシュを削除しました')).toBeVisible()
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
  await press(page, 'クイズ')
  await expect(warning(page)).toContainText('記録を保存できません')
  await start(page)
  await choices(page).first().click()
  await expect(message(page)).toContainText('正解')
})

test('生徒データを読めないときは、読み直せる', async ({ page }) => {
  let fail = true
  await page.route('**/data/catalog.json', (route) =>
    fail ? route.fulfill({ body: '<!doctype html>' }) : route.continue(),
  )
  await page.goto('/')
  await expect(warning(page)).toBeVisible()
  fail = false
  await press(page, 'もう一度読み込む')
  await expect(page.getByRole('button', { name: '検索' })).toBeVisible()
})

test.describe('画面の収まり', () => {
  for (const [width, height, sat, sab] of [
    [375, 812, 50, 34],
    [375, 667, 20, 0],
    [375, 629, 0, 0],
    [375, 553, 0, 0],
  ]) {
    for (const settings of [
      { count: 10 },
      { count: 30 },
      { count: 30, showRate: true },
    ]) {
      test(`4択は縦のスクロール無しで入る ${width}×${height} ${JSON.stringify(settings)}`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height })
        await openApp(page, { settings, students: crowdOf(120) })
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
    const checkWindow = async (name: string) => {
      for (const width of [320, 1024]) {
        await page.setViewportSize({ width, height: 812 })
        const window = page.getByRole('dialog').last()
        const box = await window.boundingBox()
        expect(box, `${name} 幅 ${width}px`).toMatchObject({ x: 0, width })
        const overflow = await window
          .getByRole('group')
          .first()
          .evaluate((body) => body.scrollWidth - body.clientWidth)
        expect(overflow, `${name} 幅 ${width}px`).toBeLessThanOrEqual(0)
      }
    }
    await check('生徒リスト')
    await press(page, '設定')
    await check('設定')
    for (const title of ['同期', 'バージョン', '困ったとき', '記録']) {
      await openItem(page, title)
      await checkWindow(title)
      if (title !== '記録') {
        await closeWindow(page, title)
      }
    }
    await press(page, '0に戻す')
    await checkWindow('0に戻す')
    await press(page, 'キャンセル')
    await closeWindow(page, '記録')
    await press(page, '戻る')
    await press(page, 'クイズ')
    await check('クイズのタブ')
    await start(page)
    await check('出題')
    await press(page, 'スキップ')
    await settle(page)
    await press(page, '結果を見る')
    await check('結果')
    await press(page, '結果を共有')
    await checkWindow('結果を共有')
  })
})
