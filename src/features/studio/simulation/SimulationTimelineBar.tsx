import { useState, useSyncExternalStore } from 'react'
import { ChevronDown, ChevronUp, Copy, Eye, EyeOff, Pause, Play, Plus, Repeat, RotateCcw, SkipBack, SkipForward, Trash2 } from 'lucide-react'
import { PLAYBACK_SPEED_OPTIONS, SIMULATION_FRAME_DURATION_MAX, SIMULATION_FRAME_DURATION_MIN } from '@/config/studio'
import type { PlaybackSpeed } from '@/config/studio'
import { SIMULATION_HOLD_MAX_SECONDS } from '@/domain'
import type { SessionWorkspace, SimulationKeyframe } from '@/domain'
import { useStudioStore } from '@/store'
import { useLanguage } from '@/services/localization'
import type { useStudioSimulation } from './useStudioSimulation'
import { cn } from '@/lib/cn'

export interface SimulationTimelineBarProps {
  simulation: ReturnType<typeof useStudioSimulation>
  workspace: SessionWorkspace
}

function frameThumbnail(frame: SimulationKeyframe) {
  const playerDots = Object.values(frame.players).slice(0, 44)
  return <svg viewBox="0 0 100 64" className="h-9 w-14 shrink-0 rounded-md border border-line/70 bg-[#0b1f16]" aria-hidden="true">
    <rect x="1" y="1" width="98" height="62" rx="4" fill="none" stroke="rgba(255,255,255,0.16)" />
    <line x1="50" y1="1" x2="50" y2="63" stroke="rgba(255,255,255,0.12)" />
    {playerDots.map(([x, y], index) => <circle key={index} cx={Math.min(97, Math.max(3, x * 100))} cy={Math.min(60, Math.max(4, y * 64))} r="2.6" fill={index % 2 === 0 ? '#3fc884' : '#75bdeb'} />)}
    <circle cx={Math.min(97, Math.max(3, frame.ball.x * 100))} cy={Math.min(60, Math.max(4, frame.ball.y * 64))} r="3" fill="#fff8e1" stroke="#111" strokeWidth="0.6" />
  </svg>
}

