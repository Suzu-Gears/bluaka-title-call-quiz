import { useEffect, useState, useSyncExternalStore } from 'react'

import {
  sortByName,
  type Clip,
  type Student,
  type StudentKind,
} from '@/core/catalog'
import { studentImageUrl } from '@/platform/assets'
import { isSounding, stopVoice, voiceStore } from '@/platform/voice'
import {
  changeSettings,
  settingsStore,
  type Settings,
  type Sort,
} from '@/state/settings'
import { createStore, useStore } from '@/store'
import { Roster } from '@/ui/Roster'
import { RosterCard } from '@/ui/RosterCard'
import { RosterTools } from '@/ui/RosterTools'
import { TextField } from '@/ui/TextField'
import { useToast } from '@/ui/Toast'

import { FilterWindow } from './FilterWindow'
import { KIND_OPTIONS } from './labels'
import { useRoll } from './roll'
import css from './Students.module.css'
import { useListen } from './useListen'

const SORTS: Record<
  Sort,
  { label: string; next: Sort; sort: (students: Student[]) => Student[] }
> = {
  debut: { label: '実装順', next: 'name', sort: (students) => students },
  name: { label: '名前順', next: 'debut', sort: sortByName },
}

const arrange = (
  students: Student[],
  { sort, descending }: Pick<Settings, 'sort' | 'descending'>,
): Student[] => {
  const sorted = SORTS[sort].sort(students)
  return descending ? [...sorted].reverse() : sorted
}

/** その絵で聴ける声。形態ごとに声が分かれていなければ、全部。 */
const clipsOf = ({ clips }: Student, image: number): Clip[] => {
  const own = clips.filter((clip) => clip.image === image)
  return own.length > 0 ? own : clips
}

/* ほかの画面へ行って戻っても残すもの */

/** 検索欄の字。閉じている間は undefined。 */
const queryStore = createStore<string | undefined>(undefined)
/** 絵ごとに、最後に聴いた声。 */
const heardStore = createStore<Readonly<Record<number, string>>>({})

/** 生徒の一覧。押すと、その生徒のタイトルコールが鳴る。 */
export const Students = () => {
  const { students, names } = useRoll()
  const settings = useStore(settingsStore)
  const { sort, descending, listedKinds } = settings
  const query = useStore(queryStore)
  const heard = useStore(heardStore)
  const [filtering, setFiltering] = useState(false)
  /** フィルターのウィンドウで選びかけの種類。 */
  const [draft, setDraft] = useState<StudentKind[]>([])
  /** 最後に聴いた絵。 */
  const [current, setCurrent] = useState<number>()
  const sounding = useSyncExternalStore(voiceStore.subscribe, isSounding)

  // どこかを押したら、鳴っている声を止める。カードなら、その後で鳴らす
  useEffect(() => {
    document.addEventListener('click', stopVoice, true)
    return () => document.removeEventListener('click', stopVoice, true)
  }, [])

  // 全部選んだときも、絞り込んでいないのと同じ
  const filtered =
    listedKinds.length > 0 && listedKinds.length < KIND_OPTIONS.length
  const shown = (
    names.search(query ?? '') ?? arrange(students, settings)
  ).filter(({ kind }) => !filtered || listedKinds.includes(kind))

  return (
    <>
      <div className={css.roster}>
        <Roster
          order={shown.map(({ id }) => id).join()}
          tools={
            <RosterTools
              searching={query !== undefined}
              // 見えない条件で絞られたままにしないよう、閉じたら字も消す
              onSearch={() =>
                queryStore.set(query === undefined ? '' : undefined)
              }
              filtered={filtered}
              onFilter={() => {
                setDraft(filtered ? listedKinds : [])
                setFiltering(true)
              }}
              sort={SORTS[sort].label}
              onSort={() => changeSettings({ sort: SORTS[sort].next })}
              descending={descending}
              onTurn={() => changeSettings({ descending: !descending })}
            />
          }
          search={
            query !== undefined && (
              <TextField
                label="生徒の検索"
                hideLabel
                search
                placeholder="生徒の名前を入力してください"
                value={query}
                onChange={queryStore.set}
              />
            )
          }
          cards={shown.flatMap((student) =>
            student.images.map((image) => (
              <Entry
                key={image}
                student={student}
                image={image}
                playing={sounding && image === current}
                heard={heard[image]}
                onListen={({ ref }) => {
                  setCurrent(image)
                  heardStore.set({ ...heard, [image]: ref })
                }}
              />
            )),
          )}
        />
      </div>
      <FilterWindow
        open={filtering}
        value={draft}
        onChange={setDraft}
        onCancel={() => setFiltering(false)}
        onConfirm={() => {
          setFiltering(false)
          changeSettings({ listedKinds: draft })
        }}
      />
    </>
  )
}

type EntryProps = {
  student: Student
  /** 形態が 2 つある生徒は、絵も 2 枚ある。 */
  image: number
  playing: boolean
  /** 前に聴いた声の ref。 */
  heard?: string
  onListen: (clip: Clip) => void
}

const Entry = ({ student, image, playing, heard, onListen }: EntryProps) => {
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
      mute={!clip}
      playing={playing}
      onClick={() => {
        if (clip) {
          hear(clip)
        } else {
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
