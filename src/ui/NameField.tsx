import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'

import css from './NameField.module.css'
import { SlantedImage } from './SlantedImage'
import { StudentName } from './StudentName'
import { TextField, type TextFieldProps } from './TextField'

type Candidate = {
  id: number
  name: string
  /** 形態が 2 つある生徒は、絵も 2 枚ある */
  images: readonly string[]
}

type Props = Pick<
  TextFieldProps,
  | 'label'
  | 'hideLabel'
  | 'value'
  | 'onChange'
  | 'onSubmit'
  | 'placeholder'
  | 'error'
  | 'disabled'
  | 'autoFocus'
> & {
  /** 入力に合う生徒。候補を出さない難しさでは渡さない */
  candidates?: readonly Candidate[]
  onSelect: (candidate: Candidate) => void
}

/** 名前を打つ欄。候補があれば下に出し、そこからも選べる。 */
export const NameField = ({
  candidates,
  onChange,
  onSelect,
  ...field
}: Props) => {
  const listId = useId()
  const [open, setOpen] = useState(false)
  const [activeId, setActiveId] = useState<number>()
  const activeRef = useRef<HTMLLIElement>(null)

  const options = (open && candidates) || []
  const shown = options.length > 0
  const active = options.findIndex(({ id }) => id === activeId)
  const optionId = (id: number) => `${listId}${id}`

  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'nearest' })
  }, [activeId])

  const close = () => {
    setOpen(false)
    setActiveId(undefined)
  }

  const select = (candidate: Candidate) => {
    close()
    onSelect(candidate)
  }

  const handleKeyDown = (event: KeyboardEvent) => {
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp': {
        if (!candidates?.length) {
          return
        }
        event.preventDefault()
        const next =
          event.key === 'ArrowDown'
            ? (active + 1) % candidates.length
            : (active > 0 ? active : candidates.length) - 1
        setOpen(true)
        setActiveId(candidates[next].id)
        return
      }
      case 'Enter':
        if (active >= 0) {
          event.preventDefault()
          select(options[active])
        } else {
          close()
        }
        return
      case 'Escape':
        if (shown) {
          // 候補だけを閉じる。外のウィンドウまで閉じない
          event.preventDefault()
          event.stopPropagation()
          close()
        }
    }
  }

  return (
    <div className={css.root}>
      <TextField
        {...field}
        {...(candidates && {
          role: 'combobox',
          'aria-autocomplete': 'list',
          'aria-expanded': shown,
          'aria-controls': shown ? listId : undefined,
          'aria-activedescendant':
            active >= 0 ? optionId(options[active].id) : undefined,
        })}
        onChange={(value) => {
          setActiveId(undefined)
          setOpen(true)
          onChange(value)
        }}
        onKeyDown={handleKeyDown}
        onClick={() => setOpen(true)}
        onBlur={close}
      />
      {shown && (
        // tabIndex が無いと、Chrome ではスクロールできる要素に Tab で止まる。
        // mousedown を止めるのは、候補を押しても入力欄のフォーカスを保つため
        <ul
          id={listId}
          role="listbox"
          aria-label={field.label}
          tabIndex={-1}
          className={css.list}
          onMouseDown={(event) => event.preventDefault()}
        >
          {options.map((candidate, index) => (
            <li
              key={candidate.id}
              ref={index === active ? activeRef : undefined}
              id={optionId(candidate.id)}
              role="option"
              // 名前は分けて組むので、そのままだと括弧の前に空きが入って読まれる
              aria-label={candidate.name}
              aria-selected={index === active}
              className={css.option}
              onClick={() => select(candidate)}
            >
              {candidate.images.map((image) => (
                <span key={image} className={css.image}>
                  <SlantedImage src={image} />
                </span>
              ))}
              <span className={css.name}>
                <StudentName name={candidate.name} fit={8} fitNarrow={5} />
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
