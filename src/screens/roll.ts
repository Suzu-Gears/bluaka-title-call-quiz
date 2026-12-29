import type { Clip, Student } from '@/core/catalog'
import { rollStore, type Roll } from '@/state/catalog'
import { useStore } from '@/store'

/** 生徒データ。App が、そろうまで画面を出さない。 */
export const useRoll = (): Roll => {
  const roll = useStore(rollStore)
  if (typeof roll === 'string') {
    throw new Error('生徒データがまだありません')
  }
  return roll
}

/** この声のファイルの、声の主とその声。 */
export const speakerOf = (
  { students }: Roll,
  file: string,
): { student: Student; clip: Clip } | undefined => {
  for (const student of students) {
    const clip = student.clips.find((clip) => clip.file === file)
    if (clip) {
      return { student, clip }
    }
  }
}

/** 声優。「初代 CV.○○」のように、声が複数ある生徒ではどれかも示す。 */
export const creditOf = ({ cv }: Student, clip: Clip): string =>
  [clip.label, `CV.${clip.cv ?? cv}`].filter(Boolean).join(' ')
