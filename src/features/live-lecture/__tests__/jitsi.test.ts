/// <reference types="node" />
import { describe, expect, it, vi } from 'vitest'
import { handleJitsiTokenRequest } from '../../../../server/jitsiTokenHandler'
import {
  bindJitsiEvents,
  createJitsiOptions,
  DEFAULT_JITSI_DOMAIN,
  filmstripOverwriteConfig,
  getOrCreateViewerId,
  jitsiRejoinUrl,
  jitsiRoomName,
  jitsiRoomUrl,
  JITSI_EVENTS,
  JITSI_FILMSTRIP_CONFIG,
  JITSI_TOOLBAR_BUTTONS,
  JITSI_VIEWER_ID_KEY,
  loadJitsiExternalApi,
  publicJitsiConfig,
  resolveJitsiDomain,
} from '../jitsi'
import type { JitsiApi, JitsiEvent } from '../jitsi'

const host = '11111111-1111-4111-8111-111111111111'
const roomId = `${host}.${'a'.repeat(32)}`
const env = {
  APP_ORIGIN: 'https://app.example.test', SUPABASE_URL: 'https://project.supabase.co', SUPABASE_ANON_KEY: 'public-anon',
  JITSI_PROVIDER: 'self-hosted', JITSI_DOMAIN: 'meet.example.test', JITSI_EXTERNAL_API_URL: 'https://meet.example.test/external_api.js',
  JITSI_JWT_APP_ID: 'app', JITSI_JWT_SECRET: 'server-only-test-secret', JITSI_JWT_ISSUER: 'issuer', JITSI_JWT_AUDIENCE: 'audience', JITSI_JWT_SUBJECT: 'meet.example.test',
}
function request(body: unknown, authorization?: string, overrides: HeadersInit = {}) {
  return new Request('https://app.example.test/api/jitsi-token', { method: 'POST', headers: { origin: 'https://app.example.test', 'content-type': 'application/json', ...(authorization ? { authorization } : {}), ...Object.fromEntries(new Headers(overrides)) }, body: JSON.stringify(body) })
}
async function data(response: Response) { return await response.json() as Record<string, unknown> }
function decode(token: string) { return JSON.parse(Buffer.from(token.split('.')[1]!, 'base64url').toString()) as Record<string, unknown> }

describe('Jitsi token handler', () => {
  it('mints a room-scoped viewer token using a valid pseudonymous viewer ID', async () => {
    const viewerId = '33333333-3333-4333-8333-333333333333'
    const response = await handleJitsiTokenRequest(request({ roomId, role: 'viewer', displayName: ' Guest <script>  ', viewerId }), env)
    const result = await data(response)
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(result.roomName).toBe(`tactical-genius-${'a'.repeat(32)}`)
    const claims = decode(result.token as string)
    expect(claims.room).toBe(result.roomName)
    expect((claims.context as { user: { id: string; name: string; moderator: boolean } }).user).toMatchObject({ id: viewerId, name: 'Guest script', moderator: false })
    expect(JSON.stringify(result)).not.toContain(env.JITSI_JWT_SECRET)
  })

  it('requires the server-verified user to own a host room', async () => {
    const fetcher = vi.fn(async () => Response.json({ id: host }))
    const suppliedViewerId = '33333333-3333-4333-8333-333333333333'
    const response = await handleJitsiTokenRequest(request({ roomId, role: 'host', displayName: 'Coach', viewerId: suppliedViewerId }, 'Bearer access'), env, fetcher)
    expect(response.status).toBe(200)
    const claims = decode((await data(response)).token as string)
    expect((claims.context as { user: { id: string; moderator: boolean } }).user).toMatchObject({ id: host, moderator: true })
    expect(fetcher).toHaveBeenCalledOnce()
    const wrongUser = await handleJitsiTokenRequest(request({ roomId, role: 'host', displayName: 'Coach' }, 'Bearer access'), env, async () => Response.json({ id: '22222222-2222-4222-8222-222222222222' }))
    expect(wrongUser.status).toBe(401)
  })

  it('falls back to a server UUID when a guest ID is missing or invalid', async () => {
    for (const viewerId of [undefined, 'not-a-uuid']) {
      const response = await handleJitsiTokenRequest(request({ roomId, role: 'viewer', displayName: 'Guest', ...(viewerId ? { viewerId } : {}) }), env)
      const claims = decode((await data(response)).token as string)
      const user = (claims.context as { user: { id: string; moderator: boolean } }).user
      expect(user.id).toMatch(/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i)
      expect(user.moderator).toBe(false)
    }
  })

  it('rejects malformed input, cross-origin requests, and unconfigured production', async () => {
    expect((await handleJitsiTokenRequest(request({ roomId, role: 'owner', displayName: 'x' }), env)).status).toBe(400)
    expect((await handleJitsiTokenRequest(request({ roomId, role: 'viewer', displayName: 'x', secret: 'oops' }), env)).status).toBe(400)
    const badOrigin = new Request('https://app.example.test/api/jitsi-token', { method: 'POST', headers: { origin: 'https://evil.test', 'content-type': 'application/json' }, body: JSON.stringify({ roomId, role: 'viewer', displayName: 'x' }) })
    expect((await handleJitsiTokenRequest(badOrigin, env)).status).toBe(403)
    expect((await handleJitsiTokenRequest(request({ roomId, role: 'viewer', displayName: 'x' }), { ...env, JITSI_JWT_SECRET: '' })).status).toBe(503)
  })
})

