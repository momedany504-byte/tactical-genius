import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/manrope'
import '@fontsource-variable/jetbrains-mono'
import '@fontsource-variable/noto-sans-arabic'
import '@/index.css'
import App from '@/app/App'
import { initializeLocalization } from '@/services/localization'
import { initializePwa } from '@/lib/pwa'

/** The boot screen is removed as soon as React takes over, or on any boot failure. */
const splash = document.getElementById('app-splash')
let bootFailed = false

function removeSplash(): void {
  if (!splash) return
  splash.classList.add('is-leaving')
  splash.addEventListener('transitionend', () => splash.remove(), { once: true })
  window.setTimeout(() => splash.remove(), 400)
}

/** Renders the exact startup error on screen so the app never hangs silently on the splash. */
function showStartupError(message: string): void {
  if (bootFailed) return
  bootFailed = true
  removeSplash()
  const root = document.getElementById('root')
  if (!root) return
  root.replaceChildren()
  const messageEl = document.createElement('div')
  messageEl.style.cssText =
    'padding:24px;max-width:420px;margin:0 auto;color:#ffb3b3;background:#0b1411;border:1px solid #334038;font-family:system-ui,sans-serif;font-size:13px;line-height:1.5;white-space:pre-wrap;text-align:left'
  messageEl.textContent = `Tactical Genius failed to start\n\n${message}`
  root.appendChild(messageEl)
}

// Surface any synchronous or asynchronous boot error instead of leaving the splash up.
window.addEventListener('error', (event) => {
  if (bootFailed) return
  showStartupError(event.message ?? String(event.error ?? 'Unknown startup error'))
})
window.addEventListener('unhandledrejection', (event) => {
  if (bootFailed) return
  showStartupError(String(event.reason ?? 'Unknown startup error'))
})

try {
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
    if (!splash) return
    const removeSplash = () => splash.remove()
    splash.classList.add('is-leaving')
    splash.addEventListener('transitionend', removeSplash, { once: true })
    window.setTimeout(removeSplash, 400)
  })
} catch (error) {
  showStartupError(error instanceof Error ? error.message : String(error))
}
