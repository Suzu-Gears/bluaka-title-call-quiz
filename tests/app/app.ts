import { expect, type Page } from '@playwright/test'

import type { Student } from '../../src/core/catalog'
import type { Settings } from '../../src/state/settings'
import { catalog } from '../fixtures/students'

export { catalog }

const PREFIX = 'bluaka-title-call-quiz/'

/** 0.2 秒の短い音。本物の音声が無い環境でも試験でき、終わるのも早い。 */
const beep = (() => {
  const rate = 8000
  const samples = rate / 5
  const wav = Buffer.alloc(44 + samples * 2)
  wav.write('RIFF', 0)
  wav.writeUInt32LE(36 + samples * 2, 4)
  wav.write('WAVEfmt ', 8)
  wav.writeUInt32LE(16, 16)
  wav.writeUInt16LE(1, 20)
  wav.writeUInt16LE(1, 22)
  wav.writeUInt32LE(rate, 24)
  wav.writeUInt32LE(rate * 2, 28)
  wav.writeUInt16LE(2, 32)
  wav.writeUInt16LE(16, 34)
  wav.write('data', 36)
  wav.writeUInt32LE(samples * 2, 40)
  for (let i = 0; i < samples; i++) {
    wav.writeInt16LE(Math.sin(i / 3) * 12_000, 44 + i * 2)
  }
  return wav
})()

export interface Options {
  settings?: Partial<Settings>
  /** 開く前に入れておく localStorage。キーは前置きも含めて書く。 */
  saved?: Record<string, unknown>
  students?: Student[]
}

/** 生徒データ・音声・画像を差し替えて開く。最初の 1 回だけ、保存の中身も用意する。 */
export const openApp = async (
  page: Page,
  { settings, saved = {}, students = catalog.students }: Options = {},
) => {
  await page.route('**/data/catalog.json', (route) =>
    route.fulfill({ json: { ...catalog, students } }),
  )
  await page.route('**/image/**', (route) =>
    route.fulfill({ path: 'public/default-student-image.webp' }),
  )
  await page.route('**/audio/**', (route) =>
    route.fulfill({ body: beep, contentType: 'audio/mpeg' }),
  )
  await page.addInitScript(
    (entries) => {
      if (!sessionStorage.getItem('ready')) {
        sessionStorage.setItem('ready', '1')
        for (const [key, value] of entries) {
          localStorage.setItem(
            key,
            typeof value === 'string' ? value : JSON.stringify(value),
          )
        }
      }
    },
    Object.entries({
      ...(settings && { [`${PREFIX}settings`]: settings }),
      ...saved,
    }),
  )
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
}

export const readSaved = (page: Page, key: string) =>
  page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key) ?? 'null'),
    PREFIX + key,
  )

/** 記録に残った回答の数。 */
export const countAnswers = async (page: Page): Promise<number> => {
  const saved = await readSaved(page, 'records')
  return Object.values<Record<string, { correct: number; wrong: number }>>(
    saved?.records.sheets ?? {},
  )
    .flatMap((sheet) => Object.values(sheet))
    .reduce((sum, { correct, wrong }) => sum + correct + wrong, 0)
}

export const press = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: true }).click()

/** 設定の画面で、項目を開く。 */
export const openItem = (page: Page, title: string) =>
  page.getByRole('button', { name: new RegExp(`^${title}`) }).click()

/** 題で指す。閉じる途中のウィンドウが、まだ重なっていることがある。 */
export const closeWindow = (page: Page, title: string) =>
  page
    .getByRole('dialog', { name: title, exact: true })
    .getByRole('button', { name: '閉じる' })
    .click()

/** 二度押しとみなされて無視される時間が過ぎるのを待つ。 */
export const settle = (page: Page) => page.waitForTimeout(360)

export const start = async (page: Page) => {
  await press(page, 'クイズ')
  await press(page, 'クイズ開始')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('クイズ')
  await settle(page)
}

export const choices = (page: Page) =>
  page.getByRole('group', { name: '選択肢' }).getByRole('button')

/** 声の板に出る文。知らせ(Toast)の置き場所は main の外にある。 */
export const message = (page: Page) =>
  page.getByRole('main').getByRole('status')

export const warning = (page: Page) => page.getByRole('main').getByRole('alert')

/** 今の問題の、正解の生徒の名前。 */
export const answerOf = async (page: Page): Promise<string> => {
  const round = await readSaved(page, 'round')
  const { student } = round.questions[round.at].voice
  return catalog.students.find(({ id }) => id === student)!.name
}

/** 長い名前は折る所で分かれ、読み上げでは間に空白が入る。 */
const spaced = (name: string) => [...name].join('\\s*')

/** ○×の付いたカードの読み上げ。 */
export const judged = (mark: '正解' | '不正解', name: string) =>
  new RegExp(`^${mark} ${spaced(name)}$`)

/** 次の問題や結果へ進む。 */
export const goNext = async (page: Page, name = '次の問題へ') => {
  await settle(page)
  await press(page, name)
  await settle(page)
}

/** 正解する。同じ字で始まる名前が並んでも、ちょうど同じ名前を押す。 */
export const hit = async (page: Page) => {
  const name = new RegExp(`^${spaced(await answerOf(page))}$`)
  await page
    .getByRole('group', { name: '選択肢' })
    .getByRole('button', { name })
    .click()
}

/** 音声を取れなくする。返した関数を呼ぶと、取れるようになる。 */
export const breakVoices = async (page: Page) => {
  let broken = true
  await page.route('**/audio/**', (route) =>
    broken ? route.abort() : route.fallback(),
  )
  return () => {
    broken = false
  }
}
