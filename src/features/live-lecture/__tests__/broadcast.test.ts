import { describe, expect, it } from 'vitest'
import { handleBroadcastCapabilityRequest } from '../../../../server/broadcastCapabilityHandler'
import { BROADCAST_CHAT_MAX_LENGTH, broadcastTopic, canManageBroadcast, hostBroadcastTopic, parseYouTubeUrl, validateBroadcastChatMessage } from '../broadcast'

const host = '11111111-1111-4111-8111-111111111111'
const roomId = `${host}.${'a'.repeat(32)}`
const env = { SUPABASE_URL: 'https://project.supabase.co', SUPABASE_ANON_KEY: 'anon-test', SUPABASE_JWT_SECRET: 'broadcast-secret', APP_ORIGIN: 'https://app.example.test' }
const request = (body: unknown, authorization?: string) => new Request('https://app.example.test/api/broadcast-capability', {
  method: 'POST',
  headers: { origin: env.APP_ORIGIN, 'content-type': 'application/json', ...(authorization ? { authorization } : {}) },
  body: JSON.stringify(body),
})

describe('YouTube broadcast validation', () => {
  it('accepts supported URLs and always creates the required nocookie embed', () => {
    for (const value of [
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      'https://youtu.be/dQw4w9WgXcQ?t=30',
      'https://youtube.com/live/dQw4w9WgXcQ',
      'https://www.youtube.com/embed/dQw4w9WgXcQ',
    ]) {
      expect(parseYouTubeUrl(value)).toEqual({
        id: 'dQw4w9WgXcQ',
        embedUrl: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?controls=0&rel=0&modestbranding=1&playsinline=1&enablejsapi=1',
      })
    }
  })

  it('rejects unsafe, malformed, and non-YouTube URLs', () => {
    expect(parseYouTubeUrl('http://youtube.com/watch?v=dQw4w9WgXcQ')).toBeNull()
    expect(parseYouTubeUrl('https://youtube.com.evil.test/watch?v=dQw4w9WgXcQ')).toBeNull()
    expect(parseYouTubeUrl('https://youtube.com:444/watch?v=dQw4w9WgXcQ')).toBeNull()
    expect(parseYouTubeUrl('javascript:alert(1)')).toBeNull()
    expect(parseYouTubeUrl('https://youtube.com/watch?v=too-short')).toBeNull()
  })

  it('normalizes plain-text chat and enforces the 500-character boundary', () => {
    expect(validateBroadcastChatMessage('  hello  ')).toBe('hello')
    expect(validateBroadcastChatMessage('x'.repeat(BROADCAST_CHAT_MAX_LENGTH))).toHaveLength(BROADCAST_CHAT_MAX_LENGTH)
    expect(validateBroadcastChatMessage('x'.repeat(BROADCAST_CHAT_MAX_LENGTH + 1))).toBeNull()
    expect(validateBroadcastChatMessage('   ')).toBeNull()
    expect(validateBroadcastChatMessage({ text: 'spoofed' })).toBeNull()
  })

  it('keeps the shared presence/chat topic separate from the host-only topic', () => {
    expect(broadcastTopic(roomId)).toBe(`broadcast:${roomId}`)
    expect(hostBroadcastTopic(roomId)).toBe(`broadcast:${roomId}:host`)
    expect(canManageBroadcast(roomId, host)).toBe(true)
    expect(canManageBroadcast(roomId, '22222222-2222-4222-8222-222222222222')).toBe(false)
    expect(canManageBroadcast(roomId, undefined)).toBe(false)
  })
})

describe('broadcast host authorization', () => {
  it('issues viewer capability without host identity', async () => {
    const response = await handleBroadcastCapabilityRequest(request({ lectureId: roomId, role: 'viewer' }), env)
    const result = await response.json() as { token: string }
    const payload = JSON.parse(Buffer.from(result.token.split('.')[1]!, 'base64url').toString()) as Record<string, unknown>
    expect(response.status).toBe(200)
    expect(payload).toMatchObject({ purpose: 'youtube_broadcast', room_id: roomId, room_role: 'viewer', role: 'tg_live_lecture' })
    expect(payload.host_user_id).toBeUndefined()
  })

  it('requires the authenticated room owner for host capability', async () => {
    const fetcher = async () => Response.json({ id: host })
    const response = await handleBroadcastCapabilityRequest(request({ lectureId: roomId, role: 'host' }, 'Bearer coach-token'), env, fetcher)
    expect(response.status).toBe(200)
    const denied = await handleBroadcastCapabilityRequest(request({ lectureId: roomId, role: 'host' }), env, fetcher)
    expect(denied.status).toBe(401)
    const stolen = await handleBroadcastCapabilityRequest(request({ lectureId: roomId, role: 'host' }, 'Bearer other-token'), env, async () => Response.json({ id: '22222222-2222-4222-8222-222222222222' }))
    expect(stolen.status).toBe(401)
  })
})
