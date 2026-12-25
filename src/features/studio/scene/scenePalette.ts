import type { MatchFormatId } from '@/domain'
import type { SurfaceBand } from './pitchGeometry3d'

/**
 * Visual identity of each 3D environment. Kept as plain data so the colours,
 * mowing patterns and lighting moods are easy to review and adjust.
 *
 * - 11-a-side: evening match under floodlights on a deeply striped natural pitch.
 * - 7-a-side: brighter afternoon mini-soccer pitch with lighter, warmer grass.
 * - Futsal: warm timber court inside a cool, dark indoor arena.
 */
export interface ScenePalette {
  venue: 'outdoor' | 'indoor'
  /** Deep night sky above the stadium bowl. */
  background: string
  skyZenith: string
  skyHorizon: string
  fogColor: string
  /** Linear fog falloffs kept for reference; the live scene uses exponential fog. */
  fogNear: number
  fogFar: number
  /** Exponential fog density; tuned so the perimeter melts into the horizon. */
  fogDensity: number
  /** Ground beyond the apron: stadium surround (outdoor) or arena floor (indoor). */
  ground: string
  apron: string
  stand: string
  standShadow: string
  boundary: string
  boardGlow: string
  roofGlow: string
  floodlightGlow: string
  floodlightWarm: string
  boardColors: readonly [string, string]
  seatColors: readonly [string, string, string]
  fieldBands: readonly [string, string]
  line: string
  accent: string
  goalFrame: string
  net: string
  flagPole: string
  flagCloth: string
  hemisphereSky: string
  hemisphereGround: string
  hemisphereIntensity: number
  sunColor: string
  fillColor: string
  sunIntensity: number
  fillIntensity: number
  rimColor: string
  rimIntensity: number
  ambientIntensity: number
  exposure: number
}

export const SCENE_PALETTES: Record<MatchFormatId, ScenePalette> = {
  '11-a-side': {
    venue: 'outdoor',
    background: '#060b0e',
    skyZenith: '#03070a',
    skyHorizon: '#0e1a20',
    fogColor: '#0b1115',
    fogNear: 165,
    fogFar: 380,
    fogDensity: 0.0034,
    ground: '#0a2017',
    apron: '#1a5e38',
    stand: '#263a31',
    standShadow: '#0a1317',
    boundary: '#10241c',
    boardGlow: '#194b35',
    roofGlow: '#d7e9df',
    floodlightGlow: '#a9c9e8',
    floodlightWarm: '#f0d9ad',
    boardColors: ['#10251e', '#172c24'],
    seatColors: ['#244b3a', '#315b45', '#253f3a'],
    fieldBands: ['#1c7442', '#23854c'],
    line: '#f3f8f4',
    accent: '#e8c468',
    goalFrame: '#f4f7f5',
    net: '#dcebe2',
    flagPole: '#eef3f0',
    flagCloth: '#e8c468',
    hemisphereSky: '#cfe6ff',
    hemisphereGround: '#1f3a2a',
    hemisphereIntensity: 0.62,
    sunColor: '#fff1d6',
    fillColor: '#a8d7ff',
    sunIntensity: 2.05,
    fillIntensity: 0.4,
    rimColor: '#82b6d8',
    rimIntensity: 0.32,
    ambientIntensity: 0.3,
    exposure: 1.05,
  },
  '7-a-side': {
    venue: 'outdoor',
    background: '#071016',
    skyZenith: '#04090d',
    skyHorizon: '#0f1d24',
    fogColor: '#0b151b',
    fogNear: 110,
    fogFar: 260,
    fogDensity: 0.0042,
    ground: '#123121',
    apron: '#2c7f47',
    stand: '#32433a',
    standShadow: '#0b1518',
    boundary: '#15291d',
    boardGlow: '#275d35',
    roofGlow: '#e4f0df',
    floodlightGlow: '#c3dbef',
    floodlightWarm: '#f5dbad',
    boardColors: ['#13281d', '#1b3523'],
    seatColors: ['#315a3c', '#426447', '#354d42'],
    fieldBands: ['#3b9c56', '#48ad61'],
    line: '#f7fbf8',
    accent: '#e8c468',
    goalFrame: '#f7f9f8',
    net: '#e4efe8',
    flagPole: '#f0f4f2',
    flagCloth: '#f3d68f',
    hemisphereSky: '#dcefff',
    hemisphereGround: '#2f4d2c',
    hemisphereIntensity: 0.74,
    sunColor: '#fff3d2',
    fillColor: '#d5eeff',
    sunIntensity: 2.1,
    fillIntensity: 0.44,
    rimColor: '#9dc6dc',
    rimIntensity: 0.34,
    ambientIntensity: 0.34,
    exposure: 1.08,
  },
  '5-a-side': {
    venue: 'indoor',
    background: '#050b10',
    skyZenith: '#020609',
    skyHorizon: '#0a161c',
    fogColor: '#08141a',
    fogNear: 75,
    fogFar: 210,
    fogDensity: 0.0068,
    ground: '#081a20',
    apron: '#0e3b46',
    stand: '#1b3035',
    standShadow: '#071015',
    boundary: '#0b2229',
    boardGlow: '#1b6973',
    roofGlow: '#c9edf2',
    floodlightGlow: '#b7e7ef',
    floodlightWarm: '#f5dcae',
    boardColors: ['#0b242c', '#12333b'],
    seatColors: ['#1d4650', '#285661', '#243c49'],
    fieldBands: ['#b47f45', '#bd8a50'],
    line: '#f5eddc',
    accent: '#e8c468',
    goalFrame: '#f2ede2',
    net: '#e6ddd0',
    flagPole: '#eef3f0',
    flagCloth: '#e8c468',
    hemisphereSky: '#e2f3ff',
    hemisphereGround: '#3a2a1c',
    hemisphereIntensity: 0.84,
    sunColor: '#fff0d8',
    fillColor: '#95dce6',
    sunIntensity: 1.85,
    fillIntensity: 0.36,
    rimColor: '#9bdbe4',
    rimIntensity: 0.36,
    ambientIntensity: 0.38,
    exposure: 1.08,
  },
}

/** Number of alternating mowing / plank bands across the pitch length. */
export const FIELD_BAND_COUNTS: Record<MatchFormatId, number> = {
  '11-a-side': 20,
  '7-a-side': 12,
  '5-a-side': 20,
}

export function getScenePalette(format: MatchFormatId): ScenePalette {
  return SCENE_PALETTES[format]
}

/** Alternating band geometry inputs for the playing surface. */
export function buildFieldBands(format: MatchFormatId, length: number): SurfaceBand[] {
  const count = FIELD_BAND_COUNTS[format]
  const [first, second] = SCENE_PALETTES[format].fieldBands
  const bands: SurfaceBand[] = []
  for (let index = 0; index < count; index += 1) {
    bands.push({
      startX: (length * index) / count,
      endX: (length * (index + 1)) / count,
      color: index % 2 === 0 ? first : second,
    })
  }
  return bands
}
