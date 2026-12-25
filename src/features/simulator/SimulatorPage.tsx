import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { getLocalScopeKey, scopeForKey, subscribeLocalScope } from '@/services/persistence/scope'
import { useDocumentTitle } from '@/hooks/useDocumentTitle'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { PageHeader } from '@/components/ui/PageHeader'
import { SectionHeader } from '@/components/ui/SectionHeader'
import { DEFAULT_BALL_SCALE, MATCH_FORMATS, MATCH_FORMAT_IDS, MAX_BALL_SCALE, MIN_BALL_SCALE } from '@/domain'
import type { MatchFormatId, TeamSide } from '@/domain'
import type { Player, Squad } from '@/domain'
import type { SimulationEvent, SimulationFrame, SimulationRun, SimulationScenario } from '@/domain/simulation'
import { createId } from '@/lib/id'
import { useStudioStore } from '@/store'
import { selectActiveCameraPreset, selectActiveFormat, selectActiveWorkspace } from '@/store'
import { createSimulationScenario, parseSimulationScenario } from '@/services/simulation/scenario'
import { compareSimulationRuns, simulateScenario } from '@/services/simulation/engine'
import { equipmentItemsForFrame, playbackSourceForWorkspace } from '@/services/simulation/studioKeyframes'
import { deleteSimulationScenario, getCorruptSimulationBackups, listSimulationScenarios, loadSimulation, saveSimulation } from '@/services/simulation/storage'
import { cacheSimulationRunDraft, clearSimulationRunDraft } from '@/services/simulation/draftRun'
import { downloadJson } from '@/services/export/download'
import { StudioViewport } from '@/features/studio/StudioViewport'
import { syncCurrentProjectToCloud } from '@/store/projectStore'
import { SimulationTransport } from './SimulationTransport'
import { SimulationSourceBadge } from './SimulationSourceBadge'
import { runDurationSeconds, runFrameStartTimes, useSimulationPlayer } from './playback'
import { useLanguage } from '@/services/localization'

interface ScenarioItem { scenario: SimulationScenario; hasRun: boolean }
const metricLabels: Record<string, string> = {
  possessionSeconds: 'Possession', attemptedPasses: 'Passes attempted', completedPasses: 'Passes completed',
  turnoversWon: 'Turnovers won', presses: 'Press engagements', finalThirdEntries: 'Final third entries',
  zoneEntries: 'Tactical zone entries', distanceMeters: 'Team distance',
}
const eventLabels: Record<SimulationEvent['kind'], string> = {
  pass: 'Pass played', reception: 'Reception', turnover: 'Possession won', press: 'Press engagement',
  'zone-entry': 'Ball entered a drawn zone', 'final-third-entry': 'Final third entry',
}
function formatMetric(key: string, value: number): string {
  if (key === 'possessionSeconds') return `${value.toFixed(1)} s`
  if (key === 'distanceMeters') return `${value.toFixed(1)} m`
  return String(value)
}
function inputClass(): string { return 'h-9 w-full rounded-lg border border-line bg-canvas/70 px-3 text-[13px] text-ink focus:border-turf-400/50' }
function scenarioSquad(scenario: SimulationScenario, side: TeamSide): Squad {
  const team = scenario.workspace[side]
  const players: Player[] = scenario.participants.filter((item) => item.side === side).flatMap((item) => {
    const slot = team.lineup.find((entry) => entry.id === item.slotId)
    if (!slot) return []
    return [{ id: item.playerId, teamId: team.squadId, fullName: item.name, shirtNumber: item.shirtNumber, mainPosition: slot.position, secondaryPosition: null, tacticalRole: '', photoUrl: null, attributes: {} }]
  })
  return { id: team.squadId ?? `snapshot-${scenario.id}-${side}`, name: team.name, shortName: team.shortName, colors: team.colors, formatScope: 'all', players, notes: '', createdAt: scenario.createdAt, updatedAt: scenario.createdAt }
}

