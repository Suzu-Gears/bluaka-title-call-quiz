import { useState, type ReactNode } from 'react'

import { ActionBar } from '@/ui/ActionBar'
import { Background } from '@/ui/Background'
import { Badge } from '@/ui/Badge'
import { Button } from '@/ui/Button'
import { ChoiceCard, type ChoiceState } from '@/ui/ChoiceCard'
import { ChoiceGrid } from '@/ui/ChoiceGrid'
import { FactRow } from '@/ui/FactRow'
import { GoalRow } from '@/ui/GoalRow'
import { IconButton } from '@/ui/IconButton'
import { GearIcon } from '@/ui/icons'
import type { Judgement } from '@/ui/JudgeMark'
import { ListRow } from '@/ui/ListRow'
import { MissedList } from '@/ui/MissedList'
import { ModeName } from '@/ui/ModeName'
import { PickCard } from '@/ui/PickCard'
import { PickTray } from '@/ui/PickTray'
import type { PlayStatus } from '@/ui/PlayButton'
import { ProgressBar } from '@/ui/ProgressBar'
import { ResultCard } from '@/ui/ResultCard'
import { ResultGrid } from '@/ui/ResultGrid'
import { Roster } from '@/ui/Roster'
import { RosterCard } from '@/ui/RosterCard'
import { RosterTools } from '@/ui/RosterTools'
import { SectionHead } from '@/ui/SectionHead'
import { Segment } from '@/ui/Segment'
import { Stepper } from '@/ui/Stepper'
import { TextField } from '@/ui/TextField'
import { Ticks, type TickState } from '@/ui/Ticks'
import { TopBar } from '@/ui/TopBar'
import { VoicePlayer } from '@/ui/VoicePlayer'
import { Window } from '@/ui/Window'

import {
  pickByName,
  SAMPLE_LEVELS,
  useSampleStudents,
  type SampleStudent,
} from './sample'
import css from './ScreensSection.module.css'

const VIEWS = {
  question: '出題',
  answer: '答え合わせ',
  roster: '生徒リスト',
  pick: '生徒選択',
  setup: '準備',
  window: 'ウィンドウ',
  result: 'リザルト',
} as const

type View = keyof typeof VIEWS

const CHOICES = [
  'シロコ',
  'ヒナ',
  'ユウカ（パジャマ）',
  'カリン（バニーガール）',
]

const STUDENTS = [
  'ミカ',
  'ヒナ（ドレス）',
  'ハナコ（水着）',
  'シロコ＊テラー',
  'カリン（バニーガール）',
  'ハナエ（クリスマス）',
  'ネル（制服）',
  'アル',
  'サクラコ（アイドル）',
  'イオリ',
]

const noop = () => {}

const Page = ({
  title,
  side,
  children,
}: {
  title: string
  side?: ReactNode
  children: ReactNode
}) => (
  <>
    <Background />
    <TopBar title={title} onBack={() => history.back()}>
      {side}
      <IconButton icon={<GearIcon />} label="設定" />
    </TopBar>
    {children}
  </>
)

type QuizProps = {
  students: SampleStudent[]
  states: readonly ChoiceState[]
  ticks: readonly TickState[]
  voice: PlayStatus
  levels?: readonly number[]
  message: string
  actions: ReactNode
}

const Quiz = ({
  students,
  states,
  ticks,
  voice,
  levels,
  message,
  actions,
}: QuizProps) => (
  <Page
    title="クイズ"
    side={
      <span>
        <b>3</b> / 10
      </span>
    }
  >
    <div className={css.ticks}>
      <Ticks states={ticks} />
    </div>
    <div className={css.voice}>
      <VoicePlayer
        status={voice}
        levels={levels}
        progress={0.55}
        onClick={noop}
      >
        {message}
      </VoicePlayer>
    </div>
    <ChoiceGrid>
      {pickByName(students, CHOICES).map((student, index) => (
        <ChoiceCard
          key={student.id}
          {...student}
          state={states[index]}
          onClick={noop}
        />
      ))}
    </ChoiceGrid>
    <ActionBar>{actions}</ActionBar>
  </Page>
)

const PENDING = Array<TickState>(7).fill('pending')

const Question = ({ students }: { students: SampleStudent[] }) => (
  <Quiz
    students={students}
    states={['idle', 'selected', 'idle', 'idle']}
    ticks={['correct', 'wrong', 'current', ...PENDING]}
    voice="playing"
    message="このタイトルコールは誰？"
    actions={
      <>
        <Button variant="secondary">もう一度聴く</Button>
        <Button variant="primary" disabled>
          次へ
        </Button>
      </>
    }
  />
)

const Answer = ({ students }: { students: SampleStudent[] }) => (
  <Quiz
    students={students}
    states={['dimmed', 'correct', 'wrong', 'dimmed']}
    ticks={['correct', 'wrong', 'wrong', ...PENDING]}
    voice="playing"
    levels={SAMPLE_LEVELS}
    message="不正解…"
    actions={
      <>
        <Button variant="secondary">もう一度聴く</Button>
        <Button variant="primary">次の問題へ</Button>
      </>
    }
  />
)

