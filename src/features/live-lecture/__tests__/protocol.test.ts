import { afterEach, describe, expect, it, vi } from 'vitest'
import { getActiveWorkspace } from '@/domain'
import { createInitialStudioState } from '@/store/studioState'
import {
  createRoomId,
  createSnapshotThrottle,
  displayNameFromEmail,
  forgetPersistentRoomId,
  getPersistentRoomId,
  rememberPersistentRoomId,
  roomIdFromInput,
  sanitizeDisplayName,
  validateBoardSnapshot,
  validRoomId,
} from '../protocol'

describe('live lecture protocol', () => {
  afterEach(() => vi.useRealTimers())

  it('creates room IDs bound to the host UUID and a 128-bit random suffix', () => {
    expect(createRoomId('11111111-1111-4111-8111-111111111111')).toMatch(/^11111111-1111-4111-8111-111111111111\.[a-f0-9]{32}$/)
  })

  it('generates and persistently reuses one room_id per host across reconnects', () => {
    const host = '11111111-1111-4111-8111-111111111111'
    const otherHost = '22222222-2222-4222-8222-222222222222'
    const values = new Map<string, string>()
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => { values.set(key, value) },
      removeItem: (key: string) => { values.delete(key) },
    }
    const first = getPersistentRoomId(host, storage)
    expect(validRoomId(first)).toBe(true)
    expect(getPersistentRoomId(host, storage)).toBe(first)
    expect(getPersistentRoomId(otherHost, storage)).not.toBe(first)
    rememberPersistentRoomId(host, first, storage)
    expect(getPersistentRoomId(host, storage)).toBe(first)
    forgetPersistentRoomId(host, storage)
    expect(getPersistentRoomId(host, storage)).not.toBe(first)
    values.set(`tg:live-room:v1:${host}`, `${otherHost}.${'b'.repeat(32)}`)
    const repaired = getPersistentRoomId(host, storage)
    expect(repaired.split('.')[0]).toBe(host)
    expect(roomIdFromInput(`https://app.example.test/live-lecture?live=${repaired}`)).toBe(repaired)
    expect(displayNameFromEmail('coach.mohamed@example.test')).toBe('coach mohamed')
  })

  it('validates bounded simulation positions against canonical lineup slot IDs', () => {
    const state = createInitialStudioState()
    const workspace = getActiveWorkspace(state.session)
    const snapshot = { format: workspace.format, workspace, paused: false, revision: 1, simulationFrame: { tick: 1, time: .125, ball: { x: 1, y: 1 }, possession: 'home', carrierId: null, players: [] } }
    expect(validateBoardSnapshot(snapshot)).toBe(true)
    expect(validateBoardSnapshot({ ...snapshot, simulationFrame: { ...snapshot.simulationFrame, ball: { x: 1000, y: 1 } } })).toBe(false)
    expect(validateBoardSnapshot({ ...snapshot, simulationFrame: { ...snapshot.simulationFrame, players: [{ id: 'unrelated', x: 1, y: 1 }] } })).toBe(false)
    expect(validateBoardSnapshot({ ...snapshot, simulationFrame: { ...snapshot.simulationFrame, extra: 'not allowed' } })).toBe(false)
  })

  it('sanitizes display names and validates canonical, bounded board snapshots', () => {
    expect(sanitizeDisplayName('  <Coach>\u0000   A  ')).toBe('Coach A')
    const state = createInitialStudioState()
    const snapshot = { format: state.session.activeFormat, workspace: getActiveWorkspace(state.session), paused: true, revision: 1 }
    expect(validateBoardSnapshot(snapshot)).toBe(true)
    expect(validateBoardSnapshot({ ...snapshot, revision: -1 })).toBe(false)
    expect(validateBoardSnapshot({ ...snapshot, workspace: { ...snapshot.workspace, format: 'bad' } })).toBe(false)
    expect(validateBoardSnapshot({ data: 'x'.repeat(140_000) })).toBe(false)
  })

  it('throttles updates, coalesces to the latest snapshot, and skips duplicate state', () => {
    vi.useFakeTimers()
    const send = vi.fn()
    const throttle = createSnapshotThrottle(send, 125)
    const state = createInitialStudioState()
    const base = { format: state.session.activeFormat, workspace: getActiveWorkspace(state.session), paused: true, revision: 1 }
    throttle.push(base); throttle.push({ ...base, revision: 2 })
    vi.advanceTimersByTime(0)
    expect(send).toHaveBeenCalledTimes(1)
    expect(send.mock.calls[0]?.[0].revision).toBe(2)
    throttle.push({ ...base, revision: 2 }); vi.advanceTimersByTime(125)
    expect(send).toHaveBeenCalledTimes(1)
    throttle.dispose()
  })
})
