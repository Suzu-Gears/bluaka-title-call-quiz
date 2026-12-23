import type { Catalog, Student } from './catalog'

/**
 * 2.x の final.json を目録に直す。取り込みが目録を直接作るようになったら消す。
 */

interface FinalEntry {
  Name: string
  PrimaryId: number
  MemberIds: number[]
  ImageIds: number[]
  CharacterVoice: string
  Costume: string
  IsCollaboration: boolean
  DefaultOrder: number
  TitleCalls: {
    clipId: string
    generation: number
    file: string
    ownerId: number
    label?: string
    voiceActor?: string
  }[]
}

const READINGS: Record<string, string> = {
  初音ミク: 'ハツネミク',
  御坂美琴: 'ミサカミコト',
  食蜂操祈: 'ショクホウミサキ',
  佐天涙子: 'サテンルイコ',
}

const toStudent = (entry: FinalEntry): Student => {
  const otherIds = entry.MemberIds.filter((id) => id !== entry.PrimaryId)
  return {
    id: entry.PrimaryId,
    name: entry.Name,
    ...(READINGS[entry.Name] && { reading: READINGS[entry.Name] }),
    kind: entry.IsCollaboration
      ? 'collab'
      : entry.Costume
        ? 'costume'
        : 'normal',
    cv: entry.CharacterVoice,
    clips: entry.TitleCalls.map((clip) => ({
      ref: `${clip.clipId}.g${clip.generation}`,
      file: clip.file,
      image: clip.ownerId,
      ...(clip.label && { label: clip.label }),
      ...(clip.voiceActor && { cv: clip.voiceActor }),
    })),
    images: entry.ImageIds,
    ...(otherIds.length > 0 && { otherIds }),
  }
}

export const catalogFromFinal = (final: {
  builtAt: string
  entries: FinalEntry[]
}): Catalog => ({
  schema: 1,
  builtAt: final.builtAt,
  students: [...final.entries]
    .sort((a, b) => a.DefaultOrder - b.DefaultOrder)
    .map(toStudent),
})
