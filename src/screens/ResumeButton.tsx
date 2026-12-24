import type { ComponentProps } from 'react'

import { go } from '@/state/nav'
import { resumeQuiz } from '@/state/quiz'
import { Button } from '@/ui/Button'

type Props = Pick<ComponentProps<typeof Button>, 'variant' | 'size'>

/** 途中の回を開く。 */
export const ResumeButton = (props: Props) => (
  <Button
    {...props}
    onClick={() => {
      go('quiz')
      resumeQuiz()
    }}
  >
    つづける
  </Button>
)
