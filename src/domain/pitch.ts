import { isWithinRange } from './coordinates.js'
import type { MatchFormatId } from './format.types.js'
import type { NumericRange } from './common.js'
import { PITCH_FORMATS } from './pitchFormats.js'

/**
 * Pitch measurement model.
 *
 * Official dimensions and markings are locked per format. Training pitches keep
 * the same format-specific marking *style* (rectangular boxes vs. futsal arcs)
 * but let coaches adjust length, width, and markings within safe bounds.
 * Marking geometry is always expressed in metres.
 */

export type PitchStandard = 'official' | 'training'

export interface PitchDimensions {
  /** Goal line to goal line, in metres. */
  length: number
  /** Touchline to touchline, in metres. */
  width: number
}

/** Rectangular area measured inward from the goal line and centred on the goal. */
export interface RectangularMarking {
  depth: number
  width: number
}

export interface BoxPenaltyArea extends RectangularMarking {
  kind: 'box'
}

/**
 * Futsal penalty area: two quarter-circle arcs of `radius` centred on the
 * outside of each goalpost (from the goal line to the end of the 6 m lines
 * drawn at right angles to it), with the arc ends joined by a straight line
 * `joinWidth` metres long parallel to the goal line. On the 40 × 20 m court the
 * area is 15.16 m wide along the goal line (2 × 6 m + 3.16 m) and 6 m deep.
 */
export interface ArcPenaltyArea {
  kind: 'arcs'
  radius: number
  joinWidth: number
}

export type PenaltyAreaMarking = BoxPenaltyArea | ArcPenaltyArea

export interface GoalMarking {
  /** Inside width between the posts. */
  width: number
  /** Height from the ground to the underside of the crossbar. */
  height: number
  /** Distance from the goal line to the back of the net. */
  depth: number
  /** Post / crossbar tube thickness. */
  postThickness: number
}

/** Futsal substitution zone along the bench touchline. */
export interface SubstitutionZoneMarking {
  /** Length of each team's substitution zone in metres. */
  length: number
  /** Clear zone kept free around the halfway line and technical areas. */
  clearZone: number
}

export interface PitchMarkings {
  lineWidth: number
  centreCircleRadius: number
  cornerArcRadius: number
  penaltyArea: PenaltyAreaMarking
  /** Goal area ("six-yard box"). `null` for formats that do not use one. */
  goalArea: RectangularMarking | null
  /** Distance from the midpoint of the goal line to the penalty mark. */
  penaltyMarkDistance: number | null
  /** Radius of the penalty arc ("D") measured from the penalty mark. `null` if omitted. */
  penaltyArcRadius: number | null
  /** Futsal second penalty mark (10 m). `null` for outdoor formats. */
  secondPenaltyMarkDistance: number | null
  /** Two marks either side of the second penalty mark. `null` when not used. */
  secondPenaltyMarkFlankDistance: number | null
  goal: GoalMarking
  substitutionZone: SubstitutionZoneMarking | null
}

export interface PitchSpec {
  label: string
  reference: string
  dimensions: PitchDimensions
  markings: PitchMarkings
}

export interface TrainingPitchDefinition {
  label: string
  defaultDimensions: PitchDimensions
  bounds: {
    length: NumericRange
    width: NumericRange
  }
  defaultMarkings: PitchMarkings
}

export interface PitchFormatDefinition {
  format: MatchFormatId
  official: PitchSpec
  training: TrainingPitchDefinition
}

/** A fully resolved pitch configuration stored inside a session workspace. */
export interface PitchConfiguration {
  standard: PitchStandard
  dimensions: PitchDimensions
  markings: PitchMarkings
}

export interface CreatePitchOptions {
  standard?: PitchStandard
  /** Applied in training mode only; official pitches always use the locked standard. */
  dimensions?: Partial<PitchDimensions>
  /** Applied in training mode only. Nested marking objects replace the default as a whole. */
  markings?: Partial<PitchMarkings>
}

export interface PitchValidationResult {
  valid: boolean
  errors: string[]
}

const EPSILON = 1e-6

export function clonePenaltyArea(area: PenaltyAreaMarking): PenaltyAreaMarking {
  return area.kind === 'box'
    ? { kind: 'box', depth: area.depth, width: area.width }
    : { kind: 'arcs', radius: area.radius, joinWidth: area.joinWidth }
}

