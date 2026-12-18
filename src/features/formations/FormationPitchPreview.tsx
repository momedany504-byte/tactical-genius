import type { FormationSlot } from '@/domain'
import { cn } from '@/lib/cn'
import { PITCH_VIEW, slotLabelFontSize, slotRadius, slotToSvg } from './formationUi'

const LINE = 'rgba(226, 244, 235, 0.55)'
const FAINT_LINE = 'rgba(226, 244, 235, 0.34)'
const HALFWAY_Y = PITCH_VIEW.y + PITCH_VIEW.height / 2
const CENTRE_X = PITCH_VIEW.x + PITCH_VIEW.width / 2

/** Top-view pitch markings for formation previews (own goal at the bottom, attacking upward). */
export function PitchSurface() {
  const { x, y, width, height } = PITCH_VIEW
  const right = x + width
  const bottom = y + height
  const stripeHeight = height / 6
  const boxWidth = width * 0.6
  const boxDepth = height * 0.115
  const goalAreaWidth = width * 0.32
  const goalAreaDepth = height * 0.048
  const goalWidth = width * 0.18
  const goalDepth = 8

  return (
    <g>
      <rect x="4" y="4" width={PITCH_VIEW.viewWidth - 8} height={PITCH_VIEW.viewHeight - 8} rx="14" fill="#081510" stroke="rgba(255,255,255,0.06)" />
      <rect x={x} y={y} width={width} height={height} rx="2" fill="#0e2a1c" />
      {[0, 1, 2, 3, 4, 5].map((stripe) => (
        <rect
          key={stripe}
          x={x}
          y={y + stripe * stripeHeight}
          width={width}
          height={stripeHeight}
          fill={stripe % 2 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.06)'}
        />
      ))}
      <rect x={x} y={y} width={width} height={height} rx="2" fill="none" stroke={LINE} strokeWidth="1.2" />
      <line x1={x} y1={HALFWAY_Y} x2={right} y2={HALFWAY_Y} stroke={LINE} strokeWidth="1" />
      <circle cx={CENTRE_X} cy={HALFWAY_Y} r={width * 0.145} fill="none" stroke={LINE} strokeWidth="1" />
      <circle cx={CENTRE_X} cy={HALFWAY_Y} r="1.6" fill={LINE} />

      {/* Top end: opponent goal */}
      <rect x={CENTRE_X - boxWidth / 2} y={y} width={boxWidth} height={boxDepth} fill="none" stroke={LINE} strokeWidth="1" />
      <rect x={CENTRE_X - goalAreaWidth / 2} y={y} width={goalAreaWidth} height={goalAreaDepth} fill="none" stroke={FAINT_LINE} strokeWidth="0.9" />
      <rect x={CENTRE_X - goalWidth / 2} y={y - goalDepth} width={goalWidth} height={goalDepth} fill="rgba(63,200,132,0.18)" stroke="#72dba6" strokeWidth="1" />
      <circle cx={CENTRE_X} cy={y + boxDepth * 0.72} r="1.4" fill={LINE} />

      {/* Bottom end: own goal */}
      <rect x={CENTRE_X - boxWidth / 2} y={bottom - boxDepth} width={boxWidth} height={boxDepth} fill="none" stroke={LINE} strokeWidth="1" />
      <rect x={CENTRE_X - goalAreaWidth / 2} y={bottom - goalAreaDepth} width={goalAreaWidth} height={goalAreaDepth} fill="none" stroke={FAINT_LINE} strokeWidth="0.9" />
      <rect x={CENTRE_X - goalWidth / 2} y={bottom} width={goalWidth} height={goalDepth} fill="rgba(63,200,132,0.18)" stroke="#72dba6" strokeWidth="1" />
      <circle cx={CENTRE_X} cy={bottom - boxDepth * 0.72} r="1.4" fill={LINE} />
    </g>
  )
}

export interface FormationSlotMarkerProps {
  slot: FormationSlot
  slotCount: number
  highlighted?: boolean
  ghost?: boolean
}

/** One labelled slot marker positioned in the vertical top-view SVG. */
export function FormationSlotMarker({ slot, slotCount, highlighted = false, ghost = false }: FormationSlotMarkerProps) {
  const { cx, cy } = slotToSvg(slot)
  const radius = slotRadius(slotCount)
  const fontSize = slotLabelFontSize(slotCount)

  return (
    <g opacity={ghost ? 0.55 : 1}>
      {highlighted ? (
        <circle cx={cx} cy={cy} r={radius + 3.5} fill="none" stroke="#f3d68f" strokeWidth="1.6" strokeOpacity="0.75" />
      ) : null}
      <circle cx={cx} cy={cy} r={radius} fill={highlighted ? '#e8c468' : '#3fc884'} stroke="#06110c" strokeWidth="1.4" />
      <text
        x={cx}
        y={cy}
        textAnchor="middle"
        dominantBaseline="central"
        fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
        fontSize={fontSize}
        fontWeight="700"
        fill="#06110c"
      >
        {slot.label.length > 0 ? slot.label : '?'}
      </text>
    </g>
  )
}

export interface FormationPitchPreviewProps {
  slots: readonly FormationSlot[]
  highlightKey?: string | null
  /** When provided the SVG is exposed as a labelled image; otherwise decorative. */
  label?: string
  className?: string
}

/** Vertical top-view formation preview used on gallery cards and pickers. */
export function FormationPitchPreview({ slots, highlightKey, label, className }: FormationPitchPreviewProps) {
  return (
    <svg
      viewBox={`0 0 ${PITCH_VIEW.viewWidth} ${PITCH_VIEW.viewHeight}`}
      preserveAspectRatio="xMidYMid meet"
      className={cn('h-auto w-full', className)}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <PitchSurface />
      {slots.map((slot) => (
        <FormationSlotMarker
          key={slot.key}
          slot={slot}
          slotCount={slots.length}
          highlighted={highlightKey === slot.key}
        />
      ))}
    </svg>
  )
}
