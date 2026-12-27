/**
 * Validated Apply-to-Board mutations. Every action is checked against the
 * live workspace; invalid actions are skipped and a fresh workspace object is
 * produced in one atomic step. The Studio store records one Undo snapshot for
 * the whole set, so applying AI suggestions never corrupts the current board.
 */
import { globalPointToFormation, resolvePlayerInstructionTags } from '@/domain'
import type { AnalysisBoardAction, EntityId, LineupSlot, PlayerDuty, SessionWorkspace, TacticalDrawing, TeamSide, TeamSetup } from '@/domain'
import { defaultDrawingStyle, MAX_DRAWINGS, validDrawing } from '@/domain/drawing'
import { createId, nowIso } from '@/lib/id'

export interface ApplyBoardActionsResult {
  workspace: SessionWorkspace
  /** Number of actions that actually changed or added board state. */
  applied: number
  /** Invalid/stale/no-op actions that were safely ignored. */
  skipped: number
  total: number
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
  for (const action of actions) {
    if (!action || typeof action !== 'object') { skipped += 1; continue }
    if (action.type === 'move-player') {
      if (!validSide(action.side) || !action.slot_id || !Number.isFinite(action.x) || !Number.isFinite(action.y)
        || action.x < 0 || action.x > 1 || action.y < 0 || action.y > 1) { skipped += 1; continue }
      const lineup = next[action.side].lineup
      const index = lineup.findIndex((slot) => slot.id === action.slot_id)
      if (index < 0) { skipped += 1; continue }
      const relative = globalPointToFormation({ x: action.x, y: action.y }, action.side)
      const slot = lineup[index]!
      if (samePoint(slot, relative)) { skipped += 1; continue }
      const updated = lineup.map((entry, entryIndex) => entryIndex === index ? { ...entry, x: relative.x, y: relative.y } : entry)
      next = withLineup(next, action.side, updated)
      applied += 1
      continue
    }
    if (action.type === 'add-arrow') {
      const from = action.from
      const to = action.to
      if (!from || !to || !Number.isFinite(from.x) || !Number.isFinite(from.y) || !Number.isFinite(to.x) || !Number.isFinite(to.y)
        || from.x < 0 || from.x > 1 || from.y < 0 || from.y > 1 || to.x < 0 || to.x > 1 || to.y < 0 || to.y > 1) { skipped += 1; continue }
      if (next.drawings.length >= MAX_DRAWINGS) { skipped += 1; continue }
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
      if (!validDrawing(drawing)) { skipped += 1; continue }
      next = { ...next, drawings: [...next.drawings, drawing] }
      applied += 1
      continue
    }
    if (action.type === 'update-instruction') {
      if (!validSide(action.side) || !action.slot_id) { skipped += 1; continue }
      if (action.duty !== undefined && !validDuty(action.duty)) { skipped += 1; continue }
      const lineup = next[action.side].lineup
      const index = lineup.findIndex((slot) => slot.id === action.slot_id)
      if (index < 0) { skipped += 1; continue }
      const slot = lineup[index]!
      const duty = action.duty ?? slot.instruction.duty
      const tags = action.instruction_tags !== undefined
        ? resolvePlayerInstructionTags(action.instruction_tags)
        : slot.instruction.tags
      const note = action.note !== undefined ? action.note.slice(0, 2000) : slot.instruction.note
      if (duty === slot.instruction.duty && note === slot.instruction.note
        && tags.length === slot.instruction.tags.length && tags.every((tag, tagIndex) => tag === slot.instruction.tags[tagIndex])) {
        skipped += 1
        continue
      }
      const updated = lineup.map((entry, entryIndex) => entryIndex === index
        ? { ...entry, instruction: { ...entry.instruction, duty, tags: [...tags], note } }
        : entry)
      next = withLineup(next, action.side, updated)
      applied += 1
      continue
    }
    skipped += 1
  }
  return { workspace: applied > 0 ? next : workspace, applied, skipped, total }
}

/** Whether any action references an existing slot in the board. */
export function actionTargetsExistingSlot(workspace: SessionWorkspace, side: TeamSide, slotId: EntityId): boolean {
  return workspace[side].lineup.some((slot) => slot.id === slotId)
}
