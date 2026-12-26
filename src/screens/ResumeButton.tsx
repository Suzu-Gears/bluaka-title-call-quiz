import type { ComponentProps } from 'react'

import { go } from '@/state/nav'
import { resumeQuiz } from '@/state/quiz'
import { Button } from '@/ui/Button'

type Props = Pick<
  ComponentProps<typeof Button>,
  'variant' | 'size' | 'children'
>

/** 残っている回を開く。途中ならその続き、終わっていれば結果になる。 */
export const ResumeButton = ({ children = 'つづける', ...props }: Props) => (
  <Button
    {...props}
    onClick={() => {
      go('quiz')
      resumeQuiz()
    }}
  >
    {children}
  </Button>
)
