import { useRef, useState, type ChangeEvent } from 'react'

import { isCleared } from '@/core/records'
import { totalsStore } from '@/state/records'
import {
  addRecords,
  exportRecords,
  parseRecordsText,
  type LoadedRecords,
} from '@/state/recordsFile'
import { linkStore, startFromZero } from '@/state/sync'
import { useStore } from '@/store'
import { Button } from '@/ui/Button'
import { ConfirmWindow } from '@/ui/ConfirmWindow'
import { FactRow } from '@/ui/FactRow'
import { TextField } from '@/ui/TextField'
import { useToast } from '@/ui/Toast'
import { Window } from '@/ui/Window'

import { useRoll } from './roll'
import css from './Settings.module.css'

/** 正解した生徒の数。声を出題できる人だけを数える。 */
export const useRecordSummary = () => {
  const { voiced } = useRoll()
  const totals = useStore(totalsStore)
  const cleared = voiced.filter(({ id }) => isCleared(totals.get(id)))
  return `${cleared.length} / ${voiced.length}人`
}

export const RecordsWindow = ({ onClose }: { onClose: () => void }) => {
  const summary = useRecordSummary()
  const { names } = useRoll()
  const showToast = useToast()
  const [confirming, setConfirming] = useState(false)
  const [loading, setLoading] = useState(false)
  /** 読んだ記録。合わせてよいか、確かめている間だけある。 */
  const [loaded, setLoaded] = useState<LoadedRecords>()
  const { passphrase } = useStore(linkStore)
  const close = () => setConfirming(false)
  const closeLoaded = () => setLoaded(undefined)

  const add = ({ records, count }: LoadedRecords) => {
    closeLoaded()
    if (addRecords(records)) {
      showToast(`${count}人の記録を読み込みました`)
    } else {
      showToast('アプリを更新してから読み込んでください', { failed: true })
    }
  }

  return (
    <>
      <Window open title="記録" onClose={onClose}>
        <div className={css.window}>
          <dl className={css.facts}>
            <FactRow label="正解した生徒" value={summary} />
          </dl>
          <div className={css.buttons}>
            <Button variant="secondary" size="sm" onClick={exportRecords}>
              書き出す
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setLoading(true)}
            >
              読み込む
            </Button>
            <Button variant="plain" onClick={() => setConfirming(true)}>
              0に戻す
            </Button>
          </div>
        </div>
      </Window>
      <ConfirmWindow
        open={confirming}
        title="記録を0に戻す"
        action="0に戻す"
        onConfirm={() => {
          void startFromZero()
          close()
          showToast('記録を0に戻しました')
        }}
        onClose={close}
      >
        <p>
          {passphrase ? (
            <>
              同期中のすべての端末の
              <wbr />
              記録を削除しますか？
            </>
          ) : (
            '記録をすべて削除しますか？'
          )}
          <br />
          元に戻せません。
        </p>
      </ConfirmWindow>
      {loading && (
        <LoadWindow
          onLoad={(records) => {
            setLoading(false)
            setLoaded(records)
          }}
          onClose={() => setLoading(false)}
        />
      )}
      {loaded && (
        <ConfirmWindow
          title="記録の読み込み"
          action="読み込む"
          onConfirm={() => add(loaded)}
          onClose={closeLoaded}
        >
          <p>
            {loaded.count}人の記録を
            <wbr />
            今の記録に追加しますか？
            <br />
            {passphrase && '同期中の端末にも追加されます。'}
            元に戻せません。
          </p>
        </ConfirmWindow>
      )}
    </>
  )
}

/** 書き出したファイルか、2.x でコピーした文字から読む。 */
const LoadWindow = ({
  onLoad,
  onClose,
}: {
  onLoad: (records: LoadedRecords) => void
  onClose: () => void
}) => {
  const { names } = useRoll()
  const showToast = useToast()
  const inputRef = useRef<HTMLInputElement>(null)
  const [text, setText] = useState('')
  const [error, setError] = useState<string>()

  const loadFile = async ({ target }: ChangeEvent<HTMLInputElement>) => {
    const text = await target.files?.[0]?.text().catch(() => '')
    // 同じファイルを続けて選んでも、もう一度読めるようにする
    target.value = ''
    if (text !== undefined) {
      const result = parseRecordsText(text, names)
      if (typeof result === 'string') {
        showToast(result, { failed: true })
      } else {
        onLoad(result)
      }
    }
  }

  const loadText = () => {
    const result = parseRecordsText(text, names)
    if (typeof result === 'string') {
      setError(result)
    } else {
      onLoad(result)
    }
  }

  return (
    <Window
      open
      title="記録の読み込み"
      onClose={onClose}
      actions={
        <Button
          variant="secondary"
          disabled={text.trim() === ''}
          onClick={loadText}
        >
          読み込む
        </Button>
      }
    >
      <div className={css.window}>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => inputRef.current?.click()}
        >
          ファイルを選ぶ
        </Button>
        <input
          ref={inputRef}
          type="file"
          accept=".json,application/json"
          aria-label="記録のファイル"
          hidden
          onChange={(event) => void loadFile(event)}
        />
        <TextField
          label="コピーした記録を貼り付ける"
          value={text}
          onChange={(value) => {
            setText(value)
            setError(undefined)
          }}
          error={error}
        />
      </div>
    </Window>
  )
}
