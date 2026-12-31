import { readFileSync } from 'node:fs'

import { expect, test, type Page } from '@playwright/test'

import {
  encodeChallenge,
  type Challenge,
  type ChallengeQuestion,
} from '../../src/core/challenge'
import {
  catalog,
  choices,
  countAnswers,
  goNext,
  hit,
  message,
  openApp,
  press,
  readSaved,
  settle,
  start,
} from './app'

const urls = JSON.parse(
  readFileSync('tests/fixtures/challenges.json', 'utf8'),
) as Record<string, string>

const idOf = (name: string) =>
  catalog.students.find((student) => student.name === name)!.id
const [ichiko, niina, yaeko] = ['イチコ', 'ニイナ', 'ヤエコ'].map(idOf)

const linkOf = async (q: ChallengeQuestion[], rest: Partial<Challenge> = {}) =>
  `/#c=${await encodeChallenge({ title: '似た声', ...rest, q })}`

/** 開いているアプリで、挑戦状のリンクを開く。 */
const follow = async (page: Page, link: string) => {
  await page.evaluate((hash) => (location.hash = hash), link.split('#')[1])
}

const dialog = (page: Page) => page.getByRole('dialog')

const openTab = async (page: Page) => {
  await openApp(page)
  await press(page, '挑戦状')
}

const pickStudent = async (page: Page, name: string) => {
  await dialog(page).last().getByRole('textbox').fill(name)
  await dialog(page)
    .last()
    .getByRole('button', { name, exact: true })
    .first()
    .click()
}

test('リンクから開いて遊び、前回の点が一覧に残る', async ({ page }) => {
  await openApp(page)
  await follow(
    page,
    await linkOf(
      [
        { t: 'c', a: ichiko, o: [niina], r: 2 },
        { t: 'i', a: yaeko },
      ],
      { author: 'すずき', desc: '全部わかる？' },
    ),
  )
  await expect(dialog(page)).toContainText('似た声')
  await expect(dialog(page)).toContainText('2問（4択 1・名前入力 1）')
  await expect(dialog(page)).toContainText('作者 すずき')
  // 読み直しても、同じ挑戦状がまた開かないように消してある
  expect(page.url()).not.toContain('#')
  await press(page, '挑戦する')
  await expect(message(page)).toHaveText('このタイトルコールは誰？')
  await settle(page)
  await hit(page)
  await goNext(page)
  await press(page, 'スキップ')
  await goNext(page, '結果を見る')
  await expect(page.getByText('似た声')).toBeVisible()
  await expect(page.getByText('50%')).toBeVisible()
  expect(await countAnswers(page)).toBe(2)

  await press(page, '一覧に戻る')
  await expect(page.getByRole('button', { name: /似た声/ })).toContainText(
    '1 / 2',
  )
  await page.goForward()
  await settle(page)
  await press(page, 'もう一度')
  await expect(message(page)).toHaveText('このタイトルコールは誰？')
  await press(page, '戻る')
  await press(page, '中断する')
  await expect(page.getByRole('button', { name: /似た声/ })).toContainText(
    '1 / 2',
  )
  await press(page, 'つづける')
  await expect(message(page)).toHaveText('このタイトルコールは誰？')
})

test('起動するときのリンクでも開く。2.x で作った URL も開ける', async ({
  page,
}) => {
  await openApp(page)
  for (const [i, url] of [
    urls['v1 multiple-choice'],
    urls['v2 d3f24a5'],
  ].entries()) {
    // # だけが違う URL への移動では読み直されないので、間に別のページをはさむ
    await page.goto('about:blank')
    await page.goto(`/#${url.split('#')[1]}`)
    await expect(dialog(page)).toContainText('問')
    await press(page, 'あとで')
    await expect(dialog(page)).toHaveCount(0)
    expect(await readSaved(page, 'received')).toHaveLength(i + 1)
  }
})

