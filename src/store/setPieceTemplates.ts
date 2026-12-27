import {
  createDefaultPlayerInstruction, getBuiltInFormation, getDefaultFormation,
} from '@/domain'
import type {
  BoardCategory, DrawingKind, LineupSlot, MatchFormatId, NormalizedPoint, SetPieceType,
  TacticalDrawing, TacticalSession,
} from '@/domain'
import { defaultDrawingStyle, validDrawing } from '@/domain/drawing'
import { createId, nowIso } from '@/lib/id'
import { createStudioSession } from './studioState'

export type BoardFilter = 'all' | BoardCategory

export function boardMatchesFilter(session: Pick<TacticalSession, 'boardCategory'>, filter: BoardFilter): boolean {
  if (filter === 'all') return true
  const category = session.boardCategory ?? 'open_play'
  return category === filter
}

interface TemplateDrawing {
  kind: DrawingKind
  points: NormalizedPoint[]
  label: string
}

export interface SetPieceTemplate {
  id: string
  format: MatchFormatId
  setPieceType: SetPieceType
  tier: 'free' | 'pro'
  formationId: string
  name: { en: string; ar: string }
  description: { en: string; ar: string }
  drawings: readonly TemplateDrawing[]
}

export const SET_PIECE_TEMPLATES: readonly SetPieceTemplate[] = [
  {
    id: 'corner-attack-11', format: '11-a-side', setPieceType: 'corner_attack', tier: 'free', formationId: 'builtin-11-4-4-2',
    name: { en: 'Attacking Corner', ar: 'ركن هجومي' },
    description: { en: 'Delivery into the near-post zone with a timed runner.', ar: 'عرضية إلى منطقة القائم الأول مع انطلاق متوقّت.' },
    drawings: [
      { kind: 'pass', points: [{ x: 0.97, y: 0.04 }, { x: 0.88, y: 0.42 }], label: 'Delivery' },
      { kind: 'movement', points: [{ x: 0.78, y: 0.62 }, { x: 0.9, y: 0.38 }], label: 'Near-post run' },
      { kind: 'tactical-area', points: [{ x: 0.8, y: 0.3 }, { x: 0.94, y: 0.24 }, { x: 0.94, y: 0.5 }, { x: 0.8, y: 0.5 }], label: 'Attack the space' },
    ],
  },
  {
    id: 'corner-defense-11', format: '11-a-side', setPieceType: 'corner_defense', tier: 'free', formationId: 'builtin-11-4-4-2',
    name: { en: 'Defending Corner', ar: 'دفاع الركن' },
    description: { en: 'Compact back line protecting the near post and six-yard area.', ar: 'خط دفاعي متقارب يحمي القائم الأول ومنطقة الست ياردات.' },
    drawings: [
      { kind: 'defensive-line', points: [{ x: 0.12, y: 0.3 }, { x: 0.12, y: 0.7 }], label: 'Back line' },
      { kind: 'tactical-area', points: [{ x: 0.04, y: 0.32 }, { x: 0.2, y: 0.3 }, { x: 0.2, y: 0.7 }, { x: 0.04, y: 0.68 }], label: 'Protect the near post' },
    ],
  },
  {
    id: 'free-kick-11', format: '11-a-side', setPieceType: 'free_kick', tier: 'free', formationId: 'builtin-11-4-3-3',
    name: { en: 'Direct Free Kick', ar: 'ركلة حرة مباشرة' },
    description: { en: 'Direct strike lane with a decoy runner across the box.', ar: 'مسار تسديد مباشر مع اندفاع خداعي داخل المنطقة.' },
    drawings: [
      { kind: 'pass', points: [{ x: 0.82, y: 0.55 }, { x: 0.9, y: 0.35 }], label: 'Direct strike' },
      { kind: 'movement', points: [{ x: 0.76, y: 0.58 }, { x: 0.89, y: 0.3 }], label: 'Decoy run' },
    ],
  },
  {
    id: 'corner-attack-7', format: '7-a-side', setPieceType: 'corner_attack', tier: 'free', formationId: 'builtin-7-2-3-1',
    name: { en: 'Attacking Corner (7-a-side)', ar: 'ركن هجومي (7 لاعبين)' },
    description: { en: 'Short corner option into the near-post channel.', ar: 'ركن قصير نحو قناة القائم الأول.' },
    drawings: [
      { kind: 'pass', points: [{ x: 0.97, y: 0.05 }, { x: 0.86, y: 0.45 }], label: 'Delivery' },
      { kind: 'movement', points: [{ x: 0.74, y: 0.6 }, { x: 0.87, y: 0.36 }], label: 'Near-post run' },
    ],
  },
  {
    id: 'kick-in-5', format: '5-a-side', setPieceType: 'kick_in', tier: 'free', formationId: 'builtin-5-2-2',
    name: { en: 'Kick-in Setup', ar: 'إعداد الركلة الجانبية' },
    description: { en: 'Kick-in to the pivot with a third-man movement.', ar: 'ركلة جانبية إلى المحور مع تحرك اللاعب الثالث.' },
    drawings: [
      { kind: 'pass', points: [{ x: 0.5, y: 0.03 }, { x: 0.62, y: 0.25 }], label: 'Kick-in' },
      { kind: 'movement', points: [{ x: 0.44, y: 0.35 }, { x: 0.6, y: 0.22 }], label: 'Third-man run' },
    ],
  },
  {
    id: 'kick-off-5', format: '5-a-side', setPieceType: 'kick_off', tier: 'free', formationId: 'builtin-5-1-2-1',
    name: { en: 'Kick-off Setup', ar: 'إعداد بداية اللعب' },
    description: { en: 'Secure first pass and immediate forward movement.', ar: 'تمريرة أولى آمنة مع تحرك هجومي فوري.' },
    drawings: [
      { kind: 'pass', points: [{ x: 0.5, y: 0.5 }, { x: 0.42, y: 0.48 }], label: 'Kick-off' },
      { kind: 'movement', points: [{ x: 0.56, y: 0.55 }, { x: 0.74, y: 0.6 }], label: 'Forward run' },
    ],
  },
  {
    id: 'corner-attack-11-variation', format: '11-a-side', setPieceType: 'corner_attack', tier: 'pro', formationId: 'builtin-11-4-2-3-1',
    name: { en: 'Attacking Corner — Near-Post Block', ar: 'ركن هجومي — كتلة القائم الأول' },
    description: { en: 'Advanced variation: block the keeper and attack the second ball.', ar: 'تنويع متقدم: حجب الحارس والهجوم على الكرة الثانية.' },
    drawings: [
      { kind: 'pass', points: [{ x: 0.97, y: 0.04 }, { x: 0.9, y: 0.46 }], label: 'Near-post delivery' },
      { kind: 'movement', points: [{ x: 0.84, y: 0.56 }, { x: 0.93, y: 0.4 }], label: 'Block run' },
      { kind: 'movement', points: [{ x: 0.76, y: 0.52 }, { x: 0.9, y: 0.52 }], label: 'Second-ball attack' },
    ],
  },
  {
    id: 'corner-defense-11-variation', format: '11-a-side', setPieceType: 'corner_defense', tier: 'pro', formationId: 'builtin-11-4-4-2',
    name: { en: 'Defending Corner — Zonal + Man', ar: 'دفاع الركن — منطقة + رجل لرجل' },
    description: { en: 'Advanced hybrid: zonal protectors plus two man-markers.', ar: 'تنويع هجين: حماة مناطق مع لاعبَين للرقابة الفردية.' },
    drawings: [
      { kind: 'defensive-line', points: [{ x: 0.1, y: 0.28 }, { x: 0.1, y: 0.72 }], label: 'Zonal line' },
      { kind: 'tactical-area', points: [{ x: 0.035, y: 0.3 }, { x: 0.18, y: 0.28 }, { x: 0.18, y: 0.72 }, { x: 0.035, y: 0.7 }], label: 'Zonal zone' },
    ],
  },
  {
    id: 'free-kick-11-variation', format: '11-a-side', setPieceType: 'free_kick', tier: 'pro', formationId: 'builtin-11-4-3-3',
    name: { en: 'Direct Free Kick — Far-Post Runner', ar: 'ركلة حرة مباشرة — اندفاع القائم البعيد' },
    description: { en: 'Advanced variation with a delayed far-post run and cutback lane.', ar: 'تنويع متقدم مع اندفاع متأخر للقائم البعيد ومسار رجوع.' },
    drawings: [
      { kind: 'pass', points: [{ x: 0.8, y: 0.5 }, { x: 0.91, y: 0.62 }], label: 'Far-post delivery' },
      { kind: 'run', points: [{ x: 0.72, y: 0.7 }, { x: 0.82, y: 0.82 }, { x: 0.93, y: 0.7 }], label: 'Delayed run' },
    ],
  },
  {
    id: 'kick-in-5-variation', format: '5-a-side', setPieceType: 'kick_in', tier: 'pro', formationId: 'builtin-5-2-2',
    name: { en: 'Kick-in — Third-Man Release', ar: 'ركلة جانبية — تحرير اللاعب الثالث' },
    description: { en: 'Advanced variation: bounce pass to release the third man.', ar: 'تنويع متقدم: تمريرة ارتداد لتحرير اللاعب الثالث.' },
    drawings: [
      { kind: 'pass', points: [{ x: 0.5, y: 0.03 }, { x: 0.58, y: 0.28 }], label: 'First pass' },
      { kind: 'pass', points: [{ x: 0.58, y: 0.28 }, { x: 0.72, y: 0.3 }], label: 'Bounce pass' },
      { kind: 'run', points: [{ x: 0.46, y: 0.4 }, { x: 0.62, y: 0.36 }, { x: 0.76, y: 0.28 }], label: 'Third-man run' },
    ],
  },
  {
    id: 'kick-off-5-variation', format: '5-a-side', setPieceType: 'kick_off', tier: 'pro', formationId: 'builtin-5-1-2-1',
    name: { en: 'Kick-off — High Press Trap', ar: 'بداية اللعب — فخ الضغط العالي' },
    description: { en: 'Advanced variation: kick long then spring the press trap.', ar: 'تنويع متقدم: ركلة طويلة ثم تفعيل فخ الضغط.' },
    drawings: [
      { kind: 'pass', points: [{ x: 0.5, y: 0.5 }, { x: 0.76, y: 0.38 }], label: 'Long kick-off' },
      { kind: 'defensive-line', points: [{ x: 0.72, y: 0.2 }, { x: 0.72, y: 0.8 }], label: 'Press line' },
    ],
  },
  {
    id: 'corner-defense-7-variation', format: '7-a-side', setPieceType: 'corner_defense', tier: 'pro', formationId: 'builtin-7-3-2-1',
    name: { en: 'Defending Corner — Short Option', ar: 'دفاع الركن — الخيار القصير' },
    description: { en: 'Advanced variation: cover the short corner and protect the far post.', ar: 'تنويع متقدم: تغطية الركن القصير وحماية القائم البعيد.' },
    drawings: [
      { kind: 'defensive-line', points: [{ x: 0.12, y: 0.3 }, { x: 0.12, y: 0.7 }], label: 'Compact line' },
      { kind: 'movement', points: [{ x: 0.18, y: 0.24 }, { x: 0.07, y: 0.12 }], label: 'Close the short option' },
    ],
  },
]

