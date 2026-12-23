import { useState } from 'react'

import { hasVoice, sortByName, type Student } from '@/core/catalog'
import { studentImageUrl } from '@/platform/assets'
import { playVoice, stopVoice, voiceStore } from '@/platform/voice'
import { changeSettings, settingsStore, type Order } from '@/state/settings'
import { useStore } from '@/store'
import { ActionBar } from '@/ui/ActionBar'
import { Roster } from '@/ui/Roster'
import { RosterCard } from '@/ui/RosterCard'
import { Segment } from '@/ui/Segment'
import { TextField } from '@/ui/TextField'
import { ToggleGroup } from '@/ui/ToggleGroup'
import { VoicePlayer } from '@/ui/VoicePlayer'

import { KIND_OPTIONS } from './labels'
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
  /** clips の何番目を聴いているか。 */
  at: number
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

  const listen = (student: Student, at = 0) => {
    setCurrent({ student, at })
    if (hasVoice(student)) {
      void playVoice(student.clips[at].file)
    } else {
      stopVoice()
    }
  }

  return (
    <Page title="生徒名簿">
      <div className={css.roster}>
        <Roster
          cards={shown.map((student) => (
            <RosterCard
              key={student.id}
              name={student.name}
              image={studentImageUrl(student.id)}
              playing={student.id === current?.student.id}
              onClick={() => listen(student)}
            />
          ))}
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
      {current && <Player {...current} onListen={listen} />}
    </Page>
  )
}

type PlayerProps = Current & {
  onListen: (student: Student, at: number) => void
}

const Player = ({ student, at, onListen }: PlayerProps) => {
  const { status, levels, progress } = useStore(voiceStore)
  const { name, clips } = student
  const voiced = hasVoice(student)
  return (
    <ActionBar>
      <div className={css.player}>
        {clips.length > 1 && (
          <Segment
            label="音声"
            options={clips.map(({ label }, i) => ({
              value: String(i),
              label: label ?? `音声${i + 1}`,
            }))}
            value={String(at)}
            onChange={(value) => onListen(student, Number(value))}
          />
        )}
        <VoicePlayer
          status={voiced ? status : 'disabled'}
          levels={levels}
          progress={progress}
          onClick={() =>
            status === 'playing' ? stopVoice() : onListen(student, at)
          }
        >
          {status === 'failed'
            ? '音声を再生できません'
            : voiced
              ? `${name} CV.${clips[at].cv ?? student.cv}`
              : `${name}の音声は準備中です`}
        </VoicePlayer>
      </div>
    </ActionBar>
  )
}
