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
  /** 下のボタンに戻り先がある画面では、戻るボタンを出さない */
  noBack?: boolean
  /** 省くと、前の画面へ戻る */
  onBack?: () => void
  children: ReactNode
}

/** 戻るボタンのある画面の枠。 */
export const Page = ({
  title,
  side,
  noSettings,
  noBack,
  onBack = back,
  children,
}: Props) => (
  <>
    <TopBar title={title} onBack={noBack ? undefined : onBack}>
      {side}
      {!noSettings && <SettingsButton />}
    </TopBar>
    <main className={css.main}>{children}</main>
  </>
)