test('投稿の文ごと貼り付けて開ける。開けない理由は分けて伝える', async ({
  page,
}) => {
  await openTab(page)
  const link = await linkOf([{ t: 'i', a: ichiko }])
  const paste = async (text: string) => {
    await press(page, 'URLを貼り付ける')
    await page.getByLabel('挑戦状のURL').fill(text)
    await press(page, '開く')
  }
  await paste('こんにちは')
  await expect(page.getByText('挑戦状のURLが見つかりません')).toBeVisible()
  await page.getByLabel('挑戦状のURL').fill(`挑戦して！\nhttps://x.test${link}`)
  await press(page, '開く')
  await expect(dialog(page)).toContainText('名前入力 1問')
  await press(page, 'あとで')

  await paste(`https://x.test${link.slice(0, -12)}`)
  await expect(dialog(page)).toContainText('途中で切れていないか')
  await dialog(page).getByRole('button', { name: '閉じる' }).last().click()
  await paste('https://x.test/#c=2.abcdef')
  await expect(dialog(page)).toContainText('アプリを更新すると')
  await dialog(page).getByRole('button', { name: '閉じる' }).last().click()
  await paste(`https://x.test${await linkOf([{ t: 'i', a: 99999 }])}`)
  await expect(dialog(page)).toContainText('出題できる生徒がいません')
  expect(await readSaved(page, 'received')).toHaveLength(1)
})

test('出せない問題と、替えて出す問題を伝える', async ({ page }) => {
  await openApp(page)
  await follow(
    page,
    await linkOf([
      { t: 'c', a: ichiko, o: [99999, niina, yaeko] },
      { t: 'i', a: 99999 },
      { t: 'i', a: ichiko },
    ]),
  )
  await expect(dialog(page)).toContainText('1問は生徒のデータがないため')
  await expect(dialog(page)).toContainText('1問は一部の生徒や音声を差し替えて')
  await press(page, '一覧から削除')
  expect(await readSaved(page, 'received')).toHaveLength(0)
  await press(page, '元に戻す')
  expect(await readSaved(page, 'received')).toHaveLength(1)
})

/** 今の組み合わせの問題の、声の順の生徒の名前。 */
const voicesOf = async (page: Page): Promise<string[]> => {
  const round = await readSaved(page, 'round')
  return round.questions[round.at].voices.map(
    ({ student }: { student: number }) =>
      catalog.students.find(({ id }) => id === student)!.name,
  )
}

const card = (page: Page, name: string) =>
  page
    .getByRole('main')
    .getByRole('button', { name: new RegExp(`${name}( .*)?$`) })

test('組み合わせ: 選び直せて、全員合えば正解', async ({ page }) => {
  await openApp(page)
  await follow(page, await linkOf([{ t: 'm', e: [ichiko, niina, yaeko] }]))
  await press(page, '挑戦する')
  await expect(message(page)).toHaveText('1番目の声は誰？')
  await settle(page)
  const [first, second, third] = await voicesOf(page)
  await card(page, second).click()
  await expect(message(page)).toHaveText('2番目の声は誰？')
  // 設定を開いて戻っても、選んだ分は残る
  await press(page, '設定')
  await press(page, '戻る')
  await expect(message(page)).toHaveText('2番目の声は誰？')
  // 中断しても残り、まだ選んでいない声から続ける
  await press(page, '戻る')
  await press(page, '中断する')
  await press(page, 'つづける')
  await expect(message(page)).toHaveText('2番目の声は誰？')
  await settle(page)
  // 外すと、その声に戻る
  await card(page, second).click()
  await expect(message(page)).toHaveText('1番目の声は誰？')
  await card(page, first).click()
  await card(page, second).click()
  await expect(page.getByRole('button', { name: '回答' })).toHaveCount(0)
  await card(page, third).click()
  await press(page, '回答')
  await expect(message(page)).toHaveText('正解！')
  await settle(page)
  await card(page, second).click()
  await expect(message(page)).toContainText(`${second} CV.`)
  await goNext(page, '結果を見る')
  await expect(page.getByText('100%')).toBeVisible()
  expect(await countAnswers(page)).toBe(3)
})

test('組み合わせ: 途中で飛ばしても、選んだ生徒の正誤は記録に残る', async ({
  page,
}) => {
  await openApp(page)
  await follow(page, await linkOf([{ t: 'm', e: [ichiko, niina, yaeko] }]))
  await press(page, '挑戦する')
  await settle(page)
  const [first] = await voicesOf(page)
  await card(page, first).click()
  await press(page, 'スキップ')
  await expect(message(page)).toHaveText('不正解…')
  await goNext(page, '結果を見る')
  await expect(page.getByRole('button', { name: '2人を復習' })).toBeVisible()
  const { records } = await readSaved(page, 'records')
  const tallies = Object.values<Record<string, { correct: number }>>(
    records.sheets,
  ).flatMap((sheet) => Object.entries(sheet))
  expect(tallies.filter(([, { correct }]) => correct === 1)).toEqual([
    [String(idOf(first)), expect.anything()],
  ])
})

