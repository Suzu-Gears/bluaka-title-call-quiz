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
import { ConfirmWindow } from '@/ui/ConfirmWindow'
import { FactRow } from '@/ui/FactRow'
import { SecretField } from '@/ui/SecretField'
import { useToast } from '@/ui/Toast'
import { Window } from '@/ui/Window'

import css from './Settings.module.css'
import { SyncHelp, type HelpTopic } from './SyncHelp'

const STATUS: Partial<Record<SyncStatus, string>> = {
  failed: '通信できませんでした。あとで自動的に同期します。',
  busy: '混み合っています。あとで自動的に同期します。',
  unknown: '同期コードの記録が見つかりません。',
  newer: 'アプリを更新すると同期できます。',
}

const ENDED = {
  moved: (
    <>
      ほかの端末で
      <wbr />
      同期コードが再発行されました。
      <wbr />
      新しい同期コードを入力すると、
      <wbr />
      同期を再開できます。
    </>
  ),
  deleted:
    'クラウドの記録は削除されました。この端末の記録は削除されていません。',
}

const JOIN_ERRORS: Record<string, string> = {
  malformed: '同期コードが正しくありません',
  moved: 'この同期コードは再発行されたため使えません',
  deleted: 'この同期コードの記録は削除されています',
  unknown: 'この同期コードの記録は見つかりません',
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

/** 設定の一覧に出す、同期の状態。 */
export const useSyncSummary = () => {
  const { passphrase, ended, lastSyncAt } = useStore(linkStore)
  const status = useStore(syncStatusStore)
  if (!passphrase) return ended ? '停止中' : 'オフ'
  if (status === 'syncing') return '同期中'
  if (STATUS[status]) return '同期できていません'
  return `最後の同期 ${lastSyncAt ? timeOf(lastSyncAt) : '—'}`
}

type WindowProps = { onClose: () => void; onHelp: () => void }

export const SyncWindow = ({ onClose }: Pick<WindowProps, 'onClose'>) => {
  const { passphrase, ended, lastSyncAt } = useStore(linkStore)
  const status = useStore(syncStatusStore)
  const [opened, setOpened] = useState<Opened>()
  const [helpTopics, setHelpTopics] = useState<HelpTopic[]>()
  const close = () => setOpened(undefined)
  const note = passphrase ? STATUS[status] : ended && ENDED[ended]

  // ほかの端末で再発行されたときに「発行」を押すと、別の記録に分かれる。
  // 「入力」を先に置き、「発行」は控えめにする
  const moved = ended === 'moved'
  const issueButton = (
    <Button
      variant={moved ? 'plain' : 'secondary'}
      size="sm"
      onClick={() => {
        void issuePassphrase()
        setOpened('passphrase')
      }}
    >
      同期コードを発行
    </Button>
  )
  const joinButton = (
    <Button variant="secondary" size="sm" onClick={() => setOpened('join')}>
      同期コードを入力
    </Button>
  )

  return (
    <>
      <Window
        open
        title="同期"
        onClose={onClose}
        onHelp={() =>
          setHelpTopics(['start', 'scope', 'merge', 'rotate', 'quit'])
        }
      >
        <div className={css.window}>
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
                  variant="secondary"
                  size="sm"
                  disabled={status === 'syncing'}
                  onClick={() => void syncNow()}
                >
                  今すぐ同期
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setOpened('passphrase')}
                >
                  同期コード
                </Button>
                <Button variant="plain" onClick={() => setOpened('quit')}>
                  同期をやめる
                </Button>
              </>
            ) : (
              <>
                {moved ? joinButton : issueButton}
                {moved ? issueButton : joinButton}
              </>
            )}
          </div>
        </div>
      </Window>
      {/* 閉じたら欄ごと外す。残すと、パスワード管理が見えない欄に反応する */}
      {opened === 'join' && (
        <JoinWindow onClose={close} onHelp={() => setHelpTopics(['merge'])} />
      )}
      {opened === 'passphrase' && passphrase && (
        <PassphraseWindow
          passphrase={passphrase}
          onClose={close}
          onHelp={() => setHelpTopics(['start', 'rotate'])}
          onRotate={() => setOpened('rotate')}
        />
      )}
      {opened === 'rotate' && (
        <RotateWindow
          onClose={close}
          onHelp={() => setHelpTopics(['rotate'])}
          onDone={() => setOpened('passphrase')}
        />
      )}
      {opened === 'quit' && (
        <QuitWindow onClose={close} onHelp={() => setHelpTopics(['quit'])} />
      )}
      {helpTopics && (
        <SyncHelp
          topics={helpTopics}
          onClose={() => setHelpTopics(undefined)}
        />
      )}
    </>
  )
}

