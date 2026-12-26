import { useState, type ReactNode } from 'react'

import { ChoiceCard, type ChoiceState } from '@/ui/ChoiceCard'
import { ChoiceGrid } from '@/ui/ChoiceGrid'
import { JudgeMark } from '@/ui/JudgeMark'
import { MissedList } from '@/ui/MissedList'
import { PickCard } from '@/ui/PickCard'
import { PickTray } from '@/ui/PickTray'
import { QuestionRow } from '@/ui/QuestionRow'
import { ResultCard } from '@/ui/ResultCard'
import { ResultGrid } from '@/ui/ResultGrid'
import { Roster } from '@/ui/Roster'
import { RosterCard } from '@/ui/RosterCard'
import { SlotCard } from '@/ui/SlotCard'

import { pickByName, useSampleStudents, type SampleStudent } from './sample'
import css from './StudentsSection.module.css'

type Students = { students: SampleStudent[] }

const CHOICES = [
  'シロコ',
  'ヒナ',
  'ユウカ（パジャマ）',
  'カリン（バニーガール）',
]
const ANSWER = 'ヒナ'
const NAMES = [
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
const PICK_LIMIT = 4

const noop = () => {}

const Part = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className={css.part} aria-label={title}>
    <h2>{title}</h2>
    {children}
  </section>
)

/** 1 回目で選び、2 回目で答え合わせ。そのあとは聴き比べ。 */
const ChoiceDemo = ({ students }: Students) => {
  const [chosen, setChosen] = useState<string>()
  const [judged, setJudged] = useState(false)
  const [heard, setHeard] = useState<string>()

  const stateOf = (name: string): ChoiceState => {
    if (!judged) return name === chosen ? 'selected' : 'idle'
    if (name === ANSWER) return 'correct'
    return name === chosen ? 'wrong' : 'dimmed'
  }
  const press = (name: string) => {
    if (judged) setHeard(name)
    else if (name === chosen) setJudged(true)
    else setChosen(name)
  }

  return (
    <>
      <ChoiceGrid>
        {pickByName(students, CHOICES).map(({ id, name, image }) => (
          <ChoiceCard
            key={id}
            name={name}
            image={image}
            state={stateOf(name)}
            onClick={() => press(name)}
          />
        ))}
      </ChoiceGrid>
      <p role="status">
        {heard ? `聴き比べ: ${heard}` : '同じカードを2回押すと答え合わせ'}
      </p>
    </>
  )
}

const RosterDemo = ({ students }: Students) => {
  const [playing, setPlaying] = useState<number>()
  return (
    <Roster
      order=""
      tools={<p>検索と並べ替えを置く所</p>}
      cards={students.map(({ id, name, cv, image }) => (
        <RosterCard
          key={id}
          name={name}
          cv={cv}
          image={image}
          playing={id === playing}
          onClick={() => setPlaying(id === playing ? undefined : id)}
        />
      ))}
    />
  )
}

const PickDemo = ({ students }: Students) => {
  const [picked, setPicked] = useState<number[]>([])
  const toggle = (id: number) =>
    setPicked((ids) =>
      ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id],
    )
  return (
    <PickTray>
      {students.map(({ id, name, image }) => {
        const index = picked.indexOf(id)
        return (
          <PickCard
            key={id}
            name={name}
            image={image}
            order={index < 0 ? undefined : index + 1}
            disabled={index < 0 && picked.length >= PICK_LIMIT}
            onClick={() => toggle(id)}
          />
        )
      })}
    </PickTray>
  )
}

/** 1 番目と 2 番目を取り違え、3 番目は合い、残りは選ばずに飛ばした。 */
const MatchDemo = ({ students }: Students) => (
  <PickTray>
    {students.map(({ id, name, image }, index) => (
      <PickCard
        key={id}
        name={name}
        image={image}
        order={index + 1}
        answer={{ correct: index === 2, picked: [2, 1, 3].at(index) }}
        onClick={noop}
      />
    ))}
  </PickTray>
)

const MakerDemo = ({ students }: Students) => (
  <>
    {students.map(({ id, name, image }, index) => (
      <QuestionRow
        key={id}
        number={index + 1}
        image={index === 0 ? undefined : image}
        title={index === 0 ? '？' : name}
        note="4択"
        problem={index === 0 ? '正解を選んでください' : undefined}
        onClick={noop}
      />
    ))}
    <ResultGrid>
      <SlotCard name="正解を選ぶ" action="add" onClick={noop} />
      <SlotCard name="おまかせ" action="remove" onClick={noop} />
      {students.map(({ id, name, image }) => (
        <SlotCard
          key={id}
          name={name}
          image={image}
          action="remove"
          onClick={noop}
        />
      ))}
    </ResultGrid>
  </>
)

const ResultDemo = ({ students }: Students) => (
  <ResultGrid>
    {students.map(({ id, name, image }) => (
      <ResultCard
        key={id}
        name={name}
        image={image}
        result="correct"
        onClick={noop}
      />
    ))}
  </ResultGrid>
)

/** 並べた生徒の 1 人ずつを、隣の生徒と間違えたことにする。最後は飛ばした問題。 */
const MissedDemo = ({ students }: Students) => (
  <MissedList
    items={students.map(({ id, name, image }, index) => {
      const picked = students.at(index + 1)
      return {
        key: id,
        correct: (
          <ResultCard
            name={name}
            image={image}
            result="correct"
            onClick={noop}
          />
        ),
        mine: (
          <ResultCard
            name={picked?.name ?? 'スキップ'}
            image={picked?.image}
            result="wrong"
            onClick={picked && noop}
          />
        ),
      }
    })}
  />
)

const STATES: ChoiceState[] = ['idle', 'selected', 'correct', 'wrong', 'dimmed']

/** `&all` を付けると、名簿・生徒選択・結果・間違えた問題・4択に全員を並べる。 */
const StudentsSection = () => {
  const everyone = useSampleStudents()
  const all = new URLSearchParams(location.search).has('all')
  const students = all ? everyone : pickByName(everyone, NAMES)

  return (
    <main className={css.page}>
      <Part title="4択">
        <ChoiceDemo students={everyone} />
      </Part>
      <Part title="4択の状態">
        <ChoiceGrid>
          {students.map(({ id, name, image }, index) => (
            <ChoiceCard
              key={id}
              name={name}
              image={image}
              state={STATES[index % STATES.length]}
              onClick={noop}
            />
          ))}
        </ChoiceGrid>
      </Part>
      <Part title="正誤の印">
        <div className={css.row}>
          <JudgeMark result="correct" />
          <JudgeMark result="wrong" />
          <JudgeMark result="correct" small />
          <JudgeMark result="wrong" small />
        </div>
      </Part>
      <Part title="生徒リスト">
        <RosterDemo students={students} />
      </Part>
      <Part title="生徒選択">
        <PickDemo students={students} />
      </Part>
      <Part title="組み合わせの答え合わせ">
        <MatchDemo students={everyone.slice(0, 5)} />
      </Part>
      <Part title="クイズを作る">
        <MakerDemo students={everyone.slice(0, 3)} />
      </Part>
      <Part title="結果">
        <ResultDemo students={students} />
      </Part>
      <Part title="間違えた問題">
        <MissedDemo students={students} />
      </Part>
    </main>
  )
}

export default StudentsSection
