import { useEffect, useState, type ReactNode } from 'react'

import { ActionBar } from '@/ui/ActionBar'
import { Background } from '@/ui/Background'
import { Button } from '@/ui/Button'
import { IconButton } from '@/ui/IconButton'
import { GearIcon } from '@/ui/icons'
import type { PlayStatus } from '@/ui/PlayButton'
import { ProgressBar } from '@/ui/ProgressBar'
import { Segment } from '@/ui/Segment'
import { TextField } from '@/ui/TextField'
import { Ticks, type TickState } from '@/ui/Ticks'
import { ToastProvider, useToast } from '@/ui/Toast'
import { TopBar } from '@/ui/TopBar'
import { VoicePlayer } from '@/ui/VoicePlayer'
import { Window } from '@/ui/Window'

import { SAMPLE_LEVELS } from './sample'
import css from './ShellSection.module.css'

const Group = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className={css.group} aria-label={title}>
    <h2 className={css.title}>{title}</h2>
    {children}
  </section>
)

/** `o` 正解、`x` 不正解、`n` 今の問題、`-` まだ */
const ticks = (text: string): TickState[] =>
  [...text].map(
    (char) =>
      (({ o: 'correct', x: 'wrong', n: 'current' }) as const)[char] ??
      'pending',
  )

const gear = <IconButton icon={<GearIcon />} label="設定" />

const ShellSection = () => (
  <ToastProvider>
    <Background />
    <TopBar title="クイズ" onBack={() => history.back()}>
      <span>
        <b>3</b> / 10
      </span>
      {gear}
    </TopBar>
    <main className={css.page}>
      <Quiz />
      <Group title="上の帯">
        <TopBar title="ブルアカタイトルコールクイズ">{gear}</TopBar>
        <TopBar title="とても長い画面の名前は途中で切る" onBack={() => {}}>
          <span>
            <b>100</b> / 100
          </span>
          {gear}
        </TopBar>
      </Group>
      <Group title="目盛り">
        <Ticks states={ticks('n---------')} />
        <Ticks states={ticks('oxx-------')} />
        <Ticks states={ticks('oxxooooxoo')} />
        <Ticks states={ticks('n')} />
        <Ticks states={ticks('ooxoxxon'.padEnd(20, '-'))} />
        <Ticks states={ticks('ooxoxxon'.padEnd(21, '-'))} />
      </Group>
      <Group title="声の再生">
        <VoicePlayer status="loading" onClick={() => {}}>
          このタイトルコールは誰？
        </VoicePlayer>
        <VoicePlayer
          status="playing"
          levels={SAMPLE_LEVELS}
          progress={0.7}
          onClick={() => {}}
        >
          正解！
        </VoicePlayer>
        <VoicePlayer status="failed" onClick={() => {}}>
          音声を再生できません
        </VoicePlayer>
        <VoicePlayer status="disabled" onClick={() => {}}>
          まだ音声がありません
        </VoicePlayer>
      </Group>
      <Bars />
      <Windows />
      <Toasts />
    </main>
    <Actions />
  </ToastProvider>
)

