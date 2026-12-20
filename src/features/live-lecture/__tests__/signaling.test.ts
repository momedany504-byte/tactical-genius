import { describe, expect, it } from 'vitest'
import { MessageRateLimit, validateSignal } from '../signaling'

const host = '11111111-1111-4111-8111-111111111111'
const viewer = '22222222-2222-4222-8222-222222222222'
const connectionId = '33333333-3333-4333-8333-333333333333'
const room = `${host}.${'a'.repeat(32)}`
const offer = { v: 1, room, epoch: host, from: host, to: viewer, connectionId, sequence: 1, negotiation: 1, sentAt: 100_000, type: 'offer', sdp: { type: 'offer', sdp: 'v=0' } }
const valid = (value: unknown, role: 'host' | 'viewer' = 'host') => validateSignal(value, room, host, host, viewer, role, 100_000)

describe('live signaling validation', () => {
  it('permits only the authorized host to offer and viewer to answer', () => {
    expect(valid(offer)).toBe(true)
    expect(valid(offer, 'viewer')).toBe(false)
    const answer = { ...offer, type: 'answer', sdp: { type: 'answer', sdp: 'v=0' } }
    expect(valid(answer, 'viewer')).toBe(true)
    expect(valid(answer)).toBe(false)
  })
  it('rejects cross-room, stale-epoch, wrong-recipient and non-signaling application messages', () => {
    for (const value of [{ ...offer, room: `${host}.${'b'.repeat(32)}` }, { ...offer, epoch: viewer }, { ...offer, from: viewer }, { ...offer, to: host }, { ...offer, v: 2 }, { ...offer, type: 'board' }, { ...offer, snapshot: {} }, { ...offer, sentAt: 1 }, { ...offer, sequence: 0 }, { ...offer, negotiation: 1001 }, { ...offer, sdp: { type: 'offer', sdp: 'x'.repeat(16_000) } }]) expect(valid(value)).toBe(false)
  })
  it('bounds ICE fields and rejects extra content', () => {
    const ice = { ...offer, type: 'ice', sdp: undefined, candidate: { candidate: 'candidate:1', sdpMid: '0', sdpMLineIndex: 0 } }
    delete ice.sdp
    expect(valid(ice)).toBe(true)
    expect(valid({ ...ice, candidate: { candidate: 'x'.repeat(2049) } })).toBe(false)
    expect(valid({ ...ice, candidate: { candidate: 'candidate:1', sdpMLineIndex: -1 } })).toBe(false)
    expect(valid({ ...ice, candidate: { candidate: 'candidate:1', board: {} } })).toBe(false)
  })
  it('resets bounded per-peer rate windows', () => {
    const limit = new MessageRateLimit(2, 1000)
    expect(limit.allow(1000)).toBe(true)
    expect(limit.allow(1000)).toBe(true)
    expect(limit.allow(1999)).toBe(false)
    expect(limit.allow(2000)).toBe(true)
  })
})
