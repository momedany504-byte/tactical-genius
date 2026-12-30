/**
 * Read-only Share Link snapshot contract. Stored in `shared_boards.payload`
 * and rendered by the standalone `/share/:id` route. It intentionally strips
 * player photos and free-form squad notes before anything leaves the device.
 */
import { MATCH_FORMAT_IDS, createPitchConfiguration, isBrandLogoDataUrl, isBrandLogoUrl, isKitPatternId } from '../../domain/index.js'
import type { KitPatternId, MatchFormatId, MatchweekPlayerBrief, SessionWorkspace, Squad, TacticalSession } from '../../domain/index.js'
import { validateWorkspaceSnapshot } from '../persistence/validation.js'

export const SHARED_BOARD_SCHEMA_VERSION = 1 as const
export const MAX_SHARED_PAYLOAD_CHARS = 1_500_000
export const MAX_SHARED_NOTES = 10_000
export const MAX_SHARED_TITLE = 200

export interface SharedBoardSquad {
  id: string
  name: string
  shortName: string
  colors: Squad['colors']
  formatScope: Squad['formatScope']
  players: Array<Pick<Squad['players'][number], 'id' | 'teamId' | 'fullName' | 'shirtNumber' | 'mainPosition' | 'secondaryPosition' | 'tacticalRole' | 'photoUrl' | 'attributes'>>
  notes: string
  createdAt: string
  updatedAt: string
}

export interface SharedBoardPayload {
  schemaVersion: typeof SHARED_BOARD_SCHEMA_VERSION
  title: string
  description: string
  notes: string
  language: 'en' | 'ar'
  format: MatchFormatId
  createdAt: string
  workspace: SessionWorkspace
  squads: SharedBoardSquad[]
  /** Optional read-only Matchweek player brief shared through the same safe board snapshot route. */
  playerBrief?: SharedPlayerBrief
  /** Public document branding: Free = default + watermark, Pro = club identity. */
  branding?: SharedBoardBranding
}

export interface SharedPlayerBriefBranding {
  source: 'club' | 'default'
  teamName: string
  coachName: string | null
  primaryColor: string
  secondaryColor: string
  /** Export card template chosen in Club Identity. */
  cardTemplate?: 'classic' | 'dark-minimal' | 'matchday'
  /** Optional club contact footer fields. */
  contactInstagram?: string | null
  contactWhatsapp?: string | null
  logoDataUrl: string | null
}

export interface SharedBoardBranding extends SharedPlayerBriefBranding {
  /** Free exports keep the subtle "Powered by Tactical Genius" loop. */
  watermark: boolean
}

export interface SharedPlayerBrief extends MatchweekPlayerBrief {
  branding: SharedPlayerBriefBranding
}

export interface SharedBoardLinkInput {
  session: Pick<TacticalSession, 'name' | 'description'>
  workspace: SessionWorkspace
  squads: readonly Squad[]
  language: 'en' | 'ar'
  notes?: string
  playerBrief?: SharedPlayerBrief
  branding?: SharedBoardBranding
}

function sanitizeSquad(squad: Squad): SharedBoardSquad {
  return {
    id: squad.id,
    name: squad.name,
    shortName: squad.shortName,
    colors: structuredClone(squad.colors),
    formatScope: squad.formatScope,
    players: squad.players.map((player) => ({
      id: player.id,
      teamId: player.teamId,
      fullName: player.fullName,
      shirtNumber: player.shirtNumber,
      mainPosition: player.mainPosition,
      secondaryPosition: player.secondaryPosition,
      tacticalRole: player.tacticalRole,
      // Photos and coach-entered attributes are not necessary for a read-only
      // board link and are deliberately omitted.
      photoUrl: null,
      attributes: {},
    })),
    notes: '',
    createdAt: squad.createdAt,
    updatedAt: squad.updatedAt,
  }
}

