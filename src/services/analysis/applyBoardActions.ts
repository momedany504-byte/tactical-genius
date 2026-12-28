/**
 * Validated Apply-to-Board mutations. Every action is checked against the
 * live workspace; invalid actions are skipped and a fresh workspace object is
 * produced in one atomic step. The Studio store records one Undo snapshot for
 * the whole set, so applying AI suggestions never corrupts the current board.
 *
 * Slot references are resolved defensively: the model may echo either the
 * lineup `slot_id` or the squad player id, and a valid slot on the other side
 * still resolves when the side label is wrong. Anything that cannot be matched
 * is counted under a skip reason so the UI can explain what happened instead
 * of claiming the session is stale.
 */
import { globalPointToFormation, resolvePlayerInstructionTags } from '@/domain'
import type { AnalysisBoardAction, EntityId, LineupSlot, PlayerDuty, SessionWorkspace, TacticalDrawing, TeamSide, TeamSetup } from '@/domain'
import { defaultDrawingStyle, MAX_DRAWINGS, validDrawing } from '@/domain/drawing'
import { createId, nowIso } from '@/lib/id'

export type ApplyBoardActionSkipReason = 'invalid' | 'stale' | 'noop' | 'limit'
export type ApplyBoardActionSkipReasons = Record<ApplyBoardActionSkipReason, number>

export interface ApplyBoardActionsResult {
  workspace: SessionWorkspace
  /** Number of actions that actually changed or added board state. */
  applied: number
  /** Invalid/stale/no-op actions that were safely ignored. */
  skipped: number
  total: number
  /** Breakdown of skipped actions so the UI can show an accurate message. */
  skipReasons: ApplyBoardActionSkipReasons
}

function emptySkipReasons(): ApplyBoardActionSkipReasons {
  return { invalid: 0, stale: 0, noop: 0, limit: 0 }
}

function samePoint(a: { x: number; y: number }, b: { x: number; y: number }): boolean {
  return Math.abs(a.x - b.x) < 1e-9 && Math.abs(a.y - b.y) < 1e-9
}

function validSide(value: unknown): value is TeamSide {
  return value === 'home' || value === 'away'
}

function validDuty(value: unknown): value is PlayerDuty {
  return value === 'defend' || value === 'support' || value === 'attack'
}

function withLineup(workspace: SessionWorkspace, side: TeamSide, lineup: LineupSlot[]): SessionWorkspace {
  const team: TeamSetup = { ...workspace[side], lineup }
  return { ...workspace, [side]: team }
}

/** Matches a lineup slot by slot id first, then by squad player id. */
function slotIndexForId(lineup: readonly LineupSlot[], slotId: string): number {
  const bySlotId = lineup.findIndex((slot) => slot.id === slotId)
  if (bySlotId >= 0) return bySlotId
  return lineup.findIndex((slot) => slot.playerId !== null && slot.playerId === slotId)
}

/**
 * Resolves the target slot on the requested side, falling back to the other
 * side only when the requested side has no match. Slot ids are unique across a
 * workspace, so the fallback is unambiguous.
 */
function resolveSlot(
  workspace: SessionWorkspace,
  requestedSide: TeamSide,
  rawSlotId: string,
): { side: TeamSide; index: number } | null {
  const slotId = rawSlotId.trim()
  if (!slotId) return null
  const direct = slotIndexForId(workspace[requestedSide].lineup, slotId)
  if (direct >= 0) return { side: requestedSide, index: direct }
  const otherSide: TeamSide = requestedSide === 'home' ? 'away' : 'home'
  const fallback = slotIndexForId(workspace[otherSide].lineup, slotId)
  if (fallback >= 0) return { side: otherSide, index: fallback }
  return null
}

/**
 * Pure, idempotent-spirited application: a no-op action is counted as skipped
 * and never replaces the workspace. Callers must still validate AI payloads
 * with `parseAnalysisBoardActions` before passing full model output here.
 */