/** Collapsible bottom keyframe timeline for Simulation Mode. */
export function SimulationTimelineBar({ simulation, workspace }: SimulationTimelineBarProps) {
  const { t } = useLanguage()
  const [collapsed, setCollapsed] = useState(false)
  const addFrame = useStudioStore((state) => state.addSimulationFrame)
  const duplicateFrame = useStudioStore((state) => state.duplicateSimulationFrame)
  const deleteFrame = useStudioStore((state) => state.deleteSimulationFrame)
  const setDuration = useStudioStore((state) => state.setSimulationFrameDuration)
  const setHold = useStudioStore((state) => state.setSimulationFrameHold)
  const toggleDrawings = useStudioStore((state) => state.toggleSimulationDrawings)
  const frames = simulation.frames
  const activeIndex = Math.min(Math.max(0, simulation.frameIndex), Math.max(0, frames.length - 1))
  const activeFrame = frames[activeIndex] ?? null
  const liveTime = useSyncExternalStore(simulation.subscribeTime, simulation.getTime, simulation.getTime)
  const displayTime = simulation.playing ? liveTime : simulation.positionSeconds
  const hiddenCount = activeFrame?.hiddenDrawings?.length ?? 0
  const allDrawingsHidden = workspace.drawings.length > 0 && hiddenCount >= workspace.drawings.length
  const buttonBase = 'inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40'
  return <section data-timeline-bar="" data-timeline-collapsed={collapsed ? 'true' : 'false'} className="rounded-xl border border-line bg-surface/75">
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line/80 px-3 py-2.5">
      <button type="button" className="inline-flex items-center gap-2 text-[11.5px] font-semibold text-ink" aria-expanded={!collapsed} aria-label={t(collapsed ? 'Expand timeline' : 'Collapse timeline')} onClick={() => setCollapsed((value) => !value)} data-timeline-toggle="">
        {collapsed ? <ChevronUp className="size-4 text-turf-300" aria-hidden="true" /> : <ChevronDown className="size-4 text-turf-300" aria-hidden="true" />}
        <span>{t('Timeline')}</span>
        <span className="font-mono text-[10px] font-normal text-ink-subtle">{frames.length}/{60}</span>
      </button>
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" className={buttonBase + ' border-line bg-canvas/40 text-ink-muted hover:text-ink'} onClick={simulation.restart} aria-label={t('Restart')} title={t('Restart')}>
          <RotateCcw className="size-3.5" aria-hidden="true" /><span className="hidden sm:inline">{t('Restart')}</span>
        </button>
        <button type="button" className={buttonBase + ' border-line bg-canvas/40 text-ink-muted hover:text-ink'} onClick={() => simulation.selectFrame(activeIndex - 1)} disabled={activeIndex <= 0} aria-label={t('Previous frame')} title={t('Previous frame')} data-timeline-previous="">
          <SkipBack className="size-3.5" aria-hidden="true" />
        </button>
        <button type="button" className={buttonBase + ' border-turf-400/40 bg-turf-400/10 text-turf-100'} onClick={simulation.togglePlay} disabled={!frames.length} aria-label={simulation.playing ? t('Pause') : t('Play')} data-timeline-play="">
          {simulation.playing ? <Pause className="size-3.5" aria-hidden="true" /> : <Play className="size-3.5" aria-hidden="true" />}
          <span>{simulation.playing ? t('Pause') : t('Play')}</span>
        </button>
        <button type="button" className={buttonBase + ' border-line bg-canvas/40 text-ink-muted hover:text-ink'} onClick={() => simulation.selectFrame(activeIndex + 1)} disabled={activeIndex >= frames.length - 1} aria-label={t('Next frame')} title={t('Next frame')} data-timeline-next="">
          <SkipForward className="size-3.5" aria-hidden="true" />
        </button>
        <select
          aria-label={t('Playback speed')}
          className="h-9 rounded-lg border border-line bg-canvas/70 px-2 text-[11px] text-ink focus:border-turf-400/50"
          value={simulation.speed}
          onChange={(event) => simulation.setSpeed(Number(event.target.value) as PlaybackSpeed)}
        >
          {PLAYBACK_SPEED_OPTIONS.map((option) => <option key={option} value={option}>{option}×</option>)}
        </select>
        <button type="button" aria-pressed={simulation.loop} aria-label={t('Loop')} title={t('Loop')} onClick={() => simulation.setLoop(!simulation.loop)}
          className={buttonBase + (simulation.loop ? ' border-turf-400/40 bg-turf-400/10 text-turf-100' : ' border-line bg-canvas/40 text-ink-muted hover:text-ink')}>
          <Repeat className="size-3.5" aria-hidden="true" /><span className="hidden sm:inline">{t('Loop')}</span>
        </button>
      </div>
    </div>

    {collapsed ? <div className="px-3 py-2 text-[10.5px] text-ink-subtle">{t('Frame')} {activeIndex + 1}/{Math.max(1, frames.length)} · {displayTime.toFixed(1)} s / {simulation.totalDurationSeconds.toFixed(1)} s</div> : <div className="space-y-3 p-3">
      <div className="flex gap-2 overflow-x-auto pb-1" role="list" aria-label={t('Keyframes')} data-timeline-frames="">
        {frames.map((frame, index) => <button
          key={frame.id}
          type="button"
          role="listitem"
          data-simulation-frame={index}
          aria-pressed={index === activeIndex}
          aria-label={`${t('Frame')} ${index + 1}`}
          onClick={() => simulation.selectFrame(index)}
          className={cn('flex min-h-14 shrink-0 items-center gap-2 rounded-xl border px-2 py-1.5 text-start transition-colors',
            index === activeIndex ? 'border-turf-300/70 bg-turf-400/10 text-turf-100 shadow-[0_0_0_2px_rgba(63,200,132,0.16)]' : 'border-line bg-canvas/40 text-ink-muted hover:border-line-strong hover:text-ink')}
        >
          {frameThumbnail(frame)}
          <span className="grid gap-0.5">
            <span className="font-mono text-[10px] font-bold">#{index + 1}</span>
            <span className="text-[9.5px] text-ink-subtle">{frame.duration.toFixed(1)}s</span>
            {frame.hold ? <span className="text-[8.5px] text-gold-200">{frame.hold.toFixed(1)}s {t('hold')}</span> : null}
          </span>
        </button>)}
        {!frames.length ? <p className="rounded-lg border border-dashed border-line px-3 py-2 text-[11px] text-ink-subtle">{t('No keyframes yet. Add your first frame.')}</p> : null}
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" className={buttonBase + ' border-turf-400/35 bg-turf-400/10 text-turf-100'} onClick={addFrame} data-timeline-add="">
          <Plus className="size-3.5" aria-hidden="true" />{t('Add Frame')}
        </button>
        <button type="button" className={buttonBase + ' border-line bg-canvas/40 text-ink-muted hover:text-ink'} onClick={duplicateFrame} disabled={!activeFrame} data-timeline-duplicate="">
          <Copy className="size-3.5" aria-hidden="true" />{t('Duplicate Frame')}
        </button>
        <button type="button" className={buttonBase + ' border-red-400/25 bg-red-400/[0.06] text-red-200 hover:border-red-400/40'} onClick={deleteFrame} disabled={!activeFrame} data-timeline-delete="">
          <Trash2 className="size-3.5" aria-hidden="true" />{t('Delete Frame')}
        </button>
        <label className="ms-auto flex min-h-9 items-center gap-2 rounded-lg border border-line bg-canvas/40 px-2.5 text-[11px] text-ink-muted">
          <span>{t('Per-frame duration')}</span>
          <input
            aria-label={t('Per-frame duration')}
            type="number"
            min={SIMULATION_FRAME_DURATION_MIN}
            max={SIMULATION_FRAME_DURATION_MAX}
            step={0.1}
            disabled={!activeFrame}
            value={activeFrame?.duration ?? 1.5}
            onChange={(event) => setDuration(Number(event.target.value))}
            data-frame-duration=""
            className="h-7 w-16 rounded-md border border-line bg-canvas/70 px-2 text-center font-mono text-[11px] text-ink"
          />
          <span>s</span>
        </label>
        <label className="flex min-h-9 items-center gap-2 rounded-lg border border-line bg-canvas/40 px-2.5 text-[11px] text-ink-muted" title={t('Optional pause at the start of this keyframe before the move begins')}>
          <span>{t('Keyframe hold')}</span>
          <input
            aria-label={t('Keyframe hold')}
            type="number"
            min={0}
            max={Math.min(SIMULATION_HOLD_MAX_SECONDS, activeFrame?.duration ?? SIMULATION_HOLD_MAX_SECONDS)}
            step={0.1}
            disabled={!activeFrame}
            value={activeFrame?.hold ?? 0}
            onChange={(event) => setHold(Number(event.target.value))}
            data-frame-hold=""
            className="h-7 w-16 rounded-md border border-line bg-canvas/70 px-2 text-center font-mono text-[11px] text-ink"
          />
          <span>s</span>
        </label>
        <button type="button" className={buttonBase + ' border-line bg-canvas/40 text-ink-muted hover:text-ink'} onClick={toggleDrawings} disabled={!activeFrame || !workspace.drawings.length} aria-pressed={allDrawingsHidden} title={t(allDrawingsHidden ? 'Show drawings in this frame' : 'Hide drawings in this frame')} data-timeline-drawings="">
          {allDrawingsHidden ? <EyeOff className="size-3.5" aria-hidden="true" /> : <Eye className="size-3.5" aria-hidden="true" />}
          {t(allDrawingsHidden ? 'Show drawings' : 'Hide drawings')}
        </button>
      </div>

      <label className="block text-[10px] font-semibold text-ink-subtle">
        <span className="flex items-center justify-between gap-2"><span>{t('Timeline scrub')}</span><span className="font-mono">{displayTime.toFixed(2)} s / {simulation.totalDurationSeconds.toFixed(2)} s</span></span>
        <input
          aria-label={t('Timeline scrub')}
          type="range" min={0} max={Math.max(0.01, simulation.totalDurationSeconds)} step={0.01}
          value={Math.min(displayTime, simulation.totalDurationSeconds)}
          disabled={!frames.length}
          onChange={(event) => simulation.seekToTime(Number(event.target.value))}
          data-timeline-scrub=""
          className="mt-1.5 w-full accent-turf-400"
        />
      </label>
      <div className="h-1 w-full overflow-hidden rounded-full bg-canvas/80" aria-hidden="true">
        <div className="h-full rounded-full bg-gradient-to-r from-turf-400 to-sky-300 transition-[width] duration-100 ease-linear" style={{ width: `${simulation.totalDurationSeconds > 0 ? Math.min(100, (displayTime / simulation.totalDurationSeconds) * 100) : 0}%` }} />
      </div>
    </div>}
  </section>
}
