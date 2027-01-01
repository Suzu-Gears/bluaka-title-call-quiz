import { ProgressBar } from '@/ui/ProgressBar'

import css from './Loading.module.css'

type Props = { failed: boolean }

/** 生徒データがそろうまでの画面。2 回目からは控えがあるので出ない。 */
export const Loading = ({ failed }: Props) => (
  <main className={css.main}>
    {failed ? (
      <p role="alert">データを読み込めません。通信状況を確認してください</p>
    ) : (
      <ProgressBar label="読み込み中" />
    )}
  </main>
)
