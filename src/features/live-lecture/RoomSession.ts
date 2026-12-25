import { RealtimeClient } from '@supabase/realtime-js'
import type { RealtimeChannel } from '@supabase/realtime-js'
import { getActiveWorkspace } from '@/domain'
import { readCloudSession } from '@/services/cloud/client'
import { getCloudConfig } from '@/services/cloud/config'
import { useStudioStore } from '@/store/studioStore'
import { PeerSession } from './PeerSession'
import { validSessionId, shouldAcceptBoardSequence } from './dataChannel'
import type { LiveDataMessage } from './dataChannel'
import { createSnapshotThrottle, sanitizeDisplayName } from './protocol'
import type { BoardSnapshot } from './protocol'
import { MessageRateLimit, validateSignal } from './signaling'
import type { Signal } from './signaling'
import { createSimulationScenario } from '@/services/simulation/scenario'
import { simulateScenario } from '@/services/simulation/engine'
import type { SimulationFrame } from '@/domain/simulation'

export type LiveStatus = 'connecting' | 'live' | 'offline' | 'ended'
export type Person = { key: string; name: string; mic: boolean; camera: boolean; hand: boolean; ready: boolean; hostSession: string; role: 'host' | 'viewer' }
type Capability = { token: string; sessionId: string; startedAt: number; expiresAt: number; iceServers: RTCIceServer[] }
type PresenceMetadata = Record<string, unknown>
type Options = {
  room: string; host: boolean; name: string
  /** Background P2P media-only mode for tablet canvas broadcasts (no board snapshots or UI side effects). */
  mediaOnly?: boolean
  onPeople: (people: Person[]) => void; onStatus: (status: LiveStatus) => void
  onError: (message: string) => void; onLocked: (locked: boolean) => void
  onBoard: (snapshot: BoardSnapshot | null) => void; onStream: (id: string, stream: MediaStream | null) => void
  onMute: () => void; onEnd: () => void
}
const snapshotError = 'The board snapshot exceeds the 16 KB live limit. Reduce drawings or notes.'

