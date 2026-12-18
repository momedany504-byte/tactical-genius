import { PITCH_FORMATS } from '@/domain'
import type { MatchFormatId, PitchMarkings } from '@/domain'

const VIEW_WIDTH = 132
const VIEW_HEIGHT = 76
const MAX_DRAW_WIDTH = 116
const MAX_DRAW_HEIGHT = 58

interface FormatBlueprintPreviewProps {
  format: MatchFormatId
  className?: string
}

/**
 * Decorative top-view preview driven by the same domain specs used later by the
 * 3D engine. Official dimensions and markings are drawn to a shared scale.
 */
export function FormatBlueprintPreview({ format, className }: FormatBlueprintPreviewProps) {
  const { length, width } = PITCH_FORMATS[format].official.dimensions
  const markings = PITCH_FORMATS[format].official.markings
  const scale = Math.min(MAX_DRAW_WIDTH / length, MAX_DRAW_HEIGHT / width)
  const pitchWidth = length * scale
  const pitchHeight = width * scale
  const offsetX = (VIEW_WIDTH - pitchWidth) / 2
  const offsetY = (VIEW_HEIGHT - pitchHeight) / 2
  const centreX = offsetX + pitchWidth / 2
  const centreY = offsetY + pitchHeight / 2
  const secondMark = markings.secondPenaltyMarkDistance
  const secondFlank = markings.secondPenaltyMarkFlankDistance
  const secondMarkX = secondMark !== null ? offsetX + secondMark * scale : null
  const secondFlankOffset = secondFlank !== null ? secondFlank * scale : 0

  return (
    <svg
      viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
      className={className ?? 'h-auto w-full overflow-visible'}
      aria-hidden="true"
      fill="none"
    >
      {/* Surround / run-off */}
      <rect
        x={offsetX - 5}
        y={offsetY - 5}
        width={pitchWidth + 10}
        height={pitchHeight + 10}
        rx="3"
        fill="rgba(63, 200, 132, 0.05)"
      />
      {/* Playing surface */}
      <rect
        x={offsetX}
        y={offsetY}
        width={pitchWidth}
        height={pitchHeight}
        rx="1.5"
        fill="rgba(24, 52, 40, 0.75)"
        stroke="rgba(226, 244, 235, 0.72)"
        strokeWidth="1"
      />
      {/* Halfway line, centre circle and centre mark */}
      <path
        d={`M${centreX} ${offsetY}V${offsetY + pitchHeight}`}
        stroke="rgba(226, 244, 235, 0.45)"
        strokeWidth="0.8"
      />
      <circle
        cx={centreX}
        cy={centreY}
        r={markings.centreCircleRadius * scale}
        stroke="rgba(226, 244, 235, 0.45)"
        strokeWidth="0.8"
      />
      <circle cx={centreX} cy={centreY} r="1.1" fill="rgba(226, 244, 235, 0.8)" />

      {/* Both ends are drawn from the same local geometry and mirrored on x */}
      {[false, true].map((mirrored) => (
        <g
          key={mirrored ? 'right' : 'left'}
          transform={mirrored ? `translate(${VIEW_WIDTH}, 0) scale(-1, 1)` : undefined}
        >
          {markings.penaltyArea.kind === 'box' ? (
            <>
              <rect
                x={offsetX}
                y={centreY - (markings.penaltyArea.width / 2) * scale}
                width={markings.penaltyArea.depth * scale}
                height={markings.penaltyArea.width * scale}
                stroke="rgba(226, 244, 235, 0.62)"
                strokeWidth="0.8"
              />
              <PenaltyArc
                markings={markings}
                boxDepth={markings.penaltyArea.depth}
                offsetX={offsetX}
                centreY={centreY}
                scale={scale}
              />
            </>
          ) : (
            <FutsalPenaltyArc
              goalLineX={offsetX}
              centreY={centreY}
              radius={markings.penaltyArea.radius * scale}
              joinWidth={markings.penaltyArea.joinWidth * scale}
            />
          )}

          {markings.goalArea ? (
            <rect
              x={offsetX}
              y={centreY - (markings.goalArea.width / 2) * scale}
              width={markings.goalArea.depth * scale}
              height={markings.goalArea.width * scale}
              stroke="rgba(226, 244, 235, 0.4)"
              strokeWidth="0.7"
            />
          ) : null}

          {markings.penaltyMarkDistance !== null ? (
            <circle
              cx={offsetX + markings.penaltyMarkDistance * scale}
              cy={centreY}
              r="0.9"
              fill="rgba(226, 244, 235, 0.85)"
            />
          ) : null}

          {markings.secondPenaltyMarkDistance !== null ? (
            <circle
              cx={offsetX + markings.secondPenaltyMarkDistance * scale}
              cy={centreY}
              r="0.8"
              fill="rgba(226, 244, 235, 0.75)"
            />
          ) : null}

          {secondMarkX !== null && secondFlank !== null
            ? [-1, 1].map((direction) => (
                <circle
                  key={direction}
                  cx={secondMarkX}
                  cy={centreY + direction * secondFlankOffset}
                  r="0.7"
                  fill="rgba(226, 244, 235, 0.6)"
                />
              ))
            : null}

          <rect
            x={offsetX - 3.2}
            y={centreY - (markings.goal.width / 2) * scale}
            width="3.2"
            height={markings.goal.width * scale}
            rx="0.5"
            fill="rgba(63, 200, 132, 0.25)"
            stroke="rgba(63, 200, 132, 0.9)"
            strokeWidth="0.8"
          />
        </g>
      ))}

      {/* Futsal substitution zones along the bench touchline */}
      {markings.substitutionZone ? (
        <g stroke="#E8C468" strokeWidth="1.6" strokeLinecap="round">
          {[-1, 1].map((direction) => {
            const clearEdge = centreX + direction * markings.substitutionZone!.clearZone * scale
            const outerEdge =
              clearEdge + direction * markings.substitutionZone!.length * scale
            return (
              <line
                key={direction}
                x1={clearEdge}
                x2={outerEdge}
                y1={offsetY + pitchHeight + 2}
                y2={offsetY + pitchHeight + 2}
              />
            )
          })}
        </g>
      ) : null}
    </svg>
  )
}

