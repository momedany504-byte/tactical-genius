import {
  MATCH_FORMATS,
  PLAYER_POSITIONS,
  PLAYER_POSITION_LABELS,
  clamp,
  cloneFormationSlots,
  getDefaultFormation,
  isFormationNameTaken,
  validateFormation,
} from '@/domain'
import type {
  EntityId,
  Formation,
  FormationSlot,
  MatchFormatId,
  PlayerPosition,
  SessionWorkspace,
  TeamSide,
} from '@/domain'

/**
 * Pure geometry, draft and validation helpers for the formations workspace.
 * Formation coordinates use team-relative attacking space: x = 0 own goal to
 * x = 1 opponent goal; y = 0 left touchline to y = 1 right touchline.
 */

export const PITCH_VIEW = {
  width: 240,
  height: 340,
  x: 22,
  y: 14,
  viewWidth: 284,
  viewHeight: 368,
} as const

export const SLOT_DRAG_MIN = 0.02
export const SLOT_DRAG_MAX = 0.98

export interface FormationDraft {
  name: string
  description: string
  slots: FormationSlot[]
}

export interface FormationDraftValidation {
  valid: boolean
  errors: string[]
  nameError?: string
}

/** Maps a formation slot into the vertical top-view SVG (own goal at the bottom, attacking up). */
export function slotToSvg(slot: Pick<FormationSlot, 'x' | 'y'>): { cx: number; cy: number } {
  // Non-finite or out-of-range values are still flagged by validation; clamp only the drawing.
  const x = clamp(Number.isFinite(slot.x) ? slot.x : 0.5, 0, 1)
  const y = clamp(Number.isFinite(slot.y) ? slot.y : 0.5, 0, 1)
  return {
    cx: PITCH_VIEW.x + y * PITCH_VIEW.width,
    cy: PITCH_VIEW.y + (1 - x) * PITCH_VIEW.height,
  }
}

/** Position options for the slot editor (all 17 canonical position codes). */
export const FORMATION_POSITION_OPTIONS: readonly { value: PlayerPosition; label: string }[] =
  PLAYER_POSITIONS.map((code) => ({
    value: code,
    label: `${code} · ${PLAYER_POSITION_LABELS[code]}`,
  }))

/** Converts a point inside the vertical SVG back into normalised formation coordinates. */
export function svgToFormationPoint(svgX: number, svgY: number): { x: number; y: number } {
  const rawY = (svgX - PITCH_VIEW.x) / PITCH_VIEW.width
  const rawX = 1 - (svgY - PITCH_VIEW.y) / PITCH_VIEW.height
  const round = (value: number) => Number(value.toFixed(2))
  return {
    x: round(clamp(rawX, SLOT_DRAG_MIN, SLOT_DRAG_MAX)),
    y: round(clamp(rawY, SLOT_DRAG_MIN, SLOT_DRAG_MAX)),
  }
}

export function slotRadius(slotCount: number): number {
  if (slotCount <= 5) return 13
  if (slotCount <= 7) return 11.5
  return 9.5
}

export function slotLabelFontSize(slotCount: number): number {
  if (slotCount <= 5) return 9
  if (slotCount <= 7) return 8
  return 7.2
}

export function formationToDraft(formation: Formation): FormationDraft {
  return {
    name: formation.name,
    description: formation.description,
    slots: cloneFormationSlots(formation),
  }
}

/** Blank custom formation seeded with the format's default shape as a starting template. */
export function newFormationDraft(format: MatchFormatId): FormationDraft {
  return {
    name: '',
    description: '',
    slots: cloneFormationSlots(getDefaultFormation(format)),
  }
}

/** Suggests a free copy name for a formation within the selected format. */
export function suggestFormationCopyName(
  format: MatchFormatId,
  sourceName: string,
  customFormations: readonly Formation[],
): string {
  const base = sourceName.trim()
  for (let copy = 1; copy < 100; copy += 1) {
    const candidate = `${base} copy${copy === 1 ? '' : ` ${copy}`}`
    if (!isFormationNameTaken(format, candidate, customFormations)) return candidate
  }
  return `${base} copy`
}

/** Runs the domain structural validator plus the per-format unique-name rule. */
export function validateFormationDraft(
  format: MatchFormatId,
  draft: FormationDraft,
  customFormations: readonly Formation[],
  excludeId?: EntityId,
): FormationDraftValidation {
  const candidate: Formation = {
    id: excludeId ?? 'draft-formation',
    name: draft.name.trim(),
    format,
    description: draft.description.trim(),
    slots: draft.slots,
    isBuiltIn: false,
    createdAt: '',
    updatedAt: '',
  }
  const result = validateFormation(candidate, MATCH_FORMATS[format].playersPerTeam)
  const errors = [...result.errors]
  let nameError: string | undefined
  if (draft.name.trim() && isFormationNameTaken(format, draft.name, customFormations, excludeId)) {
    nameError = `A formation named "${draft.name.trim()}" already exists for this format.`
    errors.unshift(nameError)
  }
  return { valid: errors.length === 0, errors, nameError }
}

export interface FormationTeamLink {
  format: MatchFormatId
  side: TeamSide
}

/** Workspaces whose home or away side currently uses the formation (as provenance). */
export function findFormationLinks(
  workspaces: Partial<Record<MatchFormatId, SessionWorkspace>>,
  formationId: EntityId,
): FormationTeamLink[] {
  const links: FormationTeamLink[] = []
  for (const format of Object.keys(workspaces) as MatchFormatId[]) {
    const workspace = workspaces[format]
    if (!workspace) continue
    if (workspace.home.formationId === formationId) links.push({ format, side: 'home' })
    if (workspace.away.formationId === formationId) links.push({ format, side: 'away' })
  }
  return links
}

export function describeFormationLink(link: FormationTeamLink): string {
  const formatLabel = link.format === '5-a-side' ? 'Futsal' : link.format
  return `${link.side === 'home' ? 'Home' : 'Away'} · ${formatLabel}`
}

const ATTACK_POSITIONS: readonly PlayerPosition[] = ['LW', 'RW', 'CF', 'ST']
const MIDFIELD_POSITIONS: readonly PlayerPosition[] = ['CDM', 'CM', 'CAM', 'LM', 'RM']

/** Compact line-count summary of a formation, e.g. "GK 1 · DEF 4 · MID 3 · ATT 3". */
export function summariseFormationSlots(slots: readonly Pick<FormationSlot, 'position'>[]): string {
  let keepers = 0
  let defenders = 0
  let midfielders = 0
  let attackers = 0
  for (const slot of slots) {
    if (slot.position === 'GK') keepers += 1
    else if (ATTACK_POSITIONS.includes(slot.position)) attackers += 1
    else if (MIDFIELD_POSITIONS.includes(slot.position)) midfielders += 1
    else defenders += 1
  }
  return `GK ${keepers} · DEF ${defenders} · MID ${midfielders} · ATT ${attackers}`
}

export function formatTitle(format: MatchFormatId): string {
  return format === '5-a-side' ? 'Futsal' : format
}
