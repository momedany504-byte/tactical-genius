import type { MatchFormatId } from '@/domain'
import type { SimulationEvent, SimulationFrame, SimulationRun, SimulationScenario } from '@/domain/simulation'

/**
 * Immediate localStorage cache for the active simulation sequence. It is a
 * recovery/draft cache only: durable scenario saving stays in IndexedDB, and
 * nothing here is written to Supabase until an explicit Sync/Save action.
 */
export interface DraftSimulationRun {
  schemaVersion: 1
  savedAt: string
  scopeKey: string
  scenarioId: string
  scenarioName: string
  format: MatchFormatId
  /** Total frames in the run (may exceed `frames.length` if quota forced a compact fallback). */
  frameCount: number
  durationSeconds: number
  participants: Array<{ id: string; name: string; shirtNumber: number }>
  frames: SimulationFrame[]
  events: SimulationEvent[]
}

const DRAFT_PREFIX = 'tg:simulation-draft:v1:'
const memoryDrafts = new Map<string, DraftSimulationRun>()

function storage(): Storage | null {
  try { return typeof window === 'undefined' ? null : window.localStorage } catch { return null }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function isValidDraft(value: unknown, scopeKey: string): value is DraftSimulationRun {
  if (!isRecord(value) || value.schemaVersion !== 1 || value.scopeKey !== scopeKey) return false
  if (value.format !== '11-a-side' && value.format !== '7-a-side' && value.format !== '5-a-side') return false
  if (typeof value.scenarioId !== 'string' || typeof value.frameCount !== 'number' || !Number.isFinite(value.frameCount)) return false
  if (typeof value.durationSeconds !== 'number' || !Number.isFinite(value.durationSeconds)) return false
  if (!Array.isArray(value.frames) || !Array.isArray(value.events) || !Array.isArray(value.participants)) return false
  return true
}

export function clearSimulationRunDraft(scopeKey: string): void {
  memoryDrafts.delete(scopeKey)
  try { storage()?.removeItem(`${DRAFT_PREFIX}${scopeKey}`) } catch { /* Best-effort cache. */ }
}

export function cacheSimulationRunDraft(scopeKey: string, scenario: SimulationScenario, run: SimulationRun): void {
  const frames = run.frames
  const first = frames[0]
  const last = frames[frames.length - 1]
  const record: DraftSimulationRun = {
    schemaVersion: 1,
    savedAt: new Date().toISOString(),
    scopeKey,
    scenarioId: scenario.id,
    scenarioName: scenario.name,
    format: scenario.workspace.format,
    frameCount: frames.length,
    durationSeconds: run.durationSeconds ?? (first && last ? Math.max(0, last.time - first.time) : scenario.duration),
    participants: scenario.participants.map((participant) => ({ id: participant.id, name: participant.name, shirtNumber: participant.shirtNumber })),
    frames,
    events: run.events,
  }
  memoryDrafts.set(scopeKey, record)
  const store = storage()
  if (!store) return
  try {
    store.setItem(`${DRAFT_PREFIX}${scopeKey}`, JSON.stringify(record))
  } catch {
    // localStorage quota is small: keep the events and every other frame so the
    // sequence still informs analysis, while the in-memory copy keeps full frames.
    const compact: DraftSimulationRun = { ...record, frames: frames.filter((_, index) => index % 2 === 0) }
    try { store.setItem(`${DRAFT_PREFIX}${scopeKey}`, JSON.stringify(compact)) } catch { /* Memory copy still exists for this tab. */ }
  }
}

export function readSimulationRunDraft(scopeKey: string, format?: MatchFormatId): DraftSimulationRun | null {
  let record = memoryDrafts.get(scopeKey) ?? null
  if (!record) {
    try {
      const raw = storage()?.getItem(`${DRAFT_PREFIX}${scopeKey}`) ?? null
      const parsed: unknown = raw ? JSON.parse(raw) : null
      if (isValidDraft(parsed, scopeKey)) record = parsed
    } catch { record = null }
  }
  if (!record) return null
  if (format && record.format !== format) return null
  return record
}
