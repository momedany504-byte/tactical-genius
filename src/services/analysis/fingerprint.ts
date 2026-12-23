import type { AnalysisPayload, AnalysisSimulationSummary } from '../../domain/analysis.js'
import type { SimulationFrame } from '../../domain/simulation.js'

/**
 * Deterministic, order-independent representation of the tactical inputs that
 * can change an AI analysis. Kept free of Node APIs so `/api/analyze`, the
 * worker and the browser all compute exactly the same SHA-256 fingerprint.
 */

const round = (value: number, digits = 4): number | null => {
  if (!Number.isFinite(value)) return null
  const factor = 10 ** digits
  const rounded = Math.round(value * factor) / factor
  return Object.is(rounded, -0) ? 0 : rounded
}

/** JSON with lexicographically sorted object keys and omitted undefined values. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value ?? null)
  if (Array.isArray(value)) return `[${value.map((item) => canonicalJson(item)).join(',')}]`
  const record = value as Record<string, unknown>
  const keys = Object.keys(record).filter((key) => record[key] !== undefined).sort()
  return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`).join(',')}}`
}

/** Compact, stable frame representation for digests and cache fingerprints. */
export function normalizeFramesForDigest(frames: readonly SimulationFrame[]): unknown {
  return frames.map((frame) => ({
    tick: frame.tick,
    time: round(frame.time),
    ball: { x: round(frame.ball.x), y: round(frame.ball.y) },
    possession: frame.possession,
    carrierId: frame.carrierId ?? null,
    players: [...frame.players]
      .map((player) => ({ id: player.id, x: round(player.x), y: round(player.y) }))
      .sort((a, b) => a.id.localeCompare(b.id)),
  }))
}

/** SHA-256 hex digest of a canonical JSON value using Web Crypto (browser + Node 22). */
export async function sha256Canonical(value: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(canonicalJson(value))
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes)
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

function normalizeSimulation(summary: AnalysisSimulationSummary | undefined): unknown {
  if (!summary) return null
  return {
    frameCount: summary.frameCount,
    durationSeconds: round(summary.durationSeconds, 2),
    ballDistanceMeters: round(summary.ballDistanceMeters, 2),
    ballStart: summary.ballStart ? { x: round(summary.ballStart.x), y: round(summary.ballStart.y) } : null,
    passCount: summary.passCount,
    passChain: [...summary.passChain],
    frameDigest: summary.frameDigest ?? null,
  }
}

export function normalizeAnalysisFingerprint(payload: AnalysisPayload): unknown {
  const workspace = (payload.workspace ?? {}) as {
    drawings?: Array<{ id?: string; kind?: string; label?: string | null; team?: string | null; points?: Array<{ x?: number; y?: number }> }>
    pitch?: { dimensions?: { length?: number; width?: number } }
  }
  const teams = (['home', 'away'] as const).map((side) => {
    const team = payload.teams?.[side]
    return {
      side,
      formation: team?.formation ?? '',
      players: [...(team?.players ?? [])]
        .map((player) => ({
          id: player.id ?? '',
          name: player.name ?? '',
          number: player.number ?? 0,
          role: player.role ?? '',
          position: player.position ?? '',
          slot: player.slot ?? '',
          duty: player.duty ?? '',
          x: round(player.x),
          y: round(player.y),
          instructionTags: [...(player.instructionTags ?? [])].sort(),
          note: (player.note ?? '').trim(),
        }))
        .sort((a, b) => a.id.localeCompare(b.id) || a.slot.localeCompare(b.slot) || a.position.localeCompare(b.position)),
    }
  })
  const equipment = [...(payload.equipment ?? [])]
    .map((item) => ({
      id: item.id,
      type: item.type,
      label: item.label,
      x: round(item.x),
      y: round(item.y),
      rotation: round(item.rotation, 2),
      color: (item.color ?? '').toLowerCase(),
    }))
    .sort((a, b) => a.id.localeCompare(b.id) || a.type.localeCompare(b.type))
  const drawings = [...(Array.isArray(workspace.drawings) ? workspace.drawings : [])]
    .map((drawing) => ({
      id: drawing.id ?? '',
      kind: drawing.kind ?? '',
      label: (drawing.label ?? '').trim(),
      team: drawing.team ?? null,
      points: (drawing.points ?? []).map((point) => ({ x: round(point.x ?? 0), y: round(point.y ?? 0) })),
    }))
    .sort((a, b) => a.id.localeCompare(b.id))
  const principles = [...(payload.teamPrinciples ?? [])]
    .map((item) => ({ squadName: item.squadName.trim(), principles: item.principles.trim() }))
    .sort((a, b) => a.squadName.localeCompare(b.squadName) || a.principles.localeCompare(b.principles))
  const dimensions = workspace.pitch?.dimensions
  return {
    schemaVersion: 1,
    format: payload.format,
    matchFormat: payload.matchFormat,
    language: payload.language,
    mode: payload.mode ?? (equipment.length ? 'training-drill' : 'match-tactic'),
    pitch: {
      lengthMeters: round(typeof dimensions?.length === 'number' && dimensions.length > 0 ? dimensions.length : payload.pitch?.lengthMeters ?? 0, 2),
      widthMeters: round(typeof dimensions?.width === 'number' && dimensions.width > 0 ? dimensions.width : payload.pitch?.widthMeters ?? 0, 2),
    },
    teams,
    drawings,
    equipment,
    ballPosition: payload.simulationSummary?.ballStart
      ? { x: round(payload.simulationSummary.ballStart.x), y: round(payload.simulationSummary.ballStart.y) }
      : null,
    teamPrinciples: principles,
    simulation: normalizeSimulation(payload.simulationSummary),
  }
}

export async function hashAnalysisPayload(payload: AnalysisPayload): Promise<string> {
  return sha256Canonical(normalizeAnalysisFingerprint(payload))
}
