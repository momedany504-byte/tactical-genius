import { Circle, CircleDot, Flag, Goal, Grid3x3, Layers, Ruler, Shapes, SquareDashed, TrafficCone, Volleyball } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { EquipmentCategoryId, EquipmentType } from '@/domain'

export const EQUIPMENT_DRAG_MIME = 'application/x-tg-equipment'
export const EQUIPMENT_DRAG_COLOR_MIME = 'application/x-tg-equipment-color'

export const EQUIPMENT_COLOR_SWATCHES = ['#F59E0B', '#FB923C', '#FACC15', '#FDE047', '#F8FAFC', '#38BDF8', '#3FC884', '#F472B6', '#A78BFA', '#F87171'] as const

export const EQUIPMENT_TYPE_ICONS: Record<EquipmentType, LucideIcon> = {
  cone: TrafficCone,
  'flat-disc-cone': CircleDot,
  'slalom-pole': Flag,
  'agility-ring': Circle,
  hurdle: Ruler,
  'agility-ladder': Grid3x3,
  'mini-goal': Goal,
  mannequin: Shapes,
  rebounder: Layers,
  'extra-ball': Volleyball,
  'shaded-zone': SquareDashed,
}

export const EQUIPMENT_CATEGORY_ICONS: Record<EquipmentCategoryId, LucideIcon> = {
  markings: TrafficCone,
  'agility-speed': Ruler,
  'goals-finishing': Goal,
  'balls-zones': Shapes,
}
