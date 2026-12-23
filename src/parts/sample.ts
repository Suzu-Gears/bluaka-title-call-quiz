import { useEffect, useState } from 'react'

import type { FinalData } from '@/lib/interfaces'

export type SampleStudent = { id: number; name: string; image: string }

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
