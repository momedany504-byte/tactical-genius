import type { EntityId, ISODateString } from './common.js'
import type { MatchFormatId } from './format.types.js'

export const MATCHWEEK_SCHEMA_VERSION = 1 as const

export const MATCHWEEK_STATUSES = ['planning', 'in_progress', 'ready', 'completed'] as const
export type MatchweekStatus = (typeof MATCHWEEK_STATUSES)[number]

export const MATCHWEEK_SLOT_IDS = ['training-1', 'training-2', 'set-pieces', 'matchday'] as const
export type MatchweekSlotId = (typeof MATCHWEEK_SLOT_IDS)[number]

export const MATCHWEEK_LINK_KINDS = ['session', 'board', 'report', 'telestrator'] as const
export type MatchweekLinkKind = (typeof MATCHWEEK_LINK_KINDS)[number]

export const MATCHWEEK_BUILT_IN_CHECKS = [
  { id: 'starting-xi', label: 'Starting XI finalized' },
  { id: 'set-pieces', label: 'Set pieces assigned' },
  { id: 'substitutes', label: 'Substitutes & Plan B ready' },
  { id: 'equipment', label: 'Equipment/drills ready' },
] as const

/** A reference into an existing workspace item; Matchweeks never duplicate its data. */
export interface MatchweekLink {
  id: EntityId
  kind: MatchweekLinkKind
  /** Session id, `sessionId:format` board reference, analysis id, or clip id. */
  referenceId: string
  label: string
  sessionId?: EntityId
  format?: MatchFormatId
}

export interface MatchweekCheckItem {
  id: EntityId
  label: string
  checked: boolean
  builtIn?: boolean
}

/** Coach-authored role note shown on the read-only player brief. */
export interface MatchweekPlayerNote {
  id: EntityId
  playerName: string
  position: string
  task: string
  starter: boolean
}

/** One coach line per bullet, kept separate so focus points stay easy to edit. */
export interface MatchweekFocus {
  attack: string
  defense: string
  setPieces: string
}

export interface Matchweek {
  schemaVersion: typeof MATCHWEEK_SCHEMA_VERSION
  id: EntityId
  opponent: string
  /** Local calendar date in `YYYY-MM-DD`, or an empty string until scheduled. */
  matchDate: string
  format: MatchFormatId
  status: MatchweekStatus
  links: Record<MatchweekSlotId, MatchweekLink[]>
  checklist: MatchweekCheckItem[]
  focus: MatchweekFocus
  playerNotes: MatchweekPlayerNote[]
  createdAt: ISODateString
  updatedAt: ISODateString
}

export type MatchweekBriefFocus = Record<'attack' | 'defense' | 'setPieces', string[]>

/** The immutable, read-only content handed to a player brief preview/share link. */
export interface MatchweekPlayerBrief {
  matchweekId: EntityId
  title: string
  opponent: string
  matchDate: string
  format: MatchFormatId
  focus: MatchweekBriefFocus
  players: MatchweekPlayerNote[]
}

export function emptyMatchweekLinks(): Record<MatchweekSlotId, MatchweekLink[]> {
  return { 'training-1': [], 'training-2': [], 'set-pieces': [], matchday: [] }
}

export function defaultMatchweekChecklist(): MatchweekCheckItem[] {
  return MATCHWEEK_BUILT_IN_CHECKS.map((item) => ({ ...item, checked: false, builtIn: true }))
}

export function createMatchweek(
  input: {
    opponent: string
    matchDate?: string
    format: MatchFormatId
    status?: MatchweekStatus
  },
  options: { id: EntityId; now?: ISODateString },
): Matchweek {
  const now = options.now ?? new Date().toISOString()
  return {
    schemaVersion: MATCHWEEK_SCHEMA_VERSION,
    id: options.id,
    opponent: input.opponent.trim(),
    matchDate: input.matchDate?.trim() ?? '',
    format: input.format,
    status: input.status ?? 'planning',
    links: emptyMatchweekLinks(),
    checklist: defaultMatchweekChecklist(),
    focus: { attack: '', defense: '', setPieces: '' },
    playerNotes: [],
    createdAt: now,
    updatedAt: now,
  }
}

/** Splits coach-authored focus notes into clean, non-empty bullet lines. */
export function briefFocusLines(value: string): string[] {
  return value
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*[-•]\s*/, '').trim())
    .filter(Boolean)
    .slice(0, 3)
}

export function matchweekToPlayerBrief(matchweek: Matchweek): MatchweekPlayerBrief {
  return {
    matchweekId: matchweek.id,
    title: matchweek.opponent,
    opponent: matchweek.opponent,
    matchDate: matchweek.matchDate,
    format: matchweek.format,
    focus: {
      attack: briefFocusLines(matchweek.focus.attack),
      defense: briefFocusLines(matchweek.focus.defense),
      setPieces: briefFocusLines(matchweek.focus.setPieces),
    },
    players: matchweek.playerNotes
      .filter((player) => player.playerName.trim() || player.position.trim() || player.task.trim())
      .map((player) => ({ ...player })),
  }
}

/** Adds a link unless the exact source item is already present in that slot. */
export function withMatchweekLink(matchweek: Matchweek, slotId: MatchweekSlotId, link: MatchweekLink): Matchweek {
  if (matchweek.links[slotId].some((item) => item.kind === link.kind && item.referenceId === link.referenceId)) {
    return matchweek
  }
  return { ...matchweek, links: { ...matchweek.links, [slotId]: [...matchweek.links[slotId], link] } }
}

/** True when any timeline reference points at the given saved session/board. */
export function matchweekReferencesSession(matchweek: Matchweek, sessionId: EntityId): boolean {
  return Object.values(matchweek.links).some((links) => links.some((link) =>
    link.sessionId === sessionId
    || link.referenceId === sessionId
    || link.referenceId.startsWith(`${sessionId}:`),
  ))
}
