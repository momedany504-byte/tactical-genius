import { describe, expect, it } from 'vitest'
import { makeAnnotation } from '../annotationGeometry'
import {
  buildRenderPlan,
  drawRenderPlan,
  TELESTRATOR_COLORS,
  TELESTRATOR_HALO_COLOR,
  TELESTRATOR_ZONE_FILL_ALPHA,
} from '../renderPlan'
import {
  FALLBACK_SNAPSHOT_HEIGHT,
  FALLBACK_SNAPSHOT_WIDTH,
  planSnapshotExport,
  snapshotFilename,
} from '../snapshotPlan'
import {
  classifyMediaFile,
  formatByteSize,
  MAX_MEDIA_BYTES,
  MEDIA_ACCEPT,
  validateMediaFile,
} from '../mediaFile'
import { clampMediaTime, formatMediaTime, FRAME_STEP_SECONDS } from '../mediaTime'
import type { TelestratorAnnotation } from '../telestratorTypes'

class FakeContext2D {
  calls: string[] = []
  lineCap = ''
  lineJoin = ''
  lineWidth = 1
  strokeStyle = ''
  fillStyle = ''
  globalAlpha = 1

  save() {
    this.calls.push('save')
  }
  restore() {
    this.calls.push('restore')
  }
  beginPath() {
    this.calls.push('beginPath')
  }
  moveTo(_x: number, _y: number) {
    this.calls.push('moveTo')
  }
  lineTo(_x: number, _y: number) {
    this.calls.push('lineTo')
  }
  arc(_x: number, _y: number, _radius: number, _start: number, _end: number) {
    this.calls.push('arc')
  }
  rect(_x: number, _y: number, _width: number, _height: number) {
    this.calls.push('rect')
  }
  stroke() {
    this.calls.push('stroke')
  }
  fill() {
    this.calls.push('fill')
  }
  setLineDash(_segments: number[]) {
    this.calls.push('setLineDash')
  }
}

const arrow = makeAnnotation({
  id: 'arrow',
  kind: 'arrow',
  start: { x: 0.2, y: 0.3 },
  end: { x: 0.6, y: 0.7 },
})
const circle = makeAnnotation({
  id: 'circle',
  kind: 'circle',
  start: { x: 0.5, y: 0.5 },
  end: { x: 0.75, y: 0.5 },
})
const pass = makeAnnotation({
  id: 'pass',
  kind: 'pass',
  start: { x: 0.1, y: 0.2 },
  end: { x: 0.9, y: 0.2 },
})
const zone = makeAnnotation({
  id: 'zone',
  kind: 'zone',
  start: { x: 0.7, y: 0.8 },
  end: { x: 0.2, y: 0.25 },
})
const allAnnotations: readonly TelestratorAnnotation[] = [arrow, circle, pass, zone]

describe('snapshot export planning', () => {
  it('uses intrinsic media dimensions when they are valid', () => {
    expect(planSnapshotExport({ width: 1920, height: 1080 })).toEqual({
      width: 1920,
      height: 1080,
      fallback: false,
      mimeType: 'image/png',
    })
    expect(planSnapshotExport({ width: 1080, height: 1920 })).toMatchObject({
      width: 1080,
      height: 1920,
      fallback: false,
    })
    expect(planSnapshotExport({ width: 1280.4, height: 719.6 })).toMatchObject({
      width: 1280,
      height: 720,
      fallback: false,
    })
  })

  it('falls back to 1280x720 when either dimension is missing or invalid', () => {
    for (const source of [
      null,
      undefined,
      {},
      { width: 0, height: 1080 },
      { width: 1920, height: 0 },
      { width: -10, height: 500 },
      { width: Number.NaN, height: 1080 },
      { width: 1920, height: Number.POSITIVE_INFINITY },
    ]) {
      expect(planSnapshotExport(source)).toEqual({
        width: FALLBACK_SNAPSHOT_WIDTH,
        height: FALLBACK_SNAPSHOT_HEIGHT,
        fallback: true,
        mimeType: 'image/png',
      })
    }
    expect([FALLBACK_SNAPSHOT_WIDTH, FALLBACK_SNAPSHOT_HEIGHT]).toEqual([1280, 720])
  })

  it('builds a deterministic, safe PNG filename', () => {
    const date = new Date(2026, 0, 2, 3, 4, 5)
    expect(snapshotFilename('Match Clip (final).mp4', date)).toBe(
      'Match-Clip-final-snapshot-20260102-030405.png',
    )
    expect(snapshotFilename('', date)).toBe('telestrator-snapshot-20260102-030405.png')
    expect(snapshotFilename('لقطة المباراة.png', date)).toBe(
      'لقطة-المباراة-snapshot-20260102-030405.png',
    )
    expect(snapshotFilename('shot.jpeg', date)).toBe('shot-snapshot-20260102-030405.png')
  })
})