export function clonePitchMarkings(markings: PitchMarkings): PitchMarkings {
  return {
    lineWidth: markings.lineWidth,
    centreCircleRadius: markings.centreCircleRadius,
    cornerArcRadius: markings.cornerArcRadius,
    penaltyArea: clonePenaltyArea(markings.penaltyArea),
    goalArea: markings.goalArea ? { ...markings.goalArea } : null,
    penaltyMarkDistance: markings.penaltyMarkDistance,
    penaltyArcRadius: markings.penaltyArcRadius,
    secondPenaltyMarkDistance: markings.secondPenaltyMarkDistance,
    secondPenaltyMarkFlankDistance: markings.secondPenaltyMarkFlankDistance,
    goal: { ...markings.goal },
    substitutionZone: markings.substitutionZone ? { ...markings.substitutionZone } : null,
  }
}

function mergeMarkings(base: PitchMarkings, overrides?: Partial<PitchMarkings>): PitchMarkings {
  const merged: PitchMarkings = {
    lineWidth: overrides?.lineWidth ?? base.lineWidth,
    centreCircleRadius: overrides?.centreCircleRadius ?? base.centreCircleRadius,
    cornerArcRadius: overrides?.cornerArcRadius ?? base.cornerArcRadius,
    penaltyArea: clonePenaltyArea(overrides?.penaltyArea ?? base.penaltyArea),
    goalArea: overrides?.goalArea === undefined
      ? (base.goalArea ? { ...base.goalArea } : null)
      : (overrides.goalArea ? { ...overrides.goalArea } : null),
    penaltyMarkDistance: overrides?.penaltyMarkDistance === undefined
      ? base.penaltyMarkDistance
      : overrides.penaltyMarkDistance,
    penaltyArcRadius: overrides?.penaltyArcRadius === undefined
      ? base.penaltyArcRadius
      : overrides.penaltyArcRadius,
    secondPenaltyMarkDistance: overrides?.secondPenaltyMarkDistance === undefined
      ? base.secondPenaltyMarkDistance
      : overrides.secondPenaltyMarkDistance,
    secondPenaltyMarkFlankDistance: overrides?.secondPenaltyMarkFlankDistance === undefined
      ? base.secondPenaltyMarkFlankDistance
      : overrides.secondPenaltyMarkFlankDistance,
    goal: overrides?.goal ? { ...overrides.goal } : { ...base.goal },
    substitutionZone: overrides?.substitutionZone === undefined
      ? (base.substitutionZone ? { ...base.substitutionZone } : null)
      : (overrides.substitutionZone ? { ...overrides.substitutionZone } : null),
  }
  return merged
}

/**
 * Builds a fresh pitch configuration for a format.
 * Always returns new objects so callers can never mutate shared format specs.
 */
export function createPitchConfiguration(
  format: MatchFormatId,
  options: CreatePitchOptions = {},
): PitchConfiguration {
  const definition = PITCH_FORMATS[format]
  const standard = options.standard ?? 'official'

  if (standard === 'official') {
    return {
      standard: 'official',
      dimensions: { ...definition.official.dimensions },
      markings: clonePitchMarkings(definition.official.markings),
    }
  }

  return {
    standard: 'training',
    dimensions: {
      ...definition.training.defaultDimensions,
      ...options.dimensions,
    },
    markings: mergeMarkings(definition.training.defaultMarkings, options.markings),
  }
}

function nearlyEqual(a: number, b: number): boolean {
  return Math.abs(a - b) <= EPSILON
}

function markingsEqual(a: PitchMarkings, b: PitchMarkings): boolean {
  return JSON.stringify(clonePitchMarkings(a)) === JSON.stringify(clonePitchMarkings(b))
}

function isPositive(value: number): boolean {
  return Number.isFinite(value) && value > 0
}

/**
 * Validates a pitch configuration against the rules for its format.
 * Official configurations must exactly match the governing-body spec;
 * training configurations must stay inside the format's training bounds.
 */