describe('Jitsi IFrame configuration and events', () => {
  it('reuses a browser-stored viewer ID across joins and refreshes', () => {
    const values = new Map<string, string>()
    const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value) } }
    const first = getOrCreateViewerId(storage)
    expect(values.get(JITSI_VIEWER_ID_KEY)).toBe(first)
    expect(getOrCreateViewerId(storage)).toBe(first)
    expect(first).toMatch(/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i)
  })

  it('keeps an in-memory viewer ID when browser storage is unavailable', () => {
    const unavailable = { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('blocked') } }
    const first = getOrCreateViewerId(unavailable)
    expect(getOrCreateViewerId(unavailable)).toBe(first)
  })

  it('deduplicates and loads the external API script once', async () => {
    const previousWindow = globalThis.window
    let appended = 0
    let listener: (() => void) | undefined
    const script = {
      dataset: {} as Record<string, string>,
      addEventListener: vi.fn((event: string, callback: () => void) => { if (event === 'load') listener = callback }),
      removeEventListener: vi.fn(), remove: vi.fn(),
    }
    const doc = {
      querySelectorAll: () => [], createElement: () => script,
      head: { append: () => { appended += 1; Object.defineProperty(globalThis, 'window', { value: { JitsiMeetExternalAPI: class {} }, configurable: true, writable: true }); listener?.() } },
      documentElement: { append: vi.fn() },
    } as unknown as Document
    try {
      Object.defineProperty(globalThis, 'window', { value: {}, configurable: true, writable: true })
      const first = loadJitsiExternalApi('https://meet.example.test/external_api.js', doc)
      const second = loadJitsiExternalApi('https://meet.example.test/external_api.js', doc)
      await expect(first).resolves.toBe(globalThis.window.JitsiMeetExternalAPI)
      await expect(second).resolves.toBe(globalThis.window.JitsiMeetExternalAPI)
      expect(appended).toBe(1)
    } finally { Object.defineProperty(globalThis, 'window', { value: previousWindow, configurable: true, writable: true }) }
  })

  it('starts muted and removes event listeners exactly once', () => {
    const node = {} as HTMLElement
    const options = createJitsiOptions({ roomName: 'room', parentNode: node, token: 'jwt', displayName: 'Coach', language: 'ar', onload: vi.fn() })
    expect(options.configOverwrite.startWithAudioMuted).toBe(true)
    expect(options.configOverwrite.startWithVideoMuted).toBe(true)
    expect(options.lang).toBe('ar')
    expect(options.width).toBe('100%')
    expect(options.height).toBe('100%')
    expect(options.configOverwrite.toolbarButtons).toEqual(JITSI_TOOLBAR_BUTTONS)
    expect(options.configOverwrite.toolbarButtons).not.toContain('chat')
    expect(options.configOverwrite.toolbarButtons).not.toContain('tileview')
    expect(options.configOverwrite.enableAutomaticReconnect).toBe(true)
    expect(options.configOverwrite.prejoinConfig.enabled).toBe(false)
    expect(options.configOverwrite.disableTileView).toBe(true)
    expect(options.configOverwrite.tileView.disabled).toBe(true)
    expect(options.configOverwrite.filmstrip).toEqual(JITSI_FILMSTRIP_CONFIG)
    expect(options.configOverwrite.filmstrip.disableStageFilmstrip).toBe(true)
    expect(options.interfaceConfigOverwrite.SHOW_JITSI_WATERMARK).toBe(false)
    expect(options.interfaceConfigOverwrite.SHOW_CHROME_EXTENSION_BANNER).toBe(false)
    expect(options.interfaceConfigOverwrite.filmStripOnly).toBe(false)
    expect(options.interfaceConfigOverwrite.AUTO_PIN_LATEST_SCREEN_SHARE).toBe('remote-only')
    const listeners = new Map<string, (payload?: JitsiEvent) => void>()
    const on = vi.fn((event: string, handler: (payload?: JitsiEvent) => void) => listeners.set(event, handler))
    const off = vi.fn((event: string) => listeners.delete(event))
    const api = { on, off, executeCommand: vi.fn(), dispose: vi.fn() } as unknown as JitsiApi
    const handler = vi.fn()
    const cleanup = bindJitsiEvents(api, handler)
    const registered = on.mock.calls.length
    listeners.get('videoConferenceJoined')?.({})
    expect(handler).toHaveBeenCalledWith('videoConferenceJoined', {})
    cleanup(); cleanup()
    expect(off).toHaveBeenCalledTimes(registered) // all documented handlers are removed once
    expect(JITSI_EVENTS).toContain('contentSharingParticipantsChanged')
    expect(JITSI_EVENTS).toContain('screenSharingStatusChanged')
  })

  it('builds a reversible filmstrip overwrite for Focus and screen-share suppression', () => {
    expect(filmstripOverwriteConfig(true)).toEqual({ filmstrip: { ...JITSI_FILMSTRIP_CONFIG, disabled: true } })
    expect(filmstripOverwriteConfig(false)).toEqual({ filmstrip: { ...JITSI_FILMSTRIP_CONFIG, disabled: false } })
    expect(filmstripOverwriteConfig(true).filmstrip.disableStageFilmstrip).toBe(true)
    expect(filmstripOverwriteConfig(false).filmstrip.disabled).toBe(false)
  })
})

