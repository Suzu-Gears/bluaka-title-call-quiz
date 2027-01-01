import { useState } from 'react'

import type { StudentId } from '@/core/catalog'
import {
  CHALLENGE_LIMITS,
  encodeChallenge,
  type Challenge,
} from '@/core/challenge'
import {
  EMPTY_DRAFT,
  isBlank,
  newQuestion,
  problemOf,
  toChallenge,
  type DraftKind,
  type DraftProblem,
  type DraftQuestion,
} from '@/core/draft'
import { challengeOf } from '@/core/round'
import { studentImageUrl } from '@/platform/assets'
import { madeStore, removeMade, saveMade, type Made } from '@/state/challenges'
import { back, go, placeStore, replace } from '@/state/nav'
import {
  isJustMoved,
  isUnfinished,
  roundStore,
  startChallenge,
} from '@/state/quiz'
import { useStore } from '@/store'
import { ActionBar } from '@/ui/ActionBar'
import { Button } from '@/ui/Button'
import { CheckBox } from '@/ui/CheckBox'
import { QuestionRow } from '@/ui/QuestionRow'
import { SectionHead } from '@/ui/SectionHead'
import { Segment } from '@/ui/Segment'
import { TextField } from '@/ui/TextField'
import { useToast } from '@/ui/Toast'
import { Window } from '@/ui/Window'

import { kindOf } from './labels'
import css from './Maker.module.css'
import { Page } from './Page'
import { QuestionWindow } from './QuestionWindow'
import { useRoll } from './roll'
import { InviteWindow } from './ShareWindow'
import { StudentPicker } from './StudentPicker'

const PROBLEMS: Record<DraftProblem, string> = {
  answer: '正解を選んでください',
  wrongs: '誤答を追加してください',
  pairs: '生徒を2人以上選んでください',
}

const BULK_KINDS = [
  { value: 'choice', label: '4択' },
  { value: 'input', label: '名前入力' },
  { value: 'blind', label: '候補なし' },
] as const

type BulkKind = (typeof BULK_KINDS)[number]['value']

const bulkQuestion = (kind: BulkKind, a: StudentId): DraftQuestion =>
  kind === 'choice'
    ? { t: 'c', a, o: [], r: 3 }
    : { t: 'i', a, lu: kind === 'blind' }

interface Ready {
  challenge: Challenge
  code: string
}

