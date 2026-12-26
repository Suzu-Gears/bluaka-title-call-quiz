import { useMemo, useState, type ReactNode } from 'react'

import { sortByName, type StudentId } from '@/core/catalog'
import { studentImageUrl } from '@/platform/assets'
import { Button } from '@/ui/Button'
import { HearButton } from '@/ui/HearButton'
import { PickCard } from '@/ui/PickCard'
import { TextField } from '@/ui/TextField'
import { Window } from '@/ui/Window'

import { useRoll } from './roll'
import css from './StudentPicker.module.css'
import { useHear } from './useListen'

type Props = {
  title: string
  /** 選んである生徒。 */
  value?: readonly StudentId[]
  /** 選べる人数。1 なら、押したらすぐに決まる。 */
  max: number
  /** 選ばせない生徒。 */
  except?: StudentId | null
  onDone: (ids: StudentId[]) => void
  onClose: () => void
  /** 検索欄の上に置くもの。 */
  children?: ReactNode
}

/** 出題できる生徒から選ぶ。 */
export const StudentPicker = ({
  title,
  value = [],
  max,
  except,
  onDone,
  onClose,
  children,
}: Props) => {
  const { voiced, names } = useRoll()
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState<StudentId[]>([...value])
  const sorted = useMemo(() => sortByName(voiced), [voiced])
  const found = names.search(query)
  const shown = (found ?? sorted).filter(
    ({ id, clips }) => clips.length > 0 && id !== except,
  )
  const rest = shown.map(({ id }) => id).filter((id) => !picked.includes(id))
  const canPickAll =
    max > 1 &&
    found !== null &&
    shown.length > 0 &&
    picked.length + rest.length <= max

  const hear = useHear()

  const press = (id: StudentId) => {
    if (max === 1) {
      onDone([id])
    } else {
      setPicked((ids) =>
        ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id],
      )
    }
  }

  return (
    <Window
      open
      title={title}
      onClose={onClose}
      actions={
        max > 1 && (
          <Button variant="secondary" onClick={() => onDone(picked)}>
            決定（{picked.length}人）
          </Button>
        )
      }
    >
      <div className={css.picker}>
        {children}
        <TextField
          label="生徒の検索"
          hideLabel
          search
          placeholder="生徒の名前を入力してください"
          value={query}
          onChange={setQuery}
        />
        {canPickAll && (
          <Button
            variant="plain"
            onClick={() =>
              setPicked(
                rest.length > 0
                  ? [...picked, ...rest]
                  : picked.filter((id) => !shown.some((s) => s.id === id)),
              )
            }
          >
            表示中の{shown.length}人を{rest.length > 0 ? '選ぶ' : '外す'}
          </Button>
        )}
        <div className={css.cards}>
          {shown.map(({ id, name, clips }) => {
            const order = picked.indexOf(id) + 1 || undefined
            return (
              <div key={id} className={css.card}>
                <PickCard
                  name={name}
                  image={studentImageUrl(id)}
                  order={order}
                  disabled={!order && picked.length >= max}
                  onClick={() => press(id)}
                />
                <HearButton name={name} onClick={() => hear(clips)} />
              </div>
            )
          })}
        </div>
      </div>
    </Window>
  )
}