/** No stored room state: private Realtime carries only Presence and SDP/ICE. */
export class RoomSession {
  private readonly options: Options
  private client: RealtimeClient | null = null
  private hostChannel: RealtimeChannel | null = null
  private members: RealtimeChannel | null = null
  private ownSignals: RealtimeChannel | null = null
  private capability: Capability | null = null
  private peers = new Map<string, PeerSession>()
  private signalChannels = new Map<string, RealtimeChannel>()
  private pendingPeers = new Set<string>()
  private rejected = new Set<string>()
  private signalRates = new Map<string, MessageRateLimit>()
  private signalSeen = new Map<string, number>()
  private retiredConnections = new Set<string>()
  private controller = new AbortController()
  private renewal: ReturnType<typeof setTimeout> | null = null
  private snapshotTimer: ReturnType<typeof setTimeout> | null = null
  private departing = new Map<string, ReturnType<typeof setTimeout>>()
  private unsubscribe: (() => void) | null = null
  private disposed = false
  private ready = false
  private activeHost = ''
  private hostStartedAt = 0
  private locked = false
  private paused = true
  private frames: SimulationFrame[] = []
  private frameIndex = 0
  private playback: ReturnType<typeof setInterval> | null = null
  private sequence = 0
  private accepted = 0
  private stream: MediaStream | null = null
  private videoMimePreference: string | null = null
  private local = { mic: false, camera: false, hand: false, ready: true }
  private people: Person[] = []
  private throttle = createSnapshotThrottle((snapshot) => {
    if (!this.isActiveHost) return
    const sequence = ++this.sequence
    this.peers.forEach((peer) => peer.send({ ...this.envelope(), type: 'board', sequence, snapshot }))
  })
  constructor(options: Options) { this.options = options }
  get localId(): string { return this.capability?.sessionId ?? '' }
  get isActiveHost(): boolean { return this.options.host && this.activeHost === this.localId && !this.disposed }
  private envelope() { return { v: 1 as const, sessionId: this.localId, epoch: this.activeHost } }
  private snapshot(): BoardSnapshot {
    const { session } = useStudioStore.getState()
    return { format: session.activeFormat, workspace: getActiveWorkspace(session), paused: this.paused, revision: this.sequence, simulationFrame: this.frames[this.frameIndex] ?? null }
  }
  private async issue(previousToken?: string): Promise<Capability> {
    const session = this.options.host ? readCloudSession() : null
    const response = await fetch('/api/live-capability', {
      method: 'POST', headers: { 'content-type': 'application/json', ...(session ? { authorization: `Bearer ${session.access_token}` } : {}) },
      body: JSON.stringify({ roomId: this.options.room, role: this.options.host ? 'host' : 'viewer', ...(previousToken ? { previousToken } : {}) }),
      referrerPolicy: 'no-referrer', signal: this.controller.signal,
    })
    if (!response.ok) throw new Error(response.status === 503 ? 'Live service is not configured for this deployment.' : 'Room access was denied.')
    const value = await response.json() as Capability
    if (!validSessionId(value.sessionId) || typeof value.token !== 'string' || !Number.isSafeInteger(value.startedAt)
      || !Number.isSafeInteger(value.expiresAt) || !Array.isArray(value.iceServers)) throw new Error('Room access could not be verified.')
    return value
  }
  async start(): Promise<void> {
    try {
      if (typeof RTCPeerConnection === 'undefined') throw new Error('P2P unavailable. Check your network or ask the coach to configure TURN.')
      const config = getCloudConfig()
      if (!config) throw new Error('Live Lecture needs Supabase to be configured.')
      const capability = await this.issue()
      if (this.disposed) return
      this.capability = capability
      const client = new RealtimeClient(`${config.url.replace(/^http/, 'ws')}/realtime/v1`, {
        params: { apikey: config.anonKey }, accessToken: async () => this.capability?.token ?? '',
      })
      this.client = client
      await client.setAuth(capability.token)
      this.hostChannel = client.channel(`live:${this.options.room}:host`, { config: { private: true, broadcast: { ack: true }, presence: { key: this.localId } } })
      this.members = client.channel(`live:${this.options.room}:members`, { config: { private: true, presence: { key: this.localId } } })
      // This topic is write-authorized only for the viewer's server-issued session.
      if (!this.options.host) this.ownSignals = client.channel(`live:${this.options.room}:peer:${this.localId}`, { config: { private: true, broadcast: { ack: true } } })
      this.hostChannel.on('presence', { event: 'sync' }, () => this.syncHost())
      this.members.on('presence', { event: 'sync' }, () => this.syncPeople())
      this.hostChannel.on('broadcast', { event: 'signal' }, ({ payload }) => { if (!this.options.host) this.receiveHostSignal(payload) })
      await Promise.all([this.subscribe(this.hostChannel), this.subscribe(this.members), ...(this.ownSignals ? [this.subscribe(this.ownSignals)] : [])])
      if (this.disposed) return
      // Do not advertise readiness until both signaling directions are subscribed.
      this.ready = true
      if (this.options.host) {
        await this.track()
        if (!this.options.mediaOnly) {
          this.unsubscribe = useStudioStore.subscribe((next, previous) => {
            if (!this.disposed && next.session !== previous.session) {
              this.stopPlayback(); this.paused = true; this.frames = []; this.frameIndex = 0
              this.throttle.push(this.snapshot()); this.options.onBoard(this.snapshot())
            }
          })
        }
      }
      this.syncHost()
      if (!this.options.host) await this.track()
      this.scheduleRenewal()
    } catch (error) {
      if (this.disposed) return
      this.options.onError(error instanceof Error ? error.message : 'Room access could not be verified.')
      this.options.onStatus('offline'); this.dispose()
    }
  }
  private subscribe(channel: RealtimeChannel): Promise<void> {
    return new Promise((resolve, reject) => {
      if (this.controller.signal.aborted) { reject(new Error('Room access could not be verified.')); return }
      const abort = () => reject(new Error('Room access could not be verified.'))
      this.controller.signal.addEventListener('abort', abort, { once: true })
      channel.subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          this.controller.signal.removeEventListener('abort', abort); resolve()
          if (channel === this.members || (this.options.host && channel === this.hostChannel)) void this.track()
        } else if (['CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED'].includes(status) && !this.disposed) {
          this.controller.signal.removeEventListener('abort', abort)
          this.options.onStatus('offline'); reject(new Error('Private room connection failed. Check Realtime authorization.'))
        }
      })
    })
  }
  private scheduleRenewal(): void {
    if (this.disposed || !this.capability) return
    this.renewal = setTimeout(() => { void (async () => {
      try {
        const next = await this.issue(this.capability?.token)
        if (this.disposed) return
        if (next.sessionId !== this.localId) throw new Error('Room access could not be verified.')
        this.capability = next
        await this.client?.setAuth(next.token)
        this.peers.forEach((peer) => peer.setIceServers(next.iceServers))
        this.scheduleRenewal()
      } catch { if (!this.disposed) { this.options.onError('Room access was denied.'); this.options.onEnd(); this.dispose() } }
    })() }, Math.max(1000, this.capability.expiresAt * 1000 - Date.now() - 120_000))
  }
  private track(): Promise<unknown> {
    if (this.disposed || !this.ready || !this.capability) return Promise.resolve()
    const metadata = { ...this.local, name: this.options.name, sessionId: this.localId, hostSession: this.activeHost,
      startedAt: this.capability.startedAt, locked: this.locked }
    return (this.options.host ? this.hostChannel : this.members)?.track(metadata).catch(() => {
      if (!this.disposed) this.options.onStatus('offline')
    }) ?? Promise.resolve()
  }
  private syncHost(): void {
    if (this.disposed || !this.hostChannel) return
    // Never infer host authority from the writable members Presence payload.
    const hosts = Object.values(this.hostChannel.presenceState<PresenceMetadata>()).flat().filter((raw) => validSessionId(raw.sessionId) && Number.isSafeInteger(raw.startedAt))
      .sort((a, b) => Number(b.startedAt) - Number(a.startedAt) || String(b.sessionId).localeCompare(String(a.sessionId)))
    const active = hosts[0]
    const id = active ? String(active.sessionId) : ''
    if (id && Number(active?.startedAt) < this.hostStartedAt) return
    if (id !== this.activeHost) {
      this.activeHost = id; this.accepted = 0
      for (const peerId of new Set([...this.peers.keys(), ...this.signalChannels.keys()])) this.release(peerId)
      this.signalSeen.clear(); this.signalRates.clear(); this.retiredConnections.clear(); this.rejected.clear(); this.clearSnapshotTimer()
      if (!this.options.mediaOnly) {
        this.options.onBoard(null)
        if (!this.options.host) useStudioStore.getState().clearRemoteWorkspace()
      }
      if (active) this.hostStartedAt = Number(active.startedAt)
      if (this.options.host && id && id !== this.localId) {
        this.options.onError('Another coach session took over this room.'); this.options.onEnd(); this.dispose(); return
      }
      if (!this.options.host) void this.track()
    }
    if (!this.options.host) { this.locked = active?.locked === true; this.options.onLocked(this.locked) }
    if (!id) this.options.onStatus('offline')
    else if (this.options.host) this.options.onStatus('live')
    this.syncPeople()
  }
  private syncPeople(): void {
    if (this.disposed || !this.members) return
    const viewers: Person[] = Object.entries(this.members.presenceState<PresenceMetadata>()).slice(0, 128).flatMap(([key, values]) => {
      const item = values.at(-1)
      if (!validSessionId(key) || !item || item.sessionId !== key || typeof item.name !== 'string') return []
      return [{ key, name: sanitizeDisplayName(item.name), mic: item.mic === true, camera: item.camera === true, hand: item.hand === true,
        ready: item.ready === true, hostSession: typeof item.hostSession === 'string' ? item.hostSession : '', role: 'viewer' as const }]
    })
    this.people = [...(this.activeHost ? [{ key: this.activeHost, name: 'Coach', hand: false, ready: true, hostSession: this.activeHost, role: 'host' as const,
      ...this.hostMedia() }] : []), ...viewers.filter((viewer) => !this.rejected.has(viewer.key))]
    this.options.onPeople(this.people)
    if (!this.isActiveHost) return
    for (const id of this.peers.keys()) {
      if (this.rejected.has(id)) continue
      if (this.peers.get(id)?.closed) { this.release(id); continue }
      if (viewers.some((viewer) => viewer.key === id)) {
        const timer = this.departing.get(id); if (timer) clearTimeout(timer); this.departing.delete(id)
      } else if (!this.departing.has(id)) this.departing.set(id, setTimeout(() => { this.departing.delete(id); this.release(id) }, 4000))
    }
    for (const person of viewers) {
      if (!person.ready || person.hostSession !== this.activeHost || this.rejected.has(person.key) || this.pendingPeers.has(person.key) || this.peers.has(person.key)) continue
      if (this.locked || this.peers.size + this.pendingPeers.size >= 32) continue
      void this.openHostPeer(person.key)
    }
  }
  private hostMedia(): { mic: boolean; camera: boolean } {
    const data = Object.values(this.hostChannel?.presenceState<PresenceMetadata>() ?? {}).flat().find((value) => value.sessionId === this.activeHost)
    return { mic: data?.mic === true, camera: data?.camera === true }
  }
  private async signal(signal: Signal): Promise<void> {
    if (this.disposed) return
    const channel = this.options.host ? this.hostChannel : this.ownSignals
    if (!channel || await channel.send({ type: 'broadcast', event: 'signal', payload: signal }) !== 'ok') throw new Error('Signaling failed')
  }
  private signalAllowed(raw: unknown, from: string, role: 'host' | 'viewer'): raw is Signal {
    if (!validateSignal(raw, this.options.room, this.activeHost, from, this.localId, role)) return false
    if (this.retiredConnections.has(raw.connectionId)) return false
    let limit = this.signalRates.get(from)
    if (!limit) { limit = new MessageRateLimit(180); this.signalRates.set(from, limit) }
    if (!limit.allow()) return false
    const key = `${raw.from}:${raw.connectionId}`
    if (raw.sequence <= (this.signalSeen.get(key) ?? 0)) return false
    if (!this.signalSeen.has(key) && this.signalSeen.size >= 128) return false
    this.signalSeen.set(key, raw.sequence)
    return true
  }
  private async openHostPeer(id: string): Promise<void> {
    if (!this.client || this.disposed) return
    this.pendingPeers.add(id)
    const channel = this.client.channel(`live:${this.options.room}:peer:${id}`, { config: { private: true, broadcast: { ack: true } } })
    this.signalChannels.set(id, channel)
    channel.on('broadcast', { event: 'signal' }, ({ payload }) => {
      if (!this.isActiveHost || this.rejected.has(id) || !this.signalAllowed(payload, id, 'viewer')) return
      void this.peers.get(id)?.receive(payload)
    })
    try {
      await this.subscribe(channel)
      if (!this.isActiveHost || this.rejected.has(id) || this.signalChannels.get(id) !== channel) return
      const peer = this.createPeer(id, crypto.randomUUID())
      this.peers.set(id, peer)
      await peer.offer()
    } catch { if (!this.disposed && this.signalChannels.get(id) === channel) { this.release(id); this.options.onStatus('offline') } }
    finally { if (this.signalChannels.get(id) === channel) this.pendingPeers.delete(id) }
  }
  private receiveHostSignal(raw: unknown): void {
    if (this.disposed || !this.activeHost || !this.signalAllowed(raw, this.activeHost, 'host')) return
    let peer = this.peers.get(raw.from)
    if (raw.type === 'offer' && (!peer || peer.id !== raw.connectionId)) {
      // Only the authorized host can introduce a new connection ID.
      this.release(raw.from)
      peer = this.createPeer(raw.from, raw.connectionId); this.peers.set(raw.from, peer)
    }
    if (peer?.id === raw.connectionId) void peer.receive(raw)
  }
  private createPeer(id: string, connectionId: string): PeerSession {
    const peer = new PeerSession({ host: this.options.host, room: this.options.room, epoch: this.activeHost, localId: this.localId,
      remoteId: id, connectionId, iceServers: this.capability!.iceServers, stream: this.stream,
      signal: (signal) => this.signal(signal), onOpen: () => {
        if (this.options.mediaOnly) return
        if (this.options.host) this.sendSnapshot(id)
        else this.requestSnapshot()
      }, onMessage: (message) => this.onData(id, message), onStream: (stream) => this.options.onStream(id, stream),
      onStatus: (status) => { if (!this.disposed && status !== 'idle') this.options.onStatus(status) }, onError: this.options.onError })
    this.applyVideoPreference(peer)
    return peer
  }
  /** Picks the WebRTC video codec family before peers create their first offer. */
  setVideoMimePreference(mimeType: string | null): void {
    this.videoMimePreference = mimeType
    if (!mimeType) return
    for (const peer of this.peers.values()) this.applyVideoPreference(peer)
  }
  private applyVideoPreference(peer: PeerSession): void {
    if (!this.videoMimePreference) return
    const candidate = peer as PeerSession & { preferVideoCodec?: (mimeType: string) => void }
    if (typeof candidate.preferVideoCodec === 'function') candidate.preferVideoCodec(this.videoMimePreference)
  }
  private sendSnapshot(id: string): void {
    if (this.isActiveHost) this.peers.get(id)?.send({ ...this.envelope(), type: 'board', sequence: ++this.sequence, snapshot: this.snapshot() })
  }
  requestSnapshot(): void {
    if (this.options.host || this.disposed) return
    this.peers.get(this.activeHost)?.send({ ...this.envelope(), type: 'snapshot-request' })
    this.clearSnapshotTimer()
    this.snapshotTimer = setTimeout(() => { this.snapshotTimer = null; this.options.onError('Snapshot timed out. Request a fresh snapshot.') }, 12_000)
  }
  private clearSnapshotTimer(): void { if (this.snapshotTimer) clearTimeout(this.snapshotTimer); this.snapshotTimer = null }
  private onData(id: string, message: LiveDataMessage): void {
    if (this.disposed || this.rejected.has(id)) return
    if (this.options.mediaOnly) return
    if (this.options.host) { if (this.isActiveHost && message.type === 'snapshot-request') this.sendSnapshot(id); return }
    if (id !== this.activeHost) return
    if (message.type === 'board' && shouldAcceptBoardSequence(message.sequence, this.accepted, message.epoch, this.activeHost)) {
      if (!useStudioStore.getState().applyRemoteWorkspace(message.snapshot.format, message.snapshot.workspace)) return
      this.accepted = message.sequence; this.clearSnapshotTimer(); this.paused = message.snapshot.paused
      this.options.onBoard(message.snapshot); this.options.onStatus('live')
    } else if (message.type === 'error') { this.clearSnapshotTimer(); this.options.onError(snapshotError) }
    else if (message.type === 'control') {
      if (message.action === 'lock' || message.action === 'unlock') { this.locked = message.action === 'lock'; this.options.onLocked(this.locked) }
      if (message.action === 'mute') { this.stream?.getAudioTracks().forEach((track) => track.stop()); this.local.mic = false; this.options.onMute(); void this.track() }
      if (message.action === 'kick' || message.action === 'end') {
        this.options.onError(message.action === 'kick' ? 'You were removed from this lecture.' : 'Lecture ended')
        this.options.onEnd(); this.dispose()
      }
    }
  }
  private stopPlayback(): void { if (this.playback) clearInterval(this.playback); this.playback = null }
  setPaused(paused: boolean): void {
    if (!this.isActiveHost) return
    this.stopPlayback()
    if (!paused && (!this.frames.length || this.frameIndex === this.frames.length - 1)) {
      try {
        const state = useStudioStore.getState()
        const scenario = createSimulationScenario(getActiveWorkspace(state.session), state.squads, { id: crypto.randomUUID(), name: 'Live Lecture', createdAt: new Date().toISOString(), duration: 30, tickSeconds: 0.125, seed: 42, possession: 'home', ballStart: { x: 0.5, y: 0.5 } })
        this.frames = simulateScenario(scenario).frames; this.frameIndex = 0
      } catch { this.options.onError('Assign valid players to both teams before playing a live simulation.'); paused = true }
    }
    this.paused = paused
    if (!paused) this.playback = setInterval(() => {
      this.frameIndex = Math.min(this.frameIndex + 1, this.frames.length - 1)
      if (this.frameIndex === this.frames.length - 1) { this.paused = true; this.stopPlayback() }
      this.throttle.push(this.snapshot()); this.options.onBoard(this.snapshot())
    }, 125)
    this.throttle.push(this.snapshot()); this.options.onBoard(this.snapshot())
  }
  setLocked(locked: boolean): void {
    if (!this.isActiveHost) return
    this.locked = locked; this.options.onLocked(locked)
    this.peers.forEach((peer) => peer.send({ ...this.envelope(), type: 'control', action: locked ? 'lock' : 'unlock' }))
    void this.track(); if (!locked) this.syncPeople()
  }
  setHand(hand: boolean): void { this.local.hand = hand; void this.track() }
  async setMedia(stream: MediaStream | null): Promise<void> {
    if (this.disposed) { stream?.getTracks().forEach((track) => track.stop()); return }
    this.stream = stream
    this.local.mic = !!stream?.getAudioTracks().some((track) => track.readyState === 'live' && track.enabled)
    this.local.camera = !!stream?.getVideoTracks().some((track) => track.readyState === 'live' && track.enabled)
    await Promise.all([...this.peers.values()].map((peer) => peer.syncTracks(stream).catch(() => this.options.onError('Media device changed. Toggle the device to reconnect.'))))
    await this.track()
  }
  moderate(id: string, action: 'mute' | 'kick'): void {
    if (!this.isActiveHost) return
    this.peers.get(id)?.send({ ...this.envelope(), type: 'control', action })
    if (action === 'kick') {
      this.rejected.add(id)
      const previous = this.departing.get(id); if (previous) clearTimeout(previous)
      // Give the ordered control frame a short opportunity to drain; rejection is immediate.
      this.departing.set(id, setTimeout(() => { this.departing.delete(id); this.release(id) }, 150))
      this.syncPeople()
    }
  }
  end(): void {
    if (this.isActiveHost) this.peers.forEach((peer) => peer.send({ ...this.envelope(), type: 'control', action: 'end' }))
  }
  private release(id: string): void {
    const timer = this.departing.get(id); if (timer) clearTimeout(timer)
    this.departing.delete(id); this.pendingPeers.delete(id); this.signalRates.delete(id)
    for (const key of this.signalSeen.keys()) if (key.startsWith(`${id}:`)) this.signalSeen.delete(key)
    const peer = this.peers.get(id)
    if (peer) {
      this.retiredConnections.add(peer.id)
      if (this.retiredConnections.size > 128) this.retiredConnections.delete(this.retiredConnections.values().next().value!)
      peer.dispose(); this.peers.delete(id)
    }
    const channel = this.signalChannels.get(id); this.signalChannels.delete(id)
    if (channel) void this.client?.removeChannel(channel)
    this.options.onStream(id, null)
  }
  dispose(): void {
    if (this.disposed) return
    this.disposed = true; this.controller.abort(); this.throttle.dispose(); this.unsubscribe?.(); this.clearSnapshotTimer(); this.stopPlayback()
    if (this.renewal) clearTimeout(this.renewal)
    for (const timer of this.departing.values()) clearTimeout(timer)
    this.departing.clear()
    for (const id of new Set([...this.peers.keys(), ...this.signalChannels.keys()])) this.release(id)
    this.stream?.getTracks().forEach((track) => track.stop()); this.stream = null
    this.pendingPeers.clear(); this.signalRates.clear(); this.signalSeen.clear(); this.retiredConnections.clear(); this.rejected.clear()
    if (this.client) { const client = this.client; void client.removeAllChannels().catch(() => undefined).finally(() => client.disconnect()) }
    this.client = null
    if (!this.options.mediaOnly) useStudioStore.getState().clearRemoteWorkspace()
  }
}
