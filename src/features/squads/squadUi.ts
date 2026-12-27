import {
  DEFAULT_HOME_COLORS,
  MATCH_FORMAT_IDS,
  PLAYER_ATTRIBUTE_KEYS,
  PLAYER_POSITIONS,
  PLAYER_POSITION_LABELS,
  teamUsesPlayer,
} from '@/domain'
import type {
  EntityId,
  MatchFormatId,
  PlayerAttributeKey,
  PlayerAttributes,
  PlayerPosition,
  SessionWorkspace,
  Squad,
  SquadFormatScope,
  TeamColors,
  TeamSide,
} from '@/domain'

/**
 * Pure helpers and option lists for the squads & players interface. No store
 * or React dependencies so the rules stay deterministic and easy to test.
 */

export type SquadDraft = {
  name: string
  shortName: string
  colors: TeamColors
  formatScope: SquadFormatScope
  notes: string
  teamPrinciples: string
  photoUrl: string | null
}

export type PlayerDraft = {
  fullName: string
  shirtNumber: number
  mainPosition: PlayerPosition
  secondaryPosition: PlayerPosition | null
  tacticalRole: string
  photoUrl: string | null
  attributes: PlayerAttributes
}

export const ATTRIBUTE_LABELS: Record<PlayerAttributeKey, string> = {
  pace: 'Pace',
  passing: 'Passing',
  shooting: 'Shooting',
  dribbling: 'Dribbling',
  defending: 'Defending',
  physical: 'Physical',
  goalkeeping: 'Goalkeeping',
}

export const ATTRIBUTE_SHORT: Record<PlayerAttributeKey, string> = {
  pace: 'PAC',
  passing: 'PAS',
  shooting: 'SHO',
  dribbling: 'DRI',
  defending: 'DEF',
  physical: 'PHY',
  goalkeeping: 'GK',
}

export const FORMAT_SCOPE_LABELS: Record<SquadFormatScope, string> = {
  all: 'All formats',
  '11-a-side': '11-a-side only',
  '7-a-side': '7-a-side only',
  '5-a-side': 'Futsal only',
}

export const FORMAT_SCOPE_OPTIONS: readonly { value: SquadFormatScope; label: string }[] = [
  { value: 'all', label: 'All formats' },
  ...MATCH_FORMAT_IDS.map((format) => ({
    value: format,
    label: FORMAT_SCOPE_LABELS[format],
  })),
]

export const POSITION_OPTIONS: readonly { value: PlayerPosition; label: string }[] =
  PLAYER_POSITIONS.map((code) => ({
    value: code,
    label: `${code} · ${PLAYER_POSITION_LABELS[code]}`,
  }))

export const KIT_COLOR_FIELDS = [
  { key: 'primary', label: 'Outfield shirt' },
  { key: 'secondary', label: 'Shorts / trim' },
  { key: 'goalkeeper', label: 'Goalkeeper shirt' },
  { key: 'accent', label: 'Pattern accent' },
] as const

export type KitColorKey = (typeof KIT_COLOR_FIELDS)[number]['key']

export const MAX_PHOTO_FILE_BYTES = 2 * 1024 * 1024
export const MAX_PHOTO_DATA_LENGTH = 2_800_000
const ALLOWED_PHOTO_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/
const FALLBACK_SWATCH = '#1b2823'

export function emptySquadDraft(): SquadDraft {
  return {
    name: '',
    shortName: '',
    colors: { ...DEFAULT_HOME_COLORS },
    formatScope: 'all',
    notes: '',
    teamPrinciples: '',
    photoUrl: null,
  }
}

export function emptyPlayerDraft(): PlayerDraft {
  return {
    fullName: '',
    shirtNumber: Number.NaN,
    mainPosition: 'CM',
    secondaryPosition: null,
    tacticalRole: '',
    photoUrl: null,
    attributes: {},
  }
}

export function buildSquadDraft(
  mode: 'create' | 'edit' | 'duplicate',
  squad: Squad | null,
  squads: readonly Squad[],
): SquadDraft {
  if (!squad || mode === 'create') return emptySquadDraft()
  return {
    name: mode === 'duplicate' ? suggestSquadCopyName(squad.name, squads) : squad.name,
    shortName: squad.shortName,
    colors: { ...squad.colors },
    formatScope: squad.formatScope,
    notes: squad.notes,
    teamPrinciples: squad.teamPrinciples ?? '',
    photoUrl: squad.photoUrl ?? null,
  }
}

/** Suggests a free, human-readable copy name within the 60-character squad limit. */
export function suggestSquadCopyName(sourceName: string, squads: readonly Squad[]): string {
  const taken = new Set(squads.map((squad) => squad.name.trim().toLowerCase()))
  const base = sourceName.trim()
  for (let copy = 1; copy < 100; copy += 1) {
    const suffix = copy === 1 ? ' copy' : ` copy ${copy}`
    const candidate = `${base.slice(0, 60 - suffix.length).trim()}${suffix}`
    if (!taken.has(candidate.toLowerCase())) return candidate
  }
  return `${base.slice(0, 54)} copy`
}

export function parseShirtNumber(value: string): number {
  const trimmed = value.trim()
  if (trimmed === '') return Number.NaN
  if (!/^\d+$/.test(trimmed)) return Number.NaN
  return Number(trimmed)
}

export function parseAttributeValue(value: string): number | undefined {
  const trimmed = value.trim()
  if (trimmed === '') return undefined
  if (!/^-?\d+$/.test(trimmed)) return Number.NaN
  return Number(trimmed)
}

export function attributesToInputs(
  attributes: PlayerAttributes,
): Record<PlayerAttributeKey, string> {
  const inputs = {} as Record<PlayerAttributeKey, string>
  for (const key of PLAYER_ATTRIBUTE_KEYS) {
    const value = attributes[key]
    inputs[key] = typeof value === 'number' ? String(value) : ''
  }
  return inputs
}

