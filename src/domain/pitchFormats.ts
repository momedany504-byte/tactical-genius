import type { PitchFormatDefinition, PitchMarkings } from './pitch.js'

/**
 * Official pitch specifications and training limits per match format.
 *
 * These are three genuinely separate layouts, not one template resized:
 * - 11-a-side: full IFAB markings with goal areas, penalty arcs, and corner arcs.
 * - 7-a-side: FA mini-soccer layout (60 × 40 yd) with rectangular penalty boxes,
 *   no goal area, and an optional centre circle. The penalty arc ("D") is omitted.
 * - Futsal: indoor court with quarter-circle penalty areas, two penalty marks,
 *   substitution zones, and small 3 × 2 m goals.
 *
 * Dimensions are in metres. Where governing bodies publish yards, the exact
 * yard value is converted (1 yd = 0.9144 m) and then rounded for display.
 */

const elevenAsideMarkings: PitchMarkings = {
  lineWidth: 0.12,
  centreCircleRadius: 9.15,
  cornerArcRadius: 1,
  penaltyArea: { kind: 'box', depth: 16.5, width: 40.32 },
  goalArea: { depth: 5.5, width: 18.32 },
  penaltyMarkDistance: 11,
  penaltyArcRadius: 9.15,
  secondPenaltyMarkDistance: null,
  secondPenaltyMarkFlankDistance: null,
  goal: { width: 7.32, height: 2.44, depth: 2, postThickness: 0.12 },
  substitutionZone: null,
}

const sevenAsideMarkings: PitchMarkings = {
  lineWidth: 0.1,
  centreCircleRadius: 5.49,
  cornerArcRadius: 1,
  penaltyArea: { kind: 'box', depth: 9.14, width: 16.46 },
  goalArea: null,
  penaltyMarkDistance: 7.32,
  penaltyArcRadius: null,
  secondPenaltyMarkDistance: null,
  secondPenaltyMarkFlankDistance: null,
  goal: { width: 3.66, height: 1.83, depth: 1.2, postThickness: 0.1 },
  substitutionZone: null,
}

const futsalMarkings: PitchMarkings = {
  lineWidth: 0.08,
  centreCircleRadius: 3,
  cornerArcRadius: 0.25,
  penaltyArea: { kind: 'arcs', radius: 6, joinWidth: 3.16 },
  goalArea: null,
  penaltyMarkDistance: 6,
  penaltyArcRadius: null,
  secondPenaltyMarkDistance: 10,
  secondPenaltyMarkFlankDistance: 5,
  goal: { width: 3, height: 2, depth: 1, postThickness: 0.08 },
  substitutionZone: { length: 5, clearZone: 5 },
}

export const PITCH_FORMATS: Record<PitchFormatDefinition['format'], PitchFormatDefinition> = {
  '11-a-side': {
    format: '11-a-side',
    official: {
      label: '11-a-side · IFAB standard',
      reference: 'IFAB Laws of the Game, Law 1 — 105 × 68 m reference pitch (Law 1 permits 90–120 m × 45–90 m; international matches 100–110 m × 64–75 m).',
      dimensions: { length: 105, width: 68 },
      markings: elevenAsideMarkings,
    },
    training: {
      label: '11-a-side · training pitch',
      defaultDimensions: { length: 105, width: 68 },
      bounds: {
        length: { min: 80, max: 120 },
        width: { min: 50, max: 80 },
      },
      defaultMarkings: elevenAsideMarkings,
    },
  },
  '7-a-side': {
    format: '7-a-side',
    official: {
      label: '7-a-side · FA mini-soccer standard',
      reference:
        'FA Mini Soccer (7v7, U9–U10) recommended layout — 60 × 40 yd (≈ 55 × 37 m) with 3 m run-off each side (recommended 61 × 43 m overall), 12 × 6 ft goals.',
      dimensions: { length: 54.86, width: 36.58 },
      markings: sevenAsideMarkings,
    },
    training: {
      label: '7-a-side · training pitch',
      defaultDimensions: { length: 54.86, width: 36.58 },
      bounds: {
        length: { min: 40, max: 65 },
        width: { min: 28, max: 45 },
      },
      defaultMarkings: sevenAsideMarkings,
    },
  },
  '5-a-side': {
    format: '5-a-side',
    official: {
      label: 'Futsal · FIFA international standard',
      reference: 'FIFA Futsal Laws of the Game, Law 1 — 40 × 20 m reference court (international matches 38–42 m × 20–25 m; domestic 25–42 m × 16–25 m).',
      dimensions: { length: 40, width: 20 },
      markings: futsalMarkings,
    },
    training: {
      label: 'Futsal · training court',
      defaultDimensions: { length: 40, width: 20 },
      bounds: {
        length: { min: 25, max: 42 },
        width: { min: 16, max: 25 },
      },
      defaultMarkings: futsalMarkings,
    },
  },
}

export function getPitchFormatDefinition(format: PitchFormatDefinition['format']): PitchFormatDefinition {
  return PITCH_FORMATS[format]
}
