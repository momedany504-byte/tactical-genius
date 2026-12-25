import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  ANALYTICS_EVENTS,
  canonicalPagePath,
  createAnalytics,
  isValidMeasurementId,
  readAnalyticsMeasurementId,
  resetAnalyticsForTests,
  sanitizeAnalyticsParams,
  sanitizeAnalyticsTitle,
  trackEvent,
  trackPageView,
} from '../analytics'
import type { AnalyticsEventName, AnalyticsWindow } from '../analytics'

interface FakeScript {
  async: boolean
  src: string
  attributes: Record<string, string>
  setAttribute: (name: string, value: string) => void
}

function fakeBrowser() {
  const appended: FakeScript[] = []
  const document = {
    querySelector: () => null,
    createElement: () => {
      const server: FakeScript = {
        async: false,
        src: '',
        attributes: {},
        setAttribute(name: string, value: string) { server.attributes[name] = value },
      }
      return server
    },
    head: { appendChild: (node: FakeScript) => { appended.push(node); return node } },
  } as unknown as Document
  const window = {
    location: { origin: 'https://app.tacticalgenius.test' },
    dataLayer: [],
  } as unknown as AnalyticsWindow
  return { window, document, appended }
}

function dataLayerOf(window: AnalyticsWindow): unknown[][] {
  return (window.dataLayer ?? []).map((entry) => Array.from(entry as ArrayLike<unknown>))
}

function lastEvent(window: AnalyticsWindow): unknown[] {
  return dataLayerOf(window).filter((entry) => entry[0] === 'event').at(-1) ?? []
}

afterEach(() => {
  vi.unstubAllEnvs()
  resetAnalyticsForTests()
})

describe('Google Analytics 4 configuration', () => {
  it('accepts real GA4 IDs and silently rejects empty, placeholder or malformed values', () => {
    expect(isValidMeasurementId('G-ABC123DEF4')).toBe(true)
    expect(isValidMeasurementId('  G-ENV1234567  ')).toBe(true)
    for (const value of ['', '   ', null, undefined, 'G-XXXXXXXXXX', 'UA-12345-1', 'G-123', 'G-ABCDEFGHIJKLMNOPQ', 'not-an-id']) {
      expect(isValidMeasurementId(value), `rejects ${String(value)}`).toBe(false)
    }
  })

  it('reads VITE_GA_MEASUREMENT_ID from the Vite environment', () => {
    vi.stubEnv('VITE_GA_MEASUREMENT_ID', 'G-ENV1234567')
    expect(readAnalyticsMeasurementId()).toBe('G-ENV1234567')
    vi.stubEnv('VITE_GA_MEASUREMENT_ID', '')
    expect(readAnalyticsMeasurementId()).toBe('')
  })

  it('stays a completely silent no-op when the measurement ID is missing, invalid or there is no browser', () => {
    for (const measurementId of ['', undefined, null, 'G-XXXXXXXXXX', 'UA-12345-1']) {
      const { window, document, appended } = fakeBrowser()
      const analytics = createAnalytics({ measurementId, window, document })
      expect(analytics.enabled).toBe(false)
      expect(analytics.initialize()).toBe(false)
      analytics.trackPageView('/studio', 'Tactical Studio')
      analytics.trackEvent('open_studio', { source: 'landing_hero' })
      expect(window.gtag).toBeUndefined()
      expect(window.dataLayer).toEqual([])
      expect(appended).toHaveLength(0)
    }

    // No window/document (SSR or a non-browser unit test) is also a safe no-op.
    const serverSide = createAnalytics({ measurementId: 'G-ABC123DEF4', window: null, document: null })
    expect(serverSide.enabled).toBe(true)
    expect(serverSide.initialize()).toBe(false)
    serverSide.trackPageView('/privacy', 'Privacy Policy')
    serverSide.trackEvent('language_changed', { language: 'ar' })
  })

  it('sends nothing through the default exports while the env var is absent', () => {
    vi.stubEnv('VITE_GA_MEASUREMENT_ID', '')
    expect(() => {
      trackPageView('/studio', 'Tactical Studio')
      trackEvent('open_studio', { source: 'landing_hero' })
    }).not.toThrow()
    // No DOM is touched in the node test environment when analytics is disabled.
    expect(canonicalPagePath('/studio')).toBe('/studio')
  })
})

