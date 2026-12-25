import { useState, type ReactNode } from 'react'

import { Background } from '@/ui/Background'
import { Badge } from '@/ui/Badge'
import { Button } from '@/ui/Button'
import { CheckBox } from '@/ui/CheckBox'
import { FactRow } from '@/ui/FactRow'
import { GoalRow } from '@/ui/GoalRow'
import { IconButton } from '@/ui/IconButton'
import { CloseIcon, GearIcon, RetryIcon } from '@/ui/icons'
import { ListRow } from '@/ui/ListRow'
import { NameField } from '@/ui/NameField'
import { NotifyDot } from '@/ui/NotifyDot'
import { SectionHead } from '@/ui/SectionHead'
import { Segment } from '@/ui/Segment'
import { Stepper } from '@/ui/Stepper'
import { TextField } from '@/ui/TextField'
import { ToggleGroup } from '@/ui/ToggleGroup'

import css from './ControlsSection.module.css'
import { useSampleStudents } from './sample'

const Group = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className={css.group} aria-label={title}>
    <h2 className={css.title}>{title}</h2>
    {children}
  </section>
)

const ControlsSection = () => (
  <>
    <Background />
    <main className={css.page}>
      <Setup />
      <Buttons />
      <Switches />
      <Fields />
      <Rows />
      <Marks />
    </main>
  </>
)

/** 了承済みの見本「出題の準備」と同じ並び */
const Setup = () => {
  const [level, setLevel] = useState<'normal' | 'hard' | 'lunatic'>('normal')
  const [count, setCount] = useState(10)
  return (
    <section className={css.group} aria-label="出題の準備">
      <SectionHead>難易度</SectionHead>
      <Segment
        label="難易度"
        options={[
          { value: 'normal', label: 'Normal' },
          { value: 'hard', label: 'Hard' },
          { value: 'lunatic', label: 'Lunatic' },
        ]}
        value={level}
        onChange={setLevel}
        italic
      />
      <SectionHead>問題数</SectionHead>
      <Stepper
        label="問題数"
        value={count}
        min={1}
        max={37}
        onChange={setCount}
      />
      <ListRow
        title="生徒名簿"
        description="282人のタイトルコールを聴く"
        href="#roster"
      />
      <div className={css.window}>
        <SectionHead as="h3">状態</SectionHead>
        <div className={css.windowBody}>
          <dl>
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
        </div>
        <div className={css.pair}>
          <Button variant="plain">コピー</Button>
          <Button variant="secondary">OK</Button>
        </div>
      </div>
      <Button variant="primary" size="lg">
        クイズ開始
      </Button>
    </section>
  )
}

const VARIANTS = [
  { variant: 'primary', name: '次の問題へ' },
  { variant: 'secondary', name: 'もう一度聴く' },
  { variant: 'plain', name: 'スキップ' },
] as const

const Buttons = () => {
  const [pressed, setPressed] = useState(0)
  const press = () => setPressed((times) => times + 1)
  return (
    <Group title="Button と IconButton">
      {VARIANTS.map(({ variant, name }) => (
        <div key={variant} className={css.pair}>
          <Button variant={variant} onClick={press}>
            {name}
          </Button>
          <Button variant={variant} disabled>
            {name}
          </Button>
        </div>
      ))}
      <div className={css.line}>
        {(['lg', 'md', 'sm'] as const).map((size) => (
          <Button key={size} variant="secondary" size={size} onClick={press}>
            {size}
          </Button>
        ))}
      </div>
      <div className={css.line}>
        <Button variant="plain" onClick={press}>
          <RetryIcon width="22" />
          やり直す
        </Button>
        <IconButton icon={<GearIcon />} label="設定" onClick={press} />
        <IconButton icon={<CloseIcon />} label="閉じる" disabled />
        <span>
          押した回数 <output>{pressed}</output>
        </span>
      </div>
      <div className={css.window}>
        <div className={css.pair}>
          <Button variant="plain" onClick={press}>
            ウィンドウの中
          </Button>
          <Button variant="plain" disabled>
            ウィンドウの中
          </Button>
        </div>
      </div>
    </Group>
  )
}

