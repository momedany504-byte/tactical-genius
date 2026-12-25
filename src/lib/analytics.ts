/**
 * Typed Google Analytics 4 helper.
 *
 * - Nothing is loaded unless `VITE_GA_MEASUREMENT_ID` is a real GA4 ID, so
 *   local development, unit tests and preview builds stay completely silent.
 * - `gtag.js` is injected asynchronously in the browser after the app is up.
 * - `send_page_view` is off: the router reports every SPA page view itself.
 * - Only an allowlist of short, non-identifying parameter values leaves the
 *   app. Emails, names, passwords, tactic JSON and room tokens are dropped,
 *   and page locations never include query strings or hashes.
 */
import { SOCIAL_PLATFORMS } from '@/config/socialLinks'
import type { SocialPlatform } from '@/config/socialLinks'

export const GA_SCRIPT_ORIGIN = 'https://www.googletagmanager.com'
export const GA_MEASUREMENT_ID_ENV = 'VITE_GA_MEASUREMENT_ID'
/** Consecutive identical page views closer than this are treated as a React StrictMode duplicate. */
const PAGE_VIEW_DEDUPE_MS = 800
const FORMAT_PARAMS = ['11-a-side', '7-a-side', '5-a-side'] as const

export const ANALYTICS_EVENTS = [
  'open_studio',
  'install_app_click',
  'pwa_installed',
  'share_app',
  'social_click',
  'run_simulation',
  'ai_analysis_requested',
  'live_lecture_started',
  'export_video',
  'language_changed',
] as const

export type AnalyticsEventName = (typeof ANALYTICS_EVENTS)[number]

export interface AnalyticsEventParams {
  platform?: SocialPlatform
  language?: 'en' | 'ar'
  source?: string
  surface?: string
  format?: string
  outcome?: string
}

/** Values each event is allowed to send. No free-text, no user content. */
export interface AnalyticsEventMap {
  open_studio: { source?: string }
  install_app_click: { source?: string }
  pwa_installed: Record<string, never>
  share_app: { surface?: string }
  social_click: { platform: SocialPlatform }
  run_simulation: { surface?: string; format?: string }
  ai_analysis_requested: { language?: 'en' | 'ar'; source?: string }
  live_lecture_started: { surface?: string; format?: string }
  export_video: { surface?: string; format?: string }
  language_changed: { language: 'en' | 'ar' }
}

const ALLOWED_PARAM_KEYS = ['platform', 'language', 'source', 'surface', 'format', 'outcome'] as const
type AllowedParamKey = (typeof ALLOWED_PARAM_KEYS)[number]
const SAFE_PARAM_VALUE = /^[A-Za-z0-9_-]{1,48}$/

export type AnalyticsWindow = Window & {
  dataLayer?: unknown[]
  gtag?: (...args: unknown[]) => void
}

export interface CreateAnalyticsOptions {
  /** Raw `VITE_GA_MEASUREMENT_ID` value. Empty, invalid or placeholder IDs disable analytics. */
  measurementId?: string | null
  window?: AnalyticsWindow | null
  document?: Document | null
  /** Origin used to build `page_location`; defaults to the browser's current origin. */
  origin?: string
  /** Injectable clock, used by the page-view de-duplication tests. */
  now?: () => number
}

export interface Analytics {
  readonly measurementId: string
  readonly enabled: boolean
  initialize: () => boolean
  trackPageView: (pathname: string, title?: string) => void
  trackEvent: <K extends AnalyticsEventName>(name: K, params?: AnalyticsEventMap[K]) => void
}

/**
 * Real GA4 IDs are `G-` followed by uppercase letters/digits. The example
 * placeholder (`G-XXXXXXXXXX`) and anything malformed is rejected silently so
 * copying `.env.example` never produces a failing network request.
 */
export function isValidMeasurementId(value: string | null | undefined): value is string {
  if (typeof value !== 'string') return false
  const id = value.trim()
  return /^G-[A-Z0-9]{6,16}$/i.test(id) && !/X{4,}/i.test(id)
}

