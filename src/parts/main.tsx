import '@/ui/styles.css'

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import { PartsPage } from './PartsPage'

const root = document.getElementById('root')
if (!root) {
  throw new Error('#root がありません')
}
createRoot(root).render(
  <StrictMode>
    <PartsPage />
  </StrictMode>,
)
