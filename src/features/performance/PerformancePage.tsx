import { useEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore } from 'react'
import { Link } from 'react-router-dom'
import { Activity, BarChart3, Download, Layers3, Route, Users } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { PageHeader } from '@/components/ui/PageHeader'
import { SectionHeader } from '@/components/ui/SectionHeader'
import { getButtonClassName } from '@/components/ui/buttonStyles'
import { MATCH_FORMATS } from '@/domain'
import { useDocumentTitle } from '@/hooks/useDocumentTitle'
import { currentProject, syncCurrentProjectToCloud, useProjectStore } from '@/store/projectStore'
import { useStudioStore } from '@/store/studioStore'
import { downloadBlob } from '@/services/export/download'
import { deleteSimulationScenario, listSimulationScenarios, loadSimulation } from '@/services/simulation/storage'
import { getLocalScopeKey, scopeForKey, subscribeLocalScope } from '@/services/persistence/scope'
import type { CompletedPerformanceRun } from '@/services/performance/summary'
import { buildPerformanceReport } from '@/services/performance/report'
import { EmbeddedPerformancePlayer } from './EmbeddedPerformancePlayer'
import { SimulationSourceBadge } from '@/features/simulator/SimulationSourceBadge'
import { simulationSourceFor } from '@/services/simulation/studioKeyframes'
import {
  initialVideoExportState,
  isSimulationVideoSupported,
  recordSimulationVideo,
  SimulationVideoError,
  videoExportReducer,
} from '@/services/performance/videoExport'
import { useLanguage } from '@/services/localization'
import { trackEvent } from '@/lib/analytics'
import { DEFAULT_CAMERA_PRESET } from '@/config/studio'
import type { CameraPresetId } from '@/config/studio'
import type { SimulationFrame } from '@/domain/simulation'
import {
  DEFAULT_VIDEO_EXPORT_CONFIG,
  VIDEO_ASPECT_OPTIONS,
  VIDEO_RESOLUTION_OPTIONS,
  findDecisiveMoment,
  interpolateSimulationFrameAtTime,
  selectVideoEncodingConfig,
} from '@/services/performance/videoExport'
import type { VideoExportConfig } from '@/services/performance/videoExport'

interface StoredScenario { scenario: CompletedPerformanceRun['scenario']; hasRun: boolean }
interface RunsLoadState { scopeKey: string; runs: CompletedPerformanceRun[]; error: string }
interface DeleteTarget { scopeKey: string; id: string; name: string }
interface PendingExport { scopeKey: string; runId: string; config: VideoExportConfig }
const EMPTY_RUNS: CompletedPerformanceRun[] = []