test('クイズを作って遊び、URL で渡せる。試し遊びは記録に残らない', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await openTab(page)
  await press(page, 'クイズを作る')
  await press(page, '共有する')
  await expect(page.getByText('問題を追加してください')).toBeVisible()
  await page.getByLabel('タイトル').fill('便利屋')

  await press(page, '＋4択')
  await press(page, '正解を選ぶ')
  await pickStudent(page, 'イチコ')
  await press(page, '決定')

  await press(page, '＋組み合わせ')
  await press(page, '生徒を選ぶ')
  await pickStudent(page, 'イチコ')
  await press(page, '決定（1人）')
  await press(page, '決定')
  await press(page, '遊んでみる')
  await expect(
    page.getByText('2問目の生徒を2人以上選んでください'),
  ).toBeVisible()
  await page.getByRole('button', { name: /^2 / }).click()
  await press(page, '生徒を選ぶ')
  await pickStudent(page, 'ニイナ')
  await press(page, '決定（2人）')
  await press(page, '決定')

  await press(page, '遊んでみる')
  await expect(message(page)).toHaveText('このタイトルコールは誰？')
  await settle(page)
  await hit(page)
  await press(page, '戻る')
  await press(page, '中断する')
  expect(await countAnswers(page)).toBe(0)

  // 開き直しても残っている
  await page.reload()
  await expect(page.getByLabel('タイトル')).toHaveValue('便利屋')
  await press(page, '共有する')
  await expect(page.getByAltText('共有する画像')).toBeVisible()
  await press(page, 'URLをコピー')
  const url = await page.evaluate(() => navigator.clipboard.readText())
  await press(page, '閉じる')
  await follow(page, url)
  await expect(dialog(page)).toContainText('便利屋')
  await expect(dialog(page)).toContainText('2問（4択 1・組み合わせ 1）')
})

test('1問ずつの編集: 誤答、順番、複製、削除と元に戻す', async ({ page }) => {
  await openTab(page)
  await press(page, 'クイズを作る')
  await press(page, '生徒をまとめて追加')
  await pickStudent(page, 'イチコ')
  await pickStudent(page, 'ニイナ')
  await press(page, '決定（2人）')
  const question = async (at: number) =>
    (await readSaved(page, 'made'))[0].q[at]
  await page.getByRole('button', { name: /^1 / }).click()
  await press(page, '誤答を選ぶ')
  await pickStudent(page, 'ヤエコ')
  await press(page, '決定（1人）')
  // おまかせの 1 枠が、選んだ生徒に替わる
  expect(await question(0)).toMatchObject({ a: ichiko, o: [yaeko], r: 2 })
  await press(page, 'おまかせを追加')
  await press(page, 'ヤエコを外す')
  expect(await question(0)).toMatchObject({ a: ichiko, o: [], r: 3 })
  await press(page, '下へ')
  expect(await question(1)).toMatchObject({ a: ichiko })
  await press(page, '複製')
  await press(page, '削除')
  await press(page, '元に戻す')
  expect(await question(2)).toMatchObject({ a: ichiko })

  // 次の問題を開いたら「元に戻す」は引っ込める。戻すと、開いた問題の番号がずれる
  await page.getByRole('button', { name: /^1 / }).click()
  await press(page, '削除')
  await press(page, '＋名前入力')
  await expect(page.getByRole('button', { name: '元に戻す' })).toHaveCount(0)
  // 何も選ばずに閉じた問題は残さない
  await press(page, '決定')
  expect((await readSaved(page, 'made'))[0].q).toHaveLength(2)
  await press(page, 'このクイズを削除')
  await expect(page.getByRole('button', { name: /無題/ })).toHaveCount(0)
  await press(page, '元に戻す')
  await expect(page.getByRole('button', { name: /無題/ })).toBeVisible()
})

test('まとめて追加: 検索した生徒を全員選べる。選ばずに声を聴ける', async ({
  page,
}) => {
  await openTab(page)
  await press(page, 'クイズを作る')
  await press(page, '生徒をまとめて追加')
  const window = dialog(page)
  const all = window.getByRole('button', { name: /^表示中の/ })
  const done = window.getByRole('button', { name: /^決定/ })
  await expect(all).toHaveCount(0)
  await pickStudent(page, 'イチコ')

  const swimsuits = catalog.students.filter(
    ({ name, clips }) => name.includes('水着') && clips.length > 0,
  )
  await window.getByRole('textbox').fill('水着')
  await expect(all).toHaveText(`表示中の${swimsuits.length}人を選ぶ`)
  const voice = page.waitForRequest('**/audio/**')
  await press(page, `${swimsuits[0].name}の声を聴く`)
  await voice
  await expect(done).toHaveText('決定（1人）')
  await all.click()
  await expect(done).toHaveText(`決定（${swimsuits.length + 1}人）`)
  await expect(all).toHaveText(`表示中の${swimsuits.length}人を外す`)
  await all.click()
  await expect(done).toHaveText('決定（1人）')
  await all.click()
  await done.click()
  expect((await readSaved(page, 'made'))[0].q).toMatchObject([
    { a: ichiko },
    ...swimsuits.map(() => ({ t: 'c', r: 3 })),
  ])
})

