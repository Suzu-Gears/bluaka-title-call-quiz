import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

import { broken, webOf } from './fixtures/web'
import { Unreadable } from './web'
import { findTitleCall } from './wiki'

/** 実物のページから、読む所だけを抜き出したもの。 */
const sample = (name: string) =>
  readFileSync(new URL(`./fixtures/${name}.html`, import.meta.url), 'utf8')
const withVoice = sample('wiki-with-voice')
const withoutVoice = sample('wiki-without-voice')
const redirected = sample('wiki-redirected')

const WIKI = 'https://bluearchive.wiki/wiki/'
const FILES = 'https://static.wikitide.net/bluearchivewiki/'
const PAGE = `${WIKI}Shimiko_(Magical)`
const AUDIO = `${FILES}7/7c/Shimiko_(Magical)_Title.ogg`

const shimiko = {
  id: 10155,
  english: 'Shimiko (Magical)',
}
const hoshino = {
  id: 10098,
  english: 'Hoshino (Armed)',
}
const TODAY = '2026-12-23'

const page = (html: string) => () => new Response(html)
const ogg = () => new Response('OggS…')

/** 失敗の種類と文の両方を見る。どの名前でも見つからないときも同じ種類なので。 */
const expectUnreadable = async (search: Promise<unknown>, message: string) => {
  const error: unknown = await search.catch((reason: unknown) => reason)
  expect(error).toBeInstanceOf(Unreadable)
  expect(String(error)).toContain(message)
}

describe('音声があるとき', () => {
  it('ogg と、見つけたページを返す', async () => {
    const web = webOf({ [PAGE]: page(withVoice), [AUDIO]: ogg })
    const found = await findTitleCall(web, shimiko, TODAY)
    expect(new TextDecoder().decode(found?.bytes)).toBe('OggS…')
    expect(found?.page).toBe(PAGE)
  })

  it('英語名のページが無ければ、wiki での呼び名で探す', async () => {
    const web = webOf({
      [`${WIKI}Hoshino_(Battle)`]: page(redirected),
      [`${FILES}9/91/Hoshino_(Battle)_Title.ogg`]: ogg,
    })
    const found = await findTitleCall(web, hoshino, TODAY)
    expect(found?.page).toBe(`${WIKI}Hoshino_(Battle)`)
  })

  it('別名のページから転送されたら、転送先の名前で音声を探す', async () => {
    const web = webOf({
      [`${WIKI}Hoshino_(Armed)`]: page(redirected),
      [`${FILES}9/91/Hoshino_(Battle)_Title.ogg`]: ogg,
    })
    expect(await findTitleCall(web, hoshino, TODAY)).not.toBeNull()
  })

  it('上書き表に書いた名前があれば、それで探す', async () => {
    const web = webOf({ [PAGE]: page(withVoice), [AUDIO]: ogg })
    const student = { ...shimiko, english: '', wiki: 'Shimiko (Magical)' }
    expect(await findTitleCall(web, student, TODAY)).not.toBeNull()
  })
})

describe('まだ無いとき', () => {
  it('ページはあるが音声が無ければ null', async () => {
    const web = webOf({ [`${WIKI}Ikumi`]: page(withoutVoice) })
    const ikumi = { id: 10156, english: 'Ikumi' }
    expect(await findTitleCall(web, ikumi, TODAY)).toBeNull()
  })

  it('実装日の前は、音声が置いてあっても null。当日からは返す', async () => {
    const web = webOf({ [PAGE]: page(withVoice), [AUDIO]: ogg })
    expect(await findTitleCall(web, shimiko, '2026-12-08')).toBeNull()
    expect(await findTitleCall(web, shimiko, '2026-12-09')).not.toBeNull()
  })
})

describe('読めなかったとき', () => {
  it.each(['CharacterId', 'Release Date JP'])(
    'ページから %s が消えたら、形が変わったと知らせる',
    async (label) => {
      const web = webOf({
        [PAGE]: page(withVoice.replace(label, 'Other')),
        [AUDIO]: ogg,
      })
      await expectUnreadable(findTitleCall(web, shimiko, TODAY), '形が違います')
    },
  )

  it('別の生徒のページしか無ければ、だれのページだったかも知らせる', async () => {
    const web = webOf({ [PAGE]: page(withVoice), [AUDIO]: ogg })
    const other = { ...shimiko, id: 10999 }
    await expectUnreadable(
      findTitleCall(web, other, TODAY),
      '「Shimiko (Magical)」は別の生徒 10155 のページです',
    )
  })

  it('どの名前のページも無い・英語名が無いときも、同じように知らせる', async () => {
    const web = webOf({ [WIKI]: page('<title>Main Page</title>') })
    for (const english of ['Shimiko (Magical)', '']) {
      await expectUnreadable(
        findTitleCall(web, { ...shimiko, english }, TODAY),
        'overrides.json',
      )
    }
  })

  it('5xx は、音声待ちにしない', async () => {
    const noPage = webOf({ [PAGE]: broken, [AUDIO]: ogg })
    const noAudio = webOf({ [PAGE]: page(withVoice), [AUDIO]: broken })
    for (const web of [noPage, noAudio]) {
      await expectUnreadable(findTitleCall(web, shimiko, TODAY), '503')
    }
  })

  it('音声の代わりに別のものが返ったら使わない', async () => {
    const web = webOf({
      [PAGE]: page(withVoice),
      [AUDIO]: page('<!DOCTYPE html>'),
    })
    await expectUnreadable(findTitleCall(web, shimiko, TODAY), 'ogg')
  })
})
