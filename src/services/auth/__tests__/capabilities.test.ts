import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { handleCapabilityRequest } from '../../../../server/capabilityHandler'
import {
  checkCapabilities, ensureAdminAccess, getCapabilitiesSnapshot, resetCapabilities, useIsAdmin,
} from '../capabilities'
import { writeCloudSession } from '@/services/cloud/session'

const SUPABASE = 'https://supabase.example.test'
const SESSION = {
  access_token: 'access-token', refresh_token: 'refresh-token',
  expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: 'user-1', email: 'coach@example.test' },
}

function capabilityEnv(overrides: Record<string, string | undefined> = {}) {
  return {
    SUPABASE_URL: SUPABASE, SUPABASE_ANON_KEY: 'anon-key', ADMIN_PRIORITY_EMAILS: 'Boss@Example.com',
    ...overrides,
  }
}

function authFetcher(user: { id: string; email?: string } | null) {
  const calls: Array<{ url: string; authorization: string | null; apikey: string | null }> = []
  const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const headers = new Headers(init?.headers)
    calls.push({ url: String(input), authorization: headers.get('authorization'), apikey: headers.get('apikey') })
    return user ? Response.json(user) : new Response('{}', { status: 401 })
  })
  return { fetcher: fetcher as unknown as typeof fetch, calls }
}

describe('server-verified capability check', () => {
  it('returns isAdmin true only for a server-verified Supabase session whose email is in the server-only allowlist', async () => {
    const admin = authFetcher({ id: 'admin-1', email: 'boss@example.com' })
    const response = await handleCapabilityRequest(
      new Request('https://app.example.test/api/capabilities', { headers: { authorization: 'Bearer admin-token' } }),
      capabilityEnv(), admin.fetcher,
    )
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(await response.json()).toMatchObject({
      isAdmin: true, plan: 'pro', pro: true, cloudSyncAllowed: true, shareLinksAllowed: true,
      analyses: { source: 'admin', remaining: null, monthlyLimit: null },
      entitlementsAvailable: false,
    })
    expect(admin.calls).toEqual([{ url: `${SUPABASE}/auth/v1/user`, authorization: 'Bearer admin-token', apikey: 'anon-key' }])
  })

  it('fails closed for guests, invalid tokens, non-admin emails and a missing allowlist', async () => {
    const guest = authFetcher(null)
    const guestResponse = await handleCapabilityRequest(new Request('https://app.example.test/api/capabilities'), capabilityEnv(), guest.fetcher)
    expect(await guestResponse.json()).toMatchObject({ isAdmin: false, plan: 'free', pro: false, packCredits: 0 })
    expect(guest.calls).toHaveLength(0)

    const invalid = authFetcher(null)
    const invalidResponse = await handleCapabilityRequest(
      new Request('https://app.example.test/api/capabilities', { headers: { authorization: 'Bearer forged' } }),
      capabilityEnv(), invalid.fetcher,
    )
    expect(await invalidResponse.json()).toMatchObject({ isAdmin: false, plan: 'free', pro: false })

    const nonAdmin = authFetcher({ id: 'coach-1', email: 'coach@example.test' })
    const nonAdminResponse = await handleCapabilityRequest(
      new Request('https://app.example.test/api/capabilities', { headers: { authorization: 'Bearer coach-token' } }),
      capabilityEnv(), nonAdmin.fetcher,
    )
    expect(await nonAdminResponse.json()).toMatchObject({ isAdmin: false, plan: 'free', pro: false, packCredits: 0 })

    const missingAllowlist = authFetcher({ id: 'admin-1', email: 'boss@example.com' })
    const missingResponse = await handleCapabilityRequest(
      new Request('https://app.example.test/api/capabilities', { headers: { authorization: 'Bearer admin-token' } }),
      capabilityEnv({ ADMIN_PRIORITY_EMAILS: '' }), missingAllowlist.fetcher,
    )
    expect(await missingResponse.json()).toMatchObject({ isAdmin: false, plan: 'free', pro: false })
    // The server still verifies the bearer identity to derive a non-admin plan.
    expect(missingAllowlist.calls).toHaveLength(1)

    const network = vi.fn(async () => { throw new TypeError('fetch failed') }) as unknown as typeof fetch
    const offlineResponse = await handleCapabilityRequest(
      new Request('https://app.example.test/api/capabilities', { headers: { authorization: 'Bearer admin-token' } }),
      capabilityEnv(), network,
    )
    expect(await offlineResponse.json()).toMatchObject({ isAdmin: false, plan: 'free', pro: false })

    const wrongMethod = await handleCapabilityRequest(
      new Request('https://app.example.test/api/capabilities', { method: 'PUT' }), capabilityEnv(), nonAdmin.fetcher,
    )
    expect(wrongMethod.status).toBe(405)
  })
})

describe('client capability gate', () => {
  const storage = new Map<string, string>()

  beforeEach(() => {
    storage.clear()
    vi.stubEnv('VITE_SUPABASE_URL', SUPABASE)
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon-key')
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => storage.set(key, value),
        removeItem: (key: string) => storage.delete(key),
      },
      addEventListener: () => {},
      removeEventListener: () => {},
    })
    resetCapabilities()
    writeCloudSession(SESSION)
  })

  afterEach(() => {
    writeCloudSession(null)
    resetCapabilities()
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  })

  it('calls /api/capabilities with the session bearer token and unlocks only on an explicit { isAdmin: true }', async () => {
    const fetchMock = vi.fn(async () => Response.json({ isAdmin: true }))
    vi.stubGlobal('fetch', fetchMock)
    await expect(ensureAdminAccess()).resolves.toBe(true)
    expect(getCapabilitiesSnapshot()).toMatchObject({ status: 'verified', isAdmin: true, userId: 'user-1' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('/api/capabilities')
    expect(init.method).toBe('GET')
    expect(new Headers(init.headers).get('authorization')).toBe('Bearer access-token')
    expect(init.credentials).toBe('omit')
  })

  it('keeps non-admin signed-in users locked and makes no request for guests', async () => {
    const fetchMock = vi.fn(async () => Response.json({ isAdmin: false }))
    vi.stubGlobal('fetch', fetchMock)
    await expect(ensureAdminAccess()).resolves.toBe(false)
    expect(getCapabilitiesSnapshot().isAdmin).toBe(false)

    writeCloudSession(null)
    await expect(ensureAdminAccess()).resolves.toBe(false)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('fails closed if the capability endpoint errors or returns a malformed body', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('nope', { status: 500 })))
    await expect(checkCapabilities()).resolves.toBe(false)
    expect(getCapabilitiesSnapshot().isAdmin).toBe(false)

    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ isAdmin: 'yes' })))
    await expect(checkCapabilities({ force: true })).resolves.toBe(false)

    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline') }))
    await expect(checkCapabilities({ force: true })).resolves.toBe(false)
    expect(getCapabilitiesSnapshot()).toMatchObject({ status: 'error', isAdmin: false })
    // The exported hook exists for UI call sites; this smoke assertion keeps it wired.
    expect(typeof useIsAdmin).toBe('function')
  })
})
