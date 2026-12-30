import { describe, expect, it } from 'vitest'

import { compose, filesToServe } from './compose'
import type { Data } from './ledger'
import { dataOf, student } from './testData'

const studentsOf = ({ ledger, overrides }: Data) => compose(ledger, overrides)
const filesOf = ({ ledger, overrides }: Data) => filesToServe(ledger, overrides)

const mutsue = student({
  id: 10143,
  name: 'ムツエ（水着）',
  forms: [10143, 10144],
  clips: [
    { file: 'audio/10143/ch0355_title.g1.mp3', from: 'schaledb' },
    { file: 'audio/10144/np0288_title.g1.mp3', from: 'schaledb' },
  ],
})

describe('読み', () => {
  it('漢字の名前と衣装を、同じ表でかなにする', () => {
    const readings = { 試験ハナコ: 'シケンハナコ', 水着: 'ミズギ' }
    const data = dataOf(
      [
        student({ id: 1, name: '試験ハナコ' }),
        student({ id: 2, name: 'ムツエ（水着）' }),
        student({ id: 3, name: 'イチコ' }),
      ],
      { readings },
    )
    expect(studentsOf(data).map(({ reading }) => reading)).toEqual([
      'シケンハナコ',
      'ムツエ（ミズギ）',
      undefined,
    ])
  })
})

describe('名前と声優の直し', () => {
  it('改名した生徒は、前の名前でも引ける', () => {
    const data = dataOf([student({ id: 1, formerNames: ['イチコ（旧）'] })])
    expect(studentsOf(data)[0].formerNames).toEqual(['イチコ（旧）'])
  })

  it('名前を固定している間は、取得元の新しい名前を別名として持つ', () => {
    const renamed = student({
      id: 1,
      name: 'イチコ社長',
      formerNames: ['イチコ'],
    })
    const data = dataOf([renamed], {
      students: { 1: { name: 'イチコ', cv: '直した声優' } },
    })
    expect(studentsOf(data)[0]).toMatchObject({
      name: 'イチコ',
      cv: '直した声優',
      formerNames: ['イチコ社長'],
    })
  })
})

describe('形態と Id', () => {
  it('形態の Id と SchaleDB の新しい Id でも同じ生徒を引ける', () => {
    const data = dataOf([mutsue], {
      students: { 10143: { schaledbIds: [10999] } },
    })
    expect(studentsOf(data)[0]).toMatchObject({
      id: 10143,
      images: [10143, 10144],
      otherIds: [10144, 10999],
    })
  })

  it('答え合わせの画像は音声のフォルダの形態で、owner があればそちら', () => {
    const imagesOf = (data: Data) =>
      studentsOf(data)[0].clips.map(({ image }) => image)
    expect(imagesOf(dataOf([mutsue]))).toEqual([10143, 10144])
    const clips = { 'np0288_title.g1': { owner: 10143 } }
    expect(imagesOf(dataOf([mutsue], { clips }))).toEqual([10143, 10143])
  })

  it('全部の形態の画像を配る', () => {
    expect(filesOf(dataOf([mutsue]))).toEqual([
      'image/10143.webp',
      'image/10144.webp',
      'audio/10143/ch0355_title.g1.mp3',
      'audio/10144/np0288_title.g1.mp3',
    ])
  })

  it('コラボ、衣装違い、そのほかを分ける', () => {
    const data = dataOf([
      student({ id: 1, name: '架空太郎', collab: true }),
      student({ id: 2, name: 'イチコ（正月）' }),
      student({ id: 3, name: 'ヨツバ＊クロ' }),
    ])
    expect(studentsOf(data).map(({ kind }) => kind)).toEqual([
      'collab',
      'costume',
      'normal',
    ])
  })
})

describe('載せない・止める・外す', () => {
  const ichiko = student({ id: 10000 })

  it('skip の生徒は、名前もファイルも出さない', () => {
    const data = dataOf([ichiko, mutsue], {
      students: { 10000: { skip: '理由' } },
    })
    expect(studentsOf(data).map(({ id }) => id)).toEqual([10143])
    expect(filesOf(data).filter((file) => file.includes('10000'))).toEqual([])
  })

  it('停止した生徒は、名前だけを残して音声と画像を出さない', () => {
    const data = dataOf([ichiko, mutsue], { withhold: [10143] })
    expect(studentsOf(data)[1]).toMatchObject({ name: mutsue.name, clips: [] })
    expect(filesOf(data)).toEqual([
      'image/10000.webp',
      'audio/10000/ichiko_title.g1.mp3',
    ])
  })

  it('全員を停止すると、名前だけが残る', () => {
    const data = dataOf([ichiko, mutsue], { withhold: 'all' })
    expect(studentsOf(data).map(({ clips }) => clips)).toEqual([[], []])
    expect(filesOf(data)).toEqual([])
  })

  it('外した音声は出題しないが、更新前の PWA のために配る', () => {
    const data = dataOf([mutsue], {
      clips: { 'np0288_title.g1': { exclude: '同じ録音' } },
    })
    expect(studentsOf(data)[0].clips.map(({ ref }) => ref)).toEqual([
      'ch0355_title.g1',
    ])
    expect(filesOf(data)).toContain('audio/10144/np0288_title.g1.mp3')
  })
})