export function PerformancePage() {
  useDocumentTitle('Performance Analysis')
  const { t } = useLanguage()
  const scopeKey = useSyncExternalStore(subscribeLocalScope, getLocalScopeKey, getLocalScopeKey)
  const scope = useMemo(() => scopeForKey(scopeKey), [scopeKey])
  const activeSession = useStudioStore((state) => state.session)
  const squads = useStudioStore((state) => state.squads)
  const formations = useStudioStore((state) => state.customFormations)
  const sessions = useProjectStore((state) => state.sessions)
  const [runsLoad, setRunsLoad] = useState<RunsLoadState | null>(null)
  // Loading, errors and run data are tied to the rendered scope, so switching accounts or workspaces never exposes stale runs.
  const loadedRuns = runsLoad?.scopeKey === scopeKey ? runsLoad : null
  const loading = loadedRuns === null
  const runs = loadedRuns?.runs ?? EMPTY_RUNS
  const error = loadedRuns?.error ?? ''
  const [reviewScenarioId, setReviewScenarioId] = useState('')
  const [reviewCamera, setReviewCamera] = useState<CameraPresetId>(DEFAULT_CAMERA_PRESET)
  const [exportState, dispatchExport] = useReducer(videoExportReducer, initialVideoExportState)
  const [exportScopeKey, setExportScopeKey] = useState('')
  const activeExportState = exportScopeKey === scopeKey ? exportState : initialVideoExportState
  const [pendingExport, setPendingExport] = useState<PendingExport | null>(null)
  const pendingExportRunId = pendingExport?.scopeKey === scopeKey ? pendingExport.runId : null
  const pendingExportConfig = pendingExport?.scopeKey === scopeKey ? pendingExport.config : null
  const [exportFrameIndex, setExportFrameIndex] = useState(0)
  const [exportRenderFrame, setExportRenderFrame] = useState<SimulationFrame | null>(null)
  const [videoConfig, setVideoConfig] = useState<VideoExportConfig>(() => ({ ...DEFAULT_VIDEO_EXPORT_CONFIG }))
  const [videoMessage, setVideoMessage] = useState<{ scopeKey: string; text: string } | null>(null)
  const activeVideoMessage = videoMessage?.scopeKey === scopeKey ? videoMessage.text : ''
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null)
  const activeDeleteTarget = deleteTarget?.scopeKey === scopeKey ? deleteTarget : null
  const [deleting, setDeleting] = useState<{ scopeKey: string; id: string } | null>(null)
  const deletingId = deleting?.scopeKey === scopeKey ? deleting.id : null
  const [deleteError, setDeleteError] = useState('')
  const exportAbortRef = useRef<AbortController | null>(null)
  const scopeKeyRef = useRef(scopeKey)
  const encodingPreview = useMemo(
    () => selectVideoEncodingConfig({ aspect: videoConfig.aspect, resolution: videoConfig.resolution }),
    [videoConfig.aspect, videoConfig.resolution],
  )

  useEffect(() => { scopeKeyRef.current = scopeKey }, [scopeKey])

  useEffect(() => {
    let active = true
    void (async () => {
      try {
        const scenarios = await listSimulationScenarios(scope) as StoredScenario[]
        const completed = await Promise.all(scenarios.filter((item) => item.hasRun).map(async ({ scenario }) => {
          const saved = await loadSimulation(scenario.id, scope)
          return saved.run ? { scenario: saved.scenario, run: saved.run } : null
        }))
        if (!active) return
        const validRuns = completed.filter((item): item is CompletedPerformanceRun => item !== null)
        setRunsLoad({ scopeKey, runs: validRuns, error: '' })
      } catch (loadError) {
        if (active) {
          setRunsLoad({
            scopeKey,
            runs: EMPTY_RUNS,
            error: loadError instanceof Error ? loadError.message : 'Saved simulation runs could not be loaded.',
          })
        }
      }
    })()
    return () => { active = false }
  }, [scope, scopeKey])

  // Leaving a scope aborts any recording and clears transient controls owned by the previous scope.
  useEffect(() => () => {
    exportAbortRef.current?.abort()
    exportAbortRef.current = null
    setPendingExport(null)
    setExportScopeKey('')
    setExportFrameIndex(0)
    setExportRenderFrame(null)
    setVideoMessage(null)
    setDeleteTarget(null)
    setDeleting(null)
    setDeleteError('')
  }, [scopeKey])

  const activeFormatName = MATCH_FORMATS[activeSession.activeFormat].name
  const reviewRun = runs.find((item) => item.scenario.id === reviewScenarioId) ?? runs[0] ?? null
  const exportReport = () => downloadBlob(new Blob([buildPerformanceReport(currentProject(), runs)], { type: 'text/html;charset=utf-8' }), 'tactical-genius-performance-report.html')
  const requestVideoExport = (runItem: CompletedPerformanceRun) => {
    if (activeExportState.status === 'exporting') return
    setVideoMessage(null)
    setExportScopeKey(scopeKey)
    dispatchExport({ type: 'start', runId: runItem.scenario.id })
    if (!isSimulationVideoSupported()) {
      dispatchExport({ type: 'fail', reason: 'unsupported' })
      return
    }
    setReviewScenarioId(runItem.scenario.id)
    setPendingExport({ scopeKey, runId: runItem.scenario.id, config: { ...videoConfig } })
  }
  useEffect(() => {
    if (!pendingExportRunId || !pendingExportConfig || loading) return
    const runItem = runs.find((entry) => entry.scenario.id === pendingExportRunId)
    if (!runItem) {
      // eslint-disable-next-line react/set-state-in-effect
      setPendingExport(null)
      dispatchExport({ type: 'fail', reason: 'recording-failed' })
      return
    }
    if (reviewRun?.scenario.id !== pendingExportRunId) return
    const recordedScopeKey = scopeKey
    const exportConfig = pendingExportConfig
    let cancelled = false
    let frame = 0
    let attempts = 0
    const start = () => {
      if (cancelled) return
      const container = document.querySelector(`[data-performance-review-run="${pendingExportRunId}"]`)
      const canvas = container?.querySelector('canvas') as HTMLCanvasElement | null
      if (!canvas || !container) {
        if (attempts++ < 180) frame = requestAnimationFrame(start)
        else {
          setPendingExport(null)
          dispatchExport({ type: 'fail', reason: 'recording-failed' })
        }
        return
      }
      setPendingExport(null)
      void (async () => {
        const controller = new AbortController()
        exportAbortRef.current = controller
        setExportFrameIndex(0)
        setExportRenderFrame(runItem.run.frames[0] ?? null)
        const decisive = exportConfig.aspect === '9:16' && exportConfig.slowMotion
          ? findDecisiveMoment(runItem.run.frames, runItem.run.events)
          : null
        try {
          const result = await recordSimulationVideo({
            canvas,
            frameTimes: runItem.run.frames.map((entry) => entry.time),
            sourceDurationSeconds: runItem.run.durationSeconds ?? runItem.scenario.duration,
            scenarioName: runItem.scenario.name,
            signal: controller.signal,
            labelsRoot: container,
            aspect: exportConfig.aspect,
            resolution: exportConfig.resolution,
            slowMotion: exportConfig.aspect === '9:16' && exportConfig.slowMotion,
            decisiveTimeSeconds: decisive,
            titleBar: exportConfig.aspect === '9:16' && exportConfig.titleBar,
            title: exportConfig.title.trim() || runItem.scenario.name,
            reelFocus: (index) => {
              const simFrame = runItem.run.frames[index]
              if (!simFrame) return null
              const canvasRect = canvas.getBoundingClientRect()
              if (canvasRect.width <= 0 || canvasRect.height <= 0) return null
              const samples = []
              for (const node of container.querySelectorAll<HTMLElement>('[data-player-token]')) {
                const host = node.closest<HTMLElement>('.tg-token-label')
                if (host?.style.visibility === 'hidden') continue
                const key = `${node.dataset.side}:${node.dataset.slotId}`
                const player = simFrame.players.find((entry) => entry.id === key)
                if (!player) continue
                const rect = node.getBoundingClientRect()
                samples.push({
                  pitchX: player.x,
                  pitchY: player.y,
                  screenX: (rect.left + rect.width / 2 - canvasRect.left) / canvasRect.width,
                  screenY: (rect.top + rect.height / 2 - canvasRect.top) / canvasRect.height,
                })
              }
              return {
                ball: { x: simFrame.ball.x, y: simFrame.ball.y },
                samples,
                fallback: { x: 0.5, y: 0.5 },
              }
            },
            onFrame: (index, sourceTime) => {
              if (scopeKeyRef.current !== recordedScopeKey) return
              setExportFrameIndex(index)
              if (typeof sourceTime === 'number') {
                setExportRenderFrame(interpolateSimulationFrameAtTime(runItem.run.frames, sourceTime))
              }
            },
            onProgress: (progress) => {
              if (scopeKeyRef.current === recordedScopeKey) dispatchExport({ type: 'progress', progress })
            },
          })
          if (scopeKeyRef.current !== recordedScopeKey) return
          downloadBlob(result.blob, result.filename)
          dispatchExport({ type: 'finish', filename: result.filename })
          trackEvent('export_video', { surface: 'performance', format: runItem.scenario.workspace.format })
          setVideoMessage({ scopeKey: recordedScopeKey, text: result.filename })
        } catch (exportError) {
          if (scopeKeyRef.current !== recordedScopeKey) return
          const reason = exportError instanceof SimulationVideoError ? exportError.code : 'recording-failed'
          if (reason === 'cancelled') dispatchExport({ type: 'reset' })
          else dispatchExport({ type: 'fail', reason })
        } finally {
          if (exportAbortRef.current === controller) {
            exportAbortRef.current = null
            if (scopeKeyRef.current === recordedScopeKey) {
              setExportFrameIndex(0)
              setExportRenderFrame(null)
            }
          }
        }
      })()
    }
    frame = requestAnimationFrame(start)
    return () => {
      cancelled = true
      cancelAnimationFrame(frame)
    }
  }, [pendingExportRunId, pendingExportConfig, reviewRun, runs, loading, scopeKey])
  const videoError = activeExportState.status === 'error'
    ? activeExportState.reason === 'unsupported'
      ? t('This browser cannot record video. Try Chrome or Edge on desktop.')
      : activeExportState.reason === 'cancelled' ? '' : t('The video could not be recorded. Please try again.')
    : ''

  const requestDeleteRun = (runItem: CompletedPerformanceRun) => {
    if (deletingId) return
    setDeleteError('')
    setDeleteTarget({ scopeKey, id: runItem.scenario.id, name: runItem.scenario.name })
  }
  const cancelDeleteRun = () => {
    if (deletingId) return
    setDeleteError('')
    setDeleteTarget(null)
  }
  const confirmDeleteRun = async () => {
    if (!activeDeleteTarget || deletingId) return
    const { id } = activeDeleteTarget
    setDeleting({ scopeKey, id })
    setDeleteError('')
    try {
      await deleteSimulationScenario(id, scope)
    } catch {
      if (scopeKeyRef.current === scopeKey) {
        setDeleting(null)
        setDeleteError(t('The saved run could not be deleted. Please try again.'))
      }
      return
    }
    syncCurrentProjectToCloud()
    if (scopeKeyRef.current !== scopeKey) return
    // Stop and clear any recording tied to the run being removed before its canvas unmounts.
    if (activeExportState.status !== 'idle' && activeExportState.runId === id) {
      if (activeExportState.status === 'exporting') exportAbortRef.current?.abort()
      dispatchExport({ type: 'reset' })
      setVideoMessage(null)
      setExportFrameIndex(0)
      setExportRenderFrame(null)
    }
    if (pendingExportRunId === id) setPendingExport(null)
    setRunsLoad((current) => current && current.scopeKey === scopeKey ? { ...current, runs: current.runs.filter((item) => item.scenario.id !== id) } : current)
    setReviewScenarioId((selected) => selected === id ? runs.find((item) => item.scenario.id !== id)?.scenario.id ?? '' : selected)
    setDeleting(null)
    setDeleteTarget(null)
  }

  return <div className="mx-auto w-full max-w-[1240px] px-5 py-6 sm:px-8 sm:py-8 lg:px-10 lg:py-10"><div className="space-y-5 sm:space-y-6">
    <PageHeader eyebrow="Intelligence · real data only" title="Performance Analysis" icon={BarChart3} description="Watch, review and export completed saved simulation runs from this browser." meta={<div className="flex flex-wrap gap-2"><Badge tone="turf">{runs.length} completed run{runs.length === 1 ? '' : 's'}</Badge><Badge tone="neutral">{activeFormatName} workspace</Badge></div>} />

    <section aria-label="Active workspace context" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5"><ContextCard icon={Layers3} label="Active session" value={activeSession.name} source="Coach-entered workspace" /><ContextCard icon={Route} label="Active format" value={activeFormatName} source="Active session workspace" /><ContextCard icon={Layers3} label="Saved sessions" value={String(sessions.length)} source="Local project library" /><ContextCard icon={Users} label="Saved squads" value={String(squads.length)} source="Local project library" /><ContextCard icon={Activity} label="Custom formations" value={String(formations.length)} source="Local project library" /></section>

    {error ? <Card role="alert" className="border-danger/30 p-4 text-[12px] text-danger">{error} <Link className="underline" to="/simulator">Open Match Simulator</Link></Card> : null}

    {loading ? <Card className="p-5 text-[12px] text-ink-muted" aria-live="polite">Loading saved simulation runs…</Card> : runs.length === 0 ? <EmptyAnalysis /> : <>
      <Card className="min-w-0 p-4 sm:p-5" data-performance-saved-simulations="">
        <SectionHeader eyebrow="Saved simulations" title="Watch, download or delete a saved run" headingLevel="h2" description="Play a saved run here, export a 30-second video of the simulation, or delete a run you no longer need. Short runs loop; longer runs are smoothly compressed to fit." />
        <div data-video-export-options="" className="mt-4 rounded-xl border border-line bg-canvas/35 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] font-semibold text-ink">{t('Video export')}</p>
            <p data-video-export-format="" className="font-mono text-[9.5px] text-turf-200">
              {encodingPreview
                ? `${encodingPreview.width}×${encodingPreview.height} · ${encodingPreview.fps} fps · ${(encodingPreview.bitrate / 1_000_000).toFixed(1)} Mbps · ${encodingPreview.formatLabel}`
                : t('Video recording is not available in this browser.')}
            </p>
          </div>
          <div className="mt-2.5 flex flex-wrap items-end gap-x-4 gap-y-2.5">
            <div role="group" aria-label={t('Aspect ratio')} className="flex items-center gap-1">
              <span className="me-1 text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-subtle">{t('Aspect')}</span>
              {VIDEO_ASPECT_OPTIONS.map((option) => <button key={option.value} type="button"
                aria-pressed={videoConfig.aspect === option.value} data-video-aspect={option.value}
                disabled={activeExportState.status === 'exporting'}
                onClick={() => setVideoConfig((current) => ({ ...current, aspect: option.value, slowMotion: option.value === '9:16' ? current.slowMotion : false, titleBar: option.value === '9:16' ? current.titleBar : false }))}
                className={`inline-flex h-8 items-center rounded-lg border px-2.5 text-[10.5px] font-semibold disabled:opacity-45 ${videoConfig.aspect === option.value ? 'border-turf-400/45 bg-turf-400/10 text-turf-100' : 'border-line text-ink-muted hover:text-ink'}`}>
                {t(option.label)}
              </button>)}
            </div>
            <div role="group" aria-label={t('Video quality')} className="flex items-center gap-1">
              <span className="me-1 text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-subtle">{t('Quality')}</span>
              {VIDEO_RESOLUTION_OPTIONS.map((option) => <button key={option.value} type="button"
                aria-pressed={videoConfig.resolution === option.value} data-video-resolution={option.value}
                disabled={activeExportState.status === 'exporting'}
                onClick={() => setVideoConfig((current) => ({ ...current, resolution: option.value }))}
                className={`inline-flex h-8 items-center rounded-lg border px-2.5 text-[10.5px] font-semibold disabled:opacity-45 ${videoConfig.resolution === option.value ? 'border-turf-400/45 bg-turf-400/10 text-turf-100' : 'border-line text-ink-muted hover:text-ink'}`}>
                {t(option.label)}
              </button>)}
            </div>
            {videoConfig.aspect === '9:16' ? <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] text-ink-muted">
              <label className="flex min-h-8 cursor-pointer items-center gap-1.5">
                <input type="checkbox" checked={videoConfig.slowMotion} disabled={activeExportState.status === 'exporting'}
                  onChange={(event) => setVideoConfig((current) => ({ ...current, slowMotion: event.target.checked }))}
                  data-video-slow-motion="" className="size-3.5 accent-emerald-400" />
                {t('Slow motion around key moment')}
              </label>
              <label className="flex min-h-8 cursor-pointer items-center gap-1.5">
                <input type="checkbox" checked={videoConfig.titleBar} disabled={activeExportState.status === 'exporting'}
                  onChange={(event) => setVideoConfig((current) => ({ ...current, titleBar: event.target.checked }))}
                  data-video-title-bar="" className="size-3.5 accent-emerald-400" />
                {t('Top title bar')}
              </label>
              {videoConfig.titleBar ? <input value={videoConfig.title} disabled={activeExportState.status === 'exporting'}
                onChange={(event) => setVideoConfig((current) => ({ ...current, title: event.target.value }))}
                aria-label={t('Title bar text (optional)')} placeholder={t('Title bar text (optional)')} maxLength={64}
                data-video-title="" className="h-8 min-w-44 flex-1 rounded-lg border border-line bg-canvas/70 px-2.5 text-[10.5px] text-ink outline-none focus:border-turf-400/50" /> : null}
            </div> : null}
          </div>
        </div>
        <ul className="mt-3 divide-y divide-line/70">
          {runs.map((runItem) => {
            const { scenario, run } = runItem
            const exportingThis = activeExportState.status === 'exporting' && activeExportState.runId === scenario.id
            return <li key={scenario.id} data-performance-run={scenario.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <div className="min-w-0">
                <p className="truncate text-[12px] font-semibold text-ink">{scenario.name}</p>
                <p className="text-[10px] text-ink-subtle">{MATCH_FORMATS[scenario.workspace.format].name} · {run.frames.length} frames · {run.durationSeconds ?? scenario.duration}s · {run.engineVersion}</p>
                <SimulationSourceBadge className="mt-1" source={simulationSourceFor(scenario, run)} />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant="secondary" onClick={() => { setReviewScenarioId(scenario.id); document.getElementById('performance-review-player')?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }}>{t('Watch')}</Button>
                <Button size="sm" onClick={() => requestVideoExport(runItem)} disabled={activeExportState.status === 'exporting'} data-download-video={scenario.id} aria-label={t('Download Video (30s)')} title={`${t('Download Video (30s)')}: ${scenario.name}`}>
                  <Download className="size-3.5" aria-hidden="true" />
                  {exportingThis ? `${t('Recording…')} ${Math.round(activeExportState.progress * 100)}%` : t('Download Video (30s)')}
                </Button>
                <Button size="sm" variant="danger" onClick={() => requestDeleteRun(runItem)} disabled={deletingId !== null} data-delete-performance-run={scenario.id} aria-label={`${t('Delete run')}: ${scenario.name}`}>{deletingId === scenario.id ? t('Deleting…') : t('Delete run')}</Button>
              </div>
            </li>
          })}
        </ul>
        {activeExportState.status === 'exporting' ? <div className="mt-3" role="status" aria-live="polite" data-video-export-progress="">
          <div className="flex items-center justify-between gap-3 text-[11px] text-ink-muted"><span>
            {t('Recording')} {videoConfig.aspect === '9:16' ? '9:16 Reel' : '16:9'} · {videoConfig.resolution} · {encodingPreview?.formatLabel ?? 'WebM'} · 60 fps…
          </span><span className="font-mono">{Math.round(activeExportState.progress * 100)}%</span></div>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-canvas/80"><div className="h-full rounded-full bg-gradient-to-r from-turf-400 to-sky-300 transition-[width] duration-150" style={{ width: `${Math.round(activeExportState.progress * 100)}%` }} /></div>
        </div> : null}
        {activeExportState.status === 'done' ? <p role="status" className="mt-3 text-[11px] text-turf-200" data-video-export-done="">{t('Video downloaded:')} {activeVideoMessage || activeExportState.filename}</p> : null}
        {videoError ? <p role="alert" className="mt-3 rounded-lg border border-red-400/25 bg-red-400/[0.06] p-2.5 text-[11px] text-red-200" data-video-export-error="">{videoError}</p> : null}
      </Card>
      <Card id="performance-review-player" className="min-w-0 p-4 sm:p-5" data-performance-3d-review="">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
          <SectionHeader eyebrow="Saved scenario review" title="Review the 3D run" headingLevel="h2" description="Replay the saved simulation frame by frame using the original lineup and tactical drawing snapshot." />
          <div className="flex flex-wrap items-end gap-2">
            {reviewRun ? <SimulationSourceBadge source={simulationSourceFor(reviewRun.scenario, reviewRun.run)} /> : null}
            <label className="min-w-[220px] flex-1 text-[11px] font-semibold text-ink-muted sm:max-w-sm">Saved run
              <select aria-label="Saved simulation for 3D review" className={inputClass()} value={reviewRun?.scenario.id ?? ''} onChange={(event) => setReviewScenarioId(event.target.value)}>
                {runs.map(({ scenario }) => <option key={scenario.id} value={scenario.id}>{scenario.name} · {scenario.workspace.format}</option>)}
              </select>
            </label>
          </div>
        </div>
        {reviewRun ? (
          <EmbeddedPerformancePlayer
            key={reviewRun.scenario.id}
            run={reviewRun.run}
            scenario={reviewRun.scenario}
            squads={squads}
            camera={reviewCamera}
            onCameraChange={setReviewCamera}
            overrideFrameIndex={activeExportState.status === 'exporting' && activeExportState.runId === reviewRun.scenario.id ? exportFrameIndex : null}
            overrideSimulationFrame={activeExportState.status === 'exporting' && activeExportState.runId === reviewRun.scenario.id ? exportRenderFrame : null}
          />
        ) : <InlineEmpty text="This saved run has no reviewable frames." />}
      </Card>
    </>}

    <Card className="flex flex-wrap items-center justify-between gap-3 border-turf-400/20 p-4 sm:px-5"><div><p className="text-[12px] font-semibold text-ink">Export this report</p><p className="mt-0.5 text-[10px] text-ink-muted">Includes the current local project context and the completed runs currently stored in this browser.</p></div><Button onClick={exportReport}><Download className="size-4" />Export coaching report</Button></Card>

    <ConfirmDialog
      open={activeDeleteTarget !== null}
      title={t('Delete saved run?')}
      description={t('This permanently removes the saved simulation and its playback from this browser. It cannot be undone.')}
      confirmLabel={deletingId !== null ? t('Deleting…') : t('Delete run')}
      cancelLabel={t('Cancel')}
      confirmDataAttr="confirm-delete-performance-run"
      onClose={cancelDeleteRun}
      onConfirm={() => { void confirmDeleteRun() }}
    >
      <p data-user-content="" className="break-words font-semibold text-ink">{activeDeleteTarget?.name}</p>
      {deleteError ? <p role="alert" data-performance-delete-error="" className="text-red-200">{deleteError}</p> : null}
    </ConfirmDialog>
  </div></div>
}

