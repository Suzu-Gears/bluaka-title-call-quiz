import { useMemo, useState } from 'react'

import type { StudentKind } from '@/core/catalog'
import { indexNames } from '@/core/names'
import { studentImageUrl } from '@/platform/assets'
import { Button } from '@/ui/Button'
import { ChoiceCard } from '@/ui/ChoiceCard'
import { NameField } from '@/ui/NameField'

import {
  correctStateOf,
  pickedOf,
  useCompare,
  type AnswerProps,
} from './ChoiceAnswer'
import css from './NameAnswer.module.css'
import { useRoll } from './roll'
import { useDraft } from './useDraft'

type Props = AnswerProps & {
  /** 途中で候補を出すか */
  hints: boolean
  /** この回に出る生徒の種類。候補を、この中から出す。無ければ全員 */
  kinds?: readonly StudentKind[]
}

/** 答え合わせで見せる字数。カードの札に 2 行で収まる長さ。 */
const TYPED_MAX = 12

/**
 * 名前を打って答える。いない名前は、候補を出すときだけ打ち直してもらい、
 * 出さないときは不正解にする。
 */
export const NameAnswer = ({
  student: correct,
  clip,
  answer,
  locked,
  onReply,
  hints,
  kinds,
}: Props) => {
  const { byId, names, voiced } = useRoll()
  const compare = useCompare(correct, clip)
  const [text, setText] = useDraft<string>('')
  const [error, setError] = useState<string>()
  const listed = useMemo(
    () =>
      indexNames(voiced.filter(({ kind }) => !kinds || kinds.includes(kind))),
    [voiced, kinds],
  )

  if (answer) {
    const picked = byId.get(pickedOf(answer) ?? 0)
    const typed = answer.kind === 'pick' && answer.typed
    return (
      <div className={css.cards}>
        <div className={css.card}>
          <ChoiceCard
            name={correct.name}
            image={studentImageUrl(clip.image)}
            state={correctStateOf(answer)}
            onClick={() => compare(correct)}
          />
        </div>
        {picked && picked !== correct && (
          <div className={css.card}>
            <ChoiceCard
              name={picked.name}
              image={studentImageUrl(picked.id)}
              state="wrong"
              onClick={() => compare(picked)}
            />
          </div>
        )}
        {typed && (
          <div className={css.card}>
            <ChoiceCard name={typed} state="wrong" />
          </div>
        )}
      </div>
    )
  }

  const submit = () => {
    if (text.trim() === '') {
      setError('生徒の名前を入力してください')
      return
    }
    // 判定は全員から探す。候補に無い生徒を答えても、いないとは言わない
    const student = names.find(text)
    if (student) {
      onReply({ kind: 'pick', students: [student.id] })
    } else if (hints) {
      setError('その名前の生徒はいません')
    } else {
      const chars = [...text.trim()]
      const typed =
        chars.length > TYPED_MAX
          ? `${chars.slice(0, TYPED_MAX - 1).join('')}…`
          : chars.join('')
      onReply({ kind: 'pick', students: [null], typed })
    }
  }

  return (
    <div className={css.form}>
      <NameField
        label="生徒の名前"
        hideLabel
        placeholder="生徒の名前"
        autoFocus
        value={text}
        onChange={(value) => {
          setText(value)
          setError(undefined)
        }}
        error={error}
        disabled={locked}
        onSubmit={submit}
        candidates={
          hints
            ? listed.suggest(text).map(({ id, name, images }) => ({
                id,
                name,
                images: images.map(studentImageUrl),
              }))
            : undefined
        }
        onSelect={({ name }) => {
          setText(name)
          setError(undefined)
        }}
      />
      <Button variant="primary" size="sm" disabled={locked} onClick={submit}>
        回答
      </Button>
    </div>
  )
}
