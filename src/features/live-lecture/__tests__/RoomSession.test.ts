import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getActiveWorkspace } from '@/domain'
import { useStudioStore } from '@/store/studioStore'
import { createInitialStudioState } from '@/store/studioState'
import { RoomSession } from '../RoomSession'

const host = '11111111-1111-4111-8111-111111111111'
const viewer = '22222222-2222-4222-8222-222222222222'
const nextHost = '33333333-3333-4333-8333-333333333333'
const room = `${host}.${'a'.repeat(32)}`
const mocks = vi.hoisted(() => ({ clients: [] as MockClient[], peers: [] as MockPeer[], holdViewerSignals: false }))

class MockChannel {
  handlers = new Map<string, (event?: { payload: unknown }) => void>()
  state: Record<string, object[]> = {}
  status: ((value: string) => void) | undefined
  track = vi.fn(async (_metadata: unknown) => 'ok')
  send = vi.fn(async () => 'ok')
  readonly topic: string
  constructor(topic: string) { this.topic = topic }
  on(kind: string, filter: { event: string }, callback: (event?: { payload: unknown }) => void) { this.handlers.set(`${kind}:${filter.event}`, callback); return this }
  subscribe(callback: (value: string) => void) {
    this.status = callback
    if (!(mocks.holdViewerSignals && this.topic.endsWith(`:peer:${viewer}`))) callback('SUBSCRIBED')
  }
  presenceState() { return this.state }
  sync(state: Record<string, object[]>) { this.state = state; this.handlers.get('presence:sync')?.() }
  broadcast(payload: unknown) { this.handlers.get('broadcast:signal')?.({ payload }) }
}
class MockClient {
  channels: MockChannel[] = []
  removeChannel = vi.fn(async () => 'ok')
  removeAllChannels = vi.fn(async () => undefined)
  disconnect = vi.fn()
  setAuth = vi.fn(async () => undefined)
  constructor() { mocks.clients.push(this) }
  channel(topic: string) { const channel = new MockChannel(topic); this.channels.push(channel); return channel }
}
type PeerOptions = ConstructorParameters<typeof import('../PeerSession').PeerSession>[0]
class MockPeer {
  options: PeerOptions
  closed = false
  open = true
  offer = vi.fn(async () => undefined)
  receive = vi.fn(async () => undefined)
  send = vi.fn()
  syncTracks = vi.fn(async () => undefined)
  setIceServers = vi.fn()
  dispose = vi.fn(() => { this.closed = true })
  constructor(options: PeerOptions) { this.options = options; mocks.peers.push(this) }
  get id() { return this.options.connectionId }
}
vi.mock('@supabase/realtime-js', () => ({ RealtimeClient: class { constructor() { return new MockClient() } } }))
vi.mock('../PeerSession', () => ({ PeerSession: class { constructor(options: PeerOptions) { return new MockPeer(options) } } }))
vi.mock('@/services/cloud/client', () => ({ readCloudSession: () => ({ access_token: 'account-token' }) }))
vi.mock('@/services/cloud/config', () => ({ getCloudConfig: () => ({ url: 'https://test.supabase.co', anonKey: 'public-key' }) }))

function setup(isHost = false) {
  const options = { room, host: isHost, name: 'Coach or Viewer', onPeople: vi.fn(), onStatus: vi.fn(), onError: vi.fn(), onLocked: vi.fn(), onBoard: vi.fn(), onStream: vi.fn(), onMute: vi.fn(), onEnd: vi.fn() }
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ token: 'capability', sessionId: isHost ? host : viewer, startedAt: 10, expiresAt: Math.floor(Date.now() / 1000) + 600, iceServers: [] }))))
  return { session: new RoomSession(options), options }
}
const channel = (suffix: string) => mocks.clients[0]!.channels.find((item) => item.topic.endsWith(suffix))!
const hostPresence = (id = host, startedAt = 10) => ({ [id]: [{ sessionId: id, startedAt, locked: false }] })
const signal = (from: string, to: string, connectionId: string, sequence = 1) => ({ v: 1, room, epoch: from, from, to, connectionId, sequence, negotiation: 1, sentAt: Date.now(), type: 'offer', sdp: { type: 'offer', sdp: 'v=0' } })

