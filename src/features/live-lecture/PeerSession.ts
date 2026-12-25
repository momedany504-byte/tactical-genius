import { DataChannelWriter, IceCandidateQueue, parseLiveDataMessage } from './dataChannel'
import type { LiveDataMessage } from './dataChannel'
import { MessageRateLimit } from './signaling'
import type { Signal } from './signaling'
import { broadcastCodecFamily } from './broadcastMedia'

type Options = {
  host: boolean; room: string; epoch: string; localId: string; remoteId: string; connectionId: string
  iceServers: RTCIceServer[]; stream: MediaStream | null
  signal: (message: Signal) => Promise<void>
  onOpen: () => void; onMessage: (message: LiveDataMessage) => void
  onStream: (stream: MediaStream) => void; onStatus: (status: 'connecting' | 'live' | 'idle' | 'offline' | 'ended') => void; onError: (message: string) => void
}

/** Host-only offers (including restarts); transceivers avoid renegotiation on device toggles. */
export class PeerSession {
  readonly pc: RTCPeerConnection
  private channel: RTCDataChannel | null = null
  private writer: DataChannelWriter | null = null
  private ice: IceCandidateQueue
  private pendingIce: RTCIceCandidateInit[] = []
  private descriptionSent = false
  private negotiation = 0
  private disposed = false
  private negotiating = false
  private sequence = 0
  private lastSequence = 0
  private dataLimit: MessageRateLimit
  private attempts = 0
  private restartTimer: ReturnType<typeof setTimeout> | null = null
  private deadline: ReturnType<typeof setTimeout> | null = null
  private signalChain = Promise.resolve()
  private receiveChain = Promise.resolve()
  private signalLimit = new MessageRateLimit(180, 10_000)
  private recovering = false
  private incoming = new MediaStream()
  private readonly options: Options
  constructor(options: Options) {
    this.options = options
    this.dataLimit = new MessageRateLimit(options.host ? 5 : 120, 10_000)
    this.pc = new RTCPeerConnection({ iceServers: options.iceServers })
    this.ice = new IceCandidateQueue(this.pc)
    this.pc.onicecandidate = ({ candidate }) => {
      if (!candidate || this.disposed) return
      const item = candidate.toJSON()
      if (this.descriptionSent) void this.emit({ type: 'ice', candidate: item })
      else if (this.pendingIce.length < 128) this.pendingIce.push(item)
    }
    this.pc.ontrack = ({ track }) => {
      this.incoming.addTrack(track)
      options.onStream(this.incoming)
    }
    this.pc.onconnectionstatechange = this.checkConnection
    this.pc.oniceconnectionstatechange = this.checkConnection
    if (options.host) {
      for (const kind of ['audio', 'video'] as const) this.pc.addTransceiver(kind, { direction: 'sendrecv' })
      this.bindDataChannel(this.pc.createDataChannel('tactical-genius-live-v1', { ordered: true }))
    } else this.pc.ondatachannel = ({ channel }) => {
      if (this.channel || channel.label !== 'tactical-genius-live-v1' || !channel.ordered || channel.maxRetransmits !== null || channel.maxPacketLifeTime !== null) { channel.close(); return }
      this.bindDataChannel(channel)
    }
    this.setDeadline()
  }
  get id(): string { return this.options.connectionId }
  get open(): boolean { return this.channel?.readyState === 'open' }
  get closed(): boolean { return this.disposed }
  setIceServers(iceServers: RTCIceServer[]): void {
    this.options.iceServers = iceServers
    if (!this.disposed) this.pc.setConfiguration({ iceServers })
  }
  /**
   * Applies a container/codec hint to the offered video transceiver. This is
   * best-effort: browsers without getCapabilities/setCodecPreferences silently
   * keep their default H.264/VP8 negotiation. Call before the first offer.
   */
  preferVideoCodec(mimeType: string): void {
    if (this.disposed || typeof RTCRtpSender === 'undefined' || typeof RTCRtpSender.getCapabilities !== 'function') return
    try {
      const capabilities = RTCRtpSender.getCapabilities('video')
      const transceiver = this.pc.getTransceivers().find((item) =>
        item.sender.track?.kind === 'video' || item.receiver.track?.kind === 'video')
      if (!capabilities?.codecs?.length || !transceiver) return
      const sender = transceiver.sender as RTCRtpSender & {
        setCodecPreferences?: (codecs: ReadonlyArray<{ mimeType: string }>) => void
      }
      if (typeof sender.setCodecPreferences !== 'function') return
      const family = broadcastCodecFamily(mimeType)
      if (!family) return
      const preferred = capabilities.codecs.filter((codec) => broadcastCodecFamily(codec.mimeType) === family)
      if (!preferred.length) return
      const remaining = capabilities.codecs.filter((codec) => broadcastCodecFamily(codec.mimeType) !== family)
      sender.setCodecPreferences([...preferred, ...remaining])
    } catch {
      /* Browser-default codec negotiation remains available. */
    }
  }
  private envelope() {
    return { v: 1 as const, room: this.options.room, epoch: this.options.epoch, from: this.options.localId, to: this.options.remoteId,
      connectionId: this.id, sequence: ++this.sequence, negotiation: this.negotiation, sentAt: Date.now() }
  }
  private emit(body: { type: 'offer' | 'answer'; sdp: RTCSessionDescriptionInit } | { type: 'ice'; candidate: RTCIceCandidateInit }): Promise<void> {
    if (this.disposed) return Promise.resolve()
    const signal = { ...this.envelope(), ...body } as Signal
    if (!this.signalLimit.allow() || new TextEncoder().encode(JSON.stringify(signal)).byteLength > 16_000) {
      this.options.onError('P2P unavailable. Check your network or ask the coach to configure TURN.')
      return Promise.resolve()
    }
    this.signalChain = this.signalChain.then(async () => { if (!this.disposed) await this.options.signal(signal) }).catch(() => { if (!this.disposed) this.options.onStatus('offline') })
    return this.signalChain
  }
  async offer(restart = false): Promise<void> {
    if (!this.options.host || this.disposed || this.negotiating) return
    this.negotiating = true; this.descriptionSent = false; this.pendingIce = []; this.negotiation++; this.ice.pause()
    try {
      await this.syncTracks(this.options.stream)
      const description = await this.pc.createOffer({ iceRestart: restart })
      if (this.disposed) return
      await this.pc.setLocalDescription(description)
      await this.emit({ type: 'offer', sdp: { type: 'offer', sdp: this.pc.localDescription?.sdp ?? description.sdp } })
      await this.flushOutgoingIce()
    } catch { if (!this.disposed) this.scheduleRestart() }
    finally { this.negotiating = false }
  }
  receive(signal: Signal): Promise<void> {
    this.receiveChain = this.receiveChain.then(() => this.receiveSerial(signal)).catch(() => {
      if (!this.disposed) { this.options.onStatus('offline'); this.scheduleRestart() }
    })
    return this.receiveChain
  }
  private async receiveSerial(signal: Signal): Promise<void> {
    if (this.disposed || signal.connectionId !== this.id || signal.sequence <= this.lastSequence) return
    this.lastSequence = signal.sequence
    if (signal.type === 'offer') {
      if (this.options.host || signal.negotiation <= this.negotiation) return
      this.negotiation = signal.negotiation; this.descriptionSent = false; this.pendingIce = []; this.ice.pause()
      await this.pc.setRemoteDescription(signal.sdp)
      await this.ice.flush()
      await this.syncTracks(this.options.stream)
      const answer = await this.pc.createAnswer()
      if (this.disposed) return
      await this.pc.setLocalDescription(answer)
      await this.emit({ type: 'answer', sdp: { type: 'answer', sdp: this.pc.localDescription?.sdp ?? answer.sdp } })
      await this.flushOutgoingIce()
    } else if (signal.negotiation === this.negotiation) {
      if (signal.type === 'answer' && this.options.host && this.pc.signalingState === 'have-local-offer') { await this.pc.setRemoteDescription(signal.sdp); await this.ice.flush() }
      else if (signal.type === 'ice') await this.ice.add(signal.candidate)
    }
  }
  private async flushOutgoingIce(): Promise<void> {
    this.descriptionSent = true
    for (const candidate of this.pendingIce.splice(0)) await this.emit({ type: 'ice', candidate })
  }
  async syncTracks(stream: MediaStream | null): Promise<void> {
    if (this.disposed) return
    this.options.stream = stream
    for (const transceiver of this.pc.getTransceivers()) {
      const kind = transceiver.receiver.track.kind
      const track = stream?.getTracks().find((item) => item.kind === kind && item.readyState === 'live') ?? null
      if (transceiver.sender.track !== track) await transceiver.sender.replaceTrack(track)
    }
  }
  send(message: LiveDataMessage): void { if (!this.disposed) this.writer?.send(message) }
  private bindDataChannel(channel: RTCDataChannel): void {
    this.channel = channel
    this.writer = new DataChannelWriter(channel, this.options.onError)
    channel.onopen = () => { if (!this.disposed) { this.clearDeadline(); this.options.onStatus('live'); this.options.onOpen() } }
    channel.onmessage = ({ data }) => {
      if (this.disposed || !this.dataLimit.allow()) return
      const message = parseLiveDataMessage(data, this.options.remoteId, this.options.epoch, this.options.host ? 'viewer' : 'host')
      if (message) this.options.onMessage(message)
      else this.options.onError('Invalid live message was rejected. Request a fresh snapshot.')
    }
    channel.onerror = () => { if (!this.disposed) this.options.onStatus('offline') }
    channel.onclose = () => { if (!this.disposed) { this.options.onStatus('offline'); this.options.onError('P2P unavailable. Check your network or ask the coach to configure TURN.'); this.dispose() } }
  }
  private checkConnection = (): void => {
    if (this.disposed) return
    if (this.pc.connectionState === 'connected' && ['connected', 'completed'].includes(this.pc.iceConnectionState)) {
      if (this.restartTimer) { clearTimeout(this.restartTimer); this.restartTimer = null }
      if (this.open) { this.clearDeadline(); this.options.onStatus('live'); if (this.recovering) { this.recovering = false; this.options.onOpen() } }
    } else if (['failed', 'disconnected'].includes(this.pc.connectionState) || ['failed', 'disconnected'].includes(this.pc.iceConnectionState)) {
      this.recovering = true; this.options.onStatus('offline'); this.scheduleRestart()
    }
  }
  private scheduleRestart(): void {
    if (this.disposed || this.restartTimer) return
    if (!this.options.host) { this.setDeadline(); return }
    if (this.attempts >= 3) { this.options.onStatus('offline'); this.options.onError('P2P unavailable. Check your network or ask the coach to configure TURN.'); this.dispose(); return }
    this.restartTimer = setTimeout(() => {
      this.restartTimer = null; this.attempts++; void this.offer(true); this.setDeadline()
    }, 1500 * 2 ** this.attempts)
  }
  private setDeadline(): void {
    if (this.deadline || this.disposed) return
    this.deadline = setTimeout(() => {
      this.deadline = null
      if (this.options.host && this.attempts < 3) this.scheduleRestart()
      else { this.options.onStatus('offline'); this.options.onError('P2P unavailable. Check your network or ask the coach to configure TURN.'); this.dispose() }
    }, 20_000)
  }
  private clearDeadline(): void { if (this.deadline) clearTimeout(this.deadline); this.deadline = null }
  dispose(): void {
    if (this.disposed) return
    this.disposed = true; this.clearDeadline()
    if (this.restartTimer) clearTimeout(this.restartTimer)
    this.restartTimer = null; this.ice.dispose(); this.pendingIce = []; this.writer?.dispose()
    if (this.channel) { this.channel.onopen = null; this.channel.onmessage = null; this.channel.onclose = null; this.channel.onerror = null; this.channel.close() }
    this.pc.onicecandidate = null; this.pc.ontrack = null; this.pc.onconnectionstatechange = null; this.pc.oniceconnectionstatechange = null; this.pc.ondatachannel = null
    this.pc.close(); this.incoming.getTracks().forEach((track) => track.stop())
  }
}
