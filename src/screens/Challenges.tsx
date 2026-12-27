import { useState } from 'react'

import { findChallengeCode } from '@/core/challenge'
import { parseDraft } from '@/core/draft'
import { challengeOf } from '@/core/round'
import { newId } from '@/platform/storage'
import {
  arrivalStore,
  closeArrival,
  openChallenge,
  type Arrival,
} from '@/state/arrival'
import { forgetReceived, madeStore, receivedStore } from '@/state/challenges'
import { go } from '@/state/nav'
import { isUnfinished, roundStore, startChallenge } from '@/state/quiz'
import { useStore } from '@/store'
import { ActionBar } from '@/ui/ActionBar'
import { Button } from '@/ui/Button'
import { ListRow } from '@/ui/ListRow'
import { SectionHead } from '@/ui/SectionHead'
import { TextField } from '@/ui/TextField'
import { useToast } from '@/ui/Toast'
import { Window } from '@/ui/Window'

import css from './Challenges.module.css'
import { summaryOf, titleOf } from './labels'
import { ResumeButton } from './ResumeButton'
import { InviteWindow } from './ShareWindow'
import { useEditCopy } from './useEditCopy'

type Opened = Exclude<Arrival, string>

const FAILURES = {
  broken: '挑戦状を開けません。URLが途中で切れていないか確認してください。',
  newer: 'アプリを更新すると開けます。',
  empty: 'この挑戦状には出題できる生徒がいません。',
}

/** 挑戦状のタブ。届いたものと、作ったもの。 */
export const Challenges = () => {
  const received = useStore(receivedStore)
  const made = useStore(madeStore)
  const arrival = useStore(arrivalStore)
  const round = useStore(roundStore)
  const [pasting, setPasting] = useState(false)
  const [sharing, setSharing] = useState<Opened>()
  return (
    <>
      <div className={css.lists}>
        <SectionHead>届いた挑戦状</SectionHead>
        {received.map((item) => (
          <ListRow
            key={item.code}
            title={titleOf(item)}
            note={[item.author, `${item.count}問`].filter(Boolean).join('・')}
            count={item.score && `${item.score.correct} / ${item.score.total}`}
            onClick={() => void openChallenge(item.code)}
          />
        ))}
        <Button variant="plain" size="md" onClick={() => setPasting(true)}>
          URLを貼り付ける
        </Button>
        <SectionHead>作ったクイズ</SectionHead>
        {made.map((quiz) => (
          <ListRow
            key={quiz.id}
            title={quiz.title || '無題のクイズ'}
            note={`${quiz.q.length}問`}
            onClick={() => go('maker', quiz.id)}
          />
        ))}
        <Button variant="plain" size="md" onClick={() => go('maker', newId())}>
          クイズを作る
        </Button>
      </div>
      {isUnfinished(round) && challengeOf(round) && (
        <ActionBar>
          <ResumeButton variant="secondary" size="lg" />
        </ActionBar>
      )}
      {pasting && <PasteWindow onClose={() => setPasting(false)} />}
      {typeof arrival === 'string' ? (
        <Window
          open
          title="挑戦状"
          onClose={closeArrival}
          actions={
            <Button variant="secondary" onClick={closeArrival}>
              閉じる
            </Button>
          }
        >
          <p>{FAILURES[arrival]}</p>
        </Window>
      ) : (
        arrival && (
          <ArrivalWindow
            arrival={arrival}
            onShare={() => {
              closeArrival()
              setSharing(arrival)
            }}
          />
        )
      )}
      {sharing && (
        <InviteWindow {...sharing} onClose={() => setSharing(undefined)} />
      )}
    </>
  )
}

const PasteWindow = ({ onClose }: { onClose: () => void }) => {
  const [text, setText] = useState('')
  const [error, setError] = useState<string>()
  const submit = () => {
    const code = findChallengeCode(text)
    if (code === null) {
      setError('挑戦状のURLが見つかりません')
      return
    }
    onClose()
    void openChallenge(code)
  }
  return (
    <Window
      open
      title="URLを貼り付ける"
      onClose={onClose}
      actions={
        <Button variant="secondary" onClick={submit}>
          開く
        </Button>
      }
    >
      <TextField
        label="挑戦状のURL"
        autoFocus
        inputMode="url"
        value={text}
        onChange={(value) => {
          setText(value)
          setError(undefined)
        }}
        onSubmit={submit}
        error={error}
      />
    </Window>
  )
}

const ArrivalWindow = ({
  arrival: { code, challenge, missing, replaced, unreadable },
  onShare,
}: {
  arrival: Opened
  onShare: () => void
}) => {
  const showToast = useToast()
  const editCopy = useEditCopy()
  const round = useStore(roundStore)
  const { author, desc, q } = challenge
  const notes = [
    missing > 0 && `${missing}問は生徒のデータがないため出題されません。`,
    replaced > 0 && `${replaced}問は一部の生徒や音声を差し替えて出題します。`,
    unreadable > 0 && `${unreadable}問は読み込めません。`,
    isUnfinished(round) && '途中のクイズは終了します。',
  ].filter(Boolean)
  return (
    <Window
      open
      title="挑戦状"
      onClose={closeArrival}
      actions={
        <>
          <Button variant="plain" size="md" onClick={closeArrival}>
            あとで
          </Button>
          <Button
            variant="secondary"
            onClick={() => {
              if (startChallenge(challenge, { code })) {
                closeArrival()
                go('quiz')
              }
            }}
          >
            挑戦する
          </Button>
        </>
      }
    >
      <div className={css.arrival}>
        <p className={css.title}>{titleOf(challenge)}</p>
        {desc && <p>{desc}</p>}
        <p>
          {summaryOf(q)}
          {author && (
            <>
              <br />
              作者 {author}
            </>
          )}
        </p>
        {notes.length > 0 && (
          <ul className={css.notes}>
            {notes.map((note) => (
              <li key={String(note)}>{note}</li>
            ))}
          </ul>
        )}
        <div className={css.buttons}>
          <Button variant="plain" onClick={onShare}>
            共有する
          </Button>
          <Button
            variant="plain"
            onClick={() => {
              closeArrival()
              editCopy(parseDraft(challenge), q.length)
            }}
          >
            編集する
          </Button>
          <Button
            variant="plain"
            onClick={() => {
              const undo = forgetReceived(code)
              closeArrival()
              showToast('一覧から削除しました', {
                action: { label: '元に戻す', onClick: undo },
              })
            }}
          >
            一覧から削除
          </Button>
        </div>
      </div>
    </Window>
  )
}