export function applyBoardActionsToWorkspace(
  workspace: SessionWorkspace,
  actions: readonly AnalysisBoardAction[],
): ApplyBoardActionsResult {
  let next = workspace
  let applied = 0
  let skipped = 0
  const total = actions.length
  const skipReasons = emptySkipReasons()
  const skip = (reason: ApplyBoardActionSkipReason) => {
    skipped += 1
    skipReasons[reason] += 1
  }
  for (const action of actions) {
    if (!action || typeof action !== 'object') { skip('invalid'); continue }
    if (action.type === 'move-player') {
      if (!validSide(action.side) || typeof action.slot_id !== 'string' || !action.slot_id.trim()
        || !Number.isFinite(action.x) || !Number.isFinite(action.y)
        || action.x < 0 || action.x > 1 || action.y < 0 || action.y > 1) { skip('invalid'); continue }
      const target = resolveSlot(next, action.side, action.slot_id)
      if (!target) { skip('stale'); continue }
      const lineup = next[target.side].lineup
      const relative = globalPointToFormation({ x: action.x, y: action.y }, target.side)
      const slot = lineup[target.index]!
      if (samePoint(slot, relative)) { skip('noop'); continue }
      const updated = lineup.map((entry, entryIndex) => entryIndex === target.index ? { ...entry, x: relative.x, y: relative.y } : entry)
      next = withLineup(next, target.side, updated)
      applied += 1
      continue
    }
    if (action.type === 'add-arrow') {
      const from = action.from
      const to = action.to
      if (!from || !to || !Number.isFinite(from.x) || !Number.isFinite(from.y) || !Number.isFinite(to.x) || !Number.isFinite(to.y)
        || from.x < 0 || from.x > 1 || from.y < 0 || from.y > 1 || to.x < 0 || to.x > 1 || to.y < 0 || to.y > 1) { skip('invalid'); continue }
      if (next.drawings.length >= MAX_DRAWINGS) { skip('limit'); continue }
      const kind = action.style === 'pass' || action.style === 'run' ? action.style : 'movement'
      const drawing: TacticalDrawing = {
        id: createId('drawing'),
        kind,
        points: [{ x: from.x, y: from.y }, { x: to.x, y: to.y }],
        style: defaultDrawingStyle(kind, action.side ?? null),
        label: action.label?.trim().slice(0, 240) || action.reason?.trim().slice(0, 240) || null,
        team: action.side ?? null,
        createdAt: nowIso(),
      }
      if (!validDrawing(drawing)) { skip('invalid'); continue }
      next = { ...next, drawings: [...next.drawings, drawing] }
      applied += 1
      continue
    }
    if (action.type === 'update-instruction') {
      if (!validSide(action.side) || typeof action.slot_id !== 'string' || !action.slot_id.trim()) { skip('invalid'); continue }
      if (action.duty !== undefined && !validDuty(action.duty)) { skip('invalid'); continue }
      const target = resolveSlot(next, action.side, action.slot_id)
      if (!target) { skip('stale'); continue }
      const lineup = next[target.side].lineup
      const slot = lineup[target.index]!
      const duty = action.duty ?? slot.instruction.duty
      const tags = action.instruction_tags !== undefined
        ? resolvePlayerInstructionTags(action.instruction_tags)
        : slot.instruction.tags
      const note = action.note !== undefined ? action.note.slice(0, 2000) : slot.instruction.note
      if (duty === slot.instruction.duty && note === slot.instruction.note
        && tags.length === slot.instruction.tags.length && tags.every((tag, tagIndex) => tag === slot.instruction.tags[tagIndex])) {
        skip('noop')
        continue
      }
      const updated = lineup.map((entry, entryIndex) => entryIndex === target.index
        ? { ...entry, instruction: { ...entry.instruction, duty, tags: [...tags], note } }
        : entry)
      next = withLineup(next, target.side, updated)
      applied += 1
      continue
    }
    skip('invalid')
  }
  return { workspace: applied > 0 ? next : workspace, applied, skipped, total, skipReasons }
}

/** Whether any action references an existing slot in the board. */
export function actionTargetsExistingSlot(workspace: SessionWorkspace, side: TeamSide, slotId: EntityId): boolean {
  return slotIndexForId(workspace[side].lineup, slotId) >= 0
}
