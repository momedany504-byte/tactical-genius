import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/manrope'
import '@fontsource-variable/jetbrains-mono'
import '@fontsource-variable/noto-sans-arabic'
import '@/index.css'
import App from '@/app/App'
import { initializeLocalization } from '@/services/localization'
import { initializePwa } from '@/lib/pwa'

initializeLocalization()
initializePwa()

const rootElement = document.getElementById('root')

if (!rootElement) {
  throw new Error('Application root element "#root" was not found.')
}

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// Remove the inline boot screen as soon as React has taken over. The short
// cross-fade is purely cosmetic; it never delays or gates application render.
requestAnimationFrame(() => {
  const splash = document.getElementById('app-splash')
  if (!splash) return
  const removeSplash = () => splash.remove()
  splash.classList.add('is-leaving')
  splash.addEventListener('transitionend', removeSplash, { once: true })
  window.setTimeout(removeSplash, 400)
})
