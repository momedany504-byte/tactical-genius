import { isMatchFormatId } from '@/domain'
import { validateWorkspaceSnapshot } from '@/services/persistence/validation'
import type { MatchFormatId, SessionWorkspace } from '@/domain'
import type { SimulationFrame } from '@/domain/simulation'

export const MAX_LIVE_PAYLOAD_BYTES = 128_000
export const LIVE_BOARD_INTERVAL_MS = 125
export const LIVE_PARTICIPANT_WARNING_THRESHOLD = 8
const uuidPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/
const roomPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\.[a-f0-9]{32}$/
export const LIVE_ROOM_STORAGE_PREFIX = 'tg:live-room:v1:'
export const LIVE_NAME_STORAGE_KEY = 'tg:live-name:v1'
type StringStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

export function createRoomId(hostUserId: string, cryptoApi: Crypto = crypto): string {
  hostUserId = hostUserId.toLowerCase()
  if (!uuidPattern.test(hostUserId)) throw new Error('A signed-in host identity is required.')
  const bytes = cryptoApi.getRandomValues(new Uint8Array(16))
  return `${hostUserId}.${[...bytes].map((part) => part.toString(16).padStart(2, '0')).join('')}`
}

export function validRoomId(value: unknown): value is string {
  return typeof value === 'string' && roomPattern.test(value)
}

function defaultRoomStorage(): StringStorage | null {
  try { return typeof window === 'undefined' ? null : window.localStorage } catch { return null }
}

function roomStorageKey(hostUserId: string): string {
  return `${LIVE_ROOM_STORAGE_PREFIX}${hostUserId.toLowerCase()}`
}

/**
 * Reuses the host's current lecture room across reconnects and reloads. The
 * stored value is validated against the owning host so a stale or tampered
 * entry can never redirect a lecture to another coach's room.
 */
export function getPersistentRoomId(
  hostUserId: string,
  storage: StringStorage | null = defaultRoomStorage(),
): string {
  const owner = hostUserId.toLowerCase()
  if (!uuidPattern.test(owner)) throw new Error('A signed-in host identity is required.')
  const key = roomStorageKey(owner)
  try {
    const saved = storage?.getItem(key) ?? null
    if (validRoomId(saved) && saved.split('.')[0] === owner) return saved
  } catch { /* Fall back to a fresh room when storage is unavailable. */ }
  const created = createRoomId(owner)
  try { storage?.setItem(key, created) } catch { /* The room still works for this tab. */ }
  return created
}

export function rememberPersistentRoomId(hostUserId: string, roomId: string, storage: StringStorage | null = defaultRoomStorage()): void {
  const owner = hostUserId.toLowerCase()
  if (!uuidPattern.test(owner) || !validRoomId(roomId) || roomId.split('.')[0] !== owner) return
  try { storage?.setItem(roomStorageKey(owner), roomId) } catch { /* optional persistence */ }
}

export function forgetPersistentRoomId(hostUserId: string, storage: StringStorage | null = defaultRoomStorage()): void {
  try { storage?.removeItem(roomStorageKey(hostUserId)) } catch { /* optional persistence */ }
}

/** Accepts a bare room id, a pasted invite URL, or a URL with ?live=. */
export function roomIdFromInput(value: string): string {
  const trimmed = value.trim()
  if (!trimmed) return ''
  if (validRoomId(trimmed.toLowerCase())) return trimmed.toLowerCase()
  try {
    const url = new URL(trimmed)
    const live = url.searchParams.get('live')
    if (validRoomId(live?.toLowerCase())) return live!.toLowerCase()
  } catch { /* not a URL; try to find a room id in the text below */ }
  const match = trimmed.match(/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\.[a-f0-9]{32}/i)
  return match && validRoomId(match[0].toLowerCase()) ? match[0].toLowerCase() : ''
}

