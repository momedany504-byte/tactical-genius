import { validRoomId } from './protocol'
import { validSessionId } from './dataChannel'

export type Signal = {
  v: 1; room: string; epoch: string; from: string; to: string; connectionId: string
  sequence: number; negotiation: number; sentAt: number
} & ({ type: 'offer' | 'answer'; sdp: RTCSessionDescriptionInit } | { type: 'ice'; candidate: RTCIceCandidateInit })

export function validateSignal(raw: unknown, room: string, epoch: string, from: string, to: string, sender: 'host' | 'viewer', now = Date.now()): raw is Signal {
  try {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) || new TextEncoder().encode(JSON.stringify(raw)).byteLength > 16_000) return false
    const item = raw as Record<string, unknown>
    if (!validRoomId(item.room) || item.room !== room || item.epoch !== epoch || item.from !== from || item.to !== to
      || ![item.epoch, item.from, item.to, item.connectionId].every(validSessionId)
      || !Number.isSafeInteger(item.sequence) || (item.sequence as number) < 1
      || !Number.isSafeInteger(item.negotiation) || (item.negotiation as number) < 1 || (item.negotiation as number) > 1000
      || typeof item.sentAt !== 'number' || !Number.isFinite(item.sentAt) || Math.abs(now - item.sentAt) > 60_000 || item.v !== 1) return false
    const keys = ['v', 'room', 'epoch', 'from', 'to', 'connectionId', 'sequence', 'negotiation', 'sentAt', 'type']
    if (item.type === 'offer' || item.type === 'answer') {
      if ((item.type === 'offer') !== (sender === 'host')) return false
      const sdp = item.sdp as Record<string, unknown> | undefined
      return Object.keys(item).every((key) => [...keys, 'sdp'].includes(key)) && !!sdp && typeof sdp === 'object'
        && Object.keys(sdp).every((key) => ['type', 'sdp'].includes(key)) && sdp.type === item.type && typeof sdp.sdp === 'string' && sdp.sdp.length <= 14_000
    }
    if (item.type !== 'ice' || Object.keys(item).some((key) => ![...keys, 'candidate'].includes(key))) return false
    const ice = item.candidate as Record<string, unknown> | undefined
    return !!ice && typeof ice === 'object' && !Array.isArray(ice) && Object.keys(ice).every((key) => ['candidate', 'sdpMid', 'sdpMLineIndex', 'usernameFragment'].includes(key))
      && typeof ice.candidate === 'string' && ice.candidate.length <= 2048
      && (ice.sdpMid === undefined || ice.sdpMid === null || (typeof ice.sdpMid === 'string' && ice.sdpMid.length <= 256))
      && (ice.sdpMLineIndex === undefined || ice.sdpMLineIndex === null || (Number.isInteger(ice.sdpMLineIndex) && (ice.sdpMLineIndex as number) >= 0 && (ice.sdpMLineIndex as number) < 16))
      && (ice.usernameFragment === undefined || ice.usernameFragment === null || (typeof ice.usernameFragment === 'string' && ice.usernameFragment.length <= 256))
  } catch { return false }
}

export class MessageRateLimit {
  private start = 0
  private count = 0
  private readonly maximum: number
  private readonly interval: number
  constructor(maximum = 100, interval = 10_000) { this.maximum = maximum; this.interval = interval }
  allow(now = Date.now()): boolean {
    if (now - this.start >= this.interval) { this.start = now; this.count = 0 }
    return ++this.count <= this.maximum
  }
}