export function inputsToAttributes(
  inputs: Record<PlayerAttributeKey, string>,
): PlayerAttributes {
  const attributes: PlayerAttributes = {}
  for (const key of PLAYER_ATTRIBUTE_KEYS) {
    const value = parseAttributeValue(inputs[key])
    if (value !== undefined) attributes[key] = value
  }
  return attributes
}

export type PhotoReadResult = { ok: true; dataUrl: string } | { ok: false; error: string }

/** Resize and encode a selected squad image before storing it with the workspace. */
export async function readSquadPhotoFile(file: File): Promise<PhotoReadResult> {
  const extension = file.name.split('.').at(-1)?.toLowerCase()
  if (!(ALLOWED_PHOTO_TYPES as readonly string[]).includes(file.type) || extension === 'heic' || extension === 'heif') {
    return { ok: false, error: 'This image format is not supported. Choose a JPEG, PNG or WebP image.' }
  }
  try {
    const bitmap = await createImageBitmap(file)
    const scale = Math.min(1, 1440 / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const context = canvas.getContext('2d')
    if (!context) { bitmap.close(); return { ok: false, error: 'This image could not be prepared. Try another image.' } }
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    bitmap.close()
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.78))
    if (!blob) return { ok: false, error: 'This image could not be prepared. Try another image.' }
    if (blob.size > MAX_PHOTO_FILE_BYTES) return { ok: false, error: 'The compressed image is over 2 MB. Choose a smaller image.' }
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onerror = () => reject(new Error('read failed'))
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '')
      reader.readAsDataURL(blob)
    })
    return dataUrl.length <= MAX_PHOTO_DATA_LENGTH
      ? { ok: true, dataUrl }
      : { ok: false, error: 'The compressed image is over 2 MB. Choose a smaller image.' }
  } catch {
    return { ok: false, error: 'This image could not be opened. Choose a JPEG, PNG or WebP image.' }
  }
}

/** Existing player portrait flow; keep its established 400 KB persisted-data limit. */
export function readPhotoFile(file: File): Promise<PhotoReadResult> {
  const maxDataLength = 600_000
  if (!(ALLOWED_PHOTO_TYPES as readonly string[]).includes(file.type)) {
    return Promise.resolve({ ok: false, error: 'Choose a PNG, JPEG or WebP image.' })
  }
  if (file.size > 400 * 1024) return Promise.resolve({ ok: false, error: 'Image is too large — maximum size is 400 KB.' })
  return new Promise((resolve) => {
    const reader = new FileReader()
    reader.onerror = () => resolve({ ok: false, error: 'Could not read that image file.' })
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : ''
      resolve(dataUrl.startsWith('data:image/') && dataUrl.length <= maxDataLength
        ? { ok: true, dataUrl }
        : { ok: false, error: 'Image is too large or is not a supported image.' })
    }
    reader.readAsDataURL(file)
  })
}

export function swatchColor(value: string): string {
  const candidate = value?.trim() ?? ''
  return HEX_COLOR.test(candidate) ? candidate : FALLBACK_SWATCH
}

function channelLuminance(hex: string): number {
  const normalized = swatchColor(hex).slice(1)
  const channels = [0, 2, 4].map((offset) => parseInt(normalized.slice(offset, offset + 2), 16) / 255)
  const linear = channels.map((channel) =>
    channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
  )
  return 0.2126 * (linear[0] ?? 0) + 0.7152 * (linear[1] ?? 0) + 0.0722 * (linear[2] ?? 0)
}

/** Readable badge text for an arbitrary kit colour swatch. */
export function readableTextOn(hex: string): string {
  return channelLuminance(hex) > 0.36 ? '#08130f' : '#f7fbf8'
}

export interface LinkedTeam {
  format: MatchFormatId
  side: TeamSide
}

/** Workspaces whose home or away side currently links to the given squad. */
export function findLinkedTeams(
  workspaces: Partial<Record<MatchFormatId, SessionWorkspace>>,
  squadId: EntityId,
): LinkedTeam[] {
  const links: LinkedTeam[] = []
  for (const format of MATCH_FORMAT_IDS) {
    const workspace = workspaces[format]
    if (!workspace) continue
    if (workspace.home.squadId === squadId) links.push({ format, side: 'home' })
    if (workspace.away.squadId === squadId) links.push({ format, side: 'away' })
  }
  return links
}

export interface PlayerTeamUse {
  format: MatchFormatId
  side: TeamSide
}

/** Workspaces where a team currently lists the player in its lineup or on its bench. */
export function findPlayerTeamUses(
  workspaces: Partial<Record<MatchFormatId, SessionWorkspace>>,
  playerId: EntityId,
): PlayerTeamUse[] {
  const uses: PlayerTeamUse[] = []
  for (const format of MATCH_FORMAT_IDS) {
    const workspace = workspaces[format]
    if (!workspace) continue
    for (const side of ['home', 'away'] as const) {
      const team = side === 'home' ? workspace.home : workspace.away
      if (team.squadId !== null && teamUsesPlayer(team, playerId)) {
        uses.push({ format, side })
      }
    }
  }
  return uses
}

export function describeLinkedTeam(link: LinkedTeam): string {
  const formatLabel = link.format === '5-a-side' ? 'Futsal' : link.format
  return `${link.side === 'home' ? 'Home' : 'Away'} · ${formatLabel}`
}

export function playerInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean)
  const first = parts[0]?.[0] ?? '?'
  const last = parts.length > 1 ? (parts.at(-1)?.[0] ?? '') : ''
  return `${first}${last}`.toUpperCase()
}