describe('Google Analytics 4 runtime', () => {
  it('queues classic Arguments objects so gtag.js processes config and event commands', () => {
    const { window, document } = fakeBrowser()
    const analytics = createAnalytics({ measurementId: 'G-ABC123DEF4', window, document, origin: 'https://app.test' })
    analytics.initialize()
    analytics.trackEvent('open_studio', { source: 'landing_hero' })

    const layer = window.dataLayer ?? []
    expect(layer).toHaveLength(3)
    for (const entry of layer) {
      expect(Array.isArray(entry)).toBe(false)
      expect(Object.prototype.toString.call(entry)).toBe('[object Arguments]')
    }
    expect(window.gtag?.toString()).not.toContain('=>')
    expect(dataLayerOf(window).map((entry) => entry[0])).toEqual(['js', 'config', 'event'])
  })

  it('loads gtag.js asynchronously once with privacy-safe config', () => {
    const { window, document, appended } = fakeBrowser()
    const analytics = createAnalytics({ measurementId: 'G-ABC123DEF4', window, document, origin: 'https://app.tacticalgenius.test' })
    expect(analytics.enabled).toBe(true)
    expect(analytics.initialize()).toBe(true)
    expect(analytics.initialize()).toBe(true)

    const layer = dataLayerOf(window)
    expect(layer[0]?.[0]).toBe('js')
    expect(layer[1]).toEqual(['config', 'G-ABC123DEF4', { anonymize_ip: true, send_page_view: false }])
    expect(appended).toHaveLength(1)
    expect(appended[0]?.async).toBe(true)
    expect(appended[0]?.src).toBe('https://www.googletagmanager.com/gtag/js?id=G-ABC123DEF4')
    expect(appended[0]?.attributes['data-tg-ga4']).toBe('G-ABC123DEF4')
  })

  it('fires page_view and custom events cleanly when configured', () => {
    const { window, document } = fakeBrowser()
    let clock = 1_000
    const analytics = createAnalytics({
      measurementId: 'G-ABC123DEF4',
      window,
      document,
      origin: 'https://app.tacticalgenius.test',
      now: () => clock,
    })

    analytics.trackPageView('/studio', 'Tactical Studio')
    expect(lastEvent(window)).toEqual([
      'event',
      'page_view',
      {
        page_path: '/studio',
        page_location: 'https://app.tacticalgenius.test/studio',
        page_title: 'Tactical Studio',
      },
    ])

    clock += 2_000
    analytics.trackEvent('open_studio', { source: 'landing_hero' })
    expect(lastEvent(window)).toEqual(['event', 'open_studio', { source: 'landing_hero' }])

    analytics.trackEvent('social_click', { platform: 'youtube' })
    expect(lastEvent(window)).toEqual(['event', 'social_click', { platform: 'youtube' }])

    analytics.trackEvent('language_changed', { language: 'ar' })
    expect(lastEvent(window)).toEqual(['event', 'language_changed', { language: 'ar' }])

    analytics.trackEvent('pwa_installed')
    expect(lastEvent(window)).toEqual(['event', 'pwa_installed', {}])

    for (const eventName of ANALYTICS_EVENTS) {
      // Every declared event name is accepted by the runtime allowlist.
      analytics.trackEvent(eventName as AnalyticsEventName, {})
    }
    expect(dataLayerOf(window).filter((entry) => entry[0] === 'event').length).toBeGreaterThanOrEqual(ANALYTICS_EVENTS.length)
  })

  it('de-duplicates the same page view inside the StrictMode window but tracks later routes', () => {
    const { window, document } = fakeBrowser()
    let clock = 10_000
    const analytics = createAnalytics({ measurementId: 'G-ABC123DEF4', window, document, now: () => clock, origin: 'https://app.test' })
    analytics.trackPageView('/dashboard', 'Dashboard')
    analytics.trackPageView('/dashboard', 'Dashboard')
    const afterDuplicate = dataLayerOf(window).filter((entry) => entry[0] === 'event')
    expect(afterDuplicate).toHaveLength(1)

    clock += 2_000
    analytics.trackPageView('/privacy', 'Privacy Policy')
    expect(dataLayerOf(window).filter((entry) => entry[0] === 'event')).toHaveLength(2)
    expect(dataLayerOf(window).filter((entry) => entry[0] === 'event')[1]?.[2]).toMatchObject({ page_path: '/privacy' })

    clock += 2_000
    analytics.trackEvent('export_video', { surface: 'performance', format: '11-a-side' })
    expect(lastEvent(window)).toEqual(['event', 'export_video', { surface: 'performance', format: '11-a-side' }])
  })

  it('never forwards PII, secrets or user payloads, even if a caller passes them', () => {
    const { window, document, appended } = fakeBrowser()
    const analytics = createAnalytics({ measurementId: 'G-ABC123DEF4', window, document, origin: 'https://app.test' })
    const risky = {
      email: 'coach@example.com',
      name: 'Ahmed Hassan',
      password: 'correct-horse-battery-staple',
      tactic: '{"players":[{"name":"Ahmed"}],"drawings":[]}',
      token: '00000000-0000-0000-0000-000000000000.abcdef0123456789abcdef0123456789',
      room: '00000000-0000-0000-0000-000000000000.abcdef0123456789abcdef0123456789',
      fullUrl: 'https://app.test/live-lecture?live=secret',
    }
    analytics.trackEvent('share_app', { ...risky, surface: 'footer' } as never)
    expect(lastEvent(window)).toEqual(['event', 'share_app', { surface: 'footer' }])

    // A sensitive value placed inside an allowlisted key is rejected by its value shape.
    analytics.trackEvent('share_app', { surface: 'coach@example.com' })
    expect(lastEvent(window)).toEqual(['event', 'share_app', {}])
    analytics.trackEvent('social_click', { platform: 'coach@example.com' as never })
    expect(lastEvent(window)).toEqual(['event', 'social_click', {}])
    analytics.trackEvent('run_simulation', { format: '<script>alert(1)</script>' })
    expect(lastEvent(window)).toEqual(['event', 'run_simulation', {}])

    const dump = JSON.stringify(window.dataLayer)
    for (const secret of ['coach@example.com', 'Ahmed Hassan', 'correct-horse', 'players', 'abcdef0123456789', 'fullUrl']) {
      expect(dump).not.toContain(secret)
    }

    // Unknown event names are ignored at runtime even if TypeScript is bypassed.
    const before = dataLayerOf(window).length
    analytics.trackEvent('track_user_email' as AnalyticsEventName, {})
    expect(dataLayerOf(window)).toHaveLength(before)

    // The only network request ever injected is the GA script for the configured ID.
    expect(appended.every((script) => script.src.startsWith('https://www.googletagmanager.com/gtag/js?id='))).toBe(true)
    expect(appended.every((script) => !script.src.includes('coach'))).toBe(true)
  })

  it('strips query strings, room tokens, hashes and emails from page locations and titles', () => {
    const { window, document } = fakeBrowser()
    let clock = 50_000
    const analytics = createAnalytics({ measurementId: 'G-ABC123DEF4', window, document, origin: 'https://app.test', now: () => clock })

    analytics.trackPageView('/live-lecture?live=uuid.abcdef0123456789#section', 'Live Lecture')
    const first = lastEvent(window)[2] as Record<string, string>
    expect(first.page_path).toBe('/live-lecture')
    expect(first.page_location).toBe('https://app.test/live-lecture')
    expect(JSON.stringify(first)).not.toContain('uuid.abcdef')

    clock += 2_000
    analytics.trackPageView('https://app.test/privacy?invite=id.token#contact', 'Privacy Policy')
    expect((lastEvent(window)[2] as Record<string, string>).page_location).toBe('https://app.test/privacy')

    clock += 2_000
    analytics.trackPageView('/terms', 'Terms for coach@example.com')
    const noTitle = lastEvent(window)[2] as Record<string, string>
    expect(noTitle.page_path).toBe('/terms')
    expect(noTitle.page_title).toBeUndefined()
    expect(JSON.stringify(noTitle)).not.toContain('coach@example.com')

    clock += 2_000
    analytics.trackPageView('/users/coach@example.com', 'Profile')
    expect((lastEvent(window)[2] as Record<string, string>).page_path).toBe('/')
  })

  it('canonicalises and sanitises paths, titles and params with pure helpers', () => {
    expect(canonicalPagePath('')).toBe('/')
    expect(canonicalPagePath('studio?x=1')).toBe('/studio')
    expect(canonicalPagePath('https://app.test/performance-analysis?live=secret#top')).toBe('/performance-analysis')
    expect(canonicalPagePath('/' + 'a'.repeat(200))).toBe('/')
    expect(canonicalPagePath('/{"tactic":true}')).toBe('/')
    expect(sanitizeAnalyticsTitle('  Tactical\tStudio  ')).toBe('Tactical Studio')
    expect(sanitizeAnalyticsTitle('Coach coach@example.com')).toBeNull()
    expect(sanitizeAnalyticsTitle('{"tactic":"json"}')).toBeNull()
    expect(sanitizeAnalyticsParams({ language: 'en', source: 'landing_hero', email: 'coach@example.com', platform: 'youtube' })).toEqual({
      language: 'en',
      source: 'landing_hero',
      platform: 'youtube',
    })
    expect(sanitizeAnalyticsParams({ surface: 'has spaces', platform: 'linkedin', language: 'fr' })).toEqual({})
    expect(sanitizeAnalyticsParams(null)).toEqual({})
  })
})