describe('Jitsi public domain and fallback URL helpers', () => {
  it('defaults to meet.jit.si and accepts a VITE_JITSI_DOMAIN override', () => {
    expect(DEFAULT_JITSI_DOMAIN).toBe('meet.jit.si')
    expect(resolveJitsiDomain({})).toBe('meet.jit.si')
    expect(resolveJitsiDomain({ VITE_JITSI_DOMAIN: 'jitsi.school.example' })).toBe('jitsi.school.example')
    expect(resolveJitsiDomain({ VITE_JITSI_DEV_DOMAIN: 'legacy.example' })).toBe('legacy.example')
    expect(resolveJitsiDomain({ VITE_JITSI_DOMAIN: 'https://Jitsi.Example.org/path' })).toBe('jitsi.example.org')
    expect(resolveJitsiDomain({ VITE_JITSI_DOMAIN: 'javascript:alert(1)' })).toBe('meet.jit.si')
  })

  it('builds public room config for the default and a custom Jitsi domain', () => {
    const suffix = 'a'.repeat(32)
    const room = publicJitsiConfig(roomId)
    expect(room).toMatchObject({
      provider: 'public',
      domain: 'meet.jit.si',
      externalApiUrl: 'https://meet.jit.si/external_api.js',
      roomName: `tactical-genius-${suffix}`,
      publicMode: true,
      endConferenceSupported: false,
    })
    expect(room.token).toBeUndefined()
    const custom = publicJitsiConfig(roomId, { VITE_JITSI_DOMAIN: 'meet.example.test' })
    expect(custom.domain).toBe('meet.example.test')
    expect(custom.externalApiUrl).toBe('https://meet.example.test/external_api.js')
    expect(jitsiRoomName(roomId)).toBe(`tactical-genius-${suffix}`)
  })

  it('generates matching Rejoin and Open in New Tab URLs for the same room id', () => {
    const suffix = 'a'.repeat(32)
    const config = { domain: 'meet.jit.si', roomName: `tactical-genius-${suffix}` }
    expect(jitsiRoomUrl(config)).toBe(`https://meet.jit.si/tactical-genius-${suffix}`)
    expect(jitsiRejoinUrl(config)).toBe(jitsiRoomUrl(config))
    expect(jitsiRoomUrl({ domain: '8x8.vc', roomName: 'app/tactical-genius-x' })).toBe('https://8x8.vc/app/tactical-genius-x')
  })
})
