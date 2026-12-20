import { describe, expect, it, vi } from 'vitest'
import { handleLiveCapabilityRequest } from '../../../../server/liveCapabilityHandler'

const env = { SUPABASE_URL: 'https://example.supabase.co', SUPABASE_ANON_KEY: 'anon-test', SUPABASE_JWT_SECRET: 'server-signing-secret', APP_ORIGIN: 'https://app.example' }
const request = (body: unknown, headers: Record<string, string> = {}) => new Request('https://app.example/api/live-capability', { method: 'POST', headers: { origin: 'https://app.example', 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) })
const decode = (value: string) => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/')), (char) => char.charCodeAt(0))))

describe('live capability issuer', () => {
  it('fails closed when the signing secret is missing', async () => {
    const response = await handleLiveCapabilityRequest(request({ roomId: '11111111-1111-4111-8111-111111111111.' + 'a'.repeat(32), role: 'viewer' }), { ...env, SUPABASE_JWT_SECRET: undefined })
    expect(response.status).toBe(503)
  })

  it('issues a room-scoped viewer token without granting host role', async () => {
    const response = await handleLiveCapabilityRequest(request({ roomId: '11111111-1111-4111-8111-111111111111.' + 'a'.repeat(32), role: 'viewer' }), env)
    const result = await response.json() as { token: string }
    expect(response.status).toBe(200)
    const claims = decode(result.token.split('.')[1]!)
    expect(claims).toMatchObject({ room_id: '11111111-1111-4111-8111-111111111111.' + 'a'.repeat(32), room_role: 'viewer', role: 'tg_live_lecture' })
    expect(claims.host_user_id).toBeUndefined()
  })

  it('requires the room owner account for host capabilities', async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ id: '11111111-1111-4111-8111-111111111111' }), { status: 200 }))
    const body = { roomId: '11111111-1111-4111-8111-111111111111.' + 'b'.repeat(32), role: 'host' }
    const response = await handleLiveCapabilityRequest(request(body, { authorization: 'Bearer valid-user-jwt' }), env, fetcher)
    const result = await response.json() as { token: string }
    const claims = decode(result.token.split('.')[1]!)
    expect(response.status).toBe(200)
    expect(claims).toMatchObject({ host_user_id: '11111111-1111-4111-8111-111111111111', room_id: body.roomId, room_role: 'host', role: 'tg_live_lecture' })
    expect(claims.sub).not.toBe(claims.host_user_id)
    expect(fetcher).toHaveBeenCalledOnce()
    const denied = await handleLiveCapabilityRequest(request(body), env, fetcher)
    expect(denied.status).toBe(401)
    const otherUser = vi.fn(async () => new Response(JSON.stringify({ id: '22222222-2222-4222-8222-222222222222' }), { status: 200 }))
    const stolen = await handleLiveCapabilityRequest(request(body, { authorization: 'Bearer another-user' }), env, otherUser)
    expect(stolen.status).toBe(401)
  })

  it('rejects cross-origin capability requests', async () => {
    const response = await handleLiveCapabilityRequest(request({ roomId: '11111111-1111-4111-8111-111111111111.' + 'a'.repeat(32), role: 'viewer' }, { origin: 'https://evil.example' }), env)
    expect(response.status).toBe(403)
  })

  it('renews the current session only with its signed prior capability; refreshes create a new session', async () => {
    const body = { roomId: '11111111-1111-4111-8111-111111111111.' + 'a'.repeat(32), role: 'viewer' }
    const initial = await (await handleLiveCapabilityRequest(request(body), env)).json() as { token: string; sessionId: string; startedAt: number }
    const renewed = await (await handleLiveCapabilityRequest(request({ ...body, previousToken: initial.token }), env)).json() as typeof initial
    expect(renewed.sessionId).toBe(initial.sessionId)
    expect(renewed.startedAt).toBe(initial.startedAt)
    const refreshed = await (await handleLiveCapabilityRequest(request(body), env)).json() as typeof initial
    expect(refreshed.sessionId).not.toBe(initial.sessionId)
    expect((await handleLiveCapabilityRequest(request({ ...body, previousToken: 'invalid' }), env)).status).toBe(401)
    expect((await handleLiveCapabilityRequest(request({ ...body, roomId: body.roomId.replace(/a/g, 'b'), previousToken: initial.token }), env)).status).toBe(401)
  })

  it('returns only provider-issued optional ICE credentials from the server endpoint', async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ iceServers: [{ urls: ['turn:turn.example:3478'], username: 'ephemeral-user', credential: 'ephemeral-password' }] }), { status: 200 }))
    const response = await handleLiveCapabilityRequest(request({ roomId: '11111111-1111-4111-8111-111111111111.' + 'd'.repeat(32), role: 'viewer' }), { ...env, LIVE_TURN_CREDENTIAL_URL: 'https://turn.example/credentials', LIVE_TURN_API_TOKEN: 'server-only' }, fetcher)
    const result = await response.json() as { iceServers: Array<{ username: string }> }
    expect(result.iceServers[0]?.username).toBe('ephemeral-user')
    expect(fetcher).toHaveBeenCalledWith('https://turn.example/credentials', expect.objectContaining({ headers: { authorization: 'Bearer server-only' } }))
  })
})
