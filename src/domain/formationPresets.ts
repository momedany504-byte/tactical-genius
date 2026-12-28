import type { MatchFormatId } from './format.types.js'
import type { Formation, FormationSlot } from './formation.js'
import type { PlayerPosition } from './player.js'

/**
 * Built-in formation presets for every match format.
 *
 * Coordinates use the team-relative attacking space from `formation.ts`:
 *   x: 0 = own goal line → 1 = opponent goal line
 *   y: 0 = left touchline → 1 = right touchline (facing the opponent goal)
 *
 * Every preset has the exact number of slots for its format, a goalkeeper in
 * the GK slot, unique keys, and coordinates inside [0, 1]. Presets are plain
 * data: custom formations use the same `Formation` shape after creation.
 */

interface SlotSeed {
  key: string
  label: string
  position: PlayerPosition
  x: number
  y: number
}

interface FormationSeed {
  id: string
  name: string
  format: MatchFormatId
  description: string
  slots: readonly SlotSeed[]
}

const BUILT_IN_TIMESTAMP = '2026-12-17T00:00:00.000Z'

function s(
  key: string,
  label: string,
  position: PlayerPosition,
  x: number,
  y: number,
): SlotSeed {
  return { key, label, position, x, y }
}

/** Shared back four used by the 11-a-side four-defender shapes. */
const BACK_FOUR: readonly SlotSeed[] = [
  s('lb', 'LB', 'LB', 0.22, 0.14),
  s('lcb', 'LCB', 'LCB', 0.2, 0.37),
  s('rcb', 'RCB', 'RCB', 0.2, 0.63),
  s('rb', 'RB', 'RB', 0.22, 0.86),
]

/** Shared back three used by the 11-a-side three-defender shapes. */
const BACK_THREE: readonly SlotSeed[] = [
  s('lcb', 'LCB', 'LCB', 0.2, 0.26),
  s('cb', 'CB', 'CB', 0.18, 0.5),
  s('rcb', 'RCB', 'RCB', 0.2, 0.74),
]

/** Shared back five (wing-backs + three centre-backs) for 11-a-side. */
const BACK_FIVE: readonly SlotSeed[] = [
  s('lwb', 'LWB', 'LWB', 0.26, 0.1),
  s('lcb', 'LCB', 'LCB', 0.18, 0.3),
  s('cb', 'CB', 'CB', 0.16, 0.5),
  s('rcb', 'RCB', 'RCB', 0.18, 0.7),
  s('rwb', 'RWB', 'RWB', 0.26, 0.9),
]

const GK: SlotSeed = s('gk', 'GK', 'GK', 0.05, 0.5)