describe('annotation render plan', () => {
  it('scales normalized coordinates to the requested pixel canvas', () => {
    const plan = buildRenderPlan(allAnnotations, 1920, 1080)
    expect(plan.width).toBe(1920)
    expect(plan.height).toBe(1080)
    expect(plan.shapes.map((shape) => shape.kind)).toEqual(['arrow', 'circle', 'pass', 'zone'])

    const arrowShape = plan.shapes[0]
    if (!arrowShape || arrowShape.kind !== 'arrow') throw new Error('Expected arrow shape')
    expect(arrowShape.from).toEqual({ x: 0.2 * 1920, y: 0.3 * 1080 })
    expect(arrowShape.to).toEqual({ x: 0.6 * 1920, y: 0.7 * 1080 })
    expect(arrowShape.color).toBe(TELESTRATOR_COLORS.arrow)
    expect(arrowShape.headLeft).not.toEqual(arrowShape.to)
    expect(arrowShape.headRight).not.toEqual(arrowShape.to)

    const circleShape = plan.shapes[1]
    if (!circleShape || circleShape.kind !== 'circle') throw new Error('Expected circle shape')
    expect(circleShape.center).toEqual({ x: 960, y: 540 })
    expect(circleShape.radius).toBeCloseTo(0.25 * 1920)

    const passShape = plan.shapes[2]
    if (!passShape || passShape.kind !== 'pass') throw new Error('Expected pass shape')
    expect(passShape.dash[0]).toBeGreaterThan(0)
    expect(passShape.dash[1]).toBeGreaterThan(0)

    const zoneShape = plan.shapes[3]
    if (!zoneShape || zoneShape.kind !== 'zone') throw new Error('Expected zone shape')
    expect(zoneShape.rect).toEqual({ x: 0.2 * 1920, y: 0.25 * 1080, width: 0.5 * 1920, height: 0.55 * 1080 })
  })

  it('keeps a circle round in pixel space on non-square frames', () => {
    const wide = buildRenderPlan([circle], 1600, 900)
    const square = buildRenderPlan([circle], 800, 800)
    const wideCircle = wide.shapes[0]
    const squareCircle = square.shapes[0]
    if (!wideCircle || wideCircle.kind !== 'circle' || !squareCircle || squareCircle.kind !== 'circle') {
      throw new Error('Expected circle shapes')
    }
    expect(wideCircle.radius).toBeCloseTo(0.25 * 1600)
    expect(squareCircle.radius).toBeCloseTo(0.25 * 800)
    // Same normalized circle is a larger pixel radius on the wider frame.
    expect(wideCircle.radius).toBeGreaterThan(squareCircle.radius)
  })

  it('scales stroke widths with the canvas and skips degenerate shapes', () => {
    const small = buildRenderPlan(allAnnotations, 320, 180)
    const large = buildRenderPlan(allAnnotations, 1920, 1080)
    expect(small.strokeWidth).toBeGreaterThanOrEqual(2)
    expect(large.strokeWidth).toBeGreaterThan(small.strokeWidth)
    expect(large.haloWidth).toBeGreaterThan(large.strokeWidth)

    const zero = makeAnnotation({ id: 'zero', kind: 'circle', start: { x: 0.5, y: 0.5 }, end: { x: 0.5, y: 0.5 } })
    const tap = makeAnnotation({ id: 'tap', kind: 'arrow', start: { x: 0.5, y: 0.5 }, end: { x: 0.5, y: 0.5 } })
    expect(buildRenderPlan([zero, tap], 1920, 1080).shapes).toEqual([])
    expect(buildRenderPlan([], 1920, 1080).shapes).toEqual([])
    expect(buildRenderPlan(allAnnotations, 0, 0).width).toBe(1)
  })

  it('draws every shape kind through the shared executor', () => {
    const context = new FakeContext2D()
    drawRenderPlan(context as unknown as CanvasRenderingContext2D, buildRenderPlan(allAnnotations, 1280, 720))
    expect(context.calls).toContain('arc')
    expect(context.calls).toContain('rect')
    expect(context.calls).toContain('fill')
    expect(context.calls).toContain('setLineDash')
    expect(context.calls.filter((call) => call === 'stroke').length).toBeGreaterThanOrEqual(10)
    expect(context.lineCap).toBe('round')
    expect(context.lineJoin).toBe('round')
    expect(TELESTRATOR_HALO_COLOR).toContain('rgba')
    expect(TELESTRATOR_ZONE_FILL_ALPHA).toBeGreaterThan(0)

    const empty = new FakeContext2D()
    drawRenderPlan(empty as unknown as CanvasRenderingContext2D, buildRenderPlan([], 100, 100))
    expect(empty.calls).toEqual([])
  })
})