interface PenaltyArcProps {
  markings: PitchMarkings
  boxDepth: number
  offsetX: number
  centreY: number
  scale: number
}

/** The "D" outside a rectangular penalty area, derived from its radius and penalty mark. */
function PenaltyArc({ markings, boxDepth, offsetX, centreY, scale }: PenaltyArcProps) {
  const radius = markings.penaltyArcRadius
  const mark = markings.penaltyMarkDistance
  if (radius === null || mark === null) return null

  const dx = boxDepth - mark
  const dySquared = radius * radius - dx * dx
  if (dySquared <= 0) return null

  const dy = Math.sqrt(dySquared) * scale
  const boxLineX = offsetX + boxDepth * scale
  const arcRadius = radius * scale

  return (
    <path
      d={`M${boxLineX} ${centreY - dy} A${arcRadius} ${arcRadius} 0 0 1 ${boxLineX} ${centreY + dy}`}
      stroke="rgba(226, 244, 235, 0.55)"
      strokeWidth="0.8"
    />
  )
}

interface FutsalPenaltyArcProps {
  goalLineX: number
  centreY: number
  radius: number
  joinWidth: number
}

function FutsalPenaltyArc({ goalLineX, centreY, radius, joinWidth }: FutsalPenaltyArcProps) {
  const top = centreY - joinWidth / 2
  const bottom = centreY + joinWidth / 2
  const path = [
    `M${goalLineX} ${top - radius}`,
    `A${radius} ${radius} 0 0 1 ${goalLineX + radius} ${top}`,
    `L${goalLineX + radius} ${bottom}`,
    `A${radius} ${radius} 0 0 1 ${goalLineX} ${bottom + radius}`,
    'Z',
  ].join(' ')

  return <path d={path} stroke="rgba(226, 244, 235, 0.62)" strokeWidth="0.8" />
}
