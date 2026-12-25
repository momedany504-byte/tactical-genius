import { describe, expect, it } from 'vitest'
import {
  DEEP_LINK_QUERY_KEYS,
  hasDeepLinkParams,
  isLegalPath,
  resolveRootDeepLink,
  shouldShowLandingPage,
} from '../landingGate'

const ROOM = '00000000-0000-4000-8000-000000000000.abcdef0123456789abcdef0123456789'
const INVITE = '11111111-1111-4111-8111-111111111111.aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'

describe('landing page smart bypass', () => {
  it('is shown only to anonymous, non-installed visitors at a clean root URL', () => {
    expect(shouldShowLandingPage({ pathname: '/', signedIn: false, standalone: false })).toBe(true)
    expect(shouldShowLandingPage({ pathname: '/', search: '', signedIn: false, standalone: false })).toBe(true)
    // Marketing campaign parameters do not count as a deep link.
    expect(shouldShowLandingPage({ pathname: '/', search: '?utm_source=newsletter&ref=home', signedIn: false, standalone: false })).toBe(true)
  })

  it('skips the landing page for signed-in users', () => {
    expect(shouldShowLandingPage({ pathname: '/', signedIn: true, standalone: false })).toBe(false)
    expect(shouldShowLandingPage({ pathname: '/', search: '?utm_source=newsletter', signedIn: true, standalone: false })).toBe(false)
  })

  it('skips the landing page inside the installed (standalone) app', () => {
    expect(shouldShowLandingPage({ pathname: '/', signedIn: false, standalone: true })).toBe(false)
    expect(shouldShowLandingPage({ pathname: '/', signedIn: true, standalone: true })).toBe(false)
  })

  it.each([
    '/privacy',
    '/terms',
    '/studio',
    '/simulator',
    '/performance',
    '/live-lecture',
    '/workspace',
    '/sessions',
    '/analytics',
    '/anything-else',
  ])('never blocks the direct route %s', (pathname) => {
    expect(shouldShowLandingPage({ pathname, signedIn: false, standalone: false })).toBe(false)
  })

  it('recognises the two dedicated legal routes', () => {
    expect(isLegalPath('/privacy')).toBe(true)
    expect(isLegalPath('/terms')).toBe(true)
    expect(isLegalPath('/privacy/')).toBe(false)
    expect(isLegalPath('/')).toBe(false)
    expect(isLegalPath('/studio')).toBe(false)
  })

  it.each(DEEP_LINK_QUERY_KEYS)('never blocks a root URL carrying ?%s=…', (key) => {
    const search = `?${key}=${encodeURIComponent(key === 'invite' ? INVITE : key === 'tactic' || key === 'share' ? 'saved-tactic' : ROOM)}`
    expect(hasDeepLinkParams(search)).toBe(true)
    expect(shouldShowLandingPage({ pathname: '/', search, signedIn: false, standalone: false })).toBe(false)
  })

  it('normalises Live Lecture room and room-code queries to the lecture room', () => {
    expect(resolveRootDeepLink(`?live=${ROOM}`)).toBe(`/live-lecture?live=${ROOM}`)
    expect(resolveRootDeepLink(`?room=${encodeURIComponent(ROOM)}`)).toBe(`/live-lecture?live=${ROOM}`)
    expect(resolveRootDeepLink(`?code=${ROOM}`)).toBe(`/live-lecture?live=${ROOM}`)
    // A full invite URL pasted into ?code= is understood too.
    expect(resolveRootDeepLink(`?code=${encodeURIComponent(`https://app.example/live-lecture?live=${ROOM}`)}`)).toBe(
      `/live-lecture?live=${ROOM}`,
    )
    // Malformed room codes still reach the join screen instead of showing marketing.
    expect(resolveRootDeepLink('?live=not-a-room')).toBe('/live-lecture')
    expect(resolveRootDeepLink('?room=')).toBe('/live-lecture')
  })

  it('routes workspace invites and shared tactic links straight into their screens', () => {
    expect(resolveRootDeepLink(`?invite=${INVITE}`)).toBe(`/workspace?invite=${INVITE}`)
    expect(resolveRootDeepLink('?tactic=abc123&format=7-a-side')).toBe('/studio?tactic=abc123&format=7-a-side')
    expect(resolveRootDeepLink('?share=tactic-42#bench')).toBe('/studio?share=tactic-42#bench')
    expect(resolveRootDeepLink('?invite=')).toBeNull()
  })

  it('leaves ordinary root traffic alone', () => {
    expect(hasDeepLinkParams('')).toBe(false)
    expect(hasDeepLinkParams('?utm_source=x')).toBe(false)
    expect(resolveRootDeepLink('')).toBeNull()
    expect(resolveRootDeepLink('?utm_source=x&ref=landing')).toBeNull()
  })
})