const ELEVEN_ASIDE_SEEDS: readonly FormationSeed[] = [
  {
    id: 'builtin-11-4-3-3',
    name: '4-3-3',
    format: '11-a-side',
    description: 'Balanced three-man midfield with wide wingers and a lone striker.',
    slots: [
      GK,
      ...BACK_FOUR,
      s('cdm', 'CDM', 'CDM', 0.42, 0.5),
      s('lcm', 'LCM', 'CM', 0.5, 0.3),
      s('rcm', 'RCM', 'CM', 0.5, 0.7),
      s('lw', 'LW', 'LW', 0.72, 0.14),
      s('st', 'ST', 'ST', 0.8, 0.5),
      s('rw', 'RW', 'RW', 0.72, 0.86),
    ],
  },
  {
    id: 'builtin-11-4-2-3-1',
    name: '4-2-3-1',
    format: '11-a-side',
    description: 'Double pivot shielding the back four with a three-man attacking line.',
    slots: [
      GK,
      ...BACK_FOUR,
      s('ldm', 'LDM', 'CDM', 0.37, 0.36),
      s('rdm', 'RDM', 'CDM', 0.37, 0.64),
      s('lam', 'LAM', 'LW', 0.6, 0.2),
      s('cam', 'CAM', 'CAM', 0.6, 0.5),
      s('ram', 'RAM', 'RW', 0.6, 0.8),
      s('st', 'ST', 'ST', 0.82, 0.5),
    ],
  },
  {
    id: 'builtin-11-4-4-2',
    name: '4-4-2',
    format: '11-a-side',
    description: 'Classic two banks of four with a strike partnership up front.',
    slots: [
      GK,
      ...BACK_FOUR,
      s('lm', 'LM', 'LM', 0.47, 0.14),
      s('lcm', 'LCM', 'CM', 0.45, 0.37),
      s('rcm', 'RCM', 'CM', 0.45, 0.63),
      s('rm', 'RM', 'RM', 0.47, 0.86),
      s('lst', 'LST', 'ST', 0.78, 0.4),
      s('rst', 'RST', 'ST', 0.78, 0.6),
    ],
  },
  {
    id: 'builtin-11-4-4-1-1',
    name: '4-4-1-1',
    format: '11-a-side',
    description: 'Two compact lines of four with a support striker between midfield and attack.',
    slots: [
      GK,
      ...BACK_FOUR,
      s('lm', 'LM', 'LM', 0.44, 0.14),
      s('lcm', 'LCM', 'CM', 0.42, 0.37),
      s('rcm', 'RCM', 'CM', 0.42, 0.63),
      s('rm', 'RM', 'RM', 0.44, 0.86),
      s('ss', 'SS', 'CF', 0.63, 0.5),
      s('st', 'ST', 'ST', 0.82, 0.5),
    ],
  },
  {
    id: 'builtin-11-4-1-4-1',
    name: '4-1-4-1',
    format: '11-a-side',
    description: 'Single holding midfielder behind a flat four, with a lone centre forward.',
    slots: [
      GK,
      ...BACK_FOUR,
      s('cdm', 'CDM', 'CDM', 0.36, 0.5),
      s('lm', 'LM', 'LM', 0.52, 0.14),
      s('lcm', 'LCM', 'CM', 0.5, 0.37),
      s('rcm', 'RCM', 'CM', 0.5, 0.63),
      s('rm', 'RM', 'RM', 0.52, 0.86),
      s('st', 'ST', 'ST', 0.8, 0.5),
    ],
  },
  {
    id: 'builtin-11-4-3-1-2',
    name: '4-3-1-2',
    format: '11-a-side',
    description: 'Narrow midfield diamond behind two centre forwards.',
    slots: [
      GK,
      ...BACK_FOUR,
      s('lcm', 'LCM', 'CM', 0.44, 0.3),
      s('cdm', 'CDM', 'CDM', 0.37, 0.5),
      s('rcm', 'RCM', 'CM', 0.44, 0.7),
      s('cam', 'CAM', 'CAM', 0.6, 0.5),
      s('lst', 'LST', 'ST', 0.8, 0.4),
      s('rst', 'RST', 'ST', 0.8, 0.6),
    ],
  },
  {
    id: 'builtin-11-4-3-2-1',
    name: '4-3-2-1',
    format: '11-a-side',
    description: 'Christmas-tree shape with three central midfielders, two tens and a striker.',
    slots: [
      GK,
      ...BACK_FOUR,
      s('lcm', 'LCM', 'CM', 0.4, 0.3),
      s('cdm', 'CDM', 'CDM', 0.36, 0.5),
      s('rcm', 'RCM', 'CM', 0.4, 0.7),
      s('lam', 'LAM', 'CAM', 0.58, 0.36),
      s('ram', 'RAM', 'CAM', 0.58, 0.64),
      s('st', 'ST', 'ST', 0.82, 0.5),
    ],
  },
  {
    id: 'builtin-11-3-5-2',
    name: '3-5-2',
    format: '11-a-side',
    description: 'Three centre-backs, wing-backs providing width and two forwards.',
    slots: [
      GK,
      ...BACK_THREE,
      s('lwb', 'LWB', 'LWB', 0.46, 0.1),
      s('lcm', 'LCM', 'CM', 0.44, 0.32),
      s('cdm', 'CDM', 'CDM', 0.38, 0.5),
      s('rcm', 'RCM', 'CM', 0.44, 0.68),
      s('rwb', 'RWB', 'RWB', 0.46, 0.9),
      s('lst', 'LST', 'ST', 0.78, 0.4),
      s('rst', 'RST', 'ST', 0.78, 0.6),
    ],
  },
  {
    id: 'builtin-11-3-4-3',
    name: '3-4-3',
    format: '11-a-side',
    description: 'Aggressive front three supported by a four-man midfield and back three.',
    slots: [
      GK,
      ...BACK_THREE,
      s('lm', 'LM', 'LM', 0.48, 0.12),
      s('lcm', 'LCM', 'CM', 0.44, 0.38),
      s('rcm', 'RCM', 'CM', 0.44, 0.62),
      s('rm', 'RM', 'RM', 0.48, 0.88),
      s('lw', 'LW', 'LW', 0.72, 0.18),
      s('st', 'ST', 'ST', 0.8, 0.5),
      s('rw', 'RW', 'RW', 0.72, 0.82),
    ],
  },
  {
    id: 'builtin-11-3-4-2-1',
    name: '3-4-2-1',
    format: '11-a-side',
    description: 'Back three and two tens supporting a lone striker with wing-back width.',
    slots: [
      GK,
      ...BACK_THREE,
      s('lm', 'LM', 'LM', 0.46, 0.12),
      s('lcm', 'LCM', 'CM', 0.43, 0.38),
      s('rcm', 'RCM', 'CM', 0.43, 0.62),
      s('rm', 'RM', 'RM', 0.46, 0.88),
      s('lam', 'LAM', 'CAM', 0.62, 0.34),
      s('ram', 'RAM', 'CAM', 0.62, 0.66),
      s('st', 'ST', 'ST', 0.82, 0.5),
    ],
  },
  {
    id: 'builtin-11-3-4-1-2',
    name: '3-4-1-2',
    format: '11-a-side',
    description: 'Midfield four behind a central playmaker and two centre forwards.',
    slots: [
      GK,
      ...BACK_THREE,
      s('lm', 'LM', 'LM', 0.45, 0.12),
      s('lcm', 'LCM', 'CM', 0.42, 0.38),
      s('rcm', 'RCM', 'CM', 0.42, 0.62),
      s('rm', 'RM', 'RM', 0.45, 0.88),
      s('cam', 'CAM', 'CAM', 0.62, 0.5),
      s('lst', 'LST', 'ST', 0.8, 0.4),
      s('rst', 'RST', 'ST', 0.8, 0.6),
    ],
  },
  {
    id: 'builtin-11-5-3-2',
    name: '5-3-2',
    format: '11-a-side',
    description: 'Deep back five with a compact midfield three and two strikers.',
    slots: [
      GK,
      ...BACK_FIVE,
      s('lcm', 'LCM', 'CM', 0.44, 0.32),
      s('cm', 'CM', 'CM', 0.42, 0.5),
      s('rcm', 'RCM', 'CM', 0.44, 0.68),
      s('lst', 'LST', 'ST', 0.78, 0.4),
      s('rst', 'RST', 'ST', 0.78, 0.6),
    ],
  },
  {
    id: 'builtin-11-5-4-1',
    name: '5-4-1',
    format: '11-a-side',
    description: 'Low-block shape with five defenders, four midfielders and a lone outlet.',
    slots: [
      GK,
      ...BACK_FIVE,
      s('lm', 'LM', 'LM', 0.48, 0.15),
      s('lcm', 'LCM', 'CM', 0.45, 0.38),
      s('rcm', 'RCM', 'CM', 0.45, 0.62),
      s('rm', 'RM', 'RM', 0.48, 0.85),
      s('st', 'ST', 'ST', 0.8, 0.5),
    ],
  },
  {
    id: 'builtin-11-5-2-3',
    name: '5-2-3',
    format: '11-a-side',
    description: 'Back five protected by a midfield pair with a front three.',
    slots: [
      GK,
      ...BACK_FIVE,
      s('lcm', 'LCM', 'CM', 0.43, 0.36),
      s('rcm', 'RCM', 'CM', 0.43, 0.64),
      s('lw', 'LW', 'LW', 0.7, 0.18),
      s('st', 'ST', 'ST', 0.8, 0.5),
      s('rw', 'RW', 'RW', 0.7, 0.82),
    ],
  },
  {
    id: 'builtin-11-4-2-2-2',
    name: '4-2-2-2',
    format: '11-a-side',
    description: 'Magic-square midfield with two holding players, two tens and two strikers.',
    slots: [
      GK,
      ...BACK_FOUR,
      s('ldm', 'LDM', 'CDM', 0.38, 0.36),
      s('rdm', 'RDM', 'CDM', 0.38, 0.64),
      s('lam', 'LAM', 'CAM', 0.6, 0.28),
      s('ram', 'RAM', 'CAM', 0.6, 0.72),
      s('lst', 'LST', 'ST', 0.8, 0.4),
      s('rst', 'RST', 'ST', 0.8, 0.6),
    ],
  },
  {
    id: 'builtin-11-4-1-2-1-2',
    name: '4-1-2-1-2',
    format: '11-a-side',
    description: 'Midfield diamond: a holding player, two box-to-box mids, a ten and two strikers.',
    slots: [
      GK,
      ...BACK_FOUR,
      s('cdm', 'CDM', 'CDM', 0.34, 0.5),
      s('lcm', 'LCM', 'CM', 0.47, 0.28),
      s('rcm', 'RCM', 'CM', 0.47, 0.72),
      s('cam', 'CAM', 'CAM', 0.63, 0.5),
      s('lst', 'LST', 'ST', 0.8, 0.4),
      s('rst', 'RST', 'ST', 0.8, 0.6),
    ],
  },
]