/** A friendly display name for a signed-in user, derived from the local part of their email. */
export function displayNameFromEmail(email: string | undefined): string {
  if (!email) return ''
  const local = email.split('@')[0] ?? ''
  return sanitizeDisplayName(local.replace(/[._-]+/g, ' '))
}

export function sanitizeDisplayName(value: string): string {
  return Array.from(value).filter((character) => {
    const code = character.charCodeAt(0)
    return code >= 32 && code !== 127 && character !== '<' && character !== '>'
  }).join('').replace(/\s+/g, ' ').trim().slice(0, 40)
}

export interface BoardSnapshot { format: MatchFormatId; workspace: SessionWorkspace; paused: boolean; revision: number; simulationFrame?: SimulationFrame | null }

export function validateBoardSnapshot(input: unknown): input is BoardSnapshot {
  try {
    if (!input || typeof input !== 'object' || new TextEncoder().encode(JSON.stringify(input)).byteLength > MAX_LIVE_PAYLOAD_BYTES) return false
    const value = input as Partial<BoardSnapshot>
    if (Object.keys(value).some((key) => !['format', 'workspace', 'paused', 'revision', 'simulationFrame'].includes(key))) return false
    const workspace = value.workspace
    if (!isMatchFormatId(value.format) || !workspace || workspace.format !== value.format || typeof value.paused !== 'boolean'
      || !Number.isSafeInteger(value.revision) || (value.revision ?? -1) < 0) return false
    validateWorkspaceSnapshot(workspace)
    const frame = value.simulationFrame
    if (frame !== undefined && frame !== null) {
      const point = (p: { x: number; y: number }) => p && typeof p === 'object' && Number.isFinite(p.x) && Number.isFinite(p.y) && p.x >= 0 && p.x <= workspace.pitch.dimensions.length && p.y >= 0 && p.y <= workspace.pitch.dimensions.width
      if (Object.keys(frame).some((key) => !['tick', 'time', 'ball', 'possession', 'carrierId', 'players'].includes(key))
        || !Number.isSafeInteger(frame.tick) || frame.tick < 0 || frame.tick > 1800 || !Number.isFinite(frame.time) || frame.time < 0 || frame.time > 180
        || !['home', 'away'].includes(frame.possession) || !point(frame.ball) || Object.keys(frame.ball).some((key) => !['x', 'y'].includes(key))
        || !Array.isArray(frame.players) || frame.players.length > 22) return false
      const ids = new Set<string>()
      for (const player of frame.players) {
        if (!point(player) || Object.keys(player).some((key) => !['id', 'x', 'y'].includes(key)) || typeof player.id !== 'string' || ids.has(player.id)
          || !(['home', 'away'] as const).some((side) => workspace[side].lineup.some((slot) => `${side}:${slot.id}` === player.id))) return false
        ids.add(player.id)
      }
      if (frame.carrierId !== null && !ids.has(frame.carrierId)) return false
    }
    return true
  } catch { return false }
}

export function createSnapshotThrottle(send: (snapshot: BoardSnapshot) => void, interval = LIVE_BOARD_INTERVAL_MS) {
  let lastSent = 0
  let pending: BoardSnapshot | null = null
  let timer: ReturnType<typeof setTimeout> | null = null
  let previous = ''
  let forcePending = false
  let disposed = false
  const flush = () => {
    timer = null
    if (!pending || disposed) return
    const next = pending
    pending = null
    const serialized = JSON.stringify({ format: next.format, workspace: next.workspace, paused: next.paused, simulationFrame: next.simulationFrame })
    const force = forcePending
    forcePending = false
    if (!force && serialized === previous) return
    previous = serialized
    lastSent = Date.now()
    send(next)
  }
  return {
    push(snapshot: BoardSnapshot, force = false) {
      if (disposed) return
      pending = snapshot
      forcePending ||= force
      const delay = Math.max(0, interval - (Date.now() - lastSent))
      if (timer === null) timer = setTimeout(flush, delay)
    },
    dispose() { disposed = true; if (timer !== null) clearTimeout(timer); timer = null; pending = null },
  }
}
