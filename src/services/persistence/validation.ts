import {
  MATCH_FORMAT_IDS, PLAYER_POSITIONS, PLAYER_LABEL_MODES, PLAYER_ATTRIBUTE_KEYS,
  PLAYER_INSTRUCTION_TAGS, PLAYER_DUTY_OPTIONS, TEAM_MENTALITY_OPTIONS,
  TEAM_BUILD_UP_OPTIONS, TEAM_PRESSING_OPTIONS, TEAM_WIDTH_OPTIONS,
  TEAM_DEFENSIVE_LINE_OPTIONS, TEAM_TRANSITION_OPTIONS, DRAWING_KINDS,
  EQUIPMENT_TYPES, KIT_PATTERN_IDS, MAX_EQUIPMENT, MAX_EQUIPMENT_LABEL,
  EQUIPMENT_CONFIG_LIMITS,
  validatePitchConfiguration, validateFormation, validateSquadDraft, validatePlayerDraft,
  createPitchConfiguration,
  isValidBrandKit, isBrandLogoDataUrl, isBrandLogoUrl, validTacticalLayer,
  MAX_TACTICAL_LAYERS,
  MATCHWEEK_STATUSES, MATCHWEEK_LINK_KINDS,
} from '../../domain/index.js'
import { resolvePlayerInstructionTags } from '../../domain/tactics.js'
import type { ClubBrandKit, Formation, MatchFormatId, Matchweek, PitchConfiguration, TacticalDrawing, TacticalLayer, TeamSetup } from '../../domain/index.js'
import { validDrawing } from '../../domain/drawing.js'
import { BUILT_IN_FORMATIONS } from '../../domain/formationPresets.js'
import type { ProjectEnvelope, ProjectData } from './project.js'

