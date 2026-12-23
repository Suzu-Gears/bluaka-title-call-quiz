import { masteryOf } from '@/core/records'
import { go } from '@/state/nav'
import { isUnfinished, resumeQuiz, roundStore } from '@/state/quiz'
import { totalsStore } from '@/state/records'
import { settingsStore } from '@/state/settings'
import { useStore } from '@/store'
import { Button } from '@/ui/Button'
import { ListRow } from '@/ui/ListRow'
import { Logo } from '@/ui/Logo'
import { ProgressBar } from '@/ui/ProgressBar'

import css from './Home.module.css'
import { MODE_NAMES } from './labels'
import { RecordNotice } from './RecordNotice'
import { useRoll } from './roll'
import { SettingsButton } from './SettingsButton'

export const Home = () => {
  const { voiced } = useRoll()
  const round = useStore(roundStore)
  const totals = useStore(totalsStore)
  const { mode } = useStore(settingsStore)
  const cleared = voiced.filter(
    ({ id }) => masteryOf(totals.get(id)) !== 'none',
  )
  const unfinished = isUnfinished(round)
  return (
    <>
      <header className={css.head}>
        <h1 className={css.logo}>
          <Logo />
        </h1>
        <SettingsButton />
      </header>
      <main className={css.main}>
        <section className={css.hero}>
          <div className={css.lead}>
            <p>{unfinished ? '途中のクイズがあります' : MODE_NAMES[mode]}</p>
            <h2 className={css.title}>
              {unfinished ? (
                <>
                  つづきから
                  <span className={css.count}>
                    <b>{round.at + 1}</b> / {round.questions.length}
                  </span>
                </>
              ) : (
                <>
                  このタイトル
                  <wbr />
                  コールは誰？
                </>
              )}
            </h2>
            {unfinished ? (
              <Button
                variant="primary"
                onClick={() => {
                  go('quiz')
                  resumeQuiz()
                }}
              >
                つづける
              </Button>
            ) : (
              <Button variant="primary" onClick={() => go('setup')}>
                クイズ開始
              </Button>
            )}
          </div>
          <div className={css.card} aria-hidden>
            <span className={css.photo}>？</span>
            <span className={css.tag}>？？？</span>
          </div>
        </section>
        <RecordNotice />
        <ProgressBar
          label="正解した生徒"
          value={cleared.length}
          max={voiced.length}
          count
        />
        {unfinished && (
          <ListRow
            title="新しいクイズ"
            description="難易度や出題する生徒を選んで始める"
            onClick={() => go('setup')}
          />
        )}
        <ListRow
          title="生徒名簿"
          description="タイトルコールを聴く"
          count={`${voiced.length}人`}
          onClick={() => go('students')}
        />
        <footer className={css.footer}>
          <p>
            当WEBサイトはNexon、Nexon GamesおよびYostarとは一切関係ありません。
          </p>
          <p>
            データベースとして
            <a href="https://schaledb.com/" target="_blank" rel="noreferrer">
              Schale DB
            </a>
            と
            <a
              href="https://bluearchive.wiki/"
              target="_blank"
              rel="noreferrer"
            >
              Blue Archive Wiki
            </a>
            を参照しています。ゲームの音声・画像・情報の所有権と著作権は、それぞれの権利者に帰属します。
          </p>
          <p>
            <a
              href="https://github.com/Suzu-Gears/bluaka-title-call-quiz/"
              target="_blank"
              rel="noreferrer"
            >
              GitHub
            </a>
          </p>
        </footer>
      </main>
    </>
  )
}
