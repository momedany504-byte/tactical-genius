import { describe, expect, it } from 'vitest'
import { MATCH_FORMAT_IDS } from '../format'
import { createPitchConfiguration, validatePitchConfiguration } from '../pitch'
import type { PitchConfiguration } from '../pitch'
import { PITCH_FORMATS } from '../pitchFormats'

function expectValid(format: Parameters<typeof validatePitchConfiguration>[0], config: PitchConfiguration) {
  expect(validatePitchConfiguration(format, config)).toEqual({ valid: true, errors: [] })
}

describe('official pitch specifications', () => {
  it.each(MATCH_FORMAT_IDS)('%s has a valid official configuration by default', (format) => {
    const config = createPitchConfiguration(format)
    expect(config.standard).toBe('official')
    expectValid(format, config)
  })

  it('defines three genuinely different layouts, not one resized template', () => {
    const eleven = PITCH_FORMATS['11-a-side'].official
    const seven = PITCH_FORMATS['7-a-side'].official
    const futsal = PITCH_FORMATS['5-a-side'].official

    // Different footprint for every format.
    expect([
      `${eleven.dimensions.length}x${eleven.dimensions.width}`,
      `${seven.dimensions.length}x${seven.dimensions.width}`,
      `${futsal.dimensions.length}x${futsal.dimensions.width}`,
    ]).toEqual(['105x68', '54.86x36.58', '40x20'])

    // 11-a-side: full IFAB marking set.
    expect(eleven.markings.penaltyArea).toEqual({ kind: 'box', depth: 16.5, width: 40.32 })
    expect(eleven.markings.goalArea).toEqual({ depth: 5.5, width: 18.32 })
    expect(eleven.markings.penaltyArcRadius).toBe(9.15)
    expect(eleven.markings.goal).toMatchObject({ width: 7.32, height: 2.44 })
    expect(eleven.markings.centreCircleRadius).toBe(9.15)
    expect(eleven.markings.substitutionZone).toBeNull()

    // 7-a-side: smaller box, no goal area, no penalty arc, smaller goals.
    expect(seven.markings.penaltyArea).toEqual({ kind: 'box', depth: 9.14, width: 16.46 })
    expect(seven.markings.goalArea).toBeNull()
    expect(seven.markings.penaltyArcRadius).toBeNull()
    expect(seven.markings.penaltyMarkDistance).toBe(7.32)
    expect(seven.markings.centreCircleRadius).toBe(5.49)
    expect(seven.markings.goal).toMatchObject({ width: 3.66, height: 1.83 })
    expect(seven.markings.substitutionZone).toBeNull()

    // Futsal: quarter-circle penalty area, two penalty marks, substitution zones.
    expect(futsal.markings.penaltyArea).toEqual({ kind: 'arcs', radius: 6, joinWidth: 3.16 })
    expect(futsal.markings.goalArea).toBeNull()
    expect(futsal.markings.penaltyArcRadius).toBeNull()
    expect(futsal.markings.penaltyMarkDistance).toBe(6)
    expect(futsal.markings.secondPenaltyMarkDistance).toBe(10)
    expect(futsal.markings.secondPenaltyMarkFlankDistance).toBe(5)
    expect(futsal.markings.substitutionZone).toEqual({ length: 5, clearZone: 5 })
    expect(futsal.markings.goal).toMatchObject({ width: 3, height: 2 })
    expect(futsal.markings.centreCircleRadius).toBe(3)
    expect(futsal.markings.cornerArcRadius).toBe(0.25)
  })

  it('ignores dimension and marking overrides in official mode', () => {
    const config = createPitchConfiguration('11-a-side', {
      standard: 'official',
      dimensions: { length: 90, width: 50 },
      markings: { centreCircleRadius: 4, lineWidth: 0.5 },
    })
    expect(config.dimensions).toEqual({ length: 105, width: 68 })
    expect(config.markings.centreCircleRadius).toBe(9.15)
    expect(config.markings.lineWidth).toBe(0.12)
    expectValid('11-a-side', config)
  })

  it('returns fresh objects so callers cannot mutate shared format specs', () => {
    const first = createPitchConfiguration('7-a-side')
    first.dimensions.length = 1
    first.markings.goal.width = 99

    const second = createPitchConfiguration('7-a-side')
    expect(second.dimensions.length).toBe(54.86)
    expect(second.markings.goal.width).toBe(3.66)
    expect(PITCH_FORMATS['7-a-side'].official.markings.goal.width).toBe(3.66)
  })

  it('rejects an official configuration whose dimensions were tampered with', () => {
    const config = createPitchConfiguration('11-a-side')
    config.dimensions.length = 100
    const result = validatePitchConfiguration('11-a-side', config)
    expect(result.valid).toBe(false)
    expect(result.errors.join(' ')).toMatch(/Official 11-a-side/)
  })

  it('rejects an official configuration whose markings were tampered with', () => {
    const config = createPitchConfiguration('5-a-side')
    config.markings.centreCircleRadius = 4
    const result = validatePitchConfiguration('5-a-side', config)
    expect(result.valid).toBe(false)
    expect(result.errors.join(' ')).toMatch(/markings cannot be modified/i)
  })
})

