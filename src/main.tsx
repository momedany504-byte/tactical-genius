import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/manrope'
import '@fontsource-variable/jetbrains-mono'
import '@fontsource-variable/noto-sans-arabic'
import '@/index.css'
import App from '@/app/App'
import { initializeLocalization } from '@/services/localization'

initializeLocalization()

const rootElement = document.getElementById('root')

if (!rootElement) {
  throw new Error('Application root element "#root" was not found.')
}

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