/** 了承済みの見本「クイズ」の上半分と同じ並び。再生は動く(音は出ない) */
const Quiz = () => {
  const [status, setStatus] = useState<PlayStatus>('idle')
  const [progress, setProgress] = useState(0)

  useEffect(() => {
    if (status === 'loading') {
      const timer = setTimeout(() => setStatus('playing'), 800)
      return () => clearTimeout(timer)
    }
    if (status !== 'playing') return
    const start = performance.now()
    let frame = requestAnimationFrame(function tick(now) {
      const ratio = Math.min((now - start) / 1500, 1)
      setProgress(ratio)
      if (ratio === 1) setStatus('idle')
      else frame = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(frame)
  }, [status])

  return (
    <section className={css.quiz} aria-label="クイズ">
      <Ticks states={ticks('oxn-------')} />
      <VoicePlayer
        status={status}
        progress={progress}
        onClick={() => setStatus(status === 'playing' ? 'idle' : 'loading')}
      >
        このタイトルコールは誰？
      </VoicePlayer>
    </section>
  )
}

const Bars = () => {
  const [value, setValue] = useState(88)
  return (
    <Group title="進み具合の棒">
      <ProgressBar label="正解した生徒" value={value} max={148} count />
      <div className={css.buttons}>
        <Button variant="plain" onClick={() => setValue(0)}>
          0 にする
        </Button>
        <Button
          variant="plain"
          onClick={() => setValue(Math.min(value + 20, 148))}
        >
          20 進める
        </Button>
      </div>
      <ProgressBar label="読み込み中" />
      <ProgressBar
        label="生徒全員のタイトルコールの音声を保存"
        value={120}
        max={282}
        count
        error="通信が切れました。もう一度お試しください。"
      />
    </Group>
  )
}

const Windows = () => {
  const [opened, setOpened] = useState<'short' | 'long' | 'form'>()
  const [code, setCode] = useState('')
  const showToast = useToast()
  const close = () => setOpened(undefined)
  return (
    <Group title="ウィンドウ">
      <div className={css.buttons}>
        <Button variant="plain" onClick={() => setOpened('short')}>
          短いウィンドウ
        </Button>
        <Button variant="plain" onClick={() => setOpened('long')}>
          長いウィンドウ
        </Button>
        <Button variant="plain" onClick={() => setOpened('form')}>
          入力のウィンドウ
        </Button>
      </div>
      <Window
        open={opened === 'short'}
        title="記録の削除"
        onClose={close}
        actions={
          <Button variant="secondary" onClick={close}>
            OK
          </Button>
        }
      >
        <p>すべての記録を削除しました。</p>
      </Window>
      <Window open={opened === 'long'} title="お知らせ" onClose={close}>
        {Array.from({ length: 30 }, (_, index) => (
          <p key={index}>
            {index + 1}件目のお知らせです。中身だけがスクロールします。
          </p>
        ))}
      </Window>
      <Window
        open={opened === 'form'}
        title="データの引き継ぎ"
        onClose={close}
        actions={
          <>
            <Button variant="plain" onClick={() => showToast('コピーしました')}>
              コピー
            </Button>
            <Button variant="secondary" onClick={close}>
              OK
            </Button>
          </>
        }
      >
        <TextField label="引き継ぎコード" value={code} onChange={setCode} />
      </Window>
    </Group>
  )
}

const Toasts = () => {
  const showToast = useToast()
  return (
    <Group title="知らせ">
      <div className={css.buttons}>
        <Button variant="plain" onClick={() => showToast('保存しました')}>
          ふつう
        </Button>
        <Button
          variant="plain"
          onClick={() =>
            showToast('記録を1件削除しました', {
              action: {
                label: '元に戻す',
                onClick: () => showToast('元に戻しました'),
              },
            })
          }
        >
          操作付き
        </Button>
        <Button
          variant="plain"
          onClick={() =>
            showToast(
              '音声を読み込めませんでした。通信の状態を確かめてください。',
              { failed: true },
            )
          }
        >
          失敗
        </Button>
      </div>
    </Group>
  )
}

const Actions = () => {
  const [kind, setKind] = useState<'answering' | 'answered' | 'start'>(
    'answering',
  )
  return (
    <>
      <div className={css.kinds}>
        <Segment
          label="操作欄の中身"
          options={[
            { value: 'answering', label: '回答前' },
            { value: 'answered', label: '回答後' },
            { value: 'start', label: '開始' },
          ]}
          value={kind}
          onChange={setKind}
        />
      </div>
      <ActionBar>
        {kind === 'start' ? (
          <Button variant="primary" size="lg">
            クイズ開始
          </Button>
        ) : (
          <>
            <Button variant="secondary">もう一度聴く</Button>
            <Button variant="primary" disabled={kind === 'answering'}>
              {kind === 'answering' ? '次へ' : '次の問題へ'}
            </Button>
          </>
        )}
      </ActionBar>
    </>
  )
}

export default ShellSection
