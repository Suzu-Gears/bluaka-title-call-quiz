import type { ReactNode } from 'react'

import { replace } from '@/state/nav'
import { Logo } from '@/ui/Logo'
import { Tabs } from '@/ui/Tabs'
import { cx } from '@/ui/cx'

import pageCss from './Page.module.css'
import { SettingsButton } from './SettingsButton'
import css from './TabPage.module.css'

const TABS = [
  { value: 'students', label: '生徒リスト' },
  { value: 'setup', label: 'クイズ' },
  { value: 'challenges', label: '挑戦状' },
] as const

export type Tab = (typeof TABS)[number]['value']

export const isTab = (screen: string): screen is Tab =>
  TABS.some(({ value }) => value === screen)

type Props = {
  tab: Tab
  children: ReactNode
}

/** タブで行き来する画面の枠。上のロゴとタブは、スクロールすると隠れる。 */
export const TabPage = ({ tab, children }: Props) => (
  <div className={cx(css.page, tab === 'students' && css.wide)}>
    <div className={css.clock} />
    <header>
      <div className={css.head}>
        <h1 tabIndex={-1} className={css.logo}>
          <Logo />
        </h1>
        <SettingsButton />
      </div>
      <div className={css.tabs}>
        {/* タブの行き来は、端末の「戻る」でたどらせない */}
        <Tabs tabs={TABS} current={tab} onChange={replace} />
      </div>
    </header>
    <main className={pageCss.main}>
      {children}
      <Credits />
    </main>
  </div>
)

const Credits = () => (
  <footer className={css.credits}>
    <p>当WEBサイトはNexon、Nexon GamesおよびYostarとは一切関係ありません。</p>
    <p>
      データベースとして
      <a href="https://schaledb.com/" target="_blank" rel="noreferrer">
        Schale DB
      </a>
      と
      <a href="https://bluearchive.wiki/" target="_blank" rel="noreferrer">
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
)
