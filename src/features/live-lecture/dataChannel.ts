import { validateBoardSnapshot } from './protocol'
import type { BoardSnapshot } from './protocol'

export const LIVE_DATA_CHANNEL_MAX_BYTES = 16_000
export const LIVE_DATA_CHANNEL_BUFFER_LIMIT = 64_000
export const validSessionId = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value)
type Envelope = { v: 1; epoch: string; sessionId: string }
export type LiveDataMessage = Envelope & (
  | { type: 'snapshot-request' }
  | { type: 'board'; sequence: number; snapshot: BoardSnapshot }
  | { type: 'control'; action: 'mute' | 'kick' | 'end' | 'lock' | 'unlock' }
  | { type: 'error'; code: 'snapshot-too-large' }
)
const bytes = (raw: string) => new TextEncoder().encode(raw).byteLength

export function encodeLiveDataMessage(message: LiveDataMessage): string {
  const raw = JSON.stringify(message)
  if (bytes(raw) > LIVE_DATA_CHANNEL_MAX_BYTES) throw new Error('The board snapshot exceeds the 16 KB live limit. Reduce drawings or notes.')
  return raw
}

/** The sender is bound to an authorized peer, never to a claimed ID in this JSON. */
export function parseLiveDataMessage(raw: unknown, expectedSessionId: string, epoch: string, sender: 'host' | 'viewer'): LiveDataMessage | null {
  try {
    if (typeof raw !== 'string' || raw.length > LIVE_DATA_CHANNEL_MAX_BYTES || bytes(raw) > LIVE_DATA_CHANNEL_MAX_BYTES) return null
    const value: unknown = JSON.parse(raw)
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null
    const item = value as Record<string, unknown>
    if (item.v !== 1 || item.sessionId !== expectedSessionId || item.epoch !== epoch || !validSessionId(item.sessionId) || !validSessionId(item.epoch)) return null
    const base = ['v', 'type', 'epoch', 'sessionId']
    const only = (...extra: string[]) => Object.keys(item).every((key) => [...base, ...extra].includes(key))
    if (sender === 'viewer') return item.type === 'snapshot-request' && only() ? item as LiveDataMessage : null
    if (item.type === 'board' && only('sequence', 'snapshot') && Number.isSafeInteger(item.sequence) && (item.sequence as number) > 0 && validateBoardSnapshot(item.snapshot)) return item as LiveDataMessage
    if (item.type === 'control' && only('action') && ['mute', 'kick', 'end', 'lock', 'unlock'].includes(String(item.action))) return item as LiveDataMessage
    if (item.type === 'error' && only('code') && item.code === 'snapshot-too-large') return item as LiveDataMessage
    return null
  } catch { return null }
}

export function shouldAcceptBoardSequence(sequence: number, lastAccepted: number, epoch: string, currentEpoch: string): boolean {
  return epoch === currentEpoch && Number.isSafeInteger(sequence) && sequence > lastAccepted
}

/** One pending board frame; bounded control queue. No intermediate drag backlog. */
export class DataChannelWriter {
  private latest: string | null = null
  private controls: string[] = []
  private timer: ReturnType<typeof setTimeout> | null = null
  private disposed = false
  private readonly channel: RTCDataChannel
  private readonly onError: (message: string) => void
  constructor(channel: RTCDataChannel, onError: (message: string) => void) {
    this.channel = channel; this.onError = onError
    channel.bufferedAmountLowThreshold = LIVE_DATA_CHANNEL_BUFFER_LIMIT / 2
    channel.addEventListener('bufferedamountlow', this.flush)
    channel.addEventListener('open', this.flush)
  }
  send(message: LiveDataMessage): void {
    if (this.disposed) return
    try {
      const raw = encodeLiveDataMessage(message)
      if (message.type === 'board') this.latest = raw
      else {
        if (this.controls.length >= 8) { this.onError('Live connection is congested. Reconnect to recover.'); return }
        this.controls.push(raw)
      }
      this.flush()
    } catch (error) {
      this.latest = null
      this.onError(error instanceof Error ? error.message : 'Live connection is congested. Reconnect to recover.')
      if (message.type === 'board') this.send({ v: 1, type: 'error', epoch: message.epoch, sessionId: message.sessionId, code: 'snapshot-too-large' })
    }
  }
  private flush = (): void => {
    if (this.disposed || this.channel.readyState !== 'open') return
    if (this.timer) { clearTimeout(this.timer); this.timer = null }
    try {
      while (this.controls.length && this.channel.bufferedAmount + bytes(this.controls[0]!) <= LIVE_DATA_CHANNEL_BUFFER_LIMIT) {
        this.channel.send(this.controls[0]!); this.controls.shift()
      }
      if (!this.controls.length && this.latest && this.channel.bufferedAmount + bytes(this.latest) <= LIVE_DATA_CHANNEL_BUFFER_LIMIT) {
        this.channel.send(this.latest); this.latest = null
      }
    } catch { this.onError('Live connection is congested. Reconnect to recover.') }
    if (this.controls.length || this.latest) this.timer = setTimeout(this.flush, 150)
  }
  dispose(): void {
    this.disposed = true
    if (this.timer) clearTimeout(this.timer)
    this.timer = null; this.latest = null; this.controls = []
    this.channel.removeEventListener('bufferedamountlow', this.flush)
    this.channel.removeEventListener('open', this.flush)
  }
}

/** Serial queue with hard caps. A separate instance belongs to each peer/session. */
export class IceCandidateQueue {
  private queued: RTCIceCandidateInit[] = []
  private disposed = false
  private ready = false
  private chain = Promise.resolve()
  private readonly peer: RTCPeerConnection
  constructor(peer: RTCPeerConnection) { this.peer = peer }
  add(candidate: RTCIceCandidateInit): Promise<void> {
    if (this.disposed || this.peer.signalingState === 'closed') return Promise.resolve()
    if (!this.ready || !this.peer.remoteDescription) {
      if (this.queued.length < 128) this.queued.push(candidate)
      return Promise.resolve()
    }
    this.chain = this.chain.then(async () => {
      if (!this.disposed && this.peer.signalingState !== 'closed') {
        try { await this.peer.addIceCandidate(candidate) } catch { /* Invalid/stale generation candidate. */ }
      }
    })
    return this.chain
  }
  async flush(): Promise<void> {
    this.ready = true
    for (const item of this.queued.splice(0)) await this.add(item)
  }
  pause(): void { this.ready = false; this.queued = [] }
  dispose(): void { this.disposed = true; this.queued = [] }
}
