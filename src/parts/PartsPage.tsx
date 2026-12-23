import { lazy, Suspense } from 'react'

import css from './PartsPage.module.css'

/** 組ごとに別々に読む。`parts.html?s=students` のように選ぶ。 */
const SECTIONS = {
  screens: {
    label: '画面の例',
    View: lazy(() => import('./ScreensSection')),
  },
  controls: {
    label: '操作',
    View: lazy(() => import('./ControlsSection')),
  },
  students: {
    label: '生徒カード',
    View: lazy(() => import('./StudentsSection')),
  },
  shell: {
    label: '枠と再生',
    View: lazy(() => import('./ShellSection')),
  },
} as const

type SectionKey = keyof typeof SECTIONS

const isSectionKey = (key: string | null): key is SectionKey =>
  key !== null && key in SECTIONS

/** 開発用の部品一覧。すべての部品を、すべての状態で並べる。 */
export const PartsPage = () => {
  const query = new URLSearchParams(location.search)
  const requested = query.get('s')
  const current = isSectionKey(requested) ? requested : 'screens'
  const { View } = SECTIONS[current]
  return (
    <>
      {/* 画面の例は、本物の画面と同じように端から端まで使う */}
      <nav className={css.nav} hidden={query.has('v')}>
        {Object.entries(SECTIONS).map(([key, { label }]) => (
          <a
            key={key}
            href={`?s=${key}`}
            aria-current={key === current ? 'page' : undefined}
          >
            {label}
          </a>
        ))}
      </nav>
      <Suspense>
        <View />
      </Suspense>
    </>
  )
}
