import { describe, expect, it } from 'vitest'

import {
  formatLedger,
  parseData,
  parseLedger,
  parseOverrides,
  type Overrides,
} from './ledger'

const clip = {
  file: 'audio/10000/ichiko_title.g1.mp3',
  from: 'schaledb',
  schaledbMd5: '8342ffa6fc6b3484204a2f1d71348c25',
}
const ichiko = { id: 10000, name: 'イチコ', cv: '声優A', clips: [clip] }
const mutsue = {
  id: 10143,
  name: 'ムツエ（水着）',
  cv: '声優C',
  forms: [10143, 10144],
  formerNames: ['ムツエ'],
  since: '2026-12-23',
  clips: [],
}

const ledgerJson = (...students: object[]) =>
  JSON.stringify({ schema: 1, students })
const overridesJson = (part: object = {}) =>
  JSON.stringify({
    withhold: [],
    readings: {},
    students: {},
    clips: {},
    ...part,
  })

describe('students.json の検査', () => {
  it('正しい目録は、書き出しても 1 人 1 行のまま同じ中身になる', () => {
    const written = formatLedger(parseLedger(ledgerJson(ichiko, mutsue)))
    expect(written.split('\n')[4]).toBe(`    ${JSON.stringify(mutsue)}`)
    expect(formatLedger(parseLedger(written))).toBe(written)
  })

  it.each([
    ['衝突のマーカーが残っている', '<<<<<<< HEAD\n{}', /JSON として読めません/],
    ['版が違う', '{"schema":2,"students":[]}', /schema: 1が要ります/],
    [
      '項目が足りない',
      ledgerJson({ id: 10000, name: 'イチコ', cv: '声優A' }),
      /students\[0\] > clips: .*ありません/,
    ],
    [
      'Id が文字列',
      ledgerJson(mutsue, { ...ichiko, id: '10000' }),
      /students\[1\] > id: .*今は "10000"/,
    ],
    [
      '声優が空',
      ledgerJson({ ...ichiko, cv: '' }),
      /students\[0\] > cv: 空でない文字列/,
    ],
    [
      '知らない項目',
      ledgerJson({ ...ichiko, colab: true }),
      /students\[0\]: 知らない項目「colab」/,
    ],
    [
      '音声のファイル名',
      ledgerJson({ ...ichiko, clips: [{ ...clip, file: 'ichiko_title.mp3' }] }),
      /clips\[0\] > file: .*今は "ichiko_title\.mp3"/,
    ],
    [
      '音声の出所',
      ledgerJson({ ...ichiko, clips: [{ ...clip, from: 'schale' }] }),
      /clips\[0\] > from: "schaledb"か"wiki"か"manual"/,
    ],
    [
      'MD5 が引用符つき',
      ledgerJson({
        ...ichiko,
        clips: [{ ...clip, schaledbMd5: `"${clip.schaledbMd5}"` }],
      }),
      /schaledbMd5: MD5が要ります/,
    ],
    [
      '日付の形',
      ledgerJson({ ...mutsue, since: '2026/12/23' }),
      /since: 2026-12-23 の形の日付/,
    ],
    [
      '形態に自分の Id が無い',
      ledgerJson({ ...mutsue, forms: [10144] }),
      /ムツエ（水着） の forms に、id の 10143 も/,
    ],
    ['同じ生徒が 2 行', ledgerJson(ichiko, ichiko), /Id 10000 が 2 回/],
    [
      '別の生徒の形態と同じ Id',
      ledgerJson(mutsue, { ...ichiko, id: 10144 }),
      /Id 10144 が 2 回/,
    ],
    [
      '同じ音声が 2 人にある',
      ledgerJson(ichiko, { ...mutsue, clips: [clip] }),
      /音声 ichiko_title\.g1 が 2 回/,
    ],
  ])('%s なら、場所を書いた例外にする', (_, json, message) => {
    expect(() => parseLedger(json)).toThrow('meta/students.json')
    expect(() => parseLedger(json)).toThrow(message)
  })
})

