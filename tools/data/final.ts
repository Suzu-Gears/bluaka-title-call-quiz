import type { Clip, Student } from '@/core/catalog'
import type { QuizEntry, TitleCallClip } from '@/lib/interfaces'

import { parseFile } from './ledger'

/** 2.x の画面が読む final.json。3.0.0 で画面が目録を直接読むようになったら消す。 */

const costumeOf = (name: string) => /（([^）]+)）/.exec(name)?.[1] ?? ''
const withoutCostume = (name: string) => name.replace(/（[^）]+）/g, '').trim()

const toTitleCall = ({ file, image, label, cv }: Clip): TitleCallClip => {
  const { clipId, generation } = parseFile(file)
  return { clipId, generation, file, ownerId: image, label, voiceActor: cv }
}

export const toEntries = (students: Student[]): QuizEntry[] => {
  const byName = [...students].sort((a, b) =>
    withoutCostume(a.name).localeCompare(withoutCostume(b.name), 'ja'),
  )
  // 番号は形態ごとに振る。生徒の DefaultOrder は最初の形態の番号
  let nextOrder = 0
  const toEntry = (student: Student): QuizEntry => {
    const { id, name, cv, kind, clips, images } = student
    const order = nextOrder
    nextOrder += images.length
    return {
      Name: name,
      MemberIds: images,
      PrimaryId: id,
      TitleCalls: clips.map(toTitleCall),
      ImageIds: images,
      DefaultOrder: order,
      NameSortOrder: byName.indexOf(student) + 1,
      CharacterVoice: cv,
      Costume: costumeOf(name),
      IsCollaboration: kind === 'collab',
    }
  }
  return students.map(toEntry)
}
