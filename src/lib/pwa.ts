/**
 * Installable PWA plumbing for Tactical Genius.
 *
 * - Captures Chromium's `beforeinstallprompt` early so the landing page can
 *   offer a native Install App action.
 * - Registers the production service worker and exposes a small external store
 *   the UI can use to surface an "Update Available" prompt (never auto-reloads).
 * - All failures are silent: PWA support is an enhancement, never a blocker.
 */
import { trackEvent } from '@/lib/analytics'

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

export interface InstallPromptSnapshot {
  /** A native install prompt is available right now. */
  canPrompt: boolean
  /** The app has been installed (or is already running as an installed app). */
  installed: boolean
}

export interface ServiceWorkerContainerLike {
  controller: ServiceWorker | null
  register: (url: string, options?: RegistrationOptions) => Promise<ServiceWorkerRegistration>
  addEventListener: (type: string, listener: EventListenerOrEventListenerObject) => void
}

/** True when running inside Tauri (desktop) or Capacitor (Android WebView). */
function isTauriOrCapacitor(): boolean {
  if (typeof window === 'undefined') return false
  const ua = navigator.userAgent || ''
  return (
    '__TAURI_INTERNALS__' in window ||
    '__TAURI__' in window ||
    /;\s*wv\)/i.test(ua) ||
    'Capacitor' in window
  )
}

const DISPLAY_MODE_QUERY = '(display-mode: standalone), (display-mode: window-controls-overlay)'

/** True when the current window was launched as an installed app or desktop app window. */
export function isStandaloneDisplay(win: Window | undefined = typeof window === 'undefined' ? undefined : window): boolean {
  if (!win) return false
  try {
    if (typeof win.matchMedia === 'function' && win.matchMedia(DISPLAY_MODE_QUERY).matches) return true
  } catch {
    // matchMedia can be unavailable or restricted — fall through to iOS detection.
  }
  return (win.navigator as Navigator & { standalone?: boolean }).standalone === true
}

export function subscribeStandaloneMode(listener: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {}
  const queries = ['(display-mode: standalone)', '(display-mode: window-controls-overlay)']
  const media = queries.map((query) => window.matchMedia(query))
  for (const list of media) list.addEventListener?.('change', listener)
  window.addEventListener('appinstalled', listener)
  return () => {
    for (const list of media) list.removeEventListener?.('change', listener)
    window.removeEventListener('appinstalled', listener)
  }
}

export function getStandaloneSnapshot(): boolean {
  return isStandaloneDisplay()
}

// ---------------------------------------------------------------------------
// Install prompt
// ---------------------------------------------------------------------------

let deferredPrompt: BeforeInstallPromptEvent | null = null
let installedOnDevice = false
let installSnapshot: InstallPromptSnapshot = { canPrompt: false, installed: false }
const installListeners = new Set<() => void>()

function publishInstallSnapshot(): void {
  const installed = installedOnDevice || isStandaloneDisplay()
  const next: InstallPromptSnapshot = { canPrompt: deferredPrompt !== null, installed }
  if (next.canPrompt === installSnapshot.canPrompt && next.installed === installSnapshot.installed) return
  installSnapshot = next
  for (const listener of [...installListeners]) listener()
}

export function subscribeInstallPrompt(listener: () => void): () => void {
  installListeners.add(listener)
  return () => {
    installListeners.delete(listener)
  }
}

export function getInstallPromptSnapshot(): InstallPromptSnapshot {
  return installSnapshot
}

/** Shows the native install prompt. Returns `unavailable` outside a Chromium install flow. */
export async function promptInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  const prompt = deferredPrompt
  if (!prompt) return 'unavailable'
  deferredPrompt = null
  publishInstallSnapshot()
  try {
    await prompt.prompt()
    const choice = await prompt.userChoice
    return choice.outcome === 'accepted' ? 'accepted' : 'dismissed'
  } catch {
    return 'unavailable'
  }
}

// ---------------------------------------------------------------------------
// Service-worker update prompt
// ---------------------------------------------------------------------------

const UPDATE_CHECK_TIMEOUT_MS = 1800
let swRegistration: ServiceWorkerRegistration | null = null
let waitingWorker: ServiceWorker | null = null
let updateAvailable = false
let updateAccepted = false
let reloading = false
const updateListeners = new Set<() => void>()