const SEVEN_ASIDE_SEEDS: readonly FormationSeed[] = [
  {
    id: 'builtin-7-2-3-1',
    name: '2-3-1',
    format: '7-a-side',
    description: 'Three balanced lines: two defenders, a midfield three and a lone forward.',
    slots: [
      s('gk', 'GK', 'GK', 0.06, 0.5),
      s('lb', 'LB', 'LB', 0.24, 0.28),
      s('rb', 'RB', 'RB', 0.24, 0.72),
      s('lm', 'LM', 'LM', 0.46, 0.2),
      s('cm', 'CM', 'CM', 0.45, 0.5),
      s('rm', 'RM', 'RM', 0.46, 0.8),
      s('st', 'ST', 'ST', 0.76, 0.5),
    ],
  },
  {
    id: 'builtin-7-3-2-1',
    name: '3-2-1',
    format: '7-a-side',
    description: 'Solid back three with a midfield pair and one centre forward.',
    slots: [
      s('gk', 'GK', 'GK', 0.06, 0.5),
      s('lcb', 'LCB', 'LCB', 0.22, 0.25),
      s('cb', 'CB', 'CB', 0.2, 0.5),
      s('rcb', 'RCB', 'RCB', 0.22, 0.75),
      s('lcm', 'LCM', 'CM', 0.46, 0.36),
      s('rcm', 'RCM', 'CM', 0.46, 0.64),
      s('st', 'ST', 'ST', 0.76, 0.5),
    ],
  },
  {
    id: 'builtin-7-2-2-2',
    name: '2-2-2',
    format: '7-a-side',
    description: 'Paired defence, midfield and attack for end-to-end mini-soccer.',
    slots: [
      s('gk', 'GK', 'GK', 0.06, 0.5),
      s('lb', 'LB', 'LB', 0.23, 0.28),
      s('rb', 'RB', 'RB', 0.23, 0.72),
      s('lm', 'LM', 'LM', 0.45, 0.28),
      s('rm', 'RM', 'RM', 0.45, 0.72),
      s('lst', 'LST', 'ST', 0.74, 0.36),
      s('rst', 'RST', 'ST', 0.74, 0.64),
    ],
  },
  {
    id: 'builtin-7-3-1-2',
    name: '3-1-2',
    format: '7-a-side',
    description: 'Back three anchored by one midfielder and two forwards.',
    slots: [
      s('gk', 'GK', 'GK', 0.06, 0.5),
      s('lcb', 'LCB', 'LCB', 0.22, 0.25),
      s('cb', 'CB', 'CB', 0.2, 0.5),
      s('rcb', 'RCB', 'RCB', 0.22, 0.75),
      s('cm', 'CM', 'CM', 0.44, 0.5),
      s('lst', 'LST', 'ST', 0.74, 0.36),
      s('rst', 'RST', 'ST', 0.74, 0.64),
    ],
  },
  {
    id: 'builtin-7-2-1-2-1',
    name: '2-1-2-1',
    format: '7-a-side',
    description: 'Diamond-inspired structure with a holding midfielder and two advanced tens.',
    slots: [
      s('gk', 'GK', 'GK', 0.06, 0.5),
      s('lb', 'LB', 'LB', 0.23, 0.28),
      s('rb', 'RB', 'RB', 0.23, 0.72),
      s('cdm', 'CDM', 'CDM', 0.4, 0.5),
      s('lam', 'LAM', 'CAM', 0.58, 0.32),
      s('ram', 'RAM', 'CAM', 0.58, 0.68),
      s('st', 'ST', 'ST', 0.78, 0.5),
    ],
  },
]