const RosterView = ({ students }: { students: SampleStudent[] }) => {
  const [query, setQuery] = useState<string>()
  const [descending, setDescending] = useState(true)
  const [playing, setPlaying] = useState<number>()
  const shown = students.filter(({ name }) => name.includes(query ?? ''))
  const cards = [
    ...pickByName(shown, STUDENTS),
    ...shown.filter(({ name }) => !STUDENTS.includes(name)),
  ]
  return (
    <Page title="生徒リスト">
      <main className={css.roster}>
        <Roster
          order={shown.map(({ id }) => id).join()}
          tools={
            <RosterTools
              searching={query !== undefined}
              onSearch={() => setQuery(query === undefined ? '' : undefined)}
              filtered={false}
              onFilter={() => {}}
              sort="実装順"
              onSort={() => {}}
              descending={descending}
              onTurn={() => setDescending(!descending)}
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
                onChange={setQuery}
              />
            )
          }
          cards={(descending ? cards : [...cards].reverse()).map((student) => (
            <RosterCard
              key={student.id}
              {...student}
              current={student.id === playing}
              onClick={() => setPlaying(student.id)}
            />
          ))}
        />
      </main>
    </Page>
  )
}

const Pick = ({ students }: { students: SampleStudent[] }) => {
  const shown = pickByName(students, STUDENTS)
  const [picked, setPicked] = useState([
    'ミカ',
    'ヒナ（ドレス）',
    'カリン（バニーガール）',
  ])
  return (
    <Page title="生徒を選ぶ">
      <main className={css.pick}>
        <PickTray>
          {shown.map(({ id, name, image }) => (
            <PickCard
              key={id}
              name={name}
              image={image}
              order={picked.indexOf(name) + 1 || undefined}
              onClick={() =>
                setPicked((names) =>
                  names.includes(name)
                    ? names.filter((n) => n !== name)
                    : [...names, name],
                )
              }
            />
          ))}
        </PickTray>
      </main>
    </Page>
  )
}

const Setup = ({ openWindow = false }: { openWindow?: boolean }) => {
  const [level, setLevel] = useState<'normal' | 'hard' | 'lunatic'>('normal')
  const [count, setCount] = useState(10)
  const [open, setOpen] = useState(openWindow)
  return (
    <Page title="クイズ">
      <main className={css.setup}>
        <SectionHead>難易度</SectionHead>
        <Segment
          label="難易度"
          options={[
            { value: 'normal', label: <ModeName name="Normal" />, note: '4択' },
            {
              value: 'hard',
              label: <ModeName name="Hard" />,
              note: '名前入力',
            },
            {
              value: 'lunatic',
              label: <ModeName name="Lunatic" />,
              note: '候補なし',
            },
          ]}
          value={level}
          onChange={setLevel}
        />
        <SectionHead>問題数</SectionHead>
        <Stepper
          label="問題数"
          value={count}
          min={1}
          max={70}
          onChange={setCount}
        />
        <ProgressBar label="正解した生徒" value={88} max={148} count />
        <ListRow title="生徒リスト" href="?s=screens&v=roster" />
        <ListRow title="データの引き継ぎ" onClick={() => setOpen(true)} />
      </main>
      <ActionBar>
        <Button variant="primary" size="lg">
          クイズ開始
        </Button>
      </ActionBar>
      <Window
        open={open}
        title="データの引き継ぎ"
        onClose={() => setOpen(false)}
        actions={
          <>
            <Button variant="plain">コピー</Button>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              OK
            </Button>
          </>
        }
      >
        <SectionHead as="h3">状態</SectionHead>
        <dl className={css.facts}>
          <FactRow label="最後の同期" value="たった今" />
        </dl>
        <ul className={css.goals}>
          <GoalRow
            goal="最後まで回答する"
            done
            badge={<Badge variant="done">済み</Badge>}
          />
          <GoalRow
            goal="全問正解する"
            done={false}
            badge={<Badge variant="info">新規</Badge>}
          />
        </ul>
      </Window>
    </Page>
  )
}

const Result = ({ students }: { students: SampleStudent[] }) => {
  const [first, second, ...rest] = pickByName(students, STUDENTS)
  const card = (student: SampleStudent | undefined, result: Judgement) =>
    student && (
      <ResultCard
        key={student.id}
        {...student}
        result={result}
        onClick={noop}
      />
    )
  return (
    <Page title="リザルト">
      <main className={css.result}>
        <SectionHead>間違えた問題</SectionHead>
        <MissedList
          items={[
            {
              key: 0,
              correct: card(first, 'correct'),
              mine: card(second, 'wrong'),
            },
            {
              key: 1,
              correct: card(second, 'correct'),
              mine: <ResultCard name="スキップ" result="wrong" />,
            },
          ]}
        />
        <SectionHead>正解した問題</SectionHead>
        <ResultGrid>
          {rest.map((student) => card(student, 'correct'))}
        </ResultGrid>
      </main>
    </Page>
  )
}

/** 部品を組み合わせた画面の例。`?s=screens&v=answer` のように 1 つずつ出す。 */
const ScreensSection = () => {
  const students = useSampleStudents()
  const view = new URLSearchParams(location.search).get('v') as View | null
  switch (view) {
    case 'question':
      return <Question students={students} />
    case 'answer':
      return <Answer students={students} />
    case 'roster':
      return <RosterView students={students} />
    case 'pick':
      return <Pick students={students} />
    case 'setup':
      return <Setup />
    case 'window':
      return <Setup openWindow />
    case 'result':
      return <Result students={students} />
    default:
      return (
        <>
          <Background />
          <main className={css.setup}>
            {Object.entries(VIEWS).map(([key, title]) => (
              <ListRow key={key} title={title} href={`?s=screens&v=${key}`} />
            ))}
          </main>
        </>
      )
  }
}

export default ScreensSection