describe('ephemeral room lifecycle', () => {
  beforeEach(() => {
    vi.useFakeTimers(); mocks.clients.length = 0; mocks.peers.length = 0; mocks.holdViewerSignals = false
    vi.stubGlobal('RTCPeerConnection', class {})
    useStudioStore.setState({ ...createInitialStudioState(), liveLectureBackup: null, liveRemoteWorkspace: null })
  })
  afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })

  it('does not advertise viewer readiness until both signaling directions have subscribed', async () => {
    mocks.holdViewerSignals = true
    const { session } = setup()
    const starting = session.start()
    await vi.waitFor(() => expect(mocks.clients[0]?.channels.length).toBe(3))
    channel(':host').sync(hostPresence())
    expect(channel(':members').track).not.toHaveBeenCalled()
    channel(`:peer:${viewer}`).status?.('SUBSCRIBED')
    await starting
    expect(channel(':members').track).toHaveBeenLastCalledWith(expect.objectContaining({ ready: true, sessionId: viewer, hostSession: host }))
    session.dispose(); await Promise.resolve()
    expect(mocks.clients[0]!.removeAllChannels).toHaveBeenCalledOnce()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('accepts newer host boards only, clears them on host refresh, and rejects stale host signals', async () => {
    const { session, options } = setup()
    const original = useStudioStore.getState().session
    await session.start()
    channel(':host').sync(hostPresence())
    const connection = crypto.randomUUID()
    channel(':host').broadcast(signal(host, viewer, connection))
    const peer = mocks.peers[0]!
    const state = createInitialStudioState()
    const snapshot = { format: state.session.activeFormat, workspace: getActiveWorkspace(state.session), paused: true, revision: 1 }
    peer.options.onMessage({ v: 1, type: 'board', epoch: host, sessionId: host, sequence: 2, snapshot })
    expect(useStudioStore.getState().session).toBe(original)
    expect(useStudioStore.getState().liveRemoteWorkspace).toEqual(snapshot.workspace)
    const accepted = options.onBoard.mock.calls.length
    peer.options.onMessage({ v: 1, type: 'board', epoch: host, sessionId: host, sequence: 1, snapshot })
    expect(options.onBoard).toHaveBeenCalledTimes(accepted)
    channel(':host').sync(hostPresence(nextHost, 20))
    expect(peer.dispose).toHaveBeenCalledOnce()
    expect(options.onBoard).toHaveBeenLastCalledWith(null)
    channel(':host').broadcast(signal(host, viewer, crypto.randomUUID(), 2))
    expect(mocks.peers).toHaveLength(1)
    channel(':host').broadcast(signal(nextHost, viewer, crypto.randomUUID()))
    expect(mocks.peers).toHaveLength(2)
    session.dispose()
    expect(useStudioStore.getState().liveRemoteWorkspace).toBeNull()
  })

  it('only the active host offers, honors lock, and does not trust member Presence for host authority', async () => {
    const { session, options } = setup(true)
    await session.start()
    channel(':members').sync({ [viewer]: [{ sessionId: viewer, name: 'Viewer', role: 'host', ready: true, hostSession: host }] })
    expect(mocks.peers).toHaveLength(0)
    channel(':host').sync(hostPresence())
    await vi.waitFor(() => expect(mocks.peers).toHaveLength(1))
    expect(mocks.peers[0]!.offer).toHaveBeenCalledOnce()
    session.setLocked(true)
    expect(mocks.peers[0]!.send).toHaveBeenCalledWith(expect.objectContaining({ type: 'control', action: 'lock' }))
    const extra = crypto.randomUUID()
    channel(':members').sync({ [extra]: [{ sessionId: extra, name: 'New viewer', ready: true, hostSession: host }] })
    expect(mocks.peers).toHaveLength(1)
    channel(':host').sync(hostPresence(nextHost, 20))
    expect(options.onEnd).toHaveBeenCalledOnce()
    expect(mocks.peers[0]!.dispose).toHaveBeenCalledOnce()
    expect(vi.getTimerCount()).toBe(0)
    session.dispose()
  })

  it('retires replaced connection IDs and cleans snapshot timeouts and streams on disposal', async () => {
    const { session, options } = setup()
    await session.start(); channel(':host').sync(hostPresence())
    const oldConnection = crypto.randomUUID()
    channel(':host').broadcast(signal(host, viewer, oldConnection))
    channel(':host').broadcast(signal(host, viewer, crypto.randomUUID()))
    channel(':host').broadcast(signal(host, viewer, oldConnection, 2))
    expect(mocks.peers).toHaveLength(2)
    mocks.peers[1]!.options.onOpen()
    expect(mocks.peers[1]!.send).toHaveBeenCalledWith(expect.objectContaining({ type: 'snapshot-request' }))
    const stop = vi.fn()
    await session.setMedia({ getTracks: () => [{ stop }], getAudioTracks: () => [], getVideoTracks: () => [] } as unknown as MediaStream)
    session.dispose(); session.dispose()
    expect(stop).toHaveBeenCalledOnce()
    expect(vi.getTimerCount()).toBe(0)
    vi.advanceTimersByTime(30_000)
    expect(options.onError).not.toHaveBeenCalled()
  })
})