export function getSetPieceTemplate(id: string): SetPieceTemplate | null {
  return SET_PIECE_TEMPLATES.find((template) => template.id === id) ?? null
}

/** Builds a real TacticalSession that opens in the normal Studio editor. */
export function buildSetPieceSession(template: SetPieceTemplate, language: 'en' | 'ar'): TacticalSession {
  const base = createStudioSession({ initialFormat: template.format })
  const formation = getBuiltInFormation(template.formationId) ?? getDefaultFormation(template.format)
  const workspace = base.workspaces[template.format]!
  const now = nowIso()
  const lineup: LineupSlot[] = formation.slots.map((slot) => ({
    id: createId('slot'), key: slot.key, label: slot.label, position: slot.position,
    x: slot.x, y: slot.y, playerId: null, instruction: createDefaultPlayerInstruction(),
  }))
  const drawings: TacticalDrawing[] = template.drawings.flatMap((spec) => {
    const drawing: TacticalDrawing = {
      id: createId('drawing'), kind: spec.kind, points: spec.points.map((point) => ({ ...point })),
      style: defaultDrawingStyle(spec.kind, null), label: spec.label, team: null, createdAt: now,
    }
    return validDrawing(drawing) ? [drawing] : []
  })
  return {
    ...base,
    name: template.name[language],
    description: template.description[language],
    boardCategory: 'set_piece',
    setPieceType: template.setPieceType,
    createdAt: now,
    updatedAt: now,
    workspaces: {
      ...base.workspaces,
      [template.format]: {
        ...workspace,
        home: {
          ...workspace.home,
          formationId: formation.id,
          formationName: formation.name,
          lineup,
        },
        drawings,
      },
    },
  }
}
