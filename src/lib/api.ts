/**
 * API base URL helper with offline awareness.
 *
 * The bundled app (Capacitor Android / Tauri Windows / web) calls the live
 * server at VITE_API_BASE_URL (defaulting to
 * https://tactical-genius.vercel.app) when online. Cloud features degrade
 * gracefully when offline: they show an offline message instead of blocking
 * or breaking the app.
 *
 * Native detection: Capacitor exposes `window.Capacitor`; Tauri exposes the
 * `__TAURI__` global (and `window.__TAURI__`), plus `__TAURI_INTERNALS__` on
 * Tauri v2. Neither is present in a plain browser build, so downloads/links
 * render normally there.
 */

export const DEFAULT_API_BASE_URL = 'https://tactical-genius.vercel.app'

export function isNativeApp(): boolean {
  if (typeof window === 'undefined') return false
  const win = window as unknown as {
    Capacitor?: unknown
    __TAURI__?: unknown
    __TAURI_INTERNALS__?: unknown
  }
  return Boolean(win.Capacitor || win.__TAURI__ || win.__TAURI_INTERNALS__)
}

/** Resolves the API base URL used by cloud features. */
export function getApiBaseUrl(): string {
  const configured =
    typeof import.meta.env.VITE_API_BASE_URL === 'string'
      ? import.meta.env.VITE_API_BASE_URL.trim()
      : ''
  return configured || DEFAULT_API_BASE_URL
}

/** Builds a fully-qualified API URL for a given path (e.g. /api/analyze). */
export function apiUrl(path: string): string {
  const base = getApiBaseUrl().replace(/\/$/, '')
  return `${base}${path}`
}

/** True when the browser reports a network connection. */
export function isOnline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine
}

/**
 * Runs a fetch against the API base URL. When offline it rejects immediately
 * with an 'offline' code so callers can show a graceful message instead of
 * hanging on a timeout.
 */
export async function fetchApi(
  path: string,
  init: RequestInit = {},
  options: { allowOffline?: boolean } = {},
): Promise<Response> {
  if (!isOnline() && !options.allowOffline) {
    throw new ApiError('offline', 0, 'You are offline. Cloud features require an internet connection.')
  }
  const response = await fetch(apiUrl(path), { ...init, cache: 'no-store' })
  return response
}

export class ApiError extends Error {
  readonly code: string
  readonly status: number
  constructor(code: string, status: number, message: string) {
    super(message)
    this.name = 'ApiError'
    this.code = code
    this.status = status
  }
}