export function validatePitchConfiguration(
  format: MatchFormatId,
  config: PitchConfiguration,
): PitchValidationResult {
  const definition = PITCH_FORMATS[format]
  const errors: string[] = []
  const { length, width } = config.dimensions

  if (config.standard === 'official') {
    const official = definition.official
    if (!nearlyEqual(length, official.dimensions.length) || !nearlyEqual(width, official.dimensions.width)) {
      errors.push(
        `Official ${definition.official.label} dimensions are ${official.dimensions.length} × ${official.dimensions.width} m; received ${length} × ${width} m.`,
      )
    }
    if (!markingsEqual(config.markings, official.markings)) {
      errors.push(`Official ${definition.official.label} markings cannot be modified.`)
    }
  } else {
    const { bounds } = definition.training
    if (!isWithinRange(length, bounds.length)) {
      errors.push(`Training length must be between ${bounds.length.min} and ${bounds.length.max} m.`)
    }
    if (!isWithinRange(width, bounds.width)) {
      errors.push(`Training width must be between ${bounds.width.min} and ${bounds.width.max} m.`)
    }
    errors.push(...validateFormatMarkingStructure(format, config.markings))
  }

  errors.push(...validatePitchMarkings(config.markings, config.dimensions))
  return { valid: errors.length === 0, errors }
}

/**
 * Training mode can resize a format's markings but cannot swap its marking
 * family: boxes stay boxes, futsal arcs stay arcs, and format-specific features
 * (goal area, penalty arc, second penalty mark, substitution zones) stay intact.
 */
export function validateFormatMarkingStructure(
  format: MatchFormatId,
  markings: PitchMarkings,
): string[] {
  const official = PITCH_FORMATS[format].official.markings
  const errors: string[] = []

  if (markings.penaltyArea.kind !== official.penaltyArea.kind) {
    errors.push(`Penalty area type is fixed for ${format} pitches.`)
  }
  if ((markings.goalArea !== null) !== (official.goalArea !== null)) {
    errors.push(`Goal area presence is fixed for ${format} pitches.`)
  }
  if ((markings.penaltyArcRadius !== null) !== (official.penaltyArcRadius !== null)) {
    errors.push(`Penalty arc presence is fixed for ${format} pitches.`)
  }
  if ((markings.penaltyMarkDistance !== null) !== (official.penaltyMarkDistance !== null)) {
    errors.push(`Penalty mark presence is fixed for ${format} pitches.`)
  }
  if ((markings.secondPenaltyMarkDistance !== null) !== (official.secondPenaltyMarkDistance !== null)) {
    errors.push(`Second penalty mark presence is fixed for ${format} pitches.`)
  }
  if ((markings.substitutionZone !== null) !== (official.substitutionZone !== null)) {
    errors.push(`Substitution zone presence is fixed for ${format} pitches.`)
  }

  return errors
}

