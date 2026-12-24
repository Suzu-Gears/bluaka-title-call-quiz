import { useEffect, useState } from 'react'

import type { FinalData } from '@/lib/interfaces'

/** ヒナのタイトルコールの波形。 */
export const SAMPLE_LEVELS = [
  0.13, 0.18, 0.89, 1.0, 0.83, 0.75, 0.4, 0.69, 0.72, 0.72, 0.74, 0.68, 0.68,
  0.68, 0.67, 0.68, 0.7, 0.82, 0.71, 0.77, 0.83, 0.87, 0.8, 0.64, 0.02, 0.0,
  0.0, 0.03, 0.6, 0.42, 0.61, 0.61, 0.6, 0.42, 0.43, 0.02, 0.0, 0.51, 0.33,
  0.07,
]

export type SampleStudent = {
  id: number
  name: string
  cv: string
  image: string
}

/** 部品一覧で使う生徒。公開中のデータをそのまま読む。 */
export const useSampleStudents = (): SampleStudent[] => {
  const [students, setStudents] = useState<SampleStudent[]>([])
  useEffect(() => {
    void fetch('/data/final.json')
      .then((response) => response.json() as Promise<FinalData>)
      .then(({ entries }) =>
        setStudents(
          entries.map((entry) => ({
            id: entry.PrimaryId,
            name: entry.Name,
            cv: entry.CharacterVoice,
            image: `/image/${entry.PrimaryId}.webp`,
          })),
        ),
      )
  }, [])
  return students
}

/** 名前の順に取り出す。見つからない名前は飛ばす。 */
export const pickByName = (
  students: SampleStudent[],
  names: readonly string[],
): SampleStudent[] =>
  names.flatMap((name) => students.find((s) => s.name === name) ?? [])
