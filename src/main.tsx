import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/manrope'
import '@fontsource-variable/jetbrains-mono'
import '@fontsource-variable/noto-sans-arabic'
import '@/index.css'
import App from '@/app/App'
import { initializeLocalization } from '@/services/localization'
import { initializePwa } from '@/lib/pwa'

/** The boot screen element, resolved lazily so it works even if the module
 *  script evaluates before the DOM is fully parsed. */
let splash: HTMLElement | null = document.getElementById('app-splash')
let bootFailed = false
let splashRemoved = false

/** Removes the splash screen with a cross-fade. Safe to call multiple times. */
function tryRemoveSplash(): void {
  if (splashRemoved) return
  const el = splash || document.getElementById('app-splash')
  if (!el) return
  splash = el
  splashRemoved = true
  el.classList.add('is-leaving')
  el.addEventListener('transitionend', () => el.remove(), { once: true })
  window.setTimeout(() => el.remove(), 400)
}

/** Absolute fallback: always remove the splash after 5 seconds, even if React
 *  never commits or requestAnimationFrame never fires (WebView2 edge case). */
window.setTimeout(() => {
  if (!splashRemoved) {
    const el = document.getElementById('app-splash')
    if (el) {
      el.classList.add('is-leaving')
      window.setTimeout(() => el.remove(), 400)
    }
    splashRemoved = true
  }
}, 5000)

/** Poll for the splash element if it wasn't available at module load time. */
if (!document.getElementById('app-splash')) {
  const poll = setInterval(() => {
    const el = document.getElementById('app-splash')
    if (el) {
      clearInterval(poll)
      if (!splashRemoved) {
        splash = el
        el.classList.add('is-leaving')
        el.addEventListener('transitionend', () => el.remove(), { once: true })
        window.setTimeout(() => el.remove(), 400)
        splashRemoved = true
      }
    }
  }, 50)
  window.setTimeout(() => clearInterval(poll), 5000)
}

/** Renders the exact startup error on screen so the app never hangs silently on the splash. */
function showStartupError(message: string): void {
  if (bootFailed) return
  bootFailed = true
  tryRemoveSplash()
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

  // Remove the boot screen as soon as React has taken over. The short
  // cross-fade is purely cosmetic; it never delays or gates application render.
  requestAnimationFrame(() => {
    tryRemoveSplash()
  })
} catch (error) {
  showStartupError(error instanceof Error ? error.message : String(error))
}
