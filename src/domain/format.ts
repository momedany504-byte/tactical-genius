import type { MatchFormatId } from './format.types.js'

export const MATCH_FORMAT_IDS = ['11-a-side', '7-a-side', '5-a-side'] as const

export type { MatchFormatId }

export interface MatchFormatInfo {
  id: MatchFormatId
  /** Full product label, e.g. "11-a-side". */
  name: string
  /** Compact label used in dense UI, e.g. "11v11". */
  shortName: string
  playersPerTeam: number
  venue: 'outdoor' | 'indoor'
  surface: string
  /** Governing-body reference used for the official dimensions. */
  officialReference: string
}

export const MATCH_FORMATS: Record<MatchFormatId, MatchFormatInfo> = {
  '11-a-side': {
    id: '11-a-side',
    name: '11-a-side',
    shortName: '11v11',
    playersPerTeam: 11,
    venue: 'outdoor',
    surface: 'Natural or artificial grass',
    officialReference: 'IFAB Laws of the Game, Law 1',
  },
  '7-a-side': {
    id: '7-a-side',
    name: '7-a-side',
    shortName: '7v7',
    playersPerTeam: 7,
    venue: 'outdoor',
    surface: 'Natural or artificial grass',
    officialReference: 'FA Mini Soccer (7v7) recommended layout',
  },
  '5-a-side': {
    id: '5-a-side',
    name: 'Futsal (5-a-side)',
    shortName: '5v5',
    playersPerTeam: 5,
    venue: 'indoor',
    surface: 'Futsal court',
    officialReference: 'FIFA Futsal Laws of the Game, Law 1',
  },
}

export const MATCH_FORMAT_LIST: readonly MatchFormatInfo[] = MATCH_FORMAT_IDS.map(
  (id) => MATCH_FORMATS[id],
)

export function isMatchFormatId(value: unknown): value is MatchFormatId {
  return typeof value === 'string' && (MATCH_FORMAT_IDS as readonly string[]).includes(value)
}

export function getPlayersPerTeam(format: MatchFormatId): number {
  return MATCH_FORMATS[format].playersPerTeam
}
