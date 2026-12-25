import type { ReactNode } from 'react'

import { back } from '@/state/nav'
import { TopBar } from '@/ui/TopBar'

import css from './Page.module.css'
import { SettingsButton } from './SettingsButton'

type Props = {
  title: string
  /** 上の帯の右、歯車の左に出すもの */
  side?: ReactNode
  /** 設定の画面では、歯車を出さない */
  noSettings?: boolean
  children: ReactNode
}

/** 戻るボタンのある画面の枠。 */
export const Page = ({ title, side, noSettings, children }: Props) => (
  <>
    <TopBar title={title} onBack={back}>
      {side}
      {!noSettings && <SettingsButton />}
    </TopBar>
    <main className={css.main}>{children}</main>
  </>
)
