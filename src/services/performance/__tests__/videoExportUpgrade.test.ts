import { describe, expect, it } from 'vitest'
import {
  DEFAULT_VIDEO_EXPORT_CONFIG,
  VIDEO_EXPORT_FPS,
  findDecisiveMoment,
  interpolateSimulationFrameAtTime,
  selectVideoEncodingConfig,
  slowMotionSourceTime,
  videoExportBitrate,
  videoExportDimensions,
  videoFormatLabel,
} from '../videoExport'
import type { SimulationFrame } from '@/domain/simulation'

function frame(time: number, ball: { x: number; y: number }, homeX = 10): SimulationFrame {
  return {
    tick: Math.round(time * 10),
    time,
    ball,
    possession: 'home',
    carrierId: 'home:a',
    players: [
      { id: 'home:a', x: homeX, y: 20 },
      { id: 'away:b', x: 40, y: 25 },
    ],
    hiddenDrawings: [],
  }
}

describe('video export format configuration', () => {
  it('offers Full HD and 720p dimensions for both landscape and vertical Reel', () => {
    expect(videoExportDimensions('16:9', '1080p')).toEqual({ width: 1920, height: 1080 })
    expect(videoExportDimensions('16:9', '720p')).toEqual({ width: 1280, height: 720 })
    expect(videoExportDimensions('9:16', '1080p')).toEqual({ width: 1080, height: 1920 })
    expect(videoExportDimensions('9:16', '720p')).toEqual({ width: 720, height: 1280 })
    expect(DEFAULT_VIDEO_EXPORT_CONFIG).toMatchObject({ aspect: '16:9', resolution: '1080p', slowMotion: false, titleBar: false })
  })

  it('uses 8–12 Mbps at 1080p and 4–6 Mbps at 720p', () => {
    for (const aspect of ['16:9', '9:16'] as const) {
      expect(videoExportBitrate(aspect, '1080p')).toBeGreaterThanOrEqual(8_000_000)
      expect(videoExportBitrate(aspect, '1080p')).toBeLessThanOrEqual(12_000_000)
      expect(videoExportBitrate(aspect, '720p')).toBeGreaterThanOrEqual(4_000_000)
      expect(videoExportBitrate(aspect, '720p')).toBeLessThanOrEqual(6_000_000)
    }
  })

  it('selects MP4/H.264 first and falls back to WebM VP9/AV1/VP8', () => {
    const config = selectVideoEncodingConfig({ aspect: '9:16', resolution: '720p' }, () => true)!
    expect(config).toMatchObject({
      width: 720, height: 1280, fps: VIDEO_EXPORT_FPS, bitrate: 4_500_000,
      mimeType: 'video/mp4;codecs=avc1.640033', formatLabel: 'MP4 · H.264', extension: 'mp4',
    })
    const webm = selectVideoEncodingConfig({ aspect: '16:9', resolution: '1080p' }, (mime) => mime === 'video/webm;codecs=vp9')!
    expect(webm).toMatchObject({ formatLabel: 'WebM · VP9', extension: 'webm', width: 1920, height: 1080 })
    expect(selectVideoEncodingConfig({}, () => false)).toBeNull()
    expect(videoFormatLabel('video/webm;codecs=av01')).toBe('WebM · AV1')
    expect(videoFormatLabel('video/webm;codecs=vp8')).toBe('WebM · VP8')
    expect(videoFormatLabel('video/mp4')).toBe('MP4')
  })
})

describe('Reel decisive moment and slow motion', () => {
  it('selects an explicit attacking event first, otherwise the largest ball travel', () => {
    const frames = [frame(0, { x: 10, y: 20 }), frame(0.5, { x: 30, y: 20 }), frame(1, { x: 31, y: 20 })]
    expect(findDecisiveMoment(frames)).toBe(0.5)
    expect(findDecisiveMoment(frames, [{ time: 0.25, kind: 'final-third-entry' }, { time: 0.8, kind: 'pass' }])).toBe(0.25)
    expect(findDecisiveMoment([frame(0, { x: 10, y: 20 }), frame(0.5, { x: 10.01, y: 20 })])).toBeNull()
  })

  it('slows the decisive passage, stays monotonic and re-aligns with the source end', () => {
    const slow = slowMotionSourceTime(9.5, 30, 10, 0.5, 2.4)
    const after = slowMotionSourceTime(10.5, 30, 10, 0.5, 2.4)
    expect(slow).toBeCloseTo(9.15, 8)
    expect(after).toBeCloseTo(9.65, 8)
    expect(after - slow).toBeLessThanOrEqual(0.5)
    expect(slowMotionSourceTime(30, 30, 10, 0.5, 2.4)).toBeCloseTo(30, 8)
    expect(slowMotionSourceTime(5, 30, null, 0.5, 2.4)).toBe(5)
  })
})

describe('smooth 60 fps export interpolation', () => {
  it('eases player and ball positions between saved frames for sub-frame sampling', () => {
    const frames = [frame(0, { x: 10, y: 20 }, 10), frame(1, { x: 20, y: 30 }, 20)]
    const quarter = interpolateSimulationFrameAtTime(frames, 0.25)!
    expect(quarter.players[0]!.x).toBeCloseTo(10 + 10 * 0.0625, 6)
    expect(quarter.ball.x).toBeCloseTo(10 + 10 * 0.0625, 6)
    const half = interpolateSimulationFrameAtTime(frames, 0.5)!
    expect(half.players[0]!.x).toBeCloseTo(15, 6)
    expect(half.ball.y).toBeCloseTo(25, 6)
    expect(interpolateSimulationFrameAtTime(frames, 10)!.time).toBe(1)
    expect(interpolateSimulationFrameAtTime([], 0.5)).toBeNull()
  })
})
