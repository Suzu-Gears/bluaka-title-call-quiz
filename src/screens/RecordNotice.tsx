import { recordProblemStore } from '@/state/records'
import { useStore } from '@/store'

import css from './RecordNotice.module.css'

const TEXT = {
  newer:
    'この端末には、新しい版のアプリの記録があります。更新するまで、答えは記録されません。',
  unsaved:
    'この端末に記録を保存できません。空き容量か、プライベートブラウズかを確かめてください。',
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
