import { useState, type FormEvent } from 'react'
import { flushSync } from 'react-dom'

import { formatPassphrase } from '@/core/passphrase'
import { offerToSave } from '@/platform/passwords'
import { copyText } from '@/platform/share'
import {
  deleteCloud,
  issuePassphrase,
  joinWith,
  linkStore,
  quitSync,
  rotatePassphrase,
  syncNow,
  syncStatusStore,
  type SyncStatus,
} from '@/state/sync'
import { useStore } from '@/store'
import { Button } from '@/ui/Button'
import { CheckBox } from '@/ui/CheckBox'
import { FactRow } from '@/ui/FactRow'
import { SecretField } from '@/ui/SecretField'
import { SectionHead } from '@/ui/SectionHead'
import { useToast } from '@/ui/Toast'
import { Window } from '@/ui/Window'

import css from './Settings.module.css'

const STATUS: Partial<Record<SyncStatus, string>> = {
  failed: '通信できませんでした。あとで自動的に同期します。',
  busy: '混み合っています。あとで自動的に同期します。',
  unknown: 'この合言葉の記録が見つかりません。',
  newer: 'アプリを更新すると同期できます。',
}

const ENDED = {
  moved: 'ほかの端末で合言葉が変更されました。新しい合言葉を入れてください。',
  deleted: 'クラウドの記録は消されました。この端末の記録は残っています。',
}

const JOIN_ERRORS: Record<string, string> = {
  malformed: '合言葉は16文字です',
  moved: 'この合言葉は変更されています',
  deleted: 'この合言葉の記録は消されています',
  unknown: 'この合言葉の記録は見つかりません',
  newer: 'アプリを更新してください',
  busy: '時間をおいて試してください',
  failed: '通信できませんでした',
}

const timeOf = (at: number) =>
  new Date(at).toLocaleString('ja-JP', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })

type Opened = 'join' | 'passphrase' | 'rotate' | 'quit'

export const Sync = () => {
  const { passphrase, ended, lastSyncAt } = useStore(linkStore)
  const status = useStore(syncStatusStore)
  const [opened, setOpened] = useState<Opened>()
  const close = () => setOpened(undefined)
  const note = passphrase ? STATUS[status] : ended && ENDED[ended]

  return (
    <section className={css.section}>
      <SectionHead>同期</SectionHead>
      {passphrase && (
        <dl className={css.facts}>
          <FactRow
            label="最後の同期"
            value={
              status === 'syncing'
                ? '同期中'
                : lastSyncAt
                  ? timeOf(lastSyncAt)
                  : '—'
            }
          />
        </dl>
      )}
      {!passphrase && !ended && (
        <p className={css.note}>ほかの端末と記録を同期できます。</p>
      )}
      <p role="status" className={css.note} hidden={!note}>
        {note}
      </p>
      <div className={css.buttons}>
        {passphrase ? (
          <>
            <Button
              variant="plain"
              disabled={status === 'syncing'}
              onClick={() => void syncNow()}
            >
              今すぐ同期
            </Button>
            <Button variant="plain" onClick={() => setOpened('passphrase')}>
              合言葉
            </Button>
            <Button variant="plain" onClick={() => setOpened('quit')}>
              同期をやめる
            </Button>
          </>
        ) : (
          <>
            <Button
              variant="plain"
              onClick={() => {
                void issuePassphrase()
                setOpened('passphrase')
              }}
            >
              合言葉を発行する
            </Button>
            <Button variant="plain" onClick={() => setOpened('join')}>
              合言葉を入れる
            </Button>
          </>
        )}
      </div>
      {/* 閉じたら欄ごと外す。残すと、パスワード管理が見えない欄に反応する */}
      {opened === 'join' && <JoinWindow onClose={close} />}
      {opened === 'passphrase' && passphrase && (
        <PassphraseWindow
          passphrase={passphrase}
          onClose={close}
          onRotate={() => setOpened('rotate')}
        />
      )}
      {opened === 'rotate' && (
        <RotateWindow onClose={close} onDone={() => setOpened('passphrase')} />
      )}
      {opened === 'quit' && <QuitWindow onClose={close} />}
    </section>
  )
}

type WindowProps = { onClose: () => void }

