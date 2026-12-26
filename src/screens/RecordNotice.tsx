import { recordProblemStore } from '@/state/records'
import { useStore } from '@/store'

import css from './RecordNotice.module.css'

const TEXT = {
  newer: 'アプリを更新するまで答えは記録されません。',
  unsaved:
    '記録を保存できません。空き容量とプライベートブラウズを確認してください。',
}

/** 答えが記録に残らないときだけ出す。 */
export const RecordNotice = () => {
  const problem = useStore(recordProblemStore)
  return (
    problem && (
      <p role="alert" className={css.notice}>
        {TEXT[problem]}
      </p>
    )
  )
}
