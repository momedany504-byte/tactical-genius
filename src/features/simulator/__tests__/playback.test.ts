import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { SimulationTransport } from '../SimulationTransport'
import { frameAtTime, formatPlaybackSpeed, runDurationSeconds, runFrameStartTimes } from '../playback'
import type { SimulationRun } from '@/domain/simulation'

describe('shared simulation playback helpers', () => {
  it('maps playhead seconds to the active engine or keyframe index', () => {
    expect(frameAtTime([0, 0.5, 1, 1.5], 0)).toBe(0)
    expect(frameAtTime([0, 0.5, 1, 1.5], 0.74)).toBe(1)
    expect(frameAtTime([0, 0.5, 1, 1.5], 1.1)).toBe(2)
    expect(frameAtTime([0, 0.5, 1, 1.5], 99)).toBe(3)
    expect(frameAtTime([0, 0.5, 1, 1.5], -5)).toBe(0)
    expect(frameAtTime([], 2)).toBe(0)
    expect(formatPlaybackSpeed(1.5)).toBe('1.5×')
  })

  it('derives start times and total playback duration for saved runs', () => {
    const run = { frames: [{ time: 0 }, { time: 0.5 }, { time: 1 }, { time: 1.5 }] } as unknown as SimulationRun
    expect(runFrameStartTimes(run)).toEqual([0, 0.5, 1, 1.5])
    expect(runDurationSeconds(run, 5)).toBe(5)
    expect(runDurationSeconds(run)).toBe(2)
    expect(runDurationSeconds(null, 5)).toBe(0)
  })

  it('renders the shared Performance/Simulator controls: play, restart, prev/next, scrub, speed and loop', () => {
    const props = {
      frameCount: 10, frameIndex: 4, positionSeconds: 2, totalDurationSeconds: 5,
      playing: false, speed: 1 as const, loop: true,
      onTogglePlay: vi.fn(), onRestart: vi.fn(), onPrevious: vi.fn(), onNext: vi.fn(),
      onSelectFrame: vi.fn(), onSpeedChange: vi.fn(), onLoopChange: vi.fn(),
      details: createElement('span', null, 'rules-1'),
    }
    const html = renderToStaticMarkup(createElement(SimulationTransport, props))
    expect(html).toContain('data-simulation-playback')
    expect(html).toContain('data-playback-toggle')
    expect(html).toContain('data-playback-restart')
    expect(html).toContain('data-playback-previous')
    expect(html).toContain('data-playback-next')
    expect(html).toContain('data-playback-loop')
    expect(html).toContain('Restart')
    expect(html).toContain('2.0 s / 5.0 s')
    expect(html).toContain('Frame 5/10')
    expect(html).toContain('rules-1')
    expect(html).toContain('Play')
    expect(html).toContain('Previous frame')
    expect(html).toContain('Next frame')
    expect(html).toContain('Simulation timeline')
    expect(html).toContain('aria-pressed="true"')
    for (const speed of ['0.5×', '1×', '1.5×', '2×']) expect(html).toContain(speed)
    expect(html).not.toContain('4×')
    const paused = renderToStaticMarkup(createElement(SimulationTransport, { ...props, playing: true }))
    expect(paused).toContain('Pause')
    expect(paused).toContain('aria-label="Pause"')
  })
})
