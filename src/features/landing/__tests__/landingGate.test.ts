import { describe, expect, it } from 'vitest'
import {
  DEEP_LINK_QUERY_KEYS,
  hasDeepLinkParams,
  isLegalPath,
  LANDING_PATH,
  resolveRootDeepLink,
} from '../landingGate'

const INVITE = '11111111-1111-4111-8111-111111111111.aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'

describe('local-first root routing', () => {
  it('has no landing gate on the workspace root and keeps marketing on /welcome', () => {
    expect(LANDING_PATH).toBe('/welcome')
  })

  it('only recognises in-app deep links, never the retired live room codes', () => {
    expect([...DEEP_LINK_QUERY_KEYS]).toEqual(['invite', 'tactic', 'share'])
    for (const legacy of ['live', 'room', 'code']) {
      expect(hasDeepLinkParams(`?${legacy}=anything`)).toBe(false)
      expect(resolveRootDeepLink(`?${legacy}=anything`)).toBeNull()
    }
    expect(hasDeepLinkParams('')).toBe(false)
    expect(hasDeepLinkParams('?utm_source=x')).toBe(false)
    expect(resolveRootDeepLink('')).toBeNull()
    expect(resolveRootDeepLink('?utm_source=x&ref=landing')).toBeNull()
  })

  it('routes workspace invites and shared tactic links straight into their screens', () => {
    expect(resolveRootDeepLink(`?invite=${INVITE}`)).toBe(`/workspace?invite=${INVITE}`)
    expect(resolveRootDeepLink('?tactic=abc123&format=7-a-side')).toBe('/studio?tactic=abc123&format=7-a-side')
    expect(resolveRootDeepLink('?share=tactic-42#bench')).toBe('/studio?share=tactic-42#bench')
    expect(resolveRootDeepLink('?invite=')).toBeNull()
  })

  it('recognises the three standalone legal routes', () => {
    expect(isLegalPath('/privacy')).toBe(true)
    expect(isLegalPath('/terms')).toBe(true)
    expect(isLegalPath('/refund')).toBe(true)
    expect(isLegalPath('/privacy/')).toBe(false)
    expect(isLegalPath('/')).toBe(false)
    expect(isLegalPath('/studio')).toBe(false)
  })
})