type Validator = (value: unknown, path: string) => void
function fail(path: string, message: string): never { throw new Error(`${path}: ${message}`) }
function object(value: unknown, path: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(path, 'expected an object')
  return value as Record<string, unknown>
}
const text = (max: number, min = 0): Validator => (value, path) => {
  if (typeof value !== 'string' || value.length > max || value.trim().length < min) fail(path, `expected text of ${min}–${max} characters`)
}
const number = (min: number, max: number, integer = false): Validator => (value, path) => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) fail(path, `expected ${integer ? 'an integer' : 'a number'} between ${min} and ${max}`)
}
const choice = (values: readonly unknown[]): Validator => (value, path) => { if (!values.includes(value)) fail(path, 'unsupported value') }
const nullable = (check: Validator): Validator => (value, path) => { if (value !== null) check(value, path) }
const optional = (check: Validator): Validator => (value, path) => { if (value !== undefined) check(value, path) }
const list = (check: Validator, max: number, min = 0): Validator => (value, path) => {
  if (!Array.isArray(value) || value.length < min || value.length > max) fail(path, `expected ${min}–${max} items`)
  value.forEach((item, index) => check(item, `${path}[${index}]`))
}
const shape = (fields: Record<string, Validator>): Validator => (value, path) => {
  const record = object(value, path)
  for (const key of Object.keys(record)) if (!Object.hasOwn(fields, key)) fail(`${path}.${key}`, 'unrecognised field; a newer app version may be needed')
  for (const [key, check] of Object.entries(fields)) check(record[key], `${path}.${key}`)
}
const id = text(200, 1)
const date: Validator = (value, path) => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T/.test(value) || !Number.isFinite(Date.parse(value))) fail(path, 'expected an ISO date')
}
const colour: Validator = (value, path) => { if (typeof value !== 'string' || !/^#[0-9a-f]{6}$/i.test(value)) fail(path, 'expected a six-digit hex colour') }
const colors = shape({ primary: colour, secondary: colour, goalkeeper: colour, accent: optional(colour), pattern: optional(choice([...KIT_PATTERN_IDS])) })
const point = { x: number(0, 1), y: number(0, 1) }
const ballScale = optional(number(0.5, 2))
const option = (values: readonly { value: string }[]) => choice(values.map((v) => v.value))
const instruction = shape({ duty: option(PLAYER_DUTY_OPTIONS), tags: list(choice(PLAYER_INSTRUCTION_TAGS), PLAYER_INSTRUCTION_TAGS.length), note: text(2000) })
const tactics = shape({ mentality: option(TEAM_MENTALITY_OPTIONS), buildUp: option(TEAM_BUILD_UP_OPTIONS), pressing: option(TEAM_PRESSING_OPTIONS), width: option(TEAM_WIDTH_OPTIONS), defensiveLine: option(TEAM_DEFENSIVE_LINE_OPTIONS), transition: option(TEAM_TRANSITION_OPTIONS), notes: text(4000) })
const slot = { key: text(100, 1), label: text(100, 1), position: choice(PLAYER_POSITIONS), ...point }
const team = shape({ squadId: nullable(id), name: text(200, 1), shortName: text(40, 1), colors, formationId: nullable(id), formationName: text(200), lineup: list(shape({ id, ...slot, playerId: nullable(id), instruction }), 11), benchPlayerIds: list(id, 200), captainId: nullable(id), tactics })
const photo: Validator = (value, path) => {
  if (value === null) return
  text(600_000)(value, path)
  if (typeof value !== 'string' || (!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(value) && !/^https?:\/\//i.test(value))) fail(path, 'choose a supported JPEG, PNG or WebP image')
}
const squadPhoto: Validator = (value, path) => {
  if (value === undefined || value === null) return
  if (typeof value !== 'string') fail(path, 'expected a compressed JPEG image no larger than 2 MB')
  const isInline = value.length <= 2_800_000 && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(value)
  if (!isInline && !isBrandLogoUrl(value)) fail(path, 'expected a compressed JPEG image no larger than 2 MB')
}
const attributes: Validator = (value, path) => {
  for (const [key, item] of Object.entries(object(value, path))) {
    choice(PLAYER_ATTRIBUTE_KEYS)(key, path)
    number(0, 100)(item, `${path}.${key}`)
  }
}
const player = shape({ id, teamId: nullable(id), fullName: text(200, 1), shirtNumber: number(1, 99, true), mainPosition: choice(PLAYER_POSITIONS), secondaryPosition: nullable(choice(PLAYER_POSITIONS)), tacticalRole: text(500), photoUrl: photo, attributes })
const squad = shape({ id, name: text(200, 1), shortName: text(40, 1), colors, formatScope: choice([...MATCH_FORMAT_IDS, 'all']), players: list(player, 99), notes: text(10000), teamPrinciples: optional(text(1000)), photoUrl: optional(squadPhoto), createdAt: date, updatedAt: date })
const formation = shape({ id, name: text(200, 1), format: choice(MATCH_FORMAT_IDS), description: text(10000), slots: list(shape(slot), 11, 5), isBuiltIn: choice([false]), createdAt: date, updatedAt: date })
const drawing: Validator = (value, path) => {
  shape({ id, kind: choice(DRAWING_KINDS), points: list(shape(point), 256, 1), style: shape({ color: colour, lineWidthMeters: number(0.05, 1.5), dashed: choice([true, false]), opacity: number(0.1, 1) }), label: nullable(text(240)), team: choice(['home', 'away', null]), createdAt: date })(value, path)
  if (!validDrawing(value as TacticalDrawing)) fail(path, 'degenerate drawing or invalid point count')
}
const tacticalLayer: Validator = (value, path) => {
  shape({
    id, kind: choice(['press_zone', 'cover_shadow']), points: list(shape(point), 64, 1),
    anchor: optional(shape(point)), directionDeg: optional(number(0, 360)), angleDeg: optional(number(5, 170)),
    rangeMeters: optional(number(1, 80)),
    style: shape({ color: colour, opacity: number(0.1, 1) }),
    label: optional(nullable(text(240))), createdAt: date,
  })(value, path)
  if (!validTacticalLayer(value as TacticalLayer)) fail(path, 'degenerate or incomplete tactical layer')
}
const brandKit: Validator = (value, path) => {
  shape({
    teamName: text(120, 1), primaryColor: colour, secondaryColor: colour, coachName: optional(text(120)), cardTemplate: optional(choice(['classic', 'dark-minimal', 'matchday'])), contactInstagram: optional(text(200)), contactWhatsapp: optional(text(200)),
    logoDataUrl: optional(nullable((logo, logoPath) => {
      if (!isBrandLogoDataUrl(logo)) fail(logoPath, 'expected a downscaled PNG Data URL')
    })),
    logoUrl: optional(nullable((logo, logoPath) => {
      if (!isBrandLogoUrl(logo)) fail(logoPath, 'expected an absolute http(s) image URL')
    })),
    updatedAt: date,
  })(value, path)
  if (!isValidBrandKit(value as ClubBrandKit)) fail(path, 'invalid Club Brand Kit')
}
const equipmentConfig = shape({
  count: optional(number(EQUIPMENT_CONFIG_LIMITS.count.min, EQUIPMENT_CONFIG_LIMITS.count.max, true)),
  linked: optional(choice([true, false])),
  rungs: optional(number(EQUIPMENT_CONFIG_LIMITS.rungs.min, EQUIPMENT_CONFIG_LIMITS.rungs.max, true)),
  paired: optional(choice([true, false])),
  heightCm: optional(number(EQUIPMENT_CONFIG_LIMITS.heightCm.min, EQUIPMENT_CONFIG_LIMITS.heightCm.max)),
  variant: optional(choice(['standard', 'target'])),
  shape: optional(choice(['rect', 'circle'])),
})
const equipmentItem = shape({
  id, type: choice(EQUIPMENT_TYPES), label: text(MAX_EQUIPMENT_LABEL, 1),
  x: number(0, 1), y: number(0, 1), rotation: number(0, 360), color: colour,
  attachedPlayerId: optional(nullable(id)),
  config: optional(equipmentConfig),
})
const equipment = optional(list(equipmentItem, MAX_EQUIPMENT))
const ballState = optional(shape({ x: number(0, 1), y: number(0, 1), attachedPlayerId: optional(nullable(id)) }))
const tuple = (length: number, checks: Validator[]): Validator => (value, path) => {
  if (!Array.isArray(value) || value.length !== length) fail(path, `expected ${length} numbers`)
  checks.forEach((check, index) => check(value[index], `${path}[${index}]`))
}
const keyframePlayers: Validator = (value, path) => {
  const entries = Object.entries(object(value, path))
  if (entries.length > 22) fail(path, 'expected at most 22 player poses')
  for (const [key, pose] of entries) {
    id(key, `${path}.${key}`)
    tuple(2, [number(0, 1), number(0, 1)])(pose, `${path}.${key}`)
  }
}
const keyframeEquipment: Validator = (value, path) => {
  const entries = Object.entries(object(value, path))
  if (entries.length > MAX_EQUIPMENT) fail(path, 'expected a bounded equipment pose map')
  for (const [key, pose] of entries) {
    id(key, `${path}.${key}`)
    tuple(3, [number(0, 1), number(0, 1), number(0, 360)])(pose, `${path}.${key}`)
  }
}
const keyframeEquipmentAttachments: Validator = (value, path) => {
  const entries = Object.entries(object(value, path))
  if (entries.length > MAX_EQUIPMENT) fail(path, 'expected a bounded equipment attachment map')
  for (const [key, playerKey] of entries) {
    id(key, `${path}.${key}`)
    id(playerKey, `${path}.${key}`)
  }
}
const keyframeShape = shape({
  id, duration: number(0.5, 5), hold: optional(number(0, 5)), players: keyframePlayers,
  ball: shape({ x: number(0, 1), y: number(0, 1), attachedPlayerId: optional(nullable(id)) }),
  equipment: optional(keyframeEquipment),
  equipmentAttachments: optional(keyframeEquipmentAttachments),
  hiddenDrawings: optional(list(id, 200)),
})
const keyframe: Validator = (value, path) => {
  keyframeShape(value, path)
  const record = value as { duration: number; hold?: number }
  if (record.hold !== undefined && record.hold > record.duration) fail(`${path}.hold`, 'hold cannot exceed the keyframe duration')
}
const simulationTimeline = optional(shape({ frames: list(keyframe, 60) }))
const rect = shape({ depth: number(0.001, 200), width: number(0.001, 200) })
const area: Validator = (value, path) => {
  const record = object(value, path)
  if (record.kind === 'box') shape({ kind: choice(['box']), depth: number(0.001, 200), width: number(0.001, 200) })(value, path)
  else shape({ kind: choice(['arcs']), radius: number(0.001, 200), joinWidth: number(0.001, 200) })(value, path)
}
const nullableMark = nullable(number(0.001, 200))
const pitch = shape({
  standard: choice(['official', 'training']), dimensions: shape({ length: number(1, 200), width: number(1, 200) }),
  markings: shape({ lineWidth: number(0.001, 5), centreCircleRadius: number(0.001, 200), cornerArcRadius: number(0.001, 200), penaltyArea: area, goalArea: nullable(rect), penaltyMarkDistance: nullableMark, penaltyArcRadius: nullableMark, secondPenaltyMarkDistance: nullableMark, secondPenaltyMarkFlankDistance: nullableMark, goal: shape({ width: number(0.001, 100), height: number(0.001, 100), depth: number(0.001, 100), postThickness: number(0.001, 5) }), substitutionZone: nullable(shape({ length: number(0.001, 200), clearZone: number(0.001, 200) })) }),
})
const workspace: Validator = (value, path) => {
  shape({ format: choice(MATCH_FORMAT_IDS), pitch, home: team, away: team, drawings: list(drawing, 200), display: shape({ playerLabelMode: choice(PLAYER_LABEL_MODES) }), equipment, ball: ballState, simulation: simulationTimeline, tacticalLayers: optional(list(tacticalLayer, MAX_TACTICAL_LAYERS)) })(value, path)
  const record = object(value, path)
  const result = validatePitchConfiguration(record.format as MatchFormatId, record.pitch as PitchConfiguration)
  if (!result.valid) fail(`${path}.pitch`, result.errors.join('; '))
  const workspaceRecord = value as { simulation?: { frames: Array<{ id: string }> } }
  if (workspaceRecord.simulation) unique(workspaceRecord.simulation.frames.map((frame) => frame.id), `${path}.simulation.frames`)
}
/** A standalone canonical workspace, without requiring the sender's private squad library. */
export function validateWorkspaceSnapshot(value: unknown): void {
  workspace(value, 'workspace')
  const data = value as import('../../domain/index.js').SessionWorkspace
  const expected = { '11-a-side': 11, '7-a-side': 7, '5-a-side': 5 }[data.format]
  for (const team of [data.home, data.away]) {
    if (team.lineup.length !== 0 && team.lineup.length !== expected) fail('workspace.lineup', 'lineup size does not match format')
    unique(team.lineup.map((slot) => slot.id), 'workspace.slot ids')
    unique(team.lineup.map((slot) => slot.key), 'workspace.slot keys')
  }
  unique(data.drawings.map((drawing) => drawing.id), 'workspace.drawings')
  unique((data.equipment ?? []).map((item) => item.id), 'workspace.equipment')
  unique((data.tacticalLayers ?? []).map((layer) => layer.id), 'workspace.tacticalLayers')
}
/** Runtime boundary shared by immutable simulation snapshots. No live library lookup is needed. */
export function validateScenarioShape(value: unknown): void {
  shape({ schemaVersion: choice([1]), id, name: text(200, 1), createdAt: date, workspace,
    participants: list(shape({ id, playerId: id, slotId: id, side: choice(['home', 'away']), name: text(200, 1), shirtNumber: number(1, 99, true), goalkeeper: choice([true, false]), start: shape(point), instruction }), 22, 1),
    ballStart: shape(point), ballScale, possession: choice(['home', 'away']), duration: number(5, 180), tickSeconds: number(0.1, 1), seed: number(0, 4294967295, true),
    parameters: shape({ playerSpeed: number(1, 10), ballSpeed: number(3, 30), passInterval: number(1, 10), tackleRadius: number(0.2, 2) }),
  })(value, 'scenario')
}
const workspaces: Validator = (value, path) => {
  const entries = Object.entries(object(value, path))
  if (!entries.length) fail(path, 'at least one workspace is required')
  for (const [key, item] of entries) {
    choice(MATCH_FORMAT_IDS)(key, path)
    workspace(item, `${path}.${key}`)
    if (object(item, path).format !== key) fail(path, 'workspace key and format differ')
  }
}
const comparison = shape({ aLabel: text(80, 1), bLabel: text(80, 1), planB: workspace })
const comparisons: Validator = (value, path) => {
  const entries = Object.entries(object(value, path))
  for (const [key, item] of entries) {
    choice(MATCH_FORMAT_IDS)(key, path)
    comparison(item, `${path}.${key}`)
    if (object(object(item, `${path}.${key}`).planB, `${path}.${key}.planB`).format !== key) {
      fail(`${path}.${key}`, 'comparison key and Plan B format differ')
    }
  }
}
const session = shape({ schemaVersion: choice([1]), id, name: text(200, 1), description: text(10000), activeFormat: choice(MATCH_FORMAT_IDS), workspaces, comparisons: optional(comparisons), createdAt: date, updatedAt: date })
const matchweekLink = shape({
  id, kind: choice(MATCHWEEK_LINK_KINDS), referenceId: text(300, 1), label: text(200, 1),
  sessionId: optional(id), format: optional(choice(MATCH_FORMAT_IDS)),
})
const matchweek = shape({
  schemaVersion: choice([1]), id, opponent: text(120, 1),
  matchDate: (value, path) => { if (value !== '' && !(typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(`${value}T00:00:00Z`)))) fail(path, 'expected an ISO calendar date or an empty date') },
  format: choice(MATCH_FORMAT_IDS), status: choice(MATCHWEEK_STATUSES),
  links: shape({
    'training-1': list(matchweekLink, 50), 'training-2': list(matchweekLink, 50),
    'set-pieces': list(matchweekLink, 50), matchday: list(matchweekLink, 50),
  }),
  checklist: list(shape({ id, label: text(200, 1), checked: choice([true, false]), builtIn: optional(choice([true, false])) }), 100),
  focus: shape({ attack: text(1500), defense: text(1500), setPieces: text(1500) }),
  playerNotes: list(shape({ id, playerName: text(120), position: text(60), task: text(500), starter: choice([true, false]) }), 40),
  createdAt: date, updatedAt: date,
})
/** Strict boundary for a single Matchweek serialized for transfer or storage. */
export function validateMatchweek(value: unknown): Matchweek {
  matchweek(value, 'matchweek')
  const week = value as Matchweek
  unique(week.checklist.map((item) => item.id), 'matchweek.checklist')
  unique(week.playerNotes.map((item) => item.id), 'matchweek.playerNotes')
  const links = Object.values(week.links).flat()
  unique(links.map((link) => link.id), 'matchweek.links')
  return structuredClone(week)
}
const envelope = shape({ schemaVersion: choice([1]), savedAt: date, data: shape({ activeSessionId: id, sessions: list(session, 500, 1), squads: list(squad, 200), formations: list(formation, 1000), brandKit: optional(brandKit), matchweeks: optional(list(matchweek, 100)) }) })
const count: Record<MatchFormatId, number> = { '11-a-side': 11, '7-a-side': 7, '5-a-side': 5 }
function unique(values: readonly string[], path: string): void { if (new Set(values).size !== values.length) fail(path, 'duplicate identifiers or values') }

function validateTeam(teamData: TeamSetup, format: MatchFormatId, project: ProjectData, path: string): void {
  const linked = project.squads.find((s) => s.id === teamData.squadId)
  if (teamData.squadId && !linked) fail(path, 'linked squad is missing')
  if (linked && linked.formatScope !== 'all' && linked.formatScope !== format) fail(path, 'squad is incompatible with this format')
  if (teamData.lineup.length !== 0 && teamData.lineup.length !== count[format]) fail(path, 'lineup size does not match format')
  if (linked && teamData.lineup.length !== count[format]) fail(path, 'linked team needs a full set of formation slots')
  unique(teamData.lineup.map((s) => s.id), path)
  unique(teamData.lineup.map((s) => s.key), path)
  const starters = teamData.lineup.flatMap((s) => s.playerId ? [s.playerId] : [])
  const roster = [...starters, ...teamData.benchPlayerIds]
  unique(roster, path)
  if (roster.some((id) => !linked?.players.some((p) => p.id === id))) fail(path, 'lineup/bench references a player outside the linked squad')
  if (linked && roster.length !== linked.players.length) fail(path, 'every squad player must be in the lineup or on the bench')
  if (teamData.captainId && !starters.includes(teamData.captainId)) fail(path, 'captain must be a starter')
  if (teamData.formationId) {
    const found = [...BUILT_IN_FORMATIONS, ...project.formations].find((f) => f.id === teamData.formationId)
    if (!found || found.format !== format) fail(path, 'missing or incompatible formation')
  }
  for (const slot of teamData.lineup) unique(slot.instruction.tags, path)
}

function validateWorkspaceReferences(workspace: import('../../domain/index.js').SessionWorkspace, project: ProjectData, path: string): void {
  unique(workspace.drawings.map((d) => d.id), `${path}.drawings`)
  unique((workspace.equipment ?? []).map((item) => item.id), `${path}.equipment`)
  unique((workspace.tacticalLayers ?? []).map((layer) => layer.id), `${path}.tacticalLayers`)
  validateTeam(workspace.home, workspace.format, project, `${path}.home`)
  validateTeam(workspace.away, workspace.format, project, `${path}.away`)
}

/** Rejects the entire input without altering it; callers can offer the raw file for recovery. */
/**
 * Batch 1 briefly stored board classification fields on sessions. The product
 * is now Open Play-only, so those retired keys are ignored before strict
 * validation. Existing local, cloud and exported files therefore keep opening.
 */
function stripRetiredBoardClassification(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw
  const clone = structuredClone(raw) as { data?: { sessions?: unknown } }
  if (!Array.isArray(clone.data?.sessions)) return clone
  for (const session of clone.data.sessions) {
    if (!session || typeof session !== 'object' || Array.isArray(session)) continue
    const record = session as Record<string, unknown>
    delete record.boardCategory
    delete record['set' + 'PieceType']
  }
  return clone
}

export function validateProject(raw: unknown): ProjectEnvelope {
  const cleaned = stripRetiredBoardClassification(raw)
  envelope(cleaned, 'project')
  const parsed = cleaned as ProjectEnvelope
  const project = parsed.data
  unique(project.sessions.map((s) => s.id), 'sessions')
  unique(project.squads.map((s) => s.id), 'squads')
  unique(project.squads.map((s) => s.name.trim().toLowerCase()), 'squad names')
  unique(project.squads.flatMap((s) => s.players.map((p) => p.id)), 'players')
  unique(project.formations.map((f) => f.id), 'formations')
  unique(project.formations.map((f) => `${f.format}:${f.name.trim().toLowerCase()}`), 'formation names')
  if (!project.sessions.some((s) => s.id === project.activeSessionId)) fail('activeSessionId', 'session is missing')
  unique((project.matchweeks ?? []).map((item) => item.id), 'matchweeks')
  for (const week of project.matchweeks ?? []) {
    for (const links of Object.values(week.links)) unique(links.map((link) => link.id), `matchweek ${week.id} link ids`)
    unique(week.checklist.map((item) => item.id), `matchweek ${week.id} checklist ids`)
    unique(week.playerNotes.map((item) => item.id), `matchweek ${week.id} player note ids`)
  }
  for (const squad of project.squads) {
    const profile = validateSquadDraft(squad, project.squads, squad.id)
    if (!profile.valid) fail(`squad ${squad.id}`, Object.values(profile.errors).join('; '))
    unique(squad.players.map((p) => String(p.shirtNumber)), `squad ${squad.id}`)
    if (squad.players.some((p) => p.teamId !== squad.id)) fail(`squad ${squad.id}`, 'player team assignment differs')
    for (const player of squad.players) {
      const result = validatePlayerDraft(player, squad.players, player.id)
      if (!result.valid) fail(`player ${player.id}`, Object.values(result.errors).join('; '))
    }
  }
  for (const formation of project.formations) {
    if (BUILT_IN_FORMATIONS.some((f) => f.id === formation.id)) fail('formations', 'custom formation cannot replace a built-in')
    const result = validateFormation(formation as Formation, count[formation.format])
    if (!result.valid || formation.slots.filter((s) => s.position === 'GK').length !== 1) fail(`formation ${formation.id}`, 'formation must have valid slots and exactly one goalkeeper')
  }
  for (const session of project.sessions) {
    if (!session.workspaces[session.activeFormat]) fail(`session ${session.id}`, 'active workspace is missing')
    for (const workspace of Object.values(session.workspaces)) {
      validateWorkspaceReferences(workspace, project, `${session.id}.${workspace.format}`)
    }
    for (const [format, comparison] of Object.entries(session.comparisons ?? {})) {
      if (comparison) validateWorkspaceReferences(comparison.planB, project, `${session.id}.comparisons.${format}`)
    }
  }
  return parsed
}

/** Canonicalize official markings from older persisted format definitions before migration or sync. */
export function normalizeOfficialPitchMarkings(project: ProjectEnvelope): ProjectEnvelope {
  const normalized = structuredClone(project)
  for (const session of normalized.data.sessions) {
    for (const workspace of Object.values(session.workspaces)) {
      if (!workspace || workspace.pitch.standard !== 'official') continue
      workspace.pitch.markings = createPitchConfiguration(workspace.format, { standard: 'official' }).markings
    }
    for (const comparison of Object.values(session.comparisons ?? {})) {
      const workspace = comparison?.planB
      if (!workspace || workspace.pitch.standard !== 'official') continue
      workspace.pitch.markings = createPitchConfiguration(workspace.format, { standard: 'official' }).markings
    }
  }
  return normalized
}

function sanitizeInstructionRecord(value: unknown): void {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return
  const record = value as Record<string, unknown>
  if (Array.isArray(record.tags)) record.tags = resolvePlayerInstructionTags(record.tags)
}

function sanitizeWorkspaceRecord(value: unknown): void {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return
  const workspace = value as Record<string, unknown>
  for (const side of ['home', 'away'] as const) {
    const team = workspace[side]
    if (!team || typeof team !== 'object' || Array.isArray(team)) continue
    const lineup = (team as Record<string, unknown>).lineup
    if (!Array.isArray(lineup)) continue
    for (const slot of lineup) {
      if (!slot || typeof slot !== 'object' || Array.isArray(slot)) continue
      sanitizeInstructionRecord((slot as Record<string, unknown>).instruction)
    }
  }
}

/**
 * Saved scenarios can carry official pitch markings from an earlier preset
 * revision (or slightly drifted values). Official pitches are locked to the
 * governing-body spec and are not coach-editable, so rebuild the whole pitch
 * from the canonical preset for the scenario's format before the strict
 * checks run. Training pitches keep their adjusted values, and the strict
 * validation used for new edits (validateSimulationScenario) is untouched.
 */
function normalizeOfficialScenarioPitch(workspace: unknown): void {
  if (!workspace || typeof workspace !== 'object' || Array.isArray(workspace)) return
  const record = workspace as Record<string, unknown>
  if (!MATCH_FORMAT_IDS.includes(record.format as MatchFormatId)) return
  const pitch = record.pitch
  if (!pitch || typeof pitch !== 'object' || Array.isArray(pitch)) return
  if ((pitch as { standard?: unknown }).standard !== 'official') return
  record.pitch = createPitchConfiguration(record.format as MatchFormatId, { standard: 'official' })
}

/**
 * Older project/session files may mention instruction tags that no longer
 * exist or carry two mutually exclusive tags. Loading ignores unknown tags,
 * drops duplicates, resolves conflicts deterministically and then applies the
 * strict schema to everything else.
 */
export function sanitizeLegacyInstructionTags<T>(project: T): T {
  if (!project || typeof project !== 'object' || Array.isArray(project)) return project
  const sanitized = structuredClone(project) as T & { data?: { sessions?: unknown } }
  const sessions = sanitized.data?.sessions
  if (Array.isArray(sessions)) {
    for (const session of sessions) {
      if (!session || typeof session !== 'object' || Array.isArray(session)) continue
      const workspaces = (session as Record<string, unknown>).workspaces
      if (!workspaces || typeof workspaces !== 'object' || Array.isArray(workspaces)) continue
      for (const workspace of Object.values(workspaces as Record<string, unknown>)) sanitizeWorkspaceRecord(workspace)
      const comparisons = (session as Record<string, unknown>).comparisons
      if (comparisons && typeof comparisons === 'object' && !Array.isArray(comparisons)) {
        for (const comparison of Object.values(comparisons as Record<string, unknown>)) {
          if (!comparison || typeof comparison !== 'object' || Array.isArray(comparison)) continue
          sanitizeWorkspaceRecord((comparison as Record<string, unknown>).planB)
        }
      }
    }
  }
  return sanitized
}

/** Sanitizes instruction tags in a saved scenario (workspace lineups + frozen participants). */
export function sanitizeLegacyScenarioInstructionTags<T>(scenario: T): T {
  if (!scenario || typeof scenario !== 'object' || Array.isArray(scenario)) return scenario
  const sanitized = structuredClone(scenario) as T & { workspace?: unknown; participants?: unknown }
  sanitizeWorkspaceRecord(sanitized.workspace)
  normalizeOfficialScenarioPitch(sanitized.workspace)
  if (Array.isArray(sanitized.participants)) {
    for (const participant of sanitized.participants) {
      if (!participant || typeof participant !== 'object' || Array.isArray(participant)) continue
      sanitizeInstructionRecord((participant as Record<string, unknown>).instruction)
    }
  }
  return sanitized
}

/** Version dispatch is explicit. No pre-v1 disk schema shipped; future versions must add a migration here. */
export function migrateProject(raw: unknown): ProjectEnvelope {
  const version = object(raw, 'project').schemaVersion
  if (version !== 1) fail('schemaVersion', `unsupported version ${String(version)}; keep a raw backup and open it with a compatible app`)
  return validateProject(sanitizeLegacyInstructionTags(normalizeOfficialPitchMarkings(raw as ProjectEnvelope)))
}
export function parseProjectJson(text: string): ProjectEnvelope {
  if (text.length > 50_000_000) throw new Error('Project exceeds the 50 MB import limit.')
  return migrateProject(JSON.parse(text) as unknown)
}
