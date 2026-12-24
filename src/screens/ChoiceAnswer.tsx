import type { Clip, Student, StudentId } from '@/core/catalog'
import { sample } from '@/core/random'
import type { Reply } from '@/core/round'
import { studentImageUrl } from '@/platform/assets'
import { playVoice } from '@/platform/voice'
import { isJustMoved } from '@/state/quiz'
import { settingsStore } from '@/state/settings'
import { useStore } from '@/store'
import { ChoiceCard, type ChoiceState } from '@/ui/ChoiceCard'
import { ChoiceCardSlanted } from '@/ui/ChoiceCardSlanted'
import { ChoiceGrid } from '@/ui/ChoiceGrid'

import { useRoll } from './roll'

export interface AnswerProps {
  /** 正解の生徒と、その声。 */
  student: Student
  clip: Clip
  /** 答える前は undefined。 */
  answer?: Reply
  /** 声が鳴らなかった。聴かずに答えると、当てずっぽうになる。 */
  locked: boolean
  onReply: (reply: Reply) => void
}

/** 答え合わせの後に押すと、その生徒の声を聴ける。 */
export const playStudent = (student: Student): void => {
  const clip = sample(student.clips, Math.random)
  if (clip) {
    void playVoice(clip.file)
  }
}

export const pickedOf = (answer?: Reply): StudentId | null | undefined =>
  answer?.kind === 'pick' ? answer.students[0] : undefined

/** 正解のカードの見せ方。飛ばした問題では、当てたときと見分けられるようにする。 */
export const correctStateOf = (answer: Reply): ChoiceState =>
  answer.kind === 'skip' ? 'revealed' : 'correct'

type Props = AnswerProps & { options: readonly StudentId[] }

/** 4択。押したらすぐに答え合わせをし、同じ場所で聴き比べられるようにする。 */
export const ChoiceAnswer = ({
  student: correct,
  clip,
  answer,
  locked,
  onReply,
  options,
}: Props) => {
  const { byId } = useRoll()
  const { slantedCards } = useStore(settingsStore)
  const Card = slantedCards ? ChoiceCardSlanted : ChoiceCard

  const stateOf = (id: StudentId): ChoiceState => {
    if (!answer) {
      return locked ? 'dimmed' : 'idle'
    }
    return id === correct.id
      ? correctStateOf(answer)
      : id === pickedOf(answer)
        ? 'wrong'
        : 'dimmed'
  }

  const press = (student: Student) => {
    if (!answer) {
      onReply({ kind: 'pick', students: [student.id] })
    } else if (!isJustMoved()) {
      if (student.id === correct.id) {
        void playVoice(clip.file)
      } else {
        playStudent(student)
      }
    }
  }

  return (
    <ChoiceGrid slanted={slantedCards}>
      {options
        .flatMap((id) => byId.get(id) ?? [])
        .map((student) => (
          <Card
            key={student.id}
            name={student.name}
            image={studentImageUrl(
              // 形態ごとに声が分かれる生徒は、答え合わせで声の主を見せる
              answer && student.id === correct.id ? clip.image : student.id,
            )}
            state={stateOf(student.id)}
            disabled={locked}
            onClick={() => press(student)}
          />
        ))}
    </ChoiceGrid>
  )
}