/** Strips query strings, hashes, emails and oversized/serialised paths from a page view. */
export function canonicalPagePath(input: string): string {
  if (!input) return '/'
  let path = ''
  try {
    path = /^[a-z][a-z0-9+.-]*:\/\//i.test(input)
      ? new URL(input).pathname
      : (input.split(/[?#]/, 1)[0] ?? '')
  } catch {
    return '/'
  }
  if (!path) return '/'
  if (!path.startsWith('/')) path = `/${path}`
  if (path.length > 160 || path.includes('@') || /[{}[\]\\]/.test(path)) return '/'
  return path
}

/** Page titles are static route labels; skip anything email-like or serialised. */
export function sanitizeAnalyticsTitle(value: string | undefined | null): string | null {
  if (!value) return null
  const cleaned = Array.from(value)
    .map((character) => {
      const code = character.charCodeAt(0)
      return code >= 32 && code !== 127 ? character : ' '
    })
    .join('')
    .replace(/\s+/g, ' ')
    .trim()
  if (!cleaned) return null
  if (cleaned.includes('@') || /[{}[\]]/.test(cleaned)) return null
  return cleaned.slice(0, 80)
}

/**
 * Keeps only allowlisted, short, single-token parameter values. Emails, names,
 * passwords, JSON payloads, room tokens and unknown keys are never forwarded.
 */
export function sanitizeAnalyticsParams(params: Record<string, unknown> | null | undefined): Record<string, string> {
  if (!params) return {}
  const clean: Record<string, string> = {}
  for (const key of ALLOWED_PARAM_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(params, key)) continue
    const raw = params[key as AllowedParamKey]
    if (typeof raw !== 'string' && typeof raw !== 'number' && typeof raw !== 'boolean') continue
    const value = String(raw).trim()
    if (!value) continue
    if (key === 'platform') {
      if ((SOCIAL_PLATFORMS as readonly string[]).includes(value)) clean[key] = value
      continue
    }
    if (key === 'language') {
      if (value === 'en' || value === 'ar') clean[key] = value
      continue
    }
    if (key === 'format') {
      if ((FORMAT_PARAMS as readonly string[]).includes(value)) clean[key] = value
      continue
    }
    if (SAFE_PARAM_VALUE.test(value)) clean[key] = value
  }
  return clean
}

/**
 * Creates an isolated analytics client. The app uses the default instance at
 * the bottom of this file; tests can supply their own window/document and
 * measurement ID without touching `import.meta.env` or the network.
 */
export function createAnalytics(options: CreateAnalyticsOptions = {}): Analytics {
  const measurementId = isValidMeasurementId(options.measurementId) ? options.measurementId.trim() : ''
  const win = options.window ?? null
  const doc = options.document ?? null
  const now = options.now ?? (() => Date.now())
  let initialized = false
  let lastPageViewPath = ''
  let lastPageViewAt = 0

  const initialize = (): boolean => {
    if (!measurementId || !win || !doc) return false
    if (initialized) return true
    win.dataLayer = win.dataLayer ?? []
    if (typeof win.gtag !== 'function') {
      // gtag.js only processes Arguments objects from the dataLayer queue.
      // A rest-parameter wrapper pushes plain Arrays, which gtag silently ignores.
      win.gtag = function gtag() {
        win.dataLayer?.push(arguments)
      }
    }
    const gtag = win.gtag
    if (!gtag) return false
    gtag('js', new Date())
    gtag('config', measurementId, { anonymize_ip: true, send_page_view: false })
    if (!doc.querySelector(`script[data-tg-ga4="${measurementId}"]`)) {
      const script = doc.createElement('script')
      script.async = true
      script.src = `${GA_SCRIPT_ORIGIN}/gtag/js?id=${encodeURIComponent(measurementId)}`
      script.setAttribute('data-tg-ga4', measurementId)
      doc.head.appendChild(script)
    }
    initialized = true
    return true
  }

  const trackPageView = (pathname: string, title?: string): void => {
    if (!initialize() || !win) return
    const path = canonicalPagePath(pathname)
    const at = now()
    if (path === lastPageViewPath && at - lastPageViewAt < PAGE_VIEW_DEDUPE_MS) return
    lastPageViewPath = path
    lastPageViewAt = at
    const origin = (options.origin ?? win.location?.origin ?? '').replace(/\/$/, '')
    const params: Record<string, string> = {
      page_path: path,
      page_location: origin ? `${origin}${path}` : path,
    }
    const safeTitle = sanitizeAnalyticsTitle(title)
    if (safeTitle) params.page_title = safeTitle
    win.gtag?.('event', 'page_view', params)
  }

  const trackEvent = <K extends AnalyticsEventName>(name: K, params?: AnalyticsEventMap[K]): void => {
    if (!initialize()) return
    if (!(ANALYTICS_EVENTS as readonly string[]).includes(name)) return
    const clean = sanitizeAnalyticsParams(params as Record<string, unknown> | undefined)
    if (win?.gtag) win.gtag('event', name, clean)
  }

  return {
    measurementId,
    get enabled() {
      return Boolean(measurementId)
    },
    initialize,
    trackPageView,
    trackEvent,
  }
}

/** Reads the public measurement ID at call time; Vite inlines it at build time. */
export function readAnalyticsMeasurementId(): string {
  const value: unknown = import.meta.env.VITE_GA_MEASUREMENT_ID
  return typeof value === 'string' ? value : ''
}

let defaultAnalytics: Analytics | null = null

/** The browser-bound analytics instance for the running app. */
export function getAnalytics(): Analytics {
  if (!defaultAnalytics) {
    defaultAnalytics = createAnalytics({
      measurementId: readAnalyticsMeasurementId(),
      window: typeof window !== 'undefined' ? (window as AnalyticsWindow) : null,
      document: typeof document !== 'undefined' ? document : null,
      origin: typeof window !== 'undefined' ? window.location.origin : '',
    })
  }
  return defaultAnalytics
}

/** Initialises GA4 when configured. Safe to call repeatedly; a silent no-op otherwise. */
export function initializeAnalytics(): boolean {
  return getAnalytics().initialize()
}

/** Sends one manual SPA page view. Analytics must be configured; otherwise this does nothing. */
export function trackPageView(pathname: string, title?: string): void {
  getAnalytics().trackPageView(pathname, title)
}

/** Sends one allowlisted custom event. Analytics must be configured; otherwise this does nothing. */
export function trackEvent<K extends AnalyticsEventName>(name: K, params?: AnalyticsEventMap[K]): void {
  getAnalytics().trackEvent(name, params)
}

/** Test helper: forget the browser-bound singleton so the next call re-reads the environment. */
export function resetAnalyticsForTests(): void {
  defaultAnalytics = null
}