const Switches = () => {
  const [kind, setKind] = useState<'all' | 'normal' | 'costume'>('all')
  const [kinds, setKinds] = useState<('normal' | 'costume' | 'collab')[]>([
    'normal',
    'costume',
  ])
  const [count, setCount] = useState(1)
  const [visible, setVisible] = useState(true)
  const [checked, setChecked] = useState(true)
  return (
    <Group title="Segment・ToggleGroup・CheckBox・Stepper">
      <Segment
        label="表示する生徒"
        options={[
          { value: 'all', label: 'すべて' },
          { value: 'normal', label: '通常' },
          { value: 'costume', label: '別衣装' },
        ]}
        value={kind}
        onChange={setKind}
      />
      <ToggleGroup
        label="出題する種類"
        options={[
          { value: 'normal', label: '通常' },
          { value: 'costume', label: '別衣装' },
          { value: 'collab', label: 'コラボ' },
        ]}
        value={kinds}
        onChange={setKinds}
      />
      <div className={css.line}>
        <CheckBox label="選んだ" checked={checked} onChange={setChecked} />
        <CheckBox
          label="選んでいない"
          checked={!checked}
          onChange={() => setChecked(!checked)}
        />
        <CheckBox label="薄い" checked={false} onChange={() => {}} implied />
      </div>
      {visible && (
        <Stepper
          label="人数"
          value={count}
          min={1}
          max={148}
          onChange={setCount}
        />
      )}
      <div className={css.line}>
        <Button variant="plain" onClick={() => setVisible(!visible)}>
          Stepper を{visible ? 'しまう' : '出す'}
        </Button>
        <span>
          いまの値 <output>{count}</output>
        </span>
      </div>
    </Group>
  )
}

/** ひらがなでもカタカナでも探せるようにする。部品一覧だけの簡単な絞り込み */
const toKatakana = (text: string) =>
  text.replace(/[ぁ-ゖ]/g, (char) =>
    String.fromCharCode(char.charCodeAt(0) + 0x60),
  )

const Fields = () => {
  const students = useSampleStudents()
  const [query, setQuery] = useState('')
  const [url, setUrl] = useState('ミカ')
  const [name, setName] = useState('')
  const [bareName, setBareName] = useState('')
  const [answer, setAnswer] = useState('なし')
  const candidates = name
    ? students.filter((student) => student.name.includes(toKatakana(name)))
    : []
  return (
    <Group title="TextField と NameField">
      <TextField
        label="生徒の名前"
        hideLabel
        search
        placeholder="生徒の名前"
        value={query}
        onChange={setQuery}
        onSubmit={() => setAnswer(`検索「${query}」`)}
      />
      <TextField
        label="挑戦状の URL"
        value={url}
        onChange={setUrl}
        error={url.startsWith('http') ? undefined : 'URL を貼り付けてください'}
      />
      <TextField
        label="同期の ID（無効）"
        value="オフラインです"
        onChange={() => {}}
        disabled
      />
      <TextField
        label="検索（無効）"
        hideLabel
        search
        placeholder="生徒の名前"
        value=""
        onChange={() => {}}
        disabled
      />
      <NameField
        label="名前で答える"
        placeholder="例: ひな"
        value={name}
        onChange={setName}
        candidates={candidates}
        onSelect={(candidate) => {
          setName(candidate.name)
          setAnswer(`選択「${candidate.name}」`)
        }}
        onSubmit={() => setAnswer(`送信「${name}」`)}
      />
      <NameField
        label="名前で答える（候補なし）"
        value={bareName}
        onChange={setBareName}
        onSelect={() => {}}
        onSubmit={() => setAnswer(`送信「${bareName}」`)}
      />
      <p>
        最後の操作 <output>{answer}</output>
      </p>
    </Group>
  )
}

const Rows = () => {
  const [opened, setOpened] = useState(0)
  return (
    <Group title="ListRow・FactRow・GoalRow">
      <ListRow
        title="届いた挑戦状"
        description="貼り付けて受け取ることもできます"
        count={3}
        onClick={() => setOpened((times) => times + 1)}
      />
      <ListRow title="設定" href="#settings" />
      <ListRow
        title="つづきから"
        description="保存したクイズがありません"
        disabled
        onClick={() => {}}
      />
      <div className={css.window}>
        <dl>
          <FactRow label="開いた回数" value={`${opened}回`} />
          <FactRow
            label="同期の ID"
            value="0f3c9a6e-5b0d-4c55-9a53-1f0b7f3f2a77"
          />
        </dl>
        <ul className={css.goals}>
          <GoalRow goal="最後まで回答する" done />
          <GoalRow goal="全問正解する" done={false} />
        </ul>
      </div>
    </Group>
  )
}

const Marks = () => (
  <Group title="Badge・NotifyDot">
    <div className={css.line}>
      <Badge variant="info">新規</Badge>
      <Badge variant="done">済み</Badge>
      <Badge variant="strong">おすすめ</Badge>
    </div>
    <div className={css.notified}>
      <ListRow title="お知らせ" href="#news" />
      <span className={css.corner}>
        <NotifyDot />
      </span>
    </div>
  </Group>
)

export default ControlsSection
