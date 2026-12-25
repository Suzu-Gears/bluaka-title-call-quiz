import { expect, it } from 'vitest'

import { compose } from './compose'
import { toEntries } from './final'
import type { Data } from './ledger'
import { dataOf, student } from './testData'

const entriesOf = ({ ledger, overrides }: Data) =>
  toEntries(compose(ledger, overrides))

it('作り直す前の画面が読む形にする', () => {
  const file = 'audio/10144/np0288_title.g2.mp3'
  const shun = student({
    id: 10143,
    name: 'シュン（水着）',
    cv: '伊藤静',
    forms: [10143, 10144],
    clips: [{ file, from: 'wiki' }],
  })
  const clips = { 'np0288_title.g2': { label: '現行', cv: '別の声優' } }
  expect(entriesOf(dataOf([shun], { clips }))).toEqual([
    {
      Name: 'シュン（水着）',
      MemberIds: [10143, 10144],
      PrimaryId: 10143,
      TitleCalls: [
        {
          clipId: 'np0288_title',
          generation: 2,
          file,
          ownerId: 10144,
          label: '現行',
          voiceActor: '別の声優',
        },
      ],
      ImageIds: [10143, 10144],
      DefaultOrder: 0,
      NameSortOrder: 1,
      CharacterVoice: '伊藤静',
      Costume: '水着',
      IsCollaboration: false,
    },
  ])
})

it('実装順は形態の数だけ進み、名前順は衣装を除いた名前で決まる', () => {
  const entries = entriesOf(
    dataOf([
      student({ id: 1, name: 'ホシノ（臨戦）', forms: [1, 2], clips: [] }),
      student({ id: 3, name: 'アル（正月）', clips: [] }),
      student({ id: 4, name: 'アル', clips: [] }),
    ]),
  )
  const orders = entries.map((entry) => [
    entry.DefaultOrder,
    entry.NameSortOrder,
  ])
  expect(orders).toEqual([
    [0, 3],
    [2, 1],
    [3, 2],
  ])
})