const JoinWindow = ({ onClose, onHelp }: WindowProps) => {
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
      title="同期コードを入力"
      onClose={onClose}
      onHelp={onHelp}
      actions={
        <Button variant="secondary" type="submit" form="join" disabled={busy}>
          {busy ? '確認中' : '同期を始める'}
        </Button>
      }
    >
      <form id="join" onSubmit={(event) => void join(event)}>
        <SecretField
          label="同期コード"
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
  onHelp,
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
    <Window open title="同期コード" onClose={onClose} onHelp={onHelp}>
      <div className={css.window}>
        <p>
          ほかの端末で入力すると
          <wbr />
          記録が同期されます。
          <br />
          他人には教えないでください。
        </p>
        {saved ? (
          <SecretField plain label="同期コード" value={shown} />
        ) : (
          <form id="passphrase" onSubmit={(event) => void saveToBrowser(event)}>
            <SecretField label="同期コード" value={shown} />
          </form>
        )}
        <div className={css.buttons}>
          <Button
            variant="secondary"
            size="sm"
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
            variant="secondary"
            size="sm"
            type="submit"
            form="passphrase"
            disabled={saved}
          >
            パスワードに保存
          </Button>
          <Button variant="plain" onClick={onRotate}>
            再発行
          </Button>
        </div>
      </div>
    </Window>
  )
}

const RotateWindow = ({
  onClose,
  onHelp,
  onDone,
}: WindowProps & { onDone: () => void }) => {
  const showToast = useToast()
  const [busy, setBusy] = useState(false)

  const rotate = async () => {
    setBusy(true)
    const done = await rotatePassphrase()
    setBusy(false)
    if (done) {
      showToast('同期コードを再発行しました')
      onDone()
    } else {
      showToast('オンラインになったら再発行します', { failed: true })
      onClose()
    }
  }

  return (
    <ConfirmWindow
      title="同期コードを再発行"
      action="再発行"
      disabled={busy}
      cancelDisabled={busy}
      onConfirm={() => void rotate()}
      onClose={onClose}
      onHelp={onHelp}
    >
      <p>
        記録は新しい同期コードに
        <wbr />
        引き継がれます。
        <br />
        現在の同期コードは
        <wbr />
        使えなくなります。
      </p>
      <p>
        再発行後は、
        <wbr />
        現在の同期コードを使用していた
        <wbr />
        ほかの端末で、
        <wbr />
        新しい同期コードを入力して
        <wbr />
        同期をし直してください。
      </p>
    </ConfirmWindow>
  )
}

const QuitWindow = ({ onClose, onHelp }: WindowProps) => {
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
      showToast('通信できないため削除できませんでした', { failed: true })
    }
  }

  return (
    <ConfirmWindow
      title="同期をやめる"
      action="同期をやめる"
      disabled={busy}
      cancelDisabled={busy}
      onConfirm={() => void quit()}
      onClose={onClose}
      onHelp={onHelp}
    >
      <p>
        この端末の記録は削除されません。
        {!deletes && (
          <>
            <br />
            再開するには同期コードが必要です。
          </>
        )}
      </p>
      <CheckBox
        label="クラウドの記録も削除"
        checked={deletes}
        onChange={setDeletes}
      />
      {deletes && (
        <p>
          ほかの端末の同期も停止します。
          <br />
          元に戻せません。
        </p>
      )}
    </ConfirmWindow>
  )
}