test('届いた挑戦状を編集すると写しができ、元の挑戦状は変わらない', async ({
  page,
}) => {
  await openApp(page)
  const q: ChallengeQuestion[] = [
    { t: 'c', a: ichiko, o: [niina], r: 2 },
    { t: 'm', e: [ichiko, yaeko] },
    { t: 'i', a: 99999, lu: true },
  ]
  const link = await linkOf(q, { author: '先生', shuffle: true })
  await follow(page, link)
  await press(page, '編集する')
  await expect(page.getByLabel('タイトル')).toHaveValue('似た声')
  await expect(page.getByLabel('作者')).toHaveValue('先生')
  await page.getByLabel('タイトル').fill('写し')
  const [made] = await readSaved(page, 'made')
  expect(made).toMatchObject({ title: '写し', shuffle: true, q })
  await press(page, '戻る')
  await expect(page.getByRole('button', { name: /写し/ })).toBeVisible()
  await page.getByRole('button', { name: /似た声/ }).click()
  await expect(dialog(page)).toContainText('作者 先生')
  expect(await readSaved(page, 'received')).toMatchObject([
    { title: '似た声', count: 3, code: link.split('c=')[1] },
  ])
})

test('2.x の書きかけを引き継ぐ。消したら戻ってこない', async ({ page }) => {
  await openApp(page, {
    saved: {
      'bluaka-title-call-quiz2.quiz-draft.v1': {
        title: '書きかけ',
        author: '',
        desc: '',
        shuffle: false,
        q: [{ t: 'c', a: null, o: [ichiko], r: 2, clip: null }],
      },
    },
  })
  await press(page, '挑戦状')
  await page.getByRole('button', { name: /書きかけ/ }).click()
  await expect(page.getByText('正解を選んでください')).toBeVisible()
  await press(page, 'このクイズを削除')
  await page.reload()
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(page.getByRole('button', { name: /書きかけ/ })).toHaveCount(0)
})

test('遊んだクイズを挑戦状にすると、同じ選択肢で出る', async ({ page }) => {
  await openApp(page, { settings: { count: 1 } })
  await start(page)
  const { questions } = await readSaved(page, 'round')
  await hit(page)
  await goNext(page, '結果を見る')
  await press(page, '結果を共有')
  await expect(page.getByAltText('共有する画像')).toBeVisible()
  await press(page, '閉じる')
  await press(page, '挑戦状にする')
  await press(page, '遊んでみる')
  await expect(message(page)).toHaveText('このタイトルコールは誰？')
  await expect(choices(page)).toHaveCount(4)
  const again = (await readSaved(page, 'round')).questions
  expect([...again[0].options].sort()).toEqual([...questions[0].options].sort())
  expect(again[0].voice).toEqual(questions[0].voice)

  // 試し遊びの後は、作っていた画面を通って一覧へ戻る。前の回の画面は出さない
  await settle(page)
  await hit(page)
  await goNext(page, '結果を見る')
  await press(page, '編集に戻る')
  await expect(page.getByLabel('タイトル')).toBeVisible()
  await press(page, '戻る')
  await expect(
    page.getByRole('heading', { name: '作ったクイズ' }),
  ).toBeVisible()
})

test('狭い幅でも、横にはみ出さない', async ({ page }) => {
  await page.setViewportSize({ width: 280, height: 600 })
  await openApp(page)
  const overflow = () =>
    page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  await follow(page, await linkOf([{ t: 'm', e: [ichiko, niina, yaeko] }]))
  await expect(dialog(page)).toContainText('似た声')
  expect(await overflow()).toBe(0)
  await press(page, '挑戦する')
  await expect(message(page)).toHaveText('1番目の声は誰？')
  expect(await overflow()).toBe(0)
  await press(page, '戻る')
  await press(page, '中断する')
  await press(page, 'クイズを作る')
  await expect(page.getByLabel('タイトル')).toBeVisible()
  expect(await overflow()).toBe(0)
})
