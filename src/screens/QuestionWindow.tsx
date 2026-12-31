import { useState } from 'react'

import { latestClips, type Student, type StudentId } from '@/core/catalog'
import { CHALLENGE_LIMITS } from '@/core/challenge'
import type { DraftQuestion } from '@/core/draft'
import { studentImageUrl } from '@/platform/assets'
import { Button } from '@/ui/Button'
import { CheckBox } from '@/ui/CheckBox'
import { SectionHead } from '@/ui/SectionHead'
import { Segment } from '@/ui/Segment'
import { SlotCard } from '@/ui/SlotCard'
import { Window } from '@/ui/Window'

import { kindOf } from './labels'
import css from './QuestionWindow.module.css'
import { useRoll } from './roll'
import { StudentPicker } from './StudentPicker'
import { useHear } from './useListen'

const ANY_VOICE = ''

type Props = {
  question: DraftQuestion
  /** 何問目か。0 から。 */
  at: number
  /** 問題の数。 */
  total: number
  onChange: (question: DraftQuestion) => void
  onMove: (to: number) => void
  onCopy: () => void
  onRemove: () => void
  onClose: () => void
}

/** 1 問を作る。変えたことは、すぐに下書きへ入る。 */
export const QuestionWindow = ({
  question,
  at,
  total,
  onChange,
  onMove,
  onCopy,
  onRemove,
  onClose,
}: Props) => {
  const { byId } = useRoll()
  const [picking, setPicking] = useState<'answer' | 'others'>()
  const { wrongs, pairsMax } = CHALLENGE_LIMITS
  const close = () => setPicking(undefined)

  const removable = (
    ids: readonly StudentId[],
    change: (id: StudentId[]) => void,
  ) =>
    ids.map((id) => (
      <SlotCard
        key={id}
        name={byId.get(id)?.name ?? '？'}
        image={studentImageUrl(id)}
        action="remove"
        onClick={() => change(ids.filter((other) => other !== id))}
      />
    ))

  const answer =
    question.t !== 'm' && question.a !== null ? byId.get(question.a) : undefined

  return (
    <>
      <Window
        open
        title={`${at + 1}問目・${kindOf(question)}`}
        onClose={onClose}
        actions={
          <Button variant="secondary" onClick={onClose}>
            決定
          </Button>
        }
      >
        <div className={css.question}>
          {question.t === 'm' ? (
            <>
              <SectionHead as="h3">生徒</SectionHead>
              <div className={css.slots}>
                {removable(question.e, (e) => onChange({ ...question, e }))}
                {question.e.length < pairsMax && (
                  <SlotCard
                    name="生徒を選ぶ"
                    action="add"
                    onClick={() => setPicking('others')}
                  />
                )}
              </div>
            </>
          ) : (
            <>
              <SectionHead as="h3">正解</SectionHead>
              <div className={css.answer}>
                <div className={css.slots}>
                  <SlotCard
                    name={answer?.name ?? '正解を選ぶ'}
                    image={answer && studentImageUrl(answer.id)}
                    action={answer ? 'change' : 'add'}
                    onClick={() => setPicking('answer')}
                  />
                </div>
                {answer && (
                  <VoiceChoice
                    student={answer}
                    clip={question.clip}
                    onChange={(clip) => onChange({ ...question, clip })}
                  />
                )}
              </div>
            </>
          )}
          {question.t === 'c' && (
            <>
              <SectionHead as="h3">誤答</SectionHead>
              <div className={css.slots}>
                {removable(question.o, (o) => onChange({ ...question, o }))}
                {Array.from({ length: question.r }, (_, i) => (
                  <SlotCard
                    key={`any${i}`}
                    name="おまかせ"
                    action="remove"
                    onClick={() => onChange({ ...question, r: question.r - 1 })}
                  />
                ))}
              </div>
              <div className={css.two}>
                <Button variant="plain" onClick={() => setPicking('others')}>
                  誤答を選ぶ
                </Button>
                <Button
                  variant="plain"
                  disabled={question.o.length + question.r >= wrongs}
                  onClick={() => onChange({ ...question, r: question.r + 1 })}
                >
                  おまかせを追加
                </Button>
              </div>
            </>
          )}
          {question.t === 'i' && (
            <CheckBox
              label="候補を出さない"
              checked={question.lu}
              onChange={(lu) => onChange({ ...question, lu })}
            />
          )}
          <div className={css.tools}>
            <Button
              variant="plain"
              disabled={at === 0}
              onClick={() => onMove(at - 1)}
            >
              上へ
            </Button>
            <Button
              variant="plain"
              disabled={at + 1 >= total}
              onClick={() => onMove(at + 1)}
            >
              下へ
            </Button>
            <Button variant="plain" onClick={onCopy}>
              複製
            </Button>
            <Button variant="plain" onClick={onRemove}>
              削除
            </Button>
          </div>
        </div>
      </Window>
      {picking === 'answer' && question.t !== 'm' && (
        <StudentPicker
          title="正解の生徒"
          max={1}
          onClose={close}
          onDone={([a]) => {
            close()
            onChange({
              ...question,
              a,
              clip: undefined,
              ...(question.t === 'c' && {
                o: question.o.filter((id) => id !== a),
              }),
            })
          }}
        />
      )}
      {picking === 'others' && question.t === 'c' && (
        <StudentPicker
          title="誤答の生徒"
          max={wrongs}
          value={question.o}
          except={question.a}
          onClose={close}
          onDone={(o) => {
            close()
            // おまかせの枠を、選んだ生徒に置き替える。選択肢の数は減らさない
            const size = Math.max(question.o.length + question.r, o.length)
            onChange({ ...question, o, r: size - o.length })
          }}
        />
      )}
      {picking === 'others' && question.t === 'm' && (
        <StudentPicker
          title="組み合わせる生徒"
          max={pairsMax}
          value={question.e}
          onClose={close}
          onDone={(e) => {
            close()
            onChange({ ...question, e })
          }}
        />
      )}
    </>
  )
}

/** 正解の生徒の声を聴く。声が複数ある生徒では、どれを出すかも選ぶ。 */
const VoiceChoice = ({
  student: { clips },
  clip,
  onChange,
}: {
  student: Student
  clip?: string
  onChange: (clip?: string) => void
}) => {
  const hear = useHear()
  const chosen = clips.find(({ ref }) => ref === clip)
  // 今の声が 1 つなら、おまかせはそれを選ぶのと同じ
  const latest = latestClips(clips)
  const unset = latest.length === 1 ? latest[0].ref : ANY_VOICE
  return (
    <div className={css.voice}>
      {clips.length > 1 && (
        <Segment
          label="出す声"
          options={[
            ...(unset === ANY_VOICE
              ? [{ value: ANY_VOICE, label: 'おまかせ' }]
              : []),
            ...clips.map(({ ref, label }, i) => ({
              value: ref,
              label: label ?? `音声${i + 1}`,
            })),
          ]}
          value={chosen?.ref ?? unset}
          onChange={(ref) => {
            onChange(ref === unset ? undefined : ref)
            hear(clips.filter((clip) => clip.ref === ref))
          }}
        />
      )}
      <Button variant="plain" onClick={() => hear(chosen ? [chosen] : clips)}>
        声を聴く
      </Button>
    </div>
  )
}
