import { describe, expect, it } from 'vitest'
import { getContrastText, lineupPointToWorld, playerTokenLabel, relativeLuminance, resolveTokenKit, tokenAccentForFormat, tokenLabelHeight, worldToLineupPoint } from '../playerTokens3d'

const DIMENSIONS = { length: 105, width: 68 }
const COLORS = { primary: '#2FBF7A', secondary: '#0B1F16', goalkeeper: '#F2C14E' }

describe('player token 3D mapping', () => {
  it('maps team-relative points into world space for both sides at any height', () => {
    const homeCentre = lineupPointToWorld({ x: 0.5, y: 0.5 }, 'home', DIMENSIONS)
    expect(homeCentre).toEqual({ x: 0, y: 0, z: 0 })
    const homeKeeper = lineupPointToWorld({ x: 0.05, y: 0.5 }, 'home', DIMENSIONS)
    expect(homeKeeper.x).toBeCloseTo(0.05 * 105 - 52.5, 6)
    expect(homeKeeper.z).toBeCloseTo(0, 6)
    const awayKeeper = lineupPointToWorld({ x: 0.05, y: 0.5 }, 'away', DIMENSIONS, 2.85)
    expect(awayKeeper.x).toBeCloseTo(52.5 - 0.05 * 105, 6)
    expect(awayKeeper.y).toBe(2.85)
    const homeWide = lineupPointToWorld({ x: 0.25, y: 0.1 }, 'home', DIMENSIONS)
    expect(homeWide.z).toBeCloseTo(0.1 * 68 - 34, 6)
    const awayWide = lineupPointToWorld({ x: 0.25, y: 0.1 }, 'away', DIMENSIONS)
    expect(awayWide.x).toBeCloseTo(52.5 - 0.25 * 105, 6)
    expect(awayWide.z).toBeCloseTo(34 - 0.1 * 68, 6)
  })

  it('round-trips world ground points back into team-relative slot space', () => {
    for (const side of ['home', 'away'] as const) {
      for (const point of [
        { x: 0.05, y: 0.5 },
        { x: 0.31, y: 0.18 },
        { x: 0.74, y: 0.82 },
        { x: 0.97, y: 0.03 },
      ]) {
        const world = lineupPointToWorld(point, side, DIMENSIONS)
        const back = worldToLineupPoint(world, side, DIMENSIONS)
        expect(back.x).toBeCloseTo(point.x, 6)
        expect(back.y).toBeCloseTo(point.y, 6)
      }
    }
  })

  it('keeps world-to-slot conversion independent of the height component', () => {
    const world = lineupPointToWorld({ x: 0.8, y: 0.3 }, 'away', DIMENSIONS, 2.85)
    const back = worldToLineupPoint({ x: world.x, y: 0, z: world.z }, 'away', DIMENSIONS)
    expect(back.x).toBeCloseTo(0.8, 6)
    expect(back.y).toBeCloseTo(0.3, 6)
  })

  it('reports exact format dimensions for the futsal court', () => {
    const dims = { length: 40, width: 20 }
    const home = lineupPointToWorld({ x: 0.07, y: 0.5 }, 'home', dims)
    expect(home.x).toBeCloseTo(0.07 * 40 - 20, 6)
    expect(home.z).toBeCloseTo(0, 6)
    const away = lineupPointToWorld({ x: 0.07, y: 0.5 }, 'away', dims)
    expect(away.x).toBeCloseTo(20 - 0.07 * 40, 6)
  })
})

describe('player token labels and colours', () => {
  const player = { fullName: 'Sam Strike', shirtNumber: 9 }

  it('formats label text for every label mode', () => {
    expect(playerTokenLabel(player, 'number')).toBe('#9')
    expect(playerTokenLabel(player, 'name')).toBe('Sam Strike')
    expect(playerTokenLabel(player, 'name-and-number')).toBe('#9 Sam Strike')
    expect(playerTokenLabel({ fullName: '  Leo Back ', shirtNumber: 3 }, 'name')).toBe('Leo Back')
  })

  it('computes relative luminance and readable contrast text', () => {
    expect(relativeLuminance('#000000')).toBeCloseTo(0, 6)
    expect(relativeLuminance('#ffffff')).toBeCloseTo(1, 6)
    expect(getContrastText('#ffffff')).toBe('#08130f')
    expect(getContrastText('#000000')).toBe('#f7fbf8')
    expect(getContrastText('#2FBF7A')).toBe('#08130f')
    expect(getContrastText('#0B1F16')).toBe('#f7fbf8')
    expect(getContrastText('not-a-colour')).toBe('#f7fbf8')
    expect(relativeLuminance('nope')).toBe(1)
  })

  it('selects goalkeeper kits for goalkeeper slots and goalkeepers anywhere', () => {
    expect(resolveTokenKit(COLORS, { mainPosition: 'ST' }, 'GK')).toEqual({
      shirt: '#F2C14E',
      shorts: '#0B1F16',
      goalkeeperKit: true,
    })
    expect(resolveTokenKit(COLORS, { mainPosition: 'GK' }, 'ST')).toEqual({
      shirt: '#F2C14E',
      shorts: '#0B1F16',
      goalkeeperKit: true,
    })
    expect(resolveTokenKit(COLORS, { mainPosition: 'CM' }, 'CM')).toEqual({
      shirt: '#2FBF7A',
      shorts: '#0B1F16',
      goalkeeperKit: false,
    })
  })

  it('returns a format accent colour', () => {
    expect(tokenAccentForFormat('5-a-side')).not.toBe(tokenAccentForFormat('11-a-side'))
    expect(tokenAccentForFormat('7-a-side')).not.toBe(tokenAccentForFormat('11-a-side'))
  })

  it('lifts hovered or selected labels and bumps hitbox constants for the enlarged tokens', () => {
    expect(tokenLabelHeight(true)).toBeGreaterThan(tokenLabelHeight(false))
    expect(tokenLabelHeight()).toBeCloseTo(2.85, 5)
  })
})