const FUTSAL_SEEDS: readonly FormationSeed[] = [
  {
    id: 'builtin-5-2-2',
    name: '2-2',
    format: '5-a-side',
    description: 'Two fixos behind two forwards — the classic balanced futsal shape.',
    slots: [
      s('gk', 'GK', 'GK', 0.07, 0.5),
      s('lb', 'LB', 'LB', 0.3, 0.3),
      s('rb', 'RB', 'RB', 0.3, 0.7),
      s('lfw', 'LFW', 'CF', 0.68, 0.3),
      s('rfw', 'RFW', 'CF', 0.68, 0.7),
    ],
  },
  {
    id: 'builtin-5-1-2-1',
    name: '1-2-1',
    format: '5-a-side',
    description: 'Diamond with one fixed pivot, two ala and a target pivot.',
    slots: [
      s('gk', 'GK', 'GK', 0.07, 0.5),
      s('fixo', 'FIX', 'CDM', 0.27, 0.5),
      s('lm', 'LM', 'LM', 0.48, 0.24),
      s('rm', 'RM', 'RM', 0.48, 0.76),
      s('pivo', 'PIV', 'ST', 0.78, 0.5),
    ],
  },
  {
    id: 'builtin-5-3-1',
    name: '3-1',
    format: '5-a-side',
    description: 'Three defenders behind a single pivot to protect leads.',
    slots: [
      s('gk', 'GK', 'GK', 0.07, 0.5),
      s('lb', 'LB', 'LB', 0.3, 0.25),
      s('cb', 'CB', 'CB', 0.24, 0.5),
      s('rb', 'RB', 'RB', 0.3, 0.75),
      s('pivo', 'PIV', 'ST', 0.74, 0.5),
    ],
  },
  {
    id: 'builtin-5-1-3',
    name: '1-3',
    format: '5-a-side',
    description: 'One fixo and three attackers for aggressive finishing phases.',
    slots: [
      s('gk', 'GK', 'GK', 0.07, 0.5),
      s('fixo', 'FIX', 'CB', 0.25, 0.5),
      s('lw', 'LW', 'LW', 0.62, 0.22),
      s('pivo', 'PIV', 'ST', 0.74, 0.5),
      s('rw', 'RW', 'RW', 0.62, 0.78),
    ],
  },
  {
    id: 'builtin-5-4-0',
    name: '4-0',
    format: '5-a-side',
    description: 'Four outfield players in a line, often used for power-play possession.',
    slots: [
      s('gk', 'GK', 'GK', 0.07, 0.5),
      s('lb', 'LB', 'LB', 0.34, 0.2),
      s('lcb', 'LCB', 'CB', 0.3, 0.4),
      s('rcb', 'RCB', 'CB', 0.3, 0.6),
      s('rb', 'RB', 'RB', 0.34, 0.8),
    ],
  },
]