const JoinWindow = ({ onClose }: WindowProps) => {
  const showToast = useToast()
  const [text, setText] = useState('')
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)

  const join = async (event: FormEvent) => {
    event.preventDefault()
    if (busy) {
      return
    }
    setBusy(true)
    const problem = await joinWith(text)
    setBusy(false)
    if (problem) {
      setError(JOIN_ERRORS[problem])
    } else {
      showToast('同期を始めました')
      onClose()
    }
  }

  return (
    <Window
      open
      title="合言葉を入れる"
      onClose={onClose}
      actions={
        <Button variant="secondary" type="submit" form="join" disabled={busy}>
          {busy ? '確認中' : '同期を始める'}
        </Button>
      }
    >
      <form id="join" onSubmit={(event) => void join(event)}>
        <SecretField
          label="合言葉"
          placeholder="XXXX-XXXX-XXXX-XXXX"
          value={text}
          onChange={(value) => {
            setText(value)
            setError(undefined)
          }}
          error={error}
        />
      </form>
    </Window>
  )
}

const PassphraseWindow = ({
  passphrase,
  onClose,
  onRotate,
}: WindowProps & { passphrase: string; onRotate: () => void }) => {
  const showToast = useToast()
  const [saved, setSaved] = useState(false)
  const shown = formatPassphrase(passphrase)

  const saveToBrowser = async (event: FormEvent) => {
    event.preventDefault()
    // ブラウザは、欄が画面から消えたのを見て保存を勧める
    if (!(await offerToSave(shown, () => flushSync(() => setSaved(true))))) {
      showToast('通信できませんでした', { failed: true })
    }
  }

  return (
    <Window open title="合言葉" onClose={onClose}>
      <div className={css.window}>
        <p>
          ほかの端末で入れると記録が同期されます。
          <br />
          他人には教えないでください。
        </p>
        {saved ? (
          <SecretField plain label="合言葉" value={shown} />
        ) : (
          <form id="passphrase" onSubmit={(event) => void saveToBrowser(event)}>
            <SecretField label="合言葉" value={shown} />
          </form>
        )}
        <div className={css.buttons}>
          <Button
            variant="plain"
            onClick={async () => {
              const copied = await copyText(shown)
              showToast(copied ? 'コピーしました' : 'コピーできませんでした', {
                failed: !copied,
              })
            }}
          >
            コピー
          </Button>
          <Button
            variant="plain"
            type="submit"
            form="passphrase"
            disabled={saved}
          >
            パスワードに保存
          </Button>
          <Button variant="plain" onClick={onRotate}>
            作り直す
          </Button>
        </div>
      </div>
    </Window>
  )
}

const RotateWindow = ({
  onClose,
  onDone,
}: WindowProps & { onDone: () => void }) => {
  const showToast = useToast()
  const [busy, setBusy] = useState(false)

  const rotate = async () => {
    setBusy(true)
    const done = await rotatePassphrase()
    setBusy(false)
    if (done) {
      showToast('合言葉を作り直しました')
      onDone()
    } else {
      showToast('オンラインになったら作り直します', { failed: true })
      onClose()
    }
  }

  return (
    <Window
      open
      title="合言葉を作り直す"
      onClose={onClose}
      actions={
        <>
          <Button variant="plain" size="md" onClick={onClose}>
            キャンセル
          </Button>
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => void rotate()}
          >
            作り直す
          </Button>
        </>
      }
    >
      <p>
        今の合言葉は使えなくなります。
        <br />
        ほかの端末でも入れ直してください。
      </p>
    </Window>
  )
}

const QuitWindow = ({ onClose }: WindowProps) => {
  const showToast = useToast()
  const [deletes, setDeletes] = useState(false)
  const [busy, setBusy] = useState(false)

  const quit = async () => {
    setBusy(true)
    const done = deletes ? await deleteCloud() : (quitSync(), true)
    setBusy(false)
    if (done) {
      showToast('同期をやめました')
      onClose()
    } else {
      showToast('通信できないため消せませんでした', { failed: true })
    }
  }

  return (
    <Window
      open
      title="同期をやめる"
      onClose={onClose}
      actions={
        <>
          <Button variant="plain" size="md" onClick={onClose}>
            キャンセル
          </Button>
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => void quit()}
          >
            同期をやめる
          </Button>
        </>
      }
    >
      <div className={css.window}>
        <p>
          この端末の記録は残ります。
          <br />
          再開するには合言葉が必要です。
        </p>
        <CheckBox
          label="クラウドの記録も消す"
          checked={deletes}
          onChange={setDeletes}
        />
        {deletes && (
          <p>
            ほかの端末の同期も止まります。
            <br />
            元に戻せません。
          </p>
        )}
      </div>
    </Window>
  )
}
