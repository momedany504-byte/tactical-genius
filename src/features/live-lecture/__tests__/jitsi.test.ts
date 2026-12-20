/// <reference types="node" />
import { describe, expect, it, vi } from 'vitest'
import { handleJitsiTokenRequest } from '../../../../server/jitsiTokenHandler'
import { bindJitsiEvents, createJitsiOptions, JITSI_TOOLBAR_BUTTONS, loadJitsiExternalApi } from '../jitsi'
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
  it('mints a room-scoped viewer token with no moderator authority and no-store headers', async () => {
    const response = await handleJitsiTokenRequest(request({ roomId, role: 'viewer', displayName: ' Guest <script>  ' }), env)
    const result = await data(response)
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(result.roomName).toBe(`tactical-genius-${'a'.repeat(32)}`)
    const claims = decode(result.token as string)
    expect(claims.room).toBe(result.roomName)
    expect((claims.context as { user: { name: string; moderator: boolean } }).user).toMatchObject({ name: 'Guest script', moderator: false })
    expect(JSON.stringify(result)).not.toContain(env.JITSI_JWT_SECRET)
  })

  it('requires the server-verified user to own a host room', async () => {
    const fetcher = vi.fn(async () => Response.json({ id: host }))
    const response = await handleJitsiTokenRequest(request({ roomId, role: 'host', displayName: 'Coach' }, 'Bearer access'), env, fetcher)
    expect(response.status).toBe(200)
    const claims = decode((await data(response)).token as string)
    expect((claims.context as { user: { moderator: boolean } }).user.moderator).toBe(true)
    expect(fetcher).toHaveBeenCalledOnce()
    const wrongUser = await handleJitsiTokenRequest(request({ roomId, role: 'host', displayName: 'Coach' }, 'Bearer access'), env, async () => Response.json({ id: '22222222-2222-4222-8222-222222222222' }))
    expect(wrongUser.status).toBe(401)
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
    expect(options.configOverwrite.toolbarButtons).toEqual(JITSI_TOOLBAR_BUTTONS)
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
  })
})
