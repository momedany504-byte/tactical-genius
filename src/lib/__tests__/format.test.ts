import { describe, expect, it } from 'vitest'
import { formatDimensions, formatMetres, formatNumber, formatRange } from '../format'

describe('format helpers', () => {
  it('drops trailing zeroes and groups thousands', () => {
    expect(formatNumber(105)).toBe('105')
    expect(formatNumber(54.86)).toBe('54.86')
    expect(formatNumber(7.32)).toBe('7.32')
    expect(formatNumber(1200)).toBe('1,200')
  })

  it('formats metres, dimensions and ranges', () => {
    expect(formatMetres(0.12)).toBe('0.12 m')
    expect(formatDimensions(105, 68)).toBe('105 × 68 m')
    expect(formatDimensions(54.86, 36.58)).toBe('54.86 × 36.58 m')
    expect(formatRange(80, 120)).toBe('80–120')
  })
})