export function SimulatorPage() {
  useDocumentTitle('Match Simulator')
  const { t } = useLanguage()
  const scopeKey = useSyncExternalStore(subscribeLocalScope, getLocalScopeKey, getLocalScopeKey)
  // Every simulator read/write from this render stays pinned to the rendered account/guest scope.
  const scope = useMemo(() => scopeForKey(scopeKey), [scopeKey])
  const format = useStudioStore(selectActiveFormat)
  const workspace = useStudioStore(selectActiveWorkspace)
  const squads = useStudioStore((state) => state.squads)
  const preset = useStudioStore(selectActiveCameraPreset)
  const quality = useStudioStore((state) => state.displayQuality)
  const selectedSlot = useStudioStore((state) => state.selectedSlot)
  const setFormat = useStudioStore((state) => state.setActiveFormat)
  const resetNonce = useStudioStore((state) => state.cameraResetNonce)
  const selectSlot = useStudioStore((state) => state.selectSlot)
  const moveSlot = useStudioStore((state) => state.moveLineupSlot)
  const clearSelection = useStudioStore((state) => state.clearSlotSelection)
  const setPreset = useStudioStore((state) => state.setCameraPreset)
  const resetCamera = useStudioStore((state) => state.resetActiveCamera)
  const [items, setItems] = useState<ScenarioItem[]>([])
  const [corruptBackups, setCorruptBackups] = useState<unknown[]>([])
  const [scenario, setScenario] = useState<SimulationScenario | null>(null)
  const [run, setRun] = useState<SimulationRun | null>(null)
  const [duration, setDuration] = useState(30)
  const [tickSeconds, setTickSeconds] = useState(0.5)
  const [seed, setSeed] = useState(42)
  const [name, setName] = useState('Tactical rehearsal')
  const [possession, setPossession] = useState<TeamSide>('home')
  const [ballX, setBallX] = useState(50)
  const [ballY, setBallY] = useState(50)
  const [ballScale, setBallScale] = useState(DEFAULT_BALL_SCALE)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const runStartTimes = useMemo(() => runFrameStartTimes(run), [run])
  const runDuration = useMemo(() => runDurationSeconds(run, scenario?.duration), [run, scenario?.duration])
  const player = useSimulationPlayer({ frameStartTimes: runStartTimes, totalDurationSeconds: runDuration, resetKey: `${scenario?.id ?? 'none'}:${run?.frames.length ?? 0}` })
  const frameIndex = player.frameIndex
  const frame = run?.frames[Math.min(frameIndex, Math.max(0, run.frames.length - 1))] ?? null
  const homeSquad = workspace.home.squadId ? squads.find((squad) => squad.id === workspace.home.squadId) ?? null : null
  const awaySquad = workspace.away.squadId ? squads.find((squad) => squad.id === workspace.away.squadId) ?? null : null
  const viewWorkspace = scenario?.workspace ?? workspace
  const viewFormat = viewWorkspace.format
  const viewHomeSquad = scenario ? scenarioSquad(scenario, 'home') : homeSquad
  const viewAwaySquad = scenario ? scenarioSquad(scenario, 'away') : awaySquad
  const viewFrame: SimulationFrame | null = frame ?? (scenario ? {
    tick: 0, time: 0, possession: scenario.possession, carrierId: null,
    ball: { x: scenario.ballStart.x * viewWorkspace.pitch.dimensions.length, y: scenario.ballStart.y * viewWorkspace.pitch.dimensions.width },
    players: scenario.participants.map((player) => ({ id: player.id, x: player.start.x * viewWorkspace.pitch.dimensions.length, y: player.start.y * viewWorkspace.pitch.dimensions.width })),
  } : null)
  const simulationSource = playbackSourceForWorkspace(viewWorkspace, run?.source)
  const viewEquipment = equipmentItemsForFrame(viewWorkspace, viewFrame)
  const availability = useMemo(() => ({
    home: workspace.home.lineup.filter((slot) => slot.playerId).length,
    away: workspace.away.lineup.filter((slot) => slot.playerId).length,
  }), [workspace])
  const assignedTotal = availability.home + availability.away
  // Single-team rehearsals keep possession on the only populated side.
  const singlePopulatedSide: TeamSide | null = availability.home > 0 && availability.away === 0 ? 'home' : availability.away > 0 && availability.home === 0 ? 'away' : null
  const startingPossession: TeamSide = singlePopulatedSide ?? possession
  useEffect(() => {
    if (!singlePopulatedSide) return
    // eslint-disable-next-line react/set-state-in-effect
    setPossession((current) => current === singlePopulatedSide ? current : singlePopulatedSide)
  }, [singlePopulatedSide])

  const refresh = useCallback(async () => {
    const [nextItems, backups] = await Promise.all([listSimulationScenarios(scope), getCorruptSimulationBackups(scope)])
    setItems(nextItems); setCorruptBackups(backups)
  }, [scope])
  useEffect(() => {
    let active = true
    void Promise.all([listSimulationScenarios(scope), getCorruptSimulationBackups(scope)]).then(([nextItems, backups]) => {
      if (active) { setItems(nextItems); setCorruptBackups(backups) }
    }).catch((error: unknown) => {
      if (active) setMessage(error instanceof Error ? error.message : 'Could not open saved scenarios.')
    })
    return () => { active = false }
  }, [scope])
  const makeSnapshot = (): SimulationScenario => createSimulationScenario(workspace, squads, {
    id: createId('scenario'), name, createdAt: new Date().toISOString(), ballStart: { x: ballX / 100, y: ballY / 100 }, ballScale,
    possession: startingPossession, duration, tickSeconds, seed,
  })
  const saveScenario = async () => {
    setBusy(true); setMessage('')
    try {
      const next = scenario ?? makeSnapshot()
      await saveSimulation(next, null, scope)
      syncCurrentProjectToCloud()
      setScenario(next); await refresh(); setMessage('Scenario snapshot saved locally.')
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Scenario could not be saved.') } finally { setBusy(false) }
  }
  const runScenario = async () => {
    setBusy(true); setMessage('')
    try {
      const next = scenario ?? makeSnapshot()
      const result = simulateScenario(next)
      await saveSimulation(next, result, scope)
      cacheSimulationRunDraft(scope.key, next, result)
      syncCurrentProjectToCloud()
      setScenario(next); setRun(result); player.restart(); await refresh()
      setMessage(result.source === 'studio-keyframes'
        ? `Playing ${result.frames.length} saved Studio frame${result.frames.length === 1 ? '' : 's'} (${(result.durationSeconds ?? 0).toFixed(1)} s).`
        : `Completed ${result.frames.length.toLocaleString()} frames with ${result.events.length} simulated events.`)
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Simulation could not run.') } finally { setBusy(false) }
  }
  const openScenario = async (id: string) => {
    setBusy(true); setMessage('')
    try {
      const saved = await loadSimulation(id, scope)
      if (saved.run) cacheSimulationRunDraft(scope.key, saved.scenario, saved.run)
      else clearSimulationRunDraft(scope.key)
      setScenario(saved.scenario); setRun(saved.run); player.restart()
      setName(saved.scenario.name); setDuration(saved.scenario.duration); setTickSeconds(saved.scenario.tickSeconds); setSeed(saved.scenario.seed)
      setPossession(saved.scenario.possession); setBallX(Math.round(saved.scenario.ballStart.x * 100)); setBallY(Math.round(saved.scenario.ballStart.y * 100)); setBallScale(saved.scenario.ballScale ?? DEFAULT_BALL_SCALE)
      setFormat(saved.scenario.workspace.format); setMessage(saved.run ? 'Saved inputs restored; frames were reproduced with the recorded engine version.' : 'Scenario loaded. Run it to produce playback and results.')
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Saved scenario could not be opened.') } finally { setBusy(false) }
  }
  const startFresh = () => {
    clearSimulationRunDraft(scope.key)
    setScenario(null); setRun(null); player.restart(); setName('Tactical rehearsal'); setMessage('Current Studio workspace will be captured when you save or run.')
  }
  const removeScenario = async () => {
    if (!scenario || !window.confirm(`Delete “${scenario.name}” and its saved simulation?`)) return
    try { await deleteSimulationScenario(scenario.id, scope); syncCurrentProjectToCloud(); startFresh(); await refresh(); setMessage('Scenario deleted.') }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Scenario could not be deleted.') }
  }
  const duplicateScenario = async () => {
    if (!scenario) return
    const duplicate = { ...structuredClone(scenario), id: createId('scenario'), name: `${scenario.name.slice(0, 190)} copy`, createdAt: new Date().toISOString() }
    try { await saveSimulation(duplicate, null, scope); syncCurrentProjectToCloud(); setScenario(duplicate); setRun(null); setName(duplicate.name); await refresh(); setMessage('A new scenario snapshot was created. Its next run will be independently reproduced.') }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Scenario could not be duplicated.') }
  }
  const exportScenario = () => { if (scenario) downloadJson({ schemaVersion: 1, scenario }, `${scenario.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`) }
  const importScenario = async (file: File) => {
    setBusy(true)
    try {
      const raw: unknown = JSON.parse(await file.text())
      const candidate = (raw as { scenario?: unknown }).scenario
      if (!candidate || typeof candidate !== 'object' || (candidate as { schemaVersion?: unknown }).schemaVersion !== 1) throw new Error('Choose a Phase 6 scenario JSON file.')
      const parsed = parseSimulationScenario(candidate)
      const imported = { ...parsed, id: createId('scenario'), name: `${parsed.name.slice(0, 190)} copy`, createdAt: new Date().toISOString() }
      await saveSimulation(imported, null, scope); syncCurrentProjectToCloud(); await refresh(); await openScenario(imported.id); setMessage('Scenario imported. Saved runs reproduce only when their original engine version is supported.')
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Scenario file could not be imported.') } finally { setBusy(false); if (fileRef.current) fileRef.current.value = '' }
  }

  const compareSaved = async (id: string) => {
    if (!scenario || !run) return
    setBusy(true)
    try {
      const alternative = await loadSimulation(id, scope)
      if (!alternative.run) throw new Error('Run this saved scenario first to compare it.')
      const result = compareSimulationRuns(run, alternative.run)
      setMessage(`Compared “${scenario.name}” with “${alternative.scenario.name}”. Deltas below are alternative minus current.`)
      const section = document.getElementById('simulation-comparison')
      section?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      setComparison({ name: alternative.scenario.name, result })
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Scenarios could not be compared.') } finally { setBusy(false) }
  }
  const [comparison, setComparison] = useState<{ name: string; result: ReturnType<typeof compareSimulationRuns> } | null>(null)
  // Applying new player instructions in Studio must immediately invalidate a
  // frozen preview so the next run reflects the live workspace.
  const instructionSignature = useMemo(() => JSON.stringify((['home', 'away'] as const).map((teamSide) => workspace[teamSide].lineup.map((slot) => [slot.id, slot.playerId, slot.instruction]))), [workspace])
  const previousInstructionSignature = useRef(instructionSignature)
  useEffect(() => {
    const previous = previousInstructionSignature.current
    previousInstructionSignature.current = instructionSignature
    if (previous === instructionSignature) return
    setScenario(null); setRun(null)
    setMessage('Player instructions updated. Run simulation to preview the new plan.')
  }, [instructionSignature])

  return (
    <div className="mx-auto w-full max-w-[1240px] px-5 py-6 sm:px-8 sm:py-8 lg:px-10 lg:py-10">
      <div className="space-y-5 sm:space-y-6">
        <PageHeader eyebrow="Intelligence · Rule-based simulation" title="Match Simulator" description="Rehearse the saved lineup and tactical instructions with deterministic movement rules. Every result below comes from simulated frames, not match data or a prediction." meta={<Badge tone="gold">Rule-based · simulated</Badge>} />
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px] xl:items-start">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gold-300/20 bg-gold-300/[0.04] px-4 py-3 text-[12px] leading-5 text-ink-muted">
              <span>Each participant comes from an assigned player in the current workspace. Scenarios freeze that workspace.</span>
              <div className="flex flex-wrap items-center gap-2">
                <SimulationSourceBadge source={simulationSource} />
                <label className="flex items-center gap-2 font-medium">Format<select aria-label="Simulation workspace format" className={inputClass() + ' w-auto'} value={format} onChange={(event) => { setFormat(event.target.value as MatchFormatId); startFresh() }}>{MATCH_FORMAT_IDS.map((id) => <option key={id} value={id}>{MATCH_FORMATS[id].name}</option>)}</select></label>
              </div>
            </div>
            <StudioViewport format={viewFormat} pitch={viewWorkspace.pitch} preset={preset} resetNonce={resetNonce} quality={quality} homeTeam={viewWorkspace.home} awayTeam={viewWorkspace.away} homeSquad={viewHomeSquad} awaySquad={viewAwaySquad} labelMode="number" selectedSlot={scenario ? null : selectedSlot} onSelectSlot={selectSlot} onMoveSlot={moveSlot} onClearSlotSelection={clearSelection} onSelectPreset={setPreset} onResetCamera={resetCamera} onMetrics={() => {}} simulationFrame={viewFrame} ballScale={ballScale} ballPreview={viewFrame ? null : { x: ballX / 100, y: ballY / 100 }} equipmentOverride={viewEquipment} hiddenDrawingIds={viewFrame?.hiddenDrawings} />
            {run ? (
              <SimulationTransport
                frameCount={run.frames.length}
                frameIndex={frameIndex}
                positionSeconds={player.positionSeconds}
                totalDurationSeconds={runDuration}
                playing={player.playing}
                speed={player.speed}
                loop={player.loop}
                onTogglePlay={player.toggle}
                onRestart={player.restart}
                onPrevious={player.previousFrame}
                onNext={player.nextFrame}
                onSelectFrame={player.selectFrame}
                onSpeedChange={player.setSpeed}
                onLoopChange={player.setLoop}
                details={<span>seed recorded · {run.engineVersion}</span>}
              />
            ) : null}
            {run ? <Results run={run} scenario={scenario!} frame={frame} /> : null}
            {comparison ? <Comparison result={comparison.result} alternativeName={comparison.name} currentName={scenario?.name ?? ''} /> : null}
          </div>
          <div className="space-y-4">
            <Card className="p-5 sm:p-6">
              <SectionHeader eyebrow="Scenario setup" title="Freeze the current workspace" headingLevel="h2" description="Ball position, size, initial possession, duration and seed are explicit run inputs." />
              <div className="mt-4 space-y-3">
                <label className="block text-[11px] font-semibold text-ink-muted">Scenario name<input className={inputClass() + ' mt-1.5'} maxLength={200} value={name} onChange={(event) => { setName(event.target.value); setScenario(null); setRun(null) }} /></label>
                <label className="block text-[11px] font-semibold text-ink-muted">Starting possession<select className={inputClass() + ' mt-1.5'} value={startingPossession} onChange={(event) => { const next = event.target.value as TeamSide; if (!availability[next]) return; setPossession(next); setScenario(null); setRun(null) }}><option value="home" disabled={availability.home === 0}>{workspace.home.name || 'Home'}</option><option value="away" disabled={availability.away === 0}>{workspace.away.name || 'Away'}</option></select></label>
                <div className="grid grid-cols-2 gap-3"><label className="text-[11px] font-semibold text-ink-muted">Duration · seconds<input aria-label="Simulation duration seconds" className={inputClass() + ' mt-1.5'} type="number" min={5} max={180} value={duration} onChange={(event) => { setDuration(Number(event.target.value)); setScenario(null); setRun(null) }} /></label><label className="text-[11px] font-semibold text-ink-muted">Tick · seconds<input aria-label="Simulation tick seconds" className={inputClass() + ' mt-1.5'} type="number" min={0.1} max={1} step={0.1} value={tickSeconds} onChange={(event) => { setTickSeconds(Number(event.target.value)); setScenario(null); setRun(null) }} /></label></div>
                <label className="block text-[11px] font-semibold text-ink-muted">Random seed<input aria-label="Simulation seed" className={inputClass() + ' mt-1.5'} type="number" min={0} max={4294967295} step={1} value={seed} onChange={(event) => { setSeed(Number(event.target.value)); setScenario(null); setRun(null) }} /></label>
                <div className="grid grid-cols-2 gap-3"><label className="text-[11px] font-semibold text-ink-muted">Ball · length<input aria-label="Ball horizontal position percent" className="mt-2 w-full accent-turf-400" type="range" min={0} max={100} value={ballX} onChange={(event) => { setBallX(Number(event.target.value)); setScenario(null); setRun(null) }} /><span className="font-mono text-ink-subtle">{ballX}%</span></label><label className="text-[11px] font-semibold text-ink-muted">Ball · width<input aria-label="Ball vertical position percent" className="mt-2 w-full accent-turf-400" type="range" min={0} max={100} value={ballY} onChange={(event) => { setBallY(Number(event.target.value)); setScenario(null); setRun(null) }} /><span className="font-mono text-ink-subtle">{ballY}%</span></label></div>
                <label className="block text-[11px] font-semibold text-ink-muted">Ball size<div className="mt-2 flex items-center gap-3"><input aria-label="Ball size scale" className="w-full accent-turf-400" type="range" min={MIN_BALL_SCALE} max={MAX_BALL_SCALE} step={0.05} value={ballScale} onChange={(event) => { setBallScale(Number(event.target.value)); setScenario(null); setRun(null) }} /><span className="w-12 shrink-0 text-right font-mono text-ink-subtle">{ballScale.toFixed(2)}×</span></div></label>
                <div className="grid grid-cols-2 gap-2 pt-1"><Button variant="secondary" onClick={() => void saveScenario()} disabled={busy || !name.trim()}>Save snapshot</Button><Button onClick={() => void runScenario()} disabled={busy || !name.trim() || assignedTotal === 0}>{busy ? 'Working…' : 'Run simulation'}</Button></div>
                <p className="text-[11px] leading-4 text-ink-subtle">Assigned players: {availability.home} home · {availability.away} away. Assign at least one real lineup player to either side; one side is enough.</p>
                <p data-simulator-instruction-note="" className="text-[10.5px] leading-4 text-ink-subtle">{t('Player instruction edits affect new Auto Match Simulation runs; saved Studio keyframes are never overwritten.')}</p>
                {message ? <p role="status" aria-live="polite" className="rounded-lg border border-line bg-canvas/50 p-2.5 text-[11.5px] leading-5 text-ink-muted">{t(message)}</p> : null}
                {scenario ? <div className="flex flex-wrap gap-2"><Button variant="ghost" size="sm" onClick={exportScenario}>Export scenario JSON</Button><Button variant="ghost" size="sm" onClick={() => void duplicateScenario()}>Duplicate</Button><Button variant="ghost" size="sm" onClick={() => void removeScenario()}>Delete scenario</Button></div> : null}
                <div className="border-t border-line pt-3"><div className="flex flex-wrap gap-2"><Button variant="secondary" size="sm" onClick={() => fileRef.current?.click()}>Import scenario JSON</Button><Button variant="ghost" size="sm" onClick={startFresh}>New snapshot</Button><input ref={fileRef} type="file" accept="application/json,.json" className="sr-only" onChange={(event) => { const file = event.target.files?.[0]; if (file) void importScenario(file) }} /></div></div>
              </div>
            </Card>
            <Card className="p-5 sm:p-6">
              <SectionHeader eyebrow="Saved locally" title="Scenario library" headingLevel="h2" description="Saved rule inputs can be reproduced and compared in this browser." />
                {corruptBackups.length ? <div role="alert" className="mt-3 rounded-lg border border-gold-300/20 bg-gold-300/[0.04] p-3 text-[11px] leading-5 text-ink-muted"><p>{corruptBackups.length} unsupported or damaged scenario record(s) were retained.</p><Button size="sm" variant="secondary" className="mt-2" onClick={() => downloadJson({ schemaVersion: 'raw-simulation-backup', records: corruptBackups }, 'tactical-genius-simulation-recovery.json')}>Download raw scenario backup</Button></div> : null}
                {items.length ? <ul className="mt-3 divide-y divide-line/70">{items.map((item) => <li key={item.scenario.id} data-simulation-scenario={item.scenario.id} className="flex items-center justify-between gap-2 py-2.5"><button type="button" className="min-w-0 text-left" onClick={() => void openScenario(item.scenario.id)}><span className="block truncate text-[12px] font-semibold text-ink">{item.scenario.name}</span><span className="text-[10px] text-ink-subtle">{MATCH_FORMATS[item.scenario.workspace.format].name} · {item.scenario.duration}s · seed {item.scenario.seed}{item.hasRun ? ' · run saved' : ''}</span></button>{scenario && run && item.scenario.id !== scenario.id ? <Button size="sm" variant="ghost" disabled={busy || !item.hasRun} onClick={() => void compareSaved(item.scenario.id)}>Compare</Button> : <Badge size="sm" tone={item.hasRun ? 'turf' : 'neutral'}>{item.hasRun ? 'Run' : 'Setup'}</Badge>}</li>)}</ul> : <p className="mt-3 rounded-lg border border-dashed border-line px-3 py-4 text-[12px] text-ink-subtle">No saved scenarios yet. Save a workspace snapshot to start a local library.</p>}
            </Card>
          </div>
        </div>
      </div>
    </div>
  )
}

function Results({ run, scenario, frame }: { run: SimulationRun; scenario: SimulationScenario; frame: SimulationFrame | null }) {
  const events = run.events.slice(-100).slice().reverse()
  return <Card className="p-5 sm:p-6" data-simulation-results="">
    <SectionHeader eyebrow="Derived run output" title="Simulated results" headingLevel="h2" description="Totals below are calculated from this run's frames and rule events. They are not observed match statistics." />
    <div className="mt-4 grid gap-3 sm:grid-cols-2"><Metrics side="home" name={scenario.workspace.home.name || 'Home'} run={run} /><Metrics side="away" name={scenario.workspace.away.name || 'Away'} run={run} /></div>
    <div className="mt-4 grid gap-4 lg:grid-cols-[0.8fr_1.2fr]"><div className="rounded-xl border border-line/80 bg-canvas/40 p-3"><h3 className="text-[11px] font-semibold text-ink">Position at {frame?.time.toFixed(1) ?? '0.0'} s</h3><p className="mt-1 text-[11px] text-ink-muted">Ball: {frame?.ball.x.toFixed(1) ?? '—'} m × {frame?.ball.y.toFixed(1) ?? '—'} m · possession: {frame?.possession ?? '—'}</p><p className="mt-1 text-[10px] text-ink-subtle">Actual movement totals are cumulative across all frames.</p></div>
      <div className="max-h-64 overflow-auto rounded-xl border border-line/80 bg-canvas/40"><h3 className="sticky top-0 border-b border-line/80 bg-surface px-3 py-2 text-[11px] font-semibold text-ink">Latest {events.length} of {run.events.length} simulation events</h3>{events.length ? <ol className="divide-y divide-line/50">{events.map((event, index) => <li key={`${event.tick}-${event.kind}-${event.actorId}-${index}`} className="flex items-center justify-between gap-3 px-3 py-2 text-[10.5px]"><span className="min-w-0 truncate text-ink-muted">{eventLabels[event.kind]} · {event.side}{event.targetId ? ` → ${scenario.participants.find((player) => player.id === event.targetId)?.name ?? 'teammate'}` : ''}</span><span className="shrink-0 font-mono text-ink-subtle">{event.time.toFixed(1)}s</span></li>)}</ol> : <p className="p-3 text-[11px] text-ink-subtle">No rule events occurred in this run.</p>}</div>
    </div>
  </Card>
}
function Metrics({ side, name, run }: { side: TeamSide; name: string; run: SimulationRun }) {
  return <section className="rounded-xl border border-line/80 bg-canvas/40 p-3" aria-label={`${name} simulated metrics`}><h3 className="truncate text-[12px] font-semibold text-ink">{name} · {side}</h3><dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-2">{Object.entries(run.metrics[side]).map(([key, value]) => <div key={key}><dt className="text-[9.5px] text-ink-subtle">{metricLabels[key]}</dt><dd className="font-mono text-[11px] text-ink-muted">{formatMetric(key, value)}</dd></div>)}</dl></section>
}
function Comparison({ result, alternativeName, currentName }: { result: ReturnType<typeof compareSimulationRuns>; alternativeName: string; currentName: string }) {
  return <Card id="simulation-comparison" className="p-5 sm:p-6" data-simulation-comparison=""><SectionHeader eyebrow="Equal-duration runs" title="Scenario comparison" headingLevel="h2" description={`${alternativeName} minus ${currentName}. Deltas compare outputs produced by the same rule engine; they do not predict real match changes.`} /><div className="mt-4 grid gap-3 sm:grid-cols-2">{(['home', 'away'] as const).map((side) => <section key={side} className="rounded-xl border border-line bg-canvas/40 p-3"><h3 className="text-[11px] font-semibold uppercase text-ink">{side}</h3><dl className="mt-2 grid grid-cols-2 gap-2">{Object.entries(result.delta[side]).map(([key, value]) => <div key={key}><dt className="text-[9px] text-ink-subtle">{metricLabels[key]}</dt><dd className="font-mono text-[11px] text-ink-muted">{value > 0 ? '+' : ''}{formatMetric(key, value)}</dd></div>)}</dl></section>)}</div></Card>
}
