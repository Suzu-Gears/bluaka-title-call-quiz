import { Loading } from '@/screens/Loading'
import { Quiz } from '@/screens/Quiz'
import { Settings } from '@/screens/Settings'
import { Setup } from '@/screens/Setup'
import { Students } from '@/screens/Students'
import { TabPage } from '@/screens/TabPage'
import { useHeadingFocus } from '@/screens/useHeadingFocus'
import { rollStore } from '@/state/catalog'
import { placeStore, type Screen } from '@/state/nav'
import { useStore } from '@/store'
import { Background } from '@/ui/Background'
import { ToastProvider } from '@/ui/Toast'

const SCREENS: Record<Screen, () => JSX.Element | null> = {
  students: Students,
  setup: Setup,
  quiz: Quiz,
  settings: Settings,
}

export const App = () => {
  const { screen } = useStore(placeStore)
  const roll = useStore(rollStore)
  const Current = SCREENS[screen]
  useHeadingFocus(typeof roll === 'string' ? roll : screen)
  return (
    <ToastProvider>
      <Background />
      {typeof roll === 'string' ? (
        <Loading failed={roll === 'failed'} />
      ) : screen === 'students' || screen === 'setup' ? (
        <TabPage tab={screen}>
          <Current />
        </TabPage>
      ) : (
        <Current />
      )}
    </ToastProvider>
  )
}