/** Geometric sanity checks shared by official and training pitches. */
export function validatePitchMarkings(markings: PitchMarkings, dimensions: PitchDimensions): string[] {
  const errors: string[] = []
  const { length, width } = dimensions

  if (!isPositive(length) || !isPositive(width)) {
    return ['Pitch length and width must be positive numbers.']
  }

  if (!isPositive(markings.lineWidth) || markings.lineWidth > Math.min(length, width) * 0.05) {
    errors.push('Line width must be positive and proportionate to the pitch.')
  }

  if (!isPositive(markings.centreCircleRadius) || markings.centreCircleRadius * 2 > Math.min(length, width)) {
    errors.push('Centre circle must fit inside the pitch.')
  }

  if (
    !isPositive(markings.cornerArcRadius) ||
    markings.cornerArcRadius > Math.min(length, width) / 4
  ) {
    errors.push('Corner arc radius must be positive and fit inside the pitch.')
  }

  const area = markings.penaltyArea
  const goal = markings.goal
  if (!isPositive(goal.width) || !isPositive(goal.height) || !isPositive(goal.depth) || !isPositive(goal.postThickness)) {
    errors.push('Goal width, height, depth, and post thickness must be positive.')
  } else {
    if (goal.width > width) {
      errors.push('Goal width cannot exceed the pitch width.')
    }
    if (goal.depth > length / 4) {
      errors.push('Goal depth must be proportionate to the pitch length.')
    }
  }

  let penaltyAreaDepth: number | null = null
  if (area.kind === 'box') {
    if (!isPositive(area.depth) || !isPositive(area.width)) {
      errors.push('Penalty area depth and width must be positive.')
    } else {
      penaltyAreaDepth = area.depth
      if (area.width > width + EPSILON) {
        errors.push('Penalty area width cannot exceed the pitch width.')
      }
      if (area.depth > length / 4 + EPSILON) {
        errors.push('Penalty area depth must be proportionate to the pitch length.')
      }
      if (isPositive(goal.width) && area.width + EPSILON < goal.width) {
        errors.push('Penalty area must be at least as wide as the goal.')
      }
    }
  } else {
    if (!isPositive(area.radius) || !isPositive(area.joinWidth)) {
      errors.push('Futsal penalty arc radius and join width must be positive.')
    } else {
      penaltyAreaDepth = area.radius
      if (area.radius > length / 4 + EPSILON) {
        errors.push('Futsal penalty arc radius must be proportionate to the pitch length.')
      }
      if (isPositive(goal.width) && goal.width / 2 + area.radius > width / 2 + EPSILON) {
        errors.push('Futsal penalty arcs must fit across the pitch width.')
      }
      if (area.joinWidth > width) {
        errors.push('Futsal penalty area join width cannot exceed the pitch width.')
      }
    }
  }

  if (markings.goalArea) {
    if (area.kind !== 'box') {
      errors.push('A goal area is only supported with a rectangular penalty area.')
    } else if (!isPositive(markings.goalArea.depth) || !isPositive(markings.goalArea.width)) {
      errors.push('Goal area depth and width must be positive.')
    } else {
      if (penaltyAreaDepth !== null && markings.goalArea.depth >= penaltyAreaDepth) {
        errors.push('Goal area depth must be smaller than the penalty area depth.')
      }
      if (area.width > 0 && markings.goalArea.width > area.width + EPSILON) {
        errors.push('Goal area width cannot exceed the penalty area width.')
      }
    }
  }

  const mark = markings.penaltyMarkDistance
  if (mark !== null) {
    if (!isPositive(mark) || mark >= length / 2) {
      errors.push('Penalty mark must sit inside the pitch.')
    } else if (penaltyAreaDepth !== null && mark > penaltyAreaDepth + EPSILON) {
      errors.push('Penalty mark must sit inside the penalty area.')
    }
  }

  if (markings.penaltyArcRadius !== null) {
    if (area.kind !== 'box') {
      errors.push('A penalty arc is only supported with a rectangular penalty area.')
    } else if (!isPositive(markings.penaltyArcRadius) || markings.penaltyArcRadius > length / 2) {
      errors.push('Penalty arc radius must be positive and fit inside the pitch.')
    } else if (mark === null) {
      errors.push('A penalty arc requires a penalty mark.')
    } else if (markings.penaltyArcRadius <= area.depth - mark) {
      errors.push('Penalty arc must extend beyond the penalty area.')
    }
  }

  if (markings.secondPenaltyMarkDistance !== null) {
    if (!isPositive(markings.secondPenaltyMarkDistance) || markings.secondPenaltyMarkDistance >= length / 2) {
      errors.push('Second penalty mark must sit inside the pitch.')
    } else if (mark !== null && markings.secondPenaltyMarkDistance <= mark) {
      errors.push('Second penalty mark must be further out than the first penalty mark.')
    }
  }

  if (markings.secondPenaltyMarkFlankDistance !== null) {
    if (markings.secondPenaltyMarkDistance === null) {
      errors.push('Flank marks require a second penalty mark.')
    } else if (
      !isPositive(markings.secondPenaltyMarkFlankDistance) ||
      markings.secondPenaltyMarkFlankDistance * 2 >= width
    ) {
      errors.push('Second penalty mark flank distance must fit across the pitch width.')
    }
  }

  if (markings.substitutionZone) {
    if (!isPositive(markings.substitutionZone.length) || markings.substitutionZone.length > length / 2) {
      errors.push('Substitution zone length must be positive and proportionate to the pitch length.')
    }
    if (!Number.isFinite(markings.substitutionZone.clearZone) || markings.substitutionZone.clearZone < 0) {
      errors.push('Substitution zone clear zone cannot be negative.')
    }
  }

  return errors
}

/** True when both dimension and marking values are valid numbers (used before persisting). */
export function isFinitePitchConfiguration(config: PitchConfiguration): boolean {
  return Number.isFinite(config.dimensions.length) && Number.isFinite(config.dimensions.width)
}