/** クイズを作る画面。変えたことは、そのつど端末に残る。 */
export const Maker = () => {
  const { byId } = useRoll()
  const showToast = useToast()
  const { quiz: id = '', from } = useStore(placeStore)
  const round = useStore(roundStore)
  const list = useStore(madeStore)
  const [editing, setEditing] = useState<number>()
  const [adding, setAdding] = useState(false)
  const [bulkKind, setBulkKind] = useState<BulkKind>('choice')
  const [sharing, setSharing] = useState<Ready>()
  /** 途中の回を終わりにしてよいか、確かめている試し遊び。 */
  const [asking, setAsking] = useState<Ready>()

  const find = (made: readonly Made[]): Made =>
    made.find((quiz) => quiz.id === id) ?? { id, ...EMPTY_DRAFT }
  const quiz = find(list)
  const { questions: max } = CHALLENGE_LIMITS

  // 「元に戻す」は後から押されるので、描いたときの値でなく、今の値を変える
  const change = (patch: Partial<Made>) =>
    saveMade({ ...find(madeStore.get()), ...patch })
  const changeQuestions = (edit: (q: DraftQuestion[]) => DraftQuestion[]) =>
    change({ q: edit([...find(madeStore.get()).q]) })
  const insert = (at: number, question: DraftQuestion) =>
    changeQuestions((q) => [...q.slice(0, at), question, ...q.slice(at)])

  const isFull = (): boolean => {
    const full = quiz.q.length >= max
    if (full) {
      showToast(`問題は${max}問までです`, { failed: true })
    }
    return full
  }

  const add = (kind: DraftKind) => {
    if (!isFull()) {
      insert(quiz.q.length, newQuestion(kind))
      setEditing(quiz.q.length)
    }
  }

  const closeQuestion = (at: number) => {
    setEditing(undefined)
    // 何も選ばずに閉じたら、足さなかったことにする
    if (isBlank(quiz.q[at])) {
      changeQuestions((q) => q.filter((_, i) => i !== at))
    }
  }

  /** 渡せる形にする。直す所があれば、どこかを知らせる。 */
  const prepare = async (): Promise<Ready | undefined> => {
    const at = quiz.q.findIndex(problemOf)
    const problem = quiz.q[at] && problemOf(quiz.q[at])
    if (problem || quiz.q.length === 0) {
      showToast(
        problem
          ? `${at + 1}問目の${PROBLEMS[problem]}`
          : '問題を追加してください',
        { failed: true },
      )
      return
    }
    const challenge = toChallenge(quiz)
    return { challenge, code: await encodeChallenge(challenge) }
  }

  const play = ({ challenge, code }: Ready) => {
    if (startChallenge(challenge, { code, trial: true })) {
      go('quiz')
    }
  }

  // 結果から来て試しに遊ぶと、前の画面の結果はもう無い
  const leave = () =>
    from === 'quiz' && round && challengeOf(round)?.trial
      ? replace('challenges')
      : back()

  const titleOfQuestion = (question: DraftQuestion): string => {
    const [first, ...others] =
      question.t === 'm' ? question.e : question.a === null ? [] : [question.a]
    const name = byId.get(first)?.name ?? '？'
    return others.length > 0 ? `${name} ほか${others.length}人` : name
  }

  const imageOf = (question: DraftQuestion): string | undefined => {
    const student = question.t === 'm' ? question.e[0] : question.a
    return student ? studentImageUrl(student) : undefined
  }

  const editable = editing === undefined ? undefined : quiz.q[editing]
  return (
    <Page title="クイズを作る" onBack={leave}>
      <div className={css.maker}>
        <div className={css.fields}>
          <TextField
            label="タイトル"
            maxLength={CHALLENGE_LIMITS.title}
            value={quiz.title}
            onChange={(title) => change({ title })}
          />
          <TextField
            label="作者"
            maxLength={CHALLENGE_LIMITS.author}
            value={quiz.author}
            onChange={(author) => change({ author })}
          />
          <TextField
            label="ひとこと"
            maxLength={CHALLENGE_LIMITS.desc}
            value={quiz.desc}
            onChange={(desc) => change({ desc })}
          />
        </div>

        <SectionHead>問題（{max}問まで）</SectionHead>
        {quiz.q.length > 0 && (
          <ol className={css.questions}>
            {quiz.q.map((question, i) => {
              const problem = problemOf(question)
              return (
                <li key={i}>
                  <QuestionRow
                    number={i + 1}
                    image={imageOf(question)}
                    title={titleOfQuestion(question)}
                    note={kindOf(question)}
                    problem={problem ? PROBLEMS[problem] : undefined}
                    onClick={() => setEditing(i)}
                  />
                </li>
              )
            })}
          </ol>
        )}
        <div className={css.kinds}>
          <Button variant="plain" onClick={() => add('c')}>
            ＋4択
          </Button>
          <Button variant="plain" onClick={() => add('m')}>
            ＋組み合わせ
          </Button>
          <Button variant="plain" onClick={() => add('i')}>
            ＋名前入力
          </Button>
        </div>
        <Button variant="plain" onClick={() => !isFull() && setAdding(true)}>
          生徒をまとめて追加
        </Button>
        <div className={css.shuffle}>
          <CheckBox
            label="問題の順番を毎回変える"
            checked={quiz.shuffle}
            onChange={(shuffle) => change({ shuffle })}
          />
        </div>
        {list.some((made) => made.id === id) && (
          <Button
            variant="plain"
            onClick={() => {
              const undo = removeMade(id)
              leave()
              showToast('クイズを削除しました', {
                action: { label: '元に戻す', onClick: undo },
              })
            }}
          >
            このクイズを削除
          </Button>
        )}
      </div>

      <ActionBar>
        <Button
          variant="secondary"
          onClick={async () => {
            const ready = await prepare()
            if (!ready) {
              return
            }
            if (isUnfinished(round) && !challengeOf(round)?.trial) {
              setAsking(ready)
            } else {
              play(ready)
            }
          }}
        >
          遊んでみる
        </Button>
        <Button
          variant="primary"
          // 結果の画面では、同じ場所に「編集に戻る」がある
          onClick={async () => !isJustMoved() && setSharing(await prepare())}
        >
          共有する
        </Button>
      </ActionBar>

      {editing !== undefined && editable && (
        <QuestionWindow
          question={editable}
          at={editing}
          total={quiz.q.length}
          onChange={(question) =>
            changeQuestions((q) =>
              q.map((old, i) => (i === editing ? question : old)),
            )
          }
          onMove={(to) => {
            changeQuestions((q) => {
              ;[q[editing], q[to]] = [q[to], q[editing]]
              return q
            })
            setEditing(to)
          }}
          onCopy={() => {
            if (!isFull()) {
              insert(editing + 1, editable)
              setEditing(editing + 1)
              showToast(`${editing + 2}問目に複製しました`)
            }
          }}
          onRemove={() => {
            setEditing(undefined)
            changeQuestions((q) => q.filter((_, i) => i !== editing))
            if (!isBlank(editable)) {
              showToast(`${editing + 1}問目を削除しました`, {
                action: {
                  label: '元に戻す',
                  onClick: () => insert(editing, editable),
                },
              })
            }
          }}
          onClose={() => closeQuestion(editing)}
        />
      )}
      {adding && (
        <StudentPicker
          title="生徒をまとめて追加"
          max={max - quiz.q.length}
          onClose={() => setAdding(false)}
          onDone={(ids) => {
            setAdding(false)
            changeQuestions((q) => [
              ...q,
              ...ids.map((id) => bulkQuestion(bulkKind, id)),
            ])
          }}
        >
          <Segment
            label="答え方"
            options={BULK_KINDS}
            value={bulkKind}
            onChange={setBulkKind}
          />
        </StudentPicker>
      )}
      {asking && (
        <Window
          open
          title="遊んでみる"
          onClose={() => setAsking(undefined)}
          actions={
            <>
              <Button
                variant="plain"
                size="md"
                onClick={() => setAsking(undefined)}
              >
                キャンセル
              </Button>
              <Button
                variant="secondary"
                onClick={() => {
                  setAsking(undefined)
                  play(asking)
                }}
              >
                始める
              </Button>
            </>
          }
        >
          <p>途中のクイズは終了します。</p>
        </Window>
      )}
      {sharing && (
        <InviteWindow {...sharing} onClose={() => setSharing(undefined)} />
      )}
    </Page>
  )
}