describe('training pitch configuration', () => {
  it('allows custom dimensions inside the format bounds', () => {
    const eleven = createPitchConfiguration('11-a-side', {
      standard: 'training',
      dimensions: { length: 96, width: 60 },
    })
    expect(eleven.standard).toBe('training')
    expect(eleven.dimensions).toEqual({ length: 96, width: 60 })
    expectValid('11-a-side', eleven)

    const futsal = createPitchConfiguration('5-a-side', {
      standard: 'training',
      dimensions: { length: 32, width: 18 },
    })
    expect(futsal.dimensions).toEqual({ length: 32, width: 18 })
    expectValid('5-a-side', futsal)

    const seven = createPitchConfiguration('7-a-side', {
      standard: 'training',
      dimensions: { length: 48, width: 32 },
    })
    expect(seven.dimensions).toEqual({ length: 48, width: 32 })
    expectValid('7-a-side', seven)
  })

  it('uses format defaults when only the standard is supplied', () => {
    const official = PITCH_FORMATS['7-a-side'].official
    const training = createPitchConfiguration('7-a-side', { standard: 'training' })
    expect(training.dimensions).toEqual(official.dimensions)
    expect(training.markings).toEqual(official.markings)
    expectValid('7-a-side', training)
  })

  it('rejects dimensions outside the training bounds', () => {
    const tooShort = createPitchConfiguration('11-a-side', {
      standard: 'training',
      dimensions: { length: 60, width: 68 },
    })
    expect(validatePitchConfiguration('11-a-side', tooShort).errors.join(' ')).toMatch(/Training length/)

    const tooNarrow = createPitchConfiguration('5-a-side', {
      standard: 'training',
      dimensions: { length: 40, width: 10 },
    })
    expect(validatePitchConfiguration('5-a-side', tooNarrow).errors.join(' ')).toMatch(/Training width/)
  })

  it('allows resizing the markings of the same format family', () => {
    const config = createPitchConfiguration('11-a-side', {
      standard: 'training',
      dimensions: { length: 96, width: 60 },
      markings: {
        penaltyArea: { kind: 'box', depth: 14, width: 36 },
        goalArea: { depth: 5, width: 16 },
      },
    })
    expect(config.markings.penaltyArea).toEqual({ kind: 'box', depth: 14, width: 36 })
    expect(config.markings.goalArea).toEqual({ depth: 5, width: 16 })
    expectValid('11-a-side', config)
  })

  it('does not let training mode swap the marking family of a format', () => {
    const futsalWithBox = createPitchConfiguration('5-a-side', {
      standard: 'training',
      markings: { penaltyArea: { kind: 'box', depth: 6, width: 12 } },
    })
    const futsalErrors = validatePitchConfiguration('5-a-side', futsalWithBox)
    expect(futsalErrors.valid).toBe(false)
    expect(futsalErrors.errors.join(' ')).toMatch(/Penalty area type is fixed/)

    const sevenWithGoalArea = createPitchConfiguration('7-a-side', {
      standard: 'training',
      markings: { goalArea: { depth: 3, width: 10 } },
    })
    const sevenErrors = validatePitchConfiguration('7-a-side', sevenWithGoalArea)
    expect(sevenErrors.valid).toBe(false)
    expect(sevenErrors.errors.join(' ')).toMatch(/Goal area presence is fixed/)

    const elevenWithoutGoalArea = createPitchConfiguration('11-a-side', {
      standard: 'training',
      markings: { goalArea: null },
    })
    const elevenErrors = validatePitchConfiguration('11-a-side', elevenWithoutGoalArea)
    expect(elevenErrors.valid).toBe(false)
    expect(elevenErrors.errors.join(' ')).toMatch(/Goal area presence is fixed/)
  })
})

describe('pitch marking geometry validation', () => {
  it('rejects a centre circle that does not fit', () => {
    const config = createPitchConfiguration('7-a-side')
    config.markings.centreCircleRadius = 25
    expect(validatePitchConfiguration('7-a-side', config).errors.join(' ')).toMatch(/Centre circle/)
  })

  it('rejects a penalty mark outside the penalty area', () => {
    const config = createPitchConfiguration('7-a-side')
    if (config.markings.penaltyMarkDistance !== null) {
      config.markings.penaltyMarkDistance = 12
    }
    expect(validatePitchConfiguration('7-a-side', config).errors.join(' ')).toMatch(/Penalty mark must sit inside/)
  })

  it('rejects a penalty arc that does not extend past the penalty area', () => {
    const config = createPitchConfiguration('11-a-side')
    config.markings.penaltyArcRadius = 4
    expect(validatePitchConfiguration('11-a-side', config).errors.join(' ')).toMatch(/Penalty arc must extend/)
  })

  it('rejects a goal area deeper than the penalty area', () => {
    const config = createPitchConfiguration('11-a-side')
    config.markings.goalArea = { depth: 18, width: 18 }
    expect(validatePitchConfiguration('11-a-side', config).errors.join(' ')).toMatch(/Goal area depth/)
  })

  it('rejects futsal flank marks that fall outside the court width', () => {
    const config = createPitchConfiguration('5-a-side')
    config.markings.secondPenaltyMarkFlankDistance = 12
    expect(validatePitchConfiguration('5-a-side', config).errors.join(' ')).toMatch(/flank distance/)
  })

  it('rejects futsal arcs that cannot fit across the court width', () => {
    const config = createPitchConfiguration('5-a-side')
    config.dimensions.width = 14
    config.markings.penaltyArea = { kind: 'arcs', radius: 6, joinWidth: 3.16 }
    expect(validatePitchConfiguration('5-a-side', config).errors.join(' ')).toMatch(/Futsal penalty arcs must fit/)
  })
})
