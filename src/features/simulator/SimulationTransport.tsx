import type { ReactNode } from 'react'
import { Pause, Play, Repeat, RotateCcw, SkipBack, SkipForward } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { PLAYBACK_SPEED_OPTIONS } from '@/config/studio'
import type { PlaybackSpeed } from '@/config/studio'
import { useLanguage } from '@/services/localization'

export interface SimulationTransportProps {
  frameCount: number
  frameIndex: number
  positionSeconds: number
  totalDurationSeconds: number
  playing: boolean
  speed: PlaybackSpeed
  loop: boolean
  onTogglePlay: () => void
  onRestart: () => void
  onPrevious: () => void
  onNext: () => void
  onSelectFrame: (index: number) => void
  onSpeedChange: (speed: PlaybackSpeed) => void
  onLoopChange: (loop: boolean) => void
  /** Optional details line (engine version, seed, etc.). */
  details?: ReactNode
  title?: string
}

/** Shared playback controls for saved Match Simulator runs and the embedded Performance Analysis player. */
export function SimulationTransport({
  frameCount, frameIndex, positionSeconds, totalDurationSeconds, playing, speed, loop,
  onTogglePlay, onRestart, onPrevious, onNext, onSelectFrame, onSpeedChange, onLoopChange, details, title,
}: SimulationTransportProps) {
  const { t } = useLanguage()
  const maxFrame = Math.max(0, frameCount - 1)
  const progress = totalDurationSeconds > 0 ? Math.min(100, Math.max(0, (positionSeconds / totalDurationSeconds) * 100)) : 0
  return <div data-simulation-playback="" data-playback-controls="" className="min-w-0 rounded-xl border border-line/80 bg-surface/60 p-3 sm:p-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0">
        <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-turf-200">{t(title ?? 'Deterministic playback')}</p>
        <p className="mt-1 font-mono text-[12px] text-ink" data-playback-position="">
          {positionSeconds.toFixed(1)} s / {totalDurationSeconds.toFixed(1)} s
          {frameCount ? <> · {t('Frame')} {frameIndex + 1}/{frameCount}</> : null}
        </p>
        {details ? <div className="mt-1 text-[10px] text-ink-subtle">{details}</div> : null}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <Button size="sm" variant="secondary" onClick={onRestart} aria-label={t('Restart')} title={t('Restart')} data-playback-restart="">
          <RotateCcw className="size-3.5" aria-hidden="true" /><span className="hidden sm:inline">{t('Restart')}</span>
        </Button>
        <Button size="sm" variant="secondary" onClick={onPrevious} disabled={frameIndex <= 0} aria-label={t('Previous frame')} title={t('Previous frame')} data-playback-previous="">
          <SkipBack className="size-3.5" aria-hidden="true" />
        </Button>
        <Button size="sm" onClick={onTogglePlay} disabled={frameCount === 0} aria-label={playing ? t('Pause') : t('Play')} data-playback-toggle="">
          {playing ? <Pause className="size-3.5" aria-hidden="true" /> : <Play className="size-3.5" aria-hidden="true" />}
          <span>{playing ? t('Pause') : t('Play')}</span>
        </Button>
        <Button size="sm" variant="secondary" onClick={onNext} disabled={frameIndex >= maxFrame} aria-label={t('Next frame')} title={t('Next frame')} data-playback-next="">
          <SkipForward className="size-3.5" aria-hidden="true" />
        </Button>
        <select
          aria-label={t('Playback speed')}
          className="h-8 rounded-lg border border-line bg-canvas/70 px-2 text-[11px] text-ink focus:border-turf-400/50"
          value={speed}
          onChange={(event) => onSpeedChange(Number(event.target.value) as PlaybackSpeed)}
        >
          {PLAYBACK_SPEED_OPTIONS.map((option) => <option key={option} value={option}>{option}×</option>)}
        </select>
        <button
          type="button"
          aria-pressed={loop}
          aria-label={t('Loop')}
          title={t('Loop')}
          data-playback-loop=""
          onClick={() => onLoopChange(!loop)}
          className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors ${loop ? 'border-turf-400/40 bg-turf-400/10 text-turf-100' : 'border-line bg-canvas/40 text-ink-muted hover:text-ink'}`}
        >
          <Repeat className="size-3.5" aria-hidden="true" /><span className="hidden sm:inline">{t('Loop')}</span>
        </button>
      </div>
    </div>
    <label className="mt-3 block text-[10px] font-semibold text-ink-subtle">
      {t('Simulation timeline')}
      <input
        aria-label={t('Simulation timeline')}
        className="mt-1.5 w-full accent-turf-400"
        type="range" min={0} max={maxFrame} step={1} value={Math.min(frameIndex, maxFrame)}
        disabled={frameCount === 0}
        onChange={(event) => onSelectFrame(Number(event.target.value))}
      />
    </label>
    <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-canvas/80" aria-hidden="true">
      <div className="h-full rounded-full bg-gradient-to-r from-turf-400 to-sky-300 transition-[width] duration-100 ease-linear" style={{ width: `${progress}%` }} />
    </div>
  </div>
}
