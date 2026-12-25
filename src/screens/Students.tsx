import { useState } from 'react'

import { sortByName, type Clip, type Student } from '@/core/catalog'
import { studentImageUrl } from '@/platform/assets'
import { stopVoice } from '@/platform/voice'
import { changeSettings, settingsStore, type Order } from '@/state/settings'
import { useStore } from '@/store'
import { Roster } from '@/ui/Roster'
import { RosterCard } from '@/ui/RosterCard'
import { Segment } from '@/ui/Segment'
import { TextField } from '@/ui/TextField'
import { useToast } from '@/ui/Toast'
import { ToggleGroup } from '@/ui/ToggleGroup'

import { KIND_OPTIONS } from './labels'
import { Page } from './Page'
import { useRoll } from './roll'
import css from './Students.module.css'
import { useListen } from './useListen'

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

/** その絵で聴ける声。形態ごとに声が分かれていなければ、全部。 */
const clipsOf = ({ clips }: Student, image: number): Clip[] => {
  const own = clips.filter((clip) => clip.image === image)
  return own.length > 0 ? own : clips
}

/** 生徒の一覧。押すと、その生徒のタイトルコールが鳴る。 */
export const Students = () => {
  const { students, names } = useRoll()
  const { order, listedKinds } = useStore(settingsStore)
  const [query, setQuery] = useState('')
  /** 最後に聴いた絵。 */
  const [current, setCurrent] = useState<number>()
  /** 絵ごとに、最後に聴いた声。絞り込みで消えたカードが戻っても、覚えておく。 */
  const [heard, setHeard] = useState<Record<number, string>>({})

  const shown = (names.search(query) ?? sortBy[order](students)).filter(
    ({ kind }) => listedKinds.includes(kind),
  )

  return (
    <Page title="生徒名簿">
      <div className={css.roster}>
        <Roster
          cards={shown.flatMap((student) =>
            student.images.map((image) => (
              <Entry
                key={image}
                student={student}
                image={image}
                current={image === current}
                heard={heard[image]}
                onListen={({ ref }) => {
                  setCurrent(image)
                  setHeard((heard) => ({ ...heard, [image]: ref }))
                }}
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
    </Page>
  )
}

type EntryProps = {
  student: Student
  /** 形態が 2 つある生徒は、絵も 2 枚ある。 */
  image: number
  current: boolean
  /** 前に聴いた声の ref。 */
  heard?: string
  onListen: (clip: Clip) => void
}

const Entry = ({ student, image, current, heard, onListen }: EntryProps) => {
  const listen = useListen()
  const showToast = useToast()
  const clips = clipsOf(student, image)
  // 声優が替わった生徒は、今の声優の声から聴かせる
  const clip: Clip | undefined =
    clips.find(({ ref }) => ref === heard) ??
    clips.find(({ cv }) => !cv) ??
    clips[0]

  const hear = (clip: Clip) => {
    onListen(clip)
    void listen(clip.file)
  }

  const at = clip ? clips.indexOf(clip) : 0
  return (
    <RosterCard
      name={student.name}
      image={studentImageUrl(image)}
      cv={clip?.cv ?? student.cv}
      current={current}
      onClick={() => {
        if (clip) {
          hear(clip)
        } else {
          // 前に押した生徒の声が、この生徒の声に聞こえないようにする
          stopVoice()
          showToast(`${student.name}の音声は準備中です`)
        }
      }}
      version={
        clips.length > 1
          ? {
              label: clip?.label ?? `音声${at + 1}`,
              onSwitch: () => hear(clips[(at + 1) % clips.length]),
            }
          : undefined
      }
    />
  )
}