function EmptyAnalysis() {
  return <Card className="p-5 sm:p-6">
    <SectionHeader eyebrow="No completed simulation runs" title="Performance summaries need saved source data" headingLevel="h2" description="No completed simulation run is available in this browser yet. This page will not substitute sample players or synthetic match statistics." />
    <div className="mt-4 grid gap-3 md:grid-cols-2">
      <div className="rounded-xl border border-line bg-canvas/40 p-4">
        <Badge tone="gold">From simulation run</Badge>
        <p className="mt-2 text-[12px] font-semibold text-ink">Saved runs to watch, review and export</p>
        <p className="mt-1 text-[11px] leading-5 text-ink-muted">Run and save a simulation in Match Simulator to review its 3D playback here and export its coaching report.</p>
        <Link to="/simulator" className={`${getButtonClassName({ variant: 'primary', size: 'sm' })} mt-3`}>Open Match Simulator</Link>
      </div>
      <div className="rounded-xl border border-line bg-canvas/40 p-4">
        <Badge tone="neutral">Coach-entered</Badge>
        <p className="mt-2 text-[12px] font-semibold text-ink">Coach-entered workspace context</p>
        <p className="mt-1 text-[11px] leading-5 text-ink-muted">Add real squads, formations and tactical drawings in Studio before rehearsing them in the simulator.</p>
        <Link to="/studio" className={`${getButtonClassName({ variant: 'secondary', size: 'sm' })} mt-3`}>Open Tactical Studio</Link>
      </div>
    </div>
  </Card>
}
function InlineEmpty({ text }: { text: string }) { return <p className="mt-3 rounded-lg border border-line bg-canvas/40 p-3 text-[11px] leading-5 text-ink-subtle">{text}</p> }
function ContextCard({ icon: Icon, label, value, source }: { icon: typeof Users; label: string; value: string; source: string }) { return <Card className="p-3.5"><div className="flex items-center gap-2 text-[10px] text-ink-subtle"><Icon className="size-3.5 text-turf-300" />{label}</div><p className="mt-1 truncate text-[13px] font-semibold text-ink">{value}</p><p className="mt-1 text-[9px] text-ink-subtle">{source}</p></Card> }
function inputClass(): string { return 'mt-1.5 h-9 w-full rounded-lg border border-line bg-canvas/70 px-3 text-[12px] text-ink focus:border-turf-400/50' }