describe('client-side media validation', () => {
  it('accepts exactly the documented video and image types', () => {
    expect(MEDIA_ACCEPT).toBe('video/mp4,video/webm,image/png,image/jpeg,image/webp')
    expect(classifyMediaFile({ name: 'clip.mp4', type: 'video/mp4' })).toBe('video')
    expect(classifyMediaFile({ name: 'clip.webm', type: 'video/webm' })).toBe('video')
    expect(classifyMediaFile({ name: 'still.png', type: 'image/png' })).toBe('image')
    expect(classifyMediaFile({ name: 'still.jpg', type: 'image/jpeg' })).toBe('image')
    expect(classifyMediaFile({ name: 'still.webp', type: 'image/webp' })).toBe('image')
    expect(classifyMediaFile({ name: 'anim.gif', type: 'image/gif' })).toBeNull()
    expect(classifyMediaFile({ name: 'movie.mov', type: 'video/quicktime' })).toBeNull()
    expect(classifyMediaFile({ name: 'clip.MP4', type: '' })).toBe('video')
    expect(classifyMediaFile({ name: 'still.jpeg', type: 'application/octet-stream' })).toBe('image')
  })

  it('rejects unsupported, empty and oversized files locally', () => {
    expect(validateMediaFile({ name: 'clip.mp4', type: 'video/mp4', size: 10 })).toBeNull()
    expect(
      validateMediaFile({ name: 'clip.mp4', type: 'video/mp4', size: MAX_MEDIA_BYTES }),
    ).toBeNull()
    expect(
      validateMediaFile({ name: 'clip.mp4', type: 'video/mp4', size: MAX_MEDIA_BYTES + 1 }),
    ).toBe('too-large')
    expect(validateMediaFile({ name: 'clip.mp4', type: 'video/mp4', size: 0 })).toBe('empty')
    expect(validateMediaFile({ name: 'notes.txt', type: 'text/plain', size: 10 })).toBe('unsupported-type')
    expect(MAX_MEDIA_BYTES).toBe(200 * 1024 * 1024)
  })

  it('formats byte sizes for the loaded-media line', () => {
    expect(formatByteSize(0)).toBe('0 B')
    expect(formatByteSize(512)).toBe('512 B')
    expect(formatByteSize(1536)).toBe('1.5 KB')
    expect(formatByteSize(MAX_MEDIA_BYTES)).toBe('200 MB')
    expect(formatByteSize(Number.NaN)).toBe('0 B')
  })
})

describe('media time helpers', () => {
  it('formats times with hundredths and optional hours', () => {
    expect(formatMediaTime(0)).toBe('0:00.00')
    expect(formatMediaTime(65.5)).toBe('1:05.50')
    expect(formatMediaTime(3.276)).toBe('0:03.28')
    expect(formatMediaTime(3600.25)).toBe('1:00:00.25')
    expect(formatMediaTime(-3)).toBe('0:00.00')
    expect(formatMediaTime(Number.NaN)).toBe('0:00.00')
  })

  it('clamps seeks and frame steps to the clip duration', () => {
    expect(clampMediaTime(-1, 10)).toBe(0)
    expect(clampMediaTime(20, 10)).toBe(10)
    expect(clampMediaTime(Number.NaN, 10)).toBe(0)
    expect(clampMediaTime(5, 0)).toBe(0)
    expect(FRAME_STEP_SECONDS).toBeCloseTo(1 / 30)
  })
})
