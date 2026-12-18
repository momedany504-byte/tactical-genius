import { describe, expect, it } from 'vitest'
import {
  clampToPitch,
  formationPointToGlobal,
  globalPointToFormation,
  metersToNormalized,
  normalizedToMeters,
} from '../coordinates'

const PITCH_105_68 = { length: 105, width: 68 }

describe('team-relative coordinate mapping', () => {
  it('keeps home coordinates unchanged (home attacks left → right)', () => {
    expect(formationPointToGlobal({ x: 0.25, y: 0.1 }, 'home')).toEqual({ x: 0.25, y: 0.1 })
    expect(formationPointToGlobal({ x: 0, y: 0.5 }, 'home')).toEqual({ x: 0, y: 0.5 })
    expect(formationPointToGlobal({ x: 1, y: 0.5 }, 'home')).toEqual({ x: 1, y: 0.5 })
  })

  it('rotates away coordinates 180° (away attacks right → left)', () => {
    expect(formationPointToGlobal({ x: 0.25, y: 0.1 }, 'away')).toEqual({ x: 0.75, y: 0.9 })
    // Away's own goal line maps to the global right goal line.
    expect(formationPointToGlobal({ x: 0, y: 0.5 }, 'away')).toEqual({ x: 1, y: 0.5 })
    // Away's opponent goal line maps to the global left goal line.
    expect(formationPointToGlobal({ x: 1, y: 0.5 }, 'away')).toEqual({ x: 0, y: 0.5 })
  })

  it('keeps both teams facing each other at the same global x on the halfway line', () => {
    const home = formationPointToGlobal({ x: 0.5, y: 0.3 }, 'home')
    const away = formationPointToGlobal({ x: 0.5, y: 0.7 }, 'away')
    expect(home.x).toBeCloseTo(away.x, 10)
    expect(home.y).toBeCloseTo(away.y, 10)
  })

  it('round-trips global ↔ formation coordinates for both sides', () => {
    const points = [
      { x: 0.12, y: 0.34 },
      { x: 0.5, y: 0.5 },
      { x: 0.93, y: 0.87 },
    ]
    for (const side of ['home', 'away'] as const) {
      for (const point of points) {
        const global = formationPointToGlobal(point, side)
        const back = globalPointToFormation(global, side)
        expect(back.x).toBeCloseTo(point.x, 10)
        expect(back.y).toBeCloseTo(point.y, 10)
      }
    }
  })
})

describe('metre conversion and clamping', () => {
  it('scales normalised points into pitch metres', () => {
    expect(normalizedToMeters({ x: 0.5, y: 0.25 }, PITCH_105_68)).toEqual({ x: 52.5, y: 17 })
    expect(normalizedToMeters({ x: 0, y: 1 }, PITCH_105_68)).toEqual({ x: 0, y: 68 })
  })

  it('round-trips metres back to normalised coordinates', () => {
    const normalised = { x: 0.73, y: 0.41 }
    const metres = normalizedToMeters(normalised, PITCH_105_68)
    const back = metersToNormalized(metres, PITCH_105_68)
    expect(back.x).toBeCloseTo(normalised.x, 10)
    expect(back.y).toBeCloseTo(normalised.y, 10)
  })

  it('clamps out-of-bounds coordinates to the playable pitch', () => {
    expect(clampToPitch({ x: -0.3, y: 1.6 })).toEqual({ x: 0, y: 1 })
    expect(clampToPitch({ x: 0.4, y: 0.6 })).toEqual({ x: 0.4, y: 0.6 })
  })
})
