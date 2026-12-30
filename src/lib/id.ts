import type { EntityId, ISODateString } from '@/domain'

const ID_PREFIXES = {
  session: 'ses',
  workspace: 'wrk',
  squad: 'sqd',
  player: 'ply',
  formation: 'frm',
  slot: 'slt',
  lineupSlot: 'lnp',
  drawing: 'drw',
  layer: 'lyr',
  equipment: 'eqp',
  scenario: 'scn',
  frame: 'kf',
  matchweek: 'mwk',
  check: 'chk',
  note: 'nte',
  link: 'lnk',
  clip: 'clp',
  device: 'dev',
} as const

export type IdKind = keyof typeof ID_PREFIXES

/** Generates a collision-resistant, prefixed entity ID such as `ply_3f2c...`. */
export function createId(kind: IdKind): EntityId {
  const random = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`
  return `${ID_PREFIXES[kind]}_${random}`
}

/** Current time as an ISO-8601 string, centralised for easier testing later. */
export function nowIso(): ISODateString {
  return new Date().toISOString()
}
