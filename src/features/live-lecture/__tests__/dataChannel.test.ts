import { afterEach, describe, expect, it, vi } from 'vitest'
import { getActiveWorkspace } from '@/domain'
import { createInitialStudioState } from '@/store/studioState'
import { DataChannelWriter, IceCandidateQueue, LIVE_DATA_CHANNEL_BUFFER_LIMIT, encodeLiveDataMessage, parseLiveDataMessage, shouldAcceptBoardSequence } from '../dataChannel'
import type { LiveDataMessage } from '../dataChannel'

const host = '11111111-1111-4111-8111-111111111111'
const viewer = '22222222-2222-4222-8222-222222222222'
const envelope = { v: 1 as const, epoch: host, sessionId: host }
const state = createInitialStudioState()
const snapshot = { format: state.session.activeFormat, workspace: getActiveWorkspace(state.session), paused: true, revision: 1 }
const board = (sequence: number): Extract<LiveDataMessage, { type: 'board' }> => ({ ...envelope, type: 'board', sequence, snapshot })
class Channel extends EventTarget {
  bufferedAmount = 0
  bufferedAmountLowThreshold = 0
  readyState = 'open'
  send = vi.fn<(data: string) => void>()
}

describe('live DataChannel protocol and bounded writer', () => {
  afterEach(() => vi.useRealTimers())

  it('accepts host state and viewer snapshot requests only from the bound epoch/session', () => {
    const raw = encodeLiveDataMessage(board(1))
    expect(parseLiveDataMessage(raw, host, host, 'host')?.type).toBe('board')
    expect(parseLiveDataMessage(raw, host, host, 'viewer')).toBeNull()
    expect(parseLiveDataMessage(raw, viewer, host, 'host')).toBeNull()
    expect(parseLiveDataMessage(raw, host, viewer, 'host')).toBeNull()
    const request = { ...envelope, sessionId: viewer, type: 'snapshot-request' }
    expect(parseLiveDataMessage(JSON.stringify(request), viewer, host, 'viewer')?.type).toBe('snapshot-request')
    expect(parseLiveDataMessage(JSON.stringify({ ...request, snapshot }), viewer, host, 'viewer')).toBeNull()
    expect(parseLiveDataMessage(JSON.stringify({ ...envelope, type: 'control', action: 'kick' }), host, host, 'viewer')).toBeNull()
  })

  it('rejects malformed versions, extra keys, unsafe sequences, binary and oversized UTF-8 payloads', () => {
    for (const raw of [null, new ArrayBuffer(1), 'not json', JSON.stringify({ ...board(1), v: 2 }), JSON.stringify({ ...board(1), secret: true }), JSON.stringify(board(0)), JSON.stringify(board(Number.MAX_SAFE_INTEGER + 1)), JSON.stringify({ text: 'ش'.repeat(8100) })]) {
      expect(parseLiveDataMessage(raw, host, host, 'host')).toBeNull()
    }
    expect(shouldAcceptBoardSequence(2, 1, host, host)).toBe(true)
    expect(shouldAcceptBoardSequence(1, 1, host, host)).toBe(false)
    expect(shouldAcceptBoardSequence(3, 1, viewer, host)).toBe(false)
  })

  it('coalesces congested board frames and drains controls before the latest snapshot', () => {
    vi.useFakeTimers()
    const channel = new Channel()
    const writer = new DataChannelWriter(channel as unknown as RTCDataChannel, vi.fn())
    channel.bufferedAmount = LIVE_DATA_CHANNEL_BUFFER_LIMIT
    writer.send(board(1)); writer.send(board(2)); writer.send({ ...envelope, type: 'control', action: 'mute' })
    expect(channel.send).not.toHaveBeenCalled()
    channel.bufferedAmount = 0; channel.dispatchEvent(new Event('bufferedamountlow'))
    expect(channel.send.mock.calls.map(([raw]) => JSON.parse(raw).type)).toEqual(['control', 'board'])
    expect(JSON.parse(channel.send.mock.calls[1]![0]).sequence).toBe(2)
    writer.dispose()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('bounds the control queue, retries a failed send, and removes all listeners on dispose', () => {
    vi.useFakeTimers()
    const channel = new Channel(), error = vi.fn()
    channel.bufferedAmount = LIVE_DATA_CHANNEL_BUFFER_LIMIT
    const writer = new DataChannelWriter(channel as unknown as RTCDataChannel, error)
    for (let index = 0; index < 9; index++) writer.send({ ...envelope, type: 'control', action: 'mute' })
    expect(error).toHaveBeenCalledOnce()
    channel.bufferedAmount = 0
    channel.send.mockImplementationOnce(() => { throw new Error('temporarily full') })
    channel.dispatchEvent(new Event('bufferedamountlow'))
    vi.advanceTimersByTime(150)
    expect(channel.send).toHaveBeenCalledTimes(9)
    writer.dispose(); writer.send(board(3)); channel.dispatchEvent(new Event('open'))
    expect(channel.send).toHaveBeenCalledTimes(9)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('reports oversized snapshots without sending them and lets a smaller snapshot recover', () => {
    const channel = new Channel(), error = vi.fn()
    const writer = new DataChannelWriter(channel as unknown as RTCDataChannel, error)
    const large = { ...board(1), snapshot: { ...snapshot, padding: 'x'.repeat(16_000) } } as LiveDataMessage
    expect(() => encodeLiveDataMessage(large)).toThrow('16 KB')
    writer.send(large)
    expect(error).toHaveBeenCalledOnce()
    expect(JSON.parse(channel.send.mock.calls[0]![0])).toMatchObject({ type: 'error', code: 'snapshot-too-large' })
    writer.send(board(2))
    expect(JSON.parse(channel.send.mock.calls[1]![0]).sequence).toBe(2)
    writer.dispose()
  })
})

describe('ICE candidate queue', () => {
  it('queues before the remote description, serializes additions, and discards paused/disposed generations', async () => {
    const addIceCandidate = vi.fn(async () => undefined)
    const peer = { signalingState: 'stable', remoteDescription: null as object | null, addIceCandidate }
    const queue = new IceCandidateQueue(peer as unknown as RTCPeerConnection)
    await queue.add({ candidate: 'first' }); await queue.add({ candidate: 'second' })
    expect(addIceCandidate).not.toHaveBeenCalled()
    peer.remoteDescription = {}
    await queue.flush()
    expect(addIceCandidate.mock.calls).toEqual([[{ candidate: 'first' }], [{ candidate: 'second' }]])
    queue.pause(); await queue.add({ candidate: 'stale' }); queue.pause(); await queue.flush()
    queue.dispose(); await queue.add({ candidate: 'disposed' })
    expect(addIceCandidate).toHaveBeenCalledTimes(2)
  })

  it('caps pre-description candidates and tolerates rejected candidates', async () => {
    const addIceCandidate = vi.fn(async () => { throw new Error('stale candidate') })
    const peer = { signalingState: 'stable', remoteDescription: {}, addIceCandidate }
    const queue = new IceCandidateQueue(peer as unknown as RTCPeerConnection)
    for (let index = 0; index < 140; index++) await queue.add({ candidate: String(index) })
    await queue.flush()
    expect(addIceCandidate).toHaveBeenCalledTimes(128)
    queue.dispose()
  })
})