function publishUpdateSnapshot(next: boolean): void {
  if (updateAvailable === next) return
  updateAvailable = next
  for (const listener of [...updateListeners]) listener()
}

export function subscribeAppUpdate(listener: () => void): () => void {
  updateListeners.add(listener)
  return () => {
    updateListeners.delete(listener)
  }
}

export function getAppUpdateSnapshot(): boolean {
  return updateAvailable
}

/**
 * Asks the waiting service worker to take over. `controllerchange` reloads the
 * page once so the new app shell is used; a short timeout is a safety net for
 * browsers that do not fire the event.
 */
export function applyAppUpdate(): void {
  const waiting = waitingWorker ?? swRegistration?.waiting ?? null
  if (!waiting) {
    publishUpdateSnapshot(false)
    return
  }
  updateAccepted = true
  waiting.postMessage({ type: 'SKIP_WAITING' })
  window.setTimeout(() => {
    if (reloading) return
    reloading = true
    window.location.reload()
  }, UPDATE_CHECK_TIMEOUT_MS)
}

async function registerServiceWorker(): Promise<void> {
  const container = (navigator as Navigator & { serviceWorker?: ServiceWorkerContainerLike }).serviceWorker
  if (!container) return
  try {
    const serviceWorkerUrl = `/sw.js?v=${encodeURIComponent(__APP_BUILD_ID__)}`
    const registration = await container.register(serviceWorkerUrl, { scope: '/', updateViaCache: 'none' })
    swRegistration = registration as unknown as ServiceWorkerRegistration

    const markWaiting = () => {
      if (registration.waiting && container.controller) {
        waitingWorker = registration.waiting
        publishUpdateSnapshot(true)
      }
    }

    registration.addEventListener('updatefound', () => {
      const installing = registration.installing
      if (!installing) return
      installing.addEventListener('statechange', () => {
        if (installing.state === 'installed') markWaiting()
      })
    })
    markWaiting()

    container.addEventListener('controllerchange', () => {
      if (reloading || !updateAccepted) return
      reloading = true
      window.location.reload()
    })

    const checkForUpdate = () => {
      if (document.visibilityState === 'visible') void registration.update().catch(() => undefined)
    }
    document.addEventListener('visibilitychange', checkForUpdate)
    window.addEventListener('focus', checkForUpdate)
    void registration.update().catch(() => undefined)
  } catch {
    // The app remains fully usable without a service worker (private mode, unsupported browser, blocked storage…).
  }
}

// ---------------------------------------------------------------------------
// Bootstrap
// ---------------------------------------------------------------------------

let initialized = false

/** Called once from main.tsx before React renders. Safe to call again. */
export function initializePwa(): void {
  if (initialized || typeof window === 'undefined') return
  initialized = true
  publishInstallSnapshot()

  window.addEventListener('beforeinstallprompt', (event) => {
    // Keep Chromium's mini-infobar away; the landing page offers its own CTA.
    event.preventDefault()
    deferredPrompt = event as BeforeInstallPromptEvent
    publishInstallSnapshot()
  })

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null
    installedOnDevice = true
    publishInstallSnapshot()
    trackEvent('pwa_installed')
  })

  // Inside Tauri/WebView2 the Service Worker must never register: a stale SW
  // from a previous build intercepts /assets/*.js requests and serves the
  // index.html shell (HTML) instead of the JS bundle, causing
  // "Unexpected token '<'" on startup. Unregister any SW left over from an
  // earlier build and clear its caches so users stuck on the old shell recover.
  if (isTauriOrCapacitor()) {
    void unregisterServiceWorkerAndClearCaches()
    return
  }

  if (import.meta.env.PROD && 'serviceWorker' in navigator) void registerServiceWorker()
}

/** Unregisters the active Service Worker and drops all app caches. */
async function unregisterServiceWorkerAndClearCaches(): Promise<void> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return
  try {
    const registrations = await navigator.serviceWorker.getRegistrations()
    for (const registration of registrations) {
      await registration.unregister()
    }
  } catch {
    /* Unregistration is best-effort; caches are cleared below regardless. */
  }
  try {
    const cacheNames = await caches.keys()
    await Promise.all(
      cacheNames
        .filter((name) => name.startsWith('tg-shell-') || name.startsWith('tg-static-'))
        .map((name) => caches.delete(name)),
    )
  } catch {
    /* Cache deletion is best-effort. */
  }
}