const SEEDS: readonly FormationSeed[] = [
  ...ELEVEN_ASIDE_SEEDS,
  ...SEVEN_ASIDE_SEEDS,
  ...FUTSAL_SEEDS,
]

function toBuiltInFormation(seed: FormationSeed): Formation {
  return {
    id: seed.id,
    name: seed.name,
    format: seed.format,
    description: seed.description,
    slots: seed.slots.map((slot) => ({ ...slot })),
    isBuiltIn: true,
    createdAt: BUILT_IN_TIMESTAMP,
    updatedAt: BUILT_IN_TIMESTAMP,
  }
}

/** 16 eleven-a-side, 5 seven-a-side and 5 futsal presets (26 built-ins in total). */
export const BUILT_IN_FORMATIONS: readonly Formation[] = SEEDS.map(toBuiltInFormation)

const BUILT_IN_BY_ID = new Map(BUILT_IN_FORMATIONS.map((formation) => [formation.id, formation]))
const BUILT_IN_BY_FORMAT = new Map<MatchFormatId, readonly Formation[]>([
  ['11-a-side', BUILT_IN_FORMATIONS.filter((formation) => formation.format === '11-a-side')],
  ['7-a-side', BUILT_IN_FORMATIONS.filter((formation) => formation.format === '7-a-side')],
  ['5-a-side', BUILT_IN_FORMATIONS.filter((formation) => formation.format === '5-a-side')],
])

