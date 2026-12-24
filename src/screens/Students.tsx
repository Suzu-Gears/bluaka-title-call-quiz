import { useState } from 'react'

import { sortByName, type Clip, type Student } from '@/core/catalog'
import { confusedWith, isWeak, masteryOf } from '@/core/records'
import { studentImageUrl } from '@/platform/assets'
import { playVoice, resetVoice, stopVoice, voiceStore } from '@/platform/voice'
import { totalsStore } from '@/state/records'
import { changeSettings, settingsStore, type Order } from '@/state/settings'
import { useStore } from '@/store'
import { ActionBar } from '@/ui/ActionBar'
import { Roster } from '@/ui/Roster'
import { RosterCard } from '@/ui/RosterCard'
import { Segment } from '@/ui/Segment'
import { TextField } from '@/ui/TextField'
import { ToggleGroup } from '@/ui/ToggleGroup'
import { VoicePlayer } from '@/ui/VoicePlayer'

import { KIND_OPTIONS, MASTERY_NAMES } from './labels'
import { Page } from './Page'
import { useRoll } from './roll'
import css from './Students.module.css'

const ORDER_OPTIONS: readonly { value: Order; label: string }[] = [
  { value: 'debut', label: '実装順' },
  { value: 'newest', label: '新しい順' },
  { value: 'name', label: '名前順' },
]

const sortBy = {
  debut: (students: Student[]) => students,
  newest: (students: Student[]) => [...students].reverse(),
  name: sortByName,
}

interface Current {
  student: Student
  /** 押した絵。形態が 2 つある生徒は、絵も 2 枚ある。 */
  image: number
  clip?: Clip
}

/** その絵で聴ける声。形態ごとに声が分かれていなければ、全部。 */
const clipsOf = ({ clips }: Student, image: number): Clip[] => {
  const own = clips.filter((clip) => clip.image === image)
  return own.length > 0 ? own : clips
}

/** 生徒の一覧。押すと、下の欄でその生徒のタイトルコールを聴ける。 */
export const Students = () => {
  const { students, names } = useRoll()
  const { order, listedKinds } = useStore(settingsStore)
  const [query, setQuery] = useState('')
  const [current, setCurrent] = useState<Current>()

  const shown = (names.search(query) ?? sortBy[order](students)).filter(
    ({ kind }) => listedKinds.includes(kind),
  )

  const listen = (next: Current) => {
    setCurrent(next)
    if (next.clip) {
      void playVoice(next.clip.file)
    } else {
      resetVoice()
    }
  }

  const open = (student: Student, image: number) => {
    const clips = clipsOf(student, image)
    // 声優が替わった生徒は、今の声優の声から聴かせる
    listen({ student, image, clip: clips.find(({ cv }) => !cv) ?? clips[0] })
  }

  return (
    <Page title="生徒名簿">
      <div className={css.roster}>
        <Roster
          cards={shown.flatMap((student) =>
            student.images.map((image) => (
              <RosterCard
                key={image}
                name={student.name}
                image={studentImageUrl(image)}
                cv={
                  (image === current?.image && current.clip?.cv) || student.cv
                }
                current={image === current?.image}
                onClick={() => open(student, image)}
              />
            )),
          )}
        >
          <Segment
            label="並び"
            options={ORDER_OPTIONS}
            value={order}
            onChange={(order) => changeSettings({ order })}
          />
          <ToggleGroup
            label="出す生徒"
            options={KIND_OPTIONS}
            value={listedKinds}
            onChange={(listedKinds) => changeSettings({ listedKinds })}
          />
          <TextField
            label="生徒の名前"
            hideLabel
            search
            placeholder="生徒の名前"
            value={query}
            onChange={setQuery}
          />
        </Roster>
      </div>
      {current && (
        <ActionBar>
          <Player current={current} onListen={listen} />
        </ActionBar>
      )}
    </Page>
  )
}

type PlayerProps = {
  current: Current
  onListen: (next: Current) => void
}

const Player = ({ current, onListen }: PlayerProps) => {
  const { status, levels, progress } = useStore(voiceStore)
  const { student, image, clip } = current
  const clips = clipsOf(student, image)
  return (
    <div className={css.player}>
      {clip && clips.length > 1 && (
        <Segment
          label="音声"
          options={clips.map(({ ref, label }, i) => ({
            value: ref,
            label: label ?? `音声${i + 1}`,
          }))}
          value={clip.ref}
          onChange={(ref) =>
            onListen({ ...current, clip: clips.find((c) => c.ref === ref) })
          }
        />
      )}
      <VoicePlayer
        status={clip ? status : 'disabled'}
        levels={levels}
        progress={progress}
        onClick={() => (status === 'playing' ? stopVoice() : onListen(current))}
      >
        {status === 'failed'
          ? '音声を再生できません'
          : clip
            ? `${student.name} CV.${clip.cv ?? student.cv}`
            : `${student.name}の音声は準備中です`}
      </VoicePlayer>
      {clip && <Achievement student={student} />}
    </div>
  )
}

/** この生徒の成績。最近取り違えた相手がいれば、それも見せる。 */
const Achievement = ({ student: { id } }: { student: Student }) => {
  const { byId } = useRoll()
  const totals = useStore(totalsStore)
  const tally = totals.get(id)
  if (!tally) {
    return <p className={css.achievement}>まだ出題されていません</p>
  }
  const mixed = confusedWith(totals, id).flatMap((id) => byId.get(id) ?? [])
  return (
    <div className={css.achievement}>
      <p>
        {[
          MASTERY_NAMES[masteryOf(tally)],
          `正解 ${tally.correct}・不正解 ${tally.wrong}`,
          isWeak(tally) && '苦手',
        ]
          .filter(Boolean)
          .join(' / ')}
      </p>
      {mixed.length > 0 && (
        <p>
          取り違えた生徒:{' '}
          {mixed.map(({ id, name }, i) => (
            <span key={id} className={css.mixed}>
              {name}
              {i + 1 < mixed.length && '、'}
            </span>
          ))}
        </p>
      )}
    </div>
  )
}