/** Builds the exact JSON payload persisted for a share link. */
export function buildSharedBoardPayload(input: SharedBoardLinkInput): SharedBoardPayload {
  const linkedIds = new Set([input.workspace.home.squadId, input.workspace.away.squadId].filter((id): id is string => Boolean(id)))
  const squads = input.squads.filter((squad) => linkedIds.has(squad.id)).slice(0, 2).map(sanitizeSquad)
  const notes = (input.notes ?? '').trim().slice(0, MAX_SHARED_NOTES)
  return {
    schemaVersion: SHARED_BOARD_SCHEMA_VERSION,
    title: input.session.name.trim().slice(0, MAX_SHARED_TITLE) || 'Tactical Genius',
    description: input.session.description.slice(0, MAX_SHARED_NOTES),
    notes,
    language: input.language === 'ar' ? 'ar' : 'en',
    format: input.workspace.format,
    createdAt: new Date().toISOString(),
    workspace: structuredClone(input.workspace),
    squads,
    ...(input.playerBrief ? { playerBrief: structuredClone(input.playerBrief) } : {}),
    ...(input.branding ? { branding: structuredClone(input.branding) } : {}),
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)

function validSharedSquad(value: unknown): value is SharedBoardSquad {
  if (!isRecord(value) || typeof value.id !== 'string' || !value.id.trim()) return false
  if (typeof value.name !== 'string' || typeof value.shortName !== 'string') return false
  if (value.name.length > 200 || value.shortName.length > 40) return false
  const colors = value.colors
  if (!isRecord(colors) || typeof colors.primary !== 'string' || typeof colors.secondary !== 'string' || typeof colors.goalkeeper !== 'string') return false
  if (colors.pattern !== undefined && !isKitPatternId(colors.pattern)) return false
  if (!Array.isArray(value.players) || value.players.length > 99) return false
  for (const player of value.players) {
    if (!isRecord(player) || typeof player.id !== 'string' || typeof player.fullName !== 'string') return false
    if (typeof player.shirtNumber !== 'number' || !Number.isFinite(player.shirtNumber)) return false
    if (typeof player.mainPosition !== 'string') return false
    if (player.photoUrl !== null && player.photoUrl !== undefined) return false
  }
  if (typeof value.createdAt !== 'string' || typeof value.updatedAt !== 'string') return false
  return true
}

function sharedBriefText(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.length <= max
}

/** Optional bounded text field: absent/null is fine, a value must be a short string. */
function optionalBriefText(value: unknown, max: number): boolean {
  return value === undefined || value === null || sharedBriefText(value, max)
}

const CARD_TEMPLATES = ['classic', 'dark-minimal', 'matchday'] as const
function optionalCardTemplate(value: unknown): boolean {
  return value === undefined || (typeof value === 'string' && (CARD_TEMPLATES as readonly string[]).includes(value))
}

function validSharedPlayerBrief(value: unknown): value is SharedPlayerBrief {
  if (!isRecord(value)) return false
  if (!sharedBriefText(value.matchweekId, 200) || !value.matchweekId
    || !sharedBriefText(value.title, 200) || !sharedBriefText(value.opponent, 120) || !value.title
    || !sharedBriefText(value.matchDate, 10) || !MATCH_FORMAT_IDS.includes(value.format as MatchFormatId)) return false
  if (!Array.isArray(value.players) || value.players.length > 40) return false
  for (const player of value.players) {
    if (!isRecord(player) || !sharedBriefText(player.id, 200) || !player.id
      || !sharedBriefText(player.playerName, 120) || !sharedBriefText(player.position, 60)
      || !sharedBriefText(player.task, 500) || typeof player.starter !== 'boolean') return false
  }
  if (!isRecord(value.focus)) return false
  for (const key of ['attack', 'defense', 'setPieces'] as const) {
    const lines = value.focus[key]
    if (!Array.isArray(lines) || lines.length > 3 || lines.some((line) => !sharedBriefText(line, 500))) return false
  }
  if (!isRecord(value.branding)) return false
  const branding = value.branding
  if ((branding.source !== 'club' && branding.source !== 'default')
    || !sharedBriefText(branding.teamName, 120) || !sharedBriefText(branding.primaryColor, 7)
    || !/^#[0-9a-f]{6}$/i.test(branding.primaryColor) || !sharedBriefText(branding.secondaryColor, 7)
    || !/^#[0-9a-f]{6}$/i.test(branding.secondaryColor)
    || (branding.coachName !== null && !sharedBriefText(branding.coachName, 120))
    || !optionalCardTemplate(branding.cardTemplate)
    || !optionalBriefText(branding.contactInstagram, 100)
    || !optionalBriefText(branding.contactWhatsapp, 100)
    || (branding.logoDataUrl !== null && (typeof branding.logoDataUrl !== 'string'
      || (!isBrandLogoDataUrl(branding.logoDataUrl) && !isBrandLogoUrl(branding.logoDataUrl))))) return false
  return true
}

function validSharedBranding(value: unknown): value is SharedBoardBranding {
  if (!isRecord(value)) return false
  return (value.source === 'club' || value.source === 'default')
    && sharedBriefText(value.teamName, 120) && Boolean(value.teamName)
    && sharedBriefText(value.primaryColor, 7) && /^#[0-9a-f]{6}$/i.test(value.primaryColor)
    && sharedBriefText(value.secondaryColor, 7) && /^#[0-9a-f]{6}$/i.test(value.secondaryColor)
    && (value.coachName === null || sharedBriefText(value.coachName, 120))
    && optionalCardTemplate(value.cardTemplate)
    && optionalBriefText(value.contactInstagram, 100)
    && optionalBriefText(value.contactWhatsapp, 100)
    && (value.logoDataUrl === null || (typeof value.logoDataUrl === 'string'
      && (isBrandLogoDataUrl(value.logoDataUrl) || isBrandLogoUrl(value.logoDataUrl))))
    && typeof value.watermark === 'boolean'
}

/** Convenience predicate for the API and tests; never throws. */
export function isValidSharedBoardPayload(value: unknown): value is SharedBoardPayload {
  try {
    validateSharedBoardPayload(value)
    return true
  } catch {
    return false
  }
}

/**
 * Strict boundary for snapshots coming from the API. Rejects malformed
 * workspace/drawing/keyframe data, unsupported formats, oversized notes and
 * absolute image URLs instead of rendering untrusted content.
 */
  function normalizeOfficialWorkspacePitch(workspace: Record<string, unknown>): void {
    if (!MATCH_FORMAT_IDS.includes(workspace.format as MatchFormatId)) return
    const pitch = workspace.pitch
    if (!pitch || typeof pitch !== 'object' || Array.isArray(pitch)) return
    if ((pitch as { standard?: unknown }).standard !== 'official') return
    workspace.pitch = createPitchConfiguration(workspace.format as MatchFormatId, { standard: 'official' })
  }

export function validateSharedBoardPayload(value: unknown): SharedBoardPayload {
  if (!isRecord(value)) throw new Error('Share payload must be an object.')
  if (value.schemaVersion !== SHARED_BOARD_SCHEMA_VERSION) throw new Error('Unsupported share snapshot version.')
  if (typeof value.title !== 'string' || !value.title.trim() || value.title.length > MAX_SHARED_TITLE) throw new Error('Invalid share title.')
  if (typeof value.description !== 'string' || value.description.length > MAX_SHARED_NOTES) throw new Error('Invalid share description.')
  if (typeof value.notes !== 'string' || value.notes.length > MAX_SHARED_NOTES) throw new Error('Invalid share notes.')
  if (value.language !== 'en' && value.language !== 'ar') throw new Error('Invalid share language.')
  if (!MATCH_FORMAT_IDS.includes(value.format as MatchFormatId)) throw new Error('Invalid pitch format.')
  if (typeof value.createdAt !== 'string' || !Number.isFinite(Date.parse(value.createdAt))) throw new Error('Invalid share timestamp.')
  if (!isRecord(value.workspace)) throw new Error('Missing shared workspace.')
  if (value.workspace.format !== value.format) throw new Error('Workspace format does not match the snapshot.')
  if (!Array.isArray(value.squads) || value.squads.length > 2 || !value.squads.every(validSharedSquad)) {
    throw new Error('Invalid shared squads.')
  }
  if (value.playerBrief !== undefined && !validSharedPlayerBrief(value.playerBrief)) {
    throw new Error('Invalid shared player brief.')
  }
  if (value.branding !== undefined && !validSharedBranding(value.branding)) {
    throw new Error('Invalid shared board branding.')
  }
  const simulationValue = value.workspace.simulation
  if (isRecord(simulationValue) && Array.isArray(simulationValue.frames) && simulationValue.frames.length > 60) {
    throw new Error('Too many keyframes for a share link.')
  }
  try {
    const workspaceRecord = value.workspace as Record<string, unknown>
    normalizeOfficialWorkspacePitch(workspaceRecord)
    validateWorkspaceSnapshot(workspaceRecord)
  } catch {
    throw new Error('Invalid shared workspace snapshot.')
  }
  let size = 0
  try { size = JSON.stringify(value).length } catch { throw new Error('Share payload cannot be serialized.') }
  if (size > MAX_SHARED_PAYLOAD_CHARS) throw new Error('Share payload is too large.')
  return structuredClone(value as unknown as SharedBoardPayload)
}

/** Ensures a parsed payload's colors/pattern stay inside supported types. */
export function sharedSquadColor(value: unknown): { primary: string; secondary: string; goalkeeper: string; pattern?: KitPatternId } | null {
  if (!isRecord(value)) return null
  if (typeof value.primary !== 'string' || typeof value.secondary !== 'string' || typeof value.goalkeeper !== 'string') return null
  return {
    primary: value.primary,
    secondary: value.secondary,
    goalkeeper: value.goalkeeper,
    ...(isKitPatternId(value.pattern) ? { pattern: value.pattern } : {}),
  }
}