describe('overrides.json の検査', () => {
  it('全部の項目を書ける', () => {
    const overrides: Overrides = {
      withhold: 'all',
      readings: { 水着: 'ミズギ' },
      students: {
        10000: {
          name: 'イチコ',
          cv: '声優A',
          schaledbIds: [10999],
          wiki: 'Aru',
          skip: '権利の確認中',
          gone: 'コラボの終了',
        },
      },
      clips: {
        'ichiko_title.g1': {
          label: '初代',
          cv: '前の声優',
          owner: 10000,
          exclude: 'ichiko_title.g2 と同じ録音',
        },
      },
    }
    expect(parseOverrides(JSON.stringify(overrides))).toEqual(overrides)
  })

  it('キーに似た文字が値の中にあっても、重なりとは数えない', () => {
    const json = overridesJson({
      students: {
        10000: { gone: '"gone": { と書いた' },
        10001: { gone: '}, "10000": ' },
      },
    })
    expect(() => parseOverrides(json)).not.toThrow()
  })

  it.each([
    ['末尾のカンマ', '{"withhold": [],}', /JSON として読めません.*1 つ前の行/],
    [
      '公開停止の指定が 2 行',
      '{\n"withhold": [10000],\n"withhold": [],\n"readings": {}}',
      /"withhold" が 2 回/,
    ],
    [
      '同じ生徒が 2 行',
      '{"withhold": [], "students": {"10000": {"cv": "a"}, "10000" : {"name": "b"}}}',
      /"10000" が 2 回/,
    ],
    ['公開停止の指定が無い', '{}', /withhold: .*ありません/],
    [
      '公開停止の指定の大文字',
      overridesJson({ withhold: 'ALL' }),
      /withhold: "all" か、生徒の Id の配列/,
    ],
    [
      '停止する Id が文字列',
      overridesJson({ withhold: ['10000'] }),
      /withhold\[0\]: 正の整数/,
    ],
    [
      '生徒のキーが名前',
      overridesJson({ students: { イチコ: { cv: '声優A' } } }),
      /students のキー: 生徒の Id/,
    ],
    [
      '生徒の知らない項目',
      overridesJson({ students: { 10000: { otherIds: [10999] } } }),
      /students > 10000: 知らない項目「otherIds」.*schaledbIds/,
    ],
    [
      '音声のキーに世代が無い',
      overridesJson({ clips: { ichiko_title: { label: '初代' } } }),
      /clips のキー: ch0355_title\.g1 の形/,
    ],
    [
      '外す理由が無い',
      overridesJson({ clips: { 'ichiko_title.g1': { exclude: '' } } }),
      /ichiko_title\.g1 > exclude: 空でない文字列/,
    ],
    [
      '読みが文字でない',
      overridesJson({ readings: { 水着: null } }),
      /readings > 水着: .*今は null/,
    ],
  ])('%s なら、場所を書いた例外にする', (_, json, message) => {
    expect(() => parseOverrides(json)).toThrow('meta/overrides.json')
    expect(() => parseOverrides(json)).toThrow(message)
  })
})

it('まだ目録に無い生徒と音声への直しは、先に書いておける', () => {
  const { overrides } = parseData(
    ledgerJson(ichiko),
    overridesJson({
      students: { 10999: { skip: '権利の確認中' } },
      clips: { 'ch0999_title.g2': { label: '現行' } },
    }),
  )
  expect(overrides.students[10999].skip).toBe('権利の確認中')
})

it('いる生徒の新しい Id だと書いた行は、別の生徒として数えない', () => {
  const { ledger } = parseData(
    ledgerJson(ichiko, mutsue),
    overridesJson({ students: { 10000: { schaledbIds: [10143] } } }),
  )
  expect(ledger.students).toEqual([ichiko])
})

it('公開を止める Id がいなければ、書き間違いとして例外にする', () => {
  const read = (...withhold: number[]) =>
    parseData(ledgerJson(ichiko), overridesJson({ withhold })).overrides
  expect(read(10000).withhold).toEqual([10000])
  expect(() => read(10000, 10143)).toThrow(/withhold: 10143 は/)
})