export const BUILT_IN_FORMATION_COUNTS: Record<MatchFormatId, number> = {
  '11-a-side': 16,
  '7-a-side': 5,
  '5-a-side': 5,
}

export function isBuiltInFormationId(id: string): boolean {
  return BUILT_IN_BY_ID.has(id)
}

export function getBuiltInFormation(id: string): Formation | null {
  return BUILT_IN_BY_ID.get(id) ?? null
}

export function getBuiltInFormations(format: MatchFormatId): readonly Formation[] {
  return BUILT_IN_BY_FORMAT.get(format) ?? []
}

/** Default formation used when a squad is first linked to a team in a format. */
export function getDefaultFormation(format: MatchFormatId): Formation {
  const first = getBuiltInFormations(format)[0]
  if (!first) throw new Error(`No built-in formation exists for "${format}".`)
  return first
}

/** Formats where a squad may be used, and its compatibility with a workspace. */
export function isFormationForFormat(formation: Formation, format: MatchFormatId): boolean {
  return formation.format === format
}

/** Built-in presets plus coach-created formations for one format, in menu order. */
export function getFormationsForFormat(
  format: MatchFormatId,
  customFormations: readonly Formation[] = [],
): Formation[] {
  return [
    ...getBuiltInFormations(format),
    ...customFormations.filter(
      (formation) => !formation.isBuiltIn && formation.format === format,
    ),
  ]
}

/** True when another formation in the same format already uses this name (case-insensitive). */
export function isFormationNameTaken(
  format: MatchFormatId,
  name: string,
  customFormations: readonly Formation[] = [],
  excludeFormationId?: string,
): boolean {
  const normalized = name.trim().toLowerCase()
  if (!normalized) return false
  return getFormationsForFormat(format, customFormations).some(
    (formation) =>
      formation.id !== excludeFormationId && formation.name.trim().toLowerCase() === normalized,
  )
}

/** Deep copy of a formation's slots so snapshots and editors never share mutable state. */
export function cloneFormationSlots(formation: Pick<Formation, 'slots'>): FormationSlot[] {
  return formation.slots.map((slot) => ({ ...slot }))
}
