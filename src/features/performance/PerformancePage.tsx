import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { Link } from 'react-router-dom'
import { Activity, ArrowDownRight, ArrowUpRight, BarChart3, Download, Footprints, Goal, Layers3, Route, Users } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { PageHeader } from '@/components/ui/PageHeader'
import { SectionHeader } from '@/components/ui/SectionHeader'
import { getButtonClassName } from '@/components/ui/buttonStyles'
import { MATCH_FORMATS } from '@/domain'
import type { SimulationRun } from '@/domain/simulation'
import { useDocumentTitle } from '@/hooks/useDocumentTitle'
import { useProjectStore } from '@/store/projectStore'
import { useStudioStore } from '@/store/studioStore'
import { downloadBlob } from '@/services/export/download'
import { currentProject } from '@/store/projectStore'
import { listSimulationScenarios, loadSimulation } from '@/services/simulation/storage'
import { getLocalScopeKey, scopeForKey, subscribeLocalScope } from '@/services/persistence/scope'
import type { CompletedPerformanceRun, WorkloadRow } from '@/services/performance/summary'
import { summarizePerformance, summarizeWorkload } from '@/services/performance/summary'
import { buildPerformanceReport } from '@/services/performance/report'
import { StudioViewport } from '@/features/studio/StudioViewport'
import { DEFAULT_CAMERA_PRESET, DEFAULT_DISPLAY_QUALITY } from '@/config/studio'
import type { CameraPresetId } from '@/config/studio'

interface StoredScenario { scenario: CompletedPerformanceRun['scenario']; hasRun: boolean }

export function PerformancePage() {
  useDocumentTitle('Performance Analysis')
  const scopeKey = useSyncExternalStore(subscribeLocalScope, getLocalScopeKey, getLocalScopeKey)
  const scope = useMemo(() => scopeForKey(scopeKey), [scopeKey])
  const activeSession = useStudioStore((state) => state.session)
  const squads = useStudioStore((state) => state.squads)
  const formations = useStudioStore((state) => state.customFormations)
  const sessions = useProjectStore((state) => state.sessions)
  const [runs, setRuns] = useState<CompletedPerformanceRun[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [baselineId, setBaselineId] = useState('')
  const [alternativeId, setAlternativeId] = useState('')
  const [comparison, setComparison] = useState<{ baseline: CompletedPerformanceRun; alternative: CompletedPerformanceRun } | null>(null)
  const [reviewScenarioId, setReviewScenarioId] = useState('')
  const [reviewFrame, setReviewFrame] = useState(0)
  const [reviewCamera, setReviewCamera] = useState<CameraPresetId>(DEFAULT_CAMERA_PRESET)

  useEffect(() => {
    let active = true
    void (async () => {
      setLoading(true)
      try {
        const scenarios = await listSimulationScenarios(scope) as StoredScenario[]
        const completed = await Promise.all(scenarios.filter((item) => item.hasRun).map(async ({ scenario }) => {
          const saved = await loadSimulation(scenario.id, scope)
          return saved.run ? { scenario: saved.scenario, run: saved.run } : null
        }))
        if (active) {
          const validRuns = completed.filter((item): item is CompletedPerformanceRun => item !== null)
          setRuns(validRuns)
          setReviewScenarioId((selected) => selected || validRuns[0]?.scenario.id || '')
        }
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : 'Saved simulation runs could not be loaded.')
      } finally { if (active) setLoading(false) }
    })()
    return () => { active = false }
  }, [scope])

  const totals = useMemo(() => summarizePerformance(runs), [runs])
  const workload = useMemo(() => summarizeWorkload(runs), [runs])
  const zoneRows = useMemo(() => summarizeZones(runs), [runs])
  const coachAttributes = useMemo(() => squads.flatMap((squad) =>
    squad.players.flatMap((player) =>
      Object.entries(player.attributes)
        .filter((entry): entry is [string, number] => typeof entry[1] === 'number')
        .map(([attribute, value]) => ({ player: player.fullName, squad: squad.name, attribute, value })),
    ),
  ), [squads])
  const activeFormatName = MATCH_FORMATS[activeSession.activeFormat].name
  const reviewRun = runs.find((item) => item.scenario.id === reviewScenarioId) ?? null
  const reviewWorkspace = reviewRun?.scenario.workspace
  const reviewFrameData = reviewRun?.run.frames[Math.min(reviewFrame, (reviewRun.run.frames.length || 1) - 1)] ?? null
  const alternativeRuns = runs.filter(({ scenario }) => scenario.id !== baselineId && (!baselineId || scenario.duration === runs.find((item) => item.scenario.id === baselineId)?.scenario.duration))
  const selectBaseline = (id: string) => { setBaselineId(id); setComparison(null) }
  const selectAlternative = (id: string) => { setAlternativeId(id); setComparison(null) }
  const compareRuns = () => {
    const baseline = runs.find((item) => item.scenario.id === baselineId)
    const alternative = runs.find((item) => item.scenario.id === alternativeId)
    if (baseline && alternative && baseline.scenario.duration === alternative.scenario.duration) setComparison({ baseline, alternative })
  }
  const exportReport = () => downloadBlob(new Blob([buildPerformanceReport(currentProject(), runs)], { type: 'text/html;charset=utf-8' }), 'tactical-genius-performance-report.html')

  return <div className="mx-auto w-full max-w-[1240px] px-5 py-6 sm:px-8 sm:py-8 lg:px-10 lg:py-10"><div className="space-y-5 sm:space-y-6">
    <PageHeader eyebrow="Intelligence · real data only" title="Performance Analysis" icon={BarChart3} description="Review passing, drawn-zone activity and player workload from completed saved simulation runs. Coach-entered attributes are kept separate and labelled by source." meta={<div className="flex flex-wrap gap-2"><Badge tone="turf">{runs.length} completed run{runs.length === 1 ? '' : 's'}</Badge><Badge tone="neutral">{activeFormatName} workspace</Badge></div>} />

    <section aria-label="Active workspace context" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5"><ContextCard icon={Layers3} label="Active session" value={activeSession.name} source="Coach-entered workspace" /><ContextCard icon={Route} label="Active format" value={activeFormatName} source="Active session workspace" /><ContextCard icon={Layers3} label="Saved sessions" value={String(sessions.length)} source="Local project library" /><ContextCard icon={Users} label="Saved squads" value={String(squads.length)} source="Local project library" /><ContextCard icon={Activity} label="Custom formations" value={String(formations.length)} source="Local project library" /></section>

    {error ? <Card role="alert" className="border-danger/30 p-4 text-[12px] text-danger">{error} <Link className="underline" to="/simulator">Open Match Simulator</Link></Card> : null}

    {loading ? <Card className="p-5 text-[12px] text-ink-muted" aria-live="polite">Loading saved simulation runs…</Card> : runs.length === 0 ? <EmptyAnalysis /> : <>
      <Card className="min-w-0 p-4 sm:p-5" data-performance-3d-review=""><div className="mb-3 flex flex-wrap items-end justify-between gap-3"><SectionHeader eyebrow="Saved scenario review" title="Review the 3D run" headingLevel="h2" description="Replay the saved simulation frame by frame using the original lineup and tactical drawing snapshot." /><label className="min-w-[220px] flex-1 text-[11px] font-semibold text-ink-muted sm:max-w-sm">Saved run<select aria-label="Saved simulation for 3D review" className={inputClass()} value={reviewScenarioId} onChange={(event) => { setReviewScenarioId(event.target.value); setReviewFrame(0) }}>{runs.map(({ scenario }) => <option key={scenario.id} value={scenario.id}>{scenario.name} · {scenario.workspace.format}</option>)}</select></label></div>{reviewRun && reviewWorkspace ? <><StudioViewport format={reviewWorkspace.format} pitch={reviewWorkspace.pitch} preset={reviewCamera} resetNonce={0} quality={DEFAULT_DISPLAY_QUALITY} homeTeam={reviewWorkspace.home} awayTeam={reviewWorkspace.away} homeSquad={squads.find((item) => item.id === reviewWorkspace.home.squadId) ?? null} awaySquad={squads.find((item) => item.id === reviewWorkspace.away.squadId) ?? null} labelMode={reviewWorkspace.display.playerLabelMode} selectedSlot={null} onSelectSlot={() => {}} onMoveSlot={() => {}} onClearSlotSelection={() => {}} onSelectPreset={setReviewCamera} onResetCamera={() => setReviewCamera(DEFAULT_CAMERA_PRESET)} onMetrics={() => {}} simulationFrame={reviewFrameData} /><div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl border border-line bg-canvas/35 p-3"><label className="flex min-w-0 flex-1 items-center gap-3 text-[11px] font-semibold text-ink-muted"><span className="shrink-0">Frame {reviewFrameData?.tick ?? 0} · {reviewFrameData?.time.toFixed(1) ?? '0.0'}s</span><input aria-label="Simulation frame" className="min-w-24 flex-1 accent-[var(--color-turf-300)]" type="range" min={0} max={Math.max(0, reviewRun.run.frames.length - 1)} value={Math.min(reviewFrame, Math.max(0, reviewRun.run.frames.length - 1))} onChange={(event) => setReviewFrame(Number(event.target.value))} /></label><Badge tone="neutral">{reviewRun.run.engineVersion}</Badge></div></> : <InlineEmpty text="This saved run has no reviewable frames." />}</Card>
      <section><SectionHeader eyebrow="Saved run totals" title="Passing, zones and workload" headingLevel="h2" description="Every value is aggregated from completed, reproducible runs saved in this browser. These are simulation outputs, not observed match statistics." /><div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><MetricCard icon={Goal} title="Pass completion" value={totals.completionPercent === null ? 'No attempts' : `${totals.completionPercent.toFixed(1)}%`} detail={`${totals.completedPasses} completed of ${totals.attemptedPasses} attempts`} source="From simulation runs" /><MetricCard icon={Route} title="Drawn-zone entries" value={String(totals.zoneEntries)} detail={`${zoneRows.length} referenced zone${zoneRows.length === 1 ? '' : 's'}`} source="From simulation run events" /><MetricCard icon={Footprints} title="Player distance" value={`${totals.totalPlayerDistanceMeters.toFixed(1)} m`} detail={`Across ${totals.runCount} completed run${totals.runCount === 1 ? '' : 's'}`} source="From simulation run frames" /><MetricCard icon={Activity} title="Possession" value={`${(totals.bySide.home.possessionSeconds + totals.bySide.away.possessionSeconds).toFixed(1)} s`} detail={`${totals.bySide.home.possessionSeconds.toFixed(1)} s home · ${totals.bySide.away.possessionSeconds.toFixed(1)} s away`} source="From simulation runs" /></div></section>

      <div className="grid min-w-0 gap-5 xl:grid-cols-2"><Card className="min-w-0 p-5 sm:p-6"><SectionHeader eyebrow="Event evidence" title="Drawn-zone activity" headingLevel="h2" description="Entries reference the coach's saved zone drawing ID. Zones with no event are not presented as occupied." />{zoneRows.length ? <ul className="mt-3 divide-y divide-line/70">{zoneRows.map((row) => <li key={row.key} className="flex items-center justify-between gap-3 py-3.5"><div className="min-w-0"><p className="truncate text-[13px] font-semibold text-ink">{row.label}</p><p className="mt-1 text-[11.5px] text-ink-subtle">{row.runCount} run{row.runCount === 1 ? '' : 's'} · drawing {row.drawingId}</p></div><div className="text-right"><p className="font-mono text-base text-ink">{row.entries}</p><Badge size="sm" tone="neutral">Simulation events</Badge></div></li>)}</ul> : <InlineEmpty text="Completed runs contain no entries into saved tactical or pressing zones." />}</Card>
      <Card className="min-w-0 p-5 sm:p-6"><SectionHeader eyebrow="Participant totals" title="Workload by player" headingLevel="h2" description="Distance is accumulated from each named participant's simulated movement frames. Totals combine only runs in which that participant appears." />{workload.length ? <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[460px] text-left"><thead><tr className="border-b border-line text-[10px] text-ink-subtle"><th className="py-2 pr-3">Player</th><th className="py-2 pr-3">Side</th><th className="py-2 pr-3">Runs</th><th className="py-2 text-right">Distance</th></tr></thead><tbody>{workload.map((row) => <WorkloadTableRow key={`${row.playerId}:${row.side}`} row={row} />)}</tbody></table></div> : <InlineEmpty text="Saved run snapshots contain no participant distance totals." />}</Card></div>

      <Card className="p-5 sm:p-6" data-performance-comparison=""><SectionHeader eyebrow="Saved run comparison" title="Compare equal-duration runs" headingLevel="h2" description="Compare actual saved outputs from the same rule engine. Unequal durations are excluded so totals remain interpretable." /><div className="mt-4 grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"><label className="text-[11px] font-semibold text-ink-muted">Baseline run<select aria-label="Baseline run" className={inputClass()} value={baselineId} onChange={(event) => selectBaseline(event.target.value)}><option value="">Choose run</option>{runs.map(({ scenario }) => <option key={scenario.id} value={scenario.id}>{scenario.name} · {scenario.duration}s · {scenario.workspace.format}</option>)}</select></label><label className="text-[11px] font-semibold text-ink-muted">Alternative run<select aria-label="Alternative run" className={inputClass()} value={alternativeId} onChange={(event) => selectAlternative(event.target.value)}><option value="">Choose run</option>{alternativeRuns.map(({ scenario }) => <option key={scenario.id} value={scenario.id}>{scenario.name} · {scenario.duration}s · {scenario.workspace.format}</option>)}</select></label><Button onClick={compareRuns} disabled={!baselineId || !alternativeId}>Compare runs</Button></div>{comparison ? <RunComparison baseline={comparison.baseline} alternative={comparison.alternative} /> : <p className="mt-3 text-[11px] text-ink-subtle">Choose two equal-duration saved runs to view source values and deltas.</p>}</Card>
    </>}

    <div className="grid min-w-0 gap-5 xl:grid-cols-2"><Card className="min-w-0 p-5 sm:p-6"><SectionHeader eyebrow="Separate source" title="Coach-entered attributes" headingLevel="h2" description="Optional player attributes are shown only as entered in the squad profile. They are not inferred from simulation output." /><Badge className="mt-3" size="sm" tone="gold">Coach-entered</Badge>{coachAttributes.length ? <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[420px] text-left"><thead><tr className="border-b border-line text-[10px] text-ink-subtle"><th className="py-2 pr-3">Player</th><th className="py-2 pr-3">Squad</th><th className="py-2 pr-3">Attribute</th><th className="py-2 text-right">Entered value</th></tr></thead><tbody>{coachAttributes.map((item) => <tr key={`${item.player}-${item.attribute}`} className="border-b border-line/50 text-[11px]"><td className="py-2 pr-3 text-ink">{item.player}</td><td className="py-2 pr-3 text-ink-muted">{item.squad}</td><td className="py-2 pr-3 text-ink-muted">{item.attribute}</td><td className="py-2 text-right font-mono text-ink">{item.value} <Badge size="sm" tone="gold">Coach-entered</Badge></td></tr>)}</tbody></table></div> : <InlineEmpty text="No coach-entered player attributes are available in the saved squads." />}</Card>
      <Card className="p-5 sm:p-6"><SectionHeader eyebrow="Data coverage" title="Imported match datasets" headingLevel="h2" description="This build has no connected external match-data import. Imported tracking or event metrics are not mixed into simulation summaries." /><div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-canvas/40 p-3"><p className="max-w-lg text-[11px] leading-5 text-ink-muted">To create performance data now, run and save a simulation from real assigned lineups. Edit formations, player instructions and tactical drawings in Studio.</p><div className="flex flex-wrap gap-2"><Link to="/simulator" className={getButtonClassName({ variant: 'primary', size: 'sm' })}>Open Match Simulator</Link><Link to="/studio" className={getButtonClassName({ variant: 'secondary', size: 'sm' })}>Open Tactical Studio</Link></div></div></Card></div>

    <Card className="flex flex-wrap items-center justify-between gap-3 border-turf-400/20 p-4 sm:px-5"><div><p className="text-[12px] font-semibold text-ink">Export this report</p><p className="mt-0.5 text-[10px] text-ink-muted">Includes the current local project context and the completed runs currently stored in this browser.</p></div><Button onClick={exportReport}><Download className="size-4" />Export coaching report</Button></Card>
  </div></div>
}

function summarizeZones(runs: readonly CompletedPerformanceRun[]): Array<{ key: string; drawingId: string; label: string; entries: number; runCount: number }> {
  const rows = new Map<string, { key: string; drawingId: string; label: string; entries: number; runs: Set<string> }>()
  for (const { scenario, run } of runs) for (const event of run.events) if (event.kind === 'zone-entry' && event.drawingId) {
    const drawingId = event.drawingId
    const drawing = scenario.workspace.drawings.find((item) => item.id === drawingId)
    const row = rows.get(drawingId) ?? { key: drawingId, drawingId, label: drawing?.label?.trim() || `${drawing?.kind ?? 'Tactical'} zone`, entries: 0, runs: new Set<string>() }
    row.entries += 1; row.runs.add(scenario.id); rows.set(drawingId, row)
  }
  return [...rows.values()].map(({ runs: runIds, ...row }) => ({ ...row, runCount: runIds.size })).sort((a, b) => b.entries - a.entries)
}

function EmptyAnalysis() { return <Card className="p-5 sm:p-6"><SectionHeader eyebrow="No completed simulation runs" title="Performance summaries need saved source data" headingLevel="h2" description="No completed simulation run is available in this browser yet. This page will not substitute sample players or synthetic match statistics." /><div className="mt-4 grid gap-3 md:grid-cols-2"><div className="rounded-xl border border-line bg-canvas/40 p-4"><Badge tone="gold">From simulation run</Badge><p className="mt-2 text-[12px] font-semibold text-ink">Passing, drawn zones and workload</p><p className="mt-1 text-[11px] leading-5 text-ink-muted">These summaries appear after a real workspace is run and saved in Match Simulator.</p><Link to="/simulator" className={`${getButtonClassName({ variant: 'primary', size: 'sm' })} mt-3`}>Open Match Simulator</Link></div><div className="rounded-xl border border-line bg-canvas/40 p-4"><Badge tone="neutral">Coach-entered</Badge><p className="mt-2 text-[12px] font-semibold text-ink">Imported match datasets</p><p className="mt-1 text-[11px] leading-5 text-ink-muted">No external dataset is connected in this build. Add real squad/player details and tactical context in Studio.</p><Link to="/studio" className={`${getButtonClassName({ variant: 'secondary', size: 'sm' })} mt-3`}>Open Tactical Studio</Link></div></div></Card> }
function InlineEmpty({ text }: { text: string }) { return <p className="mt-3 rounded-lg border border-line bg-canvas/40 p-3 text-[11px] leading-5 text-ink-subtle">{text}</p> }
function ContextCard({ icon: Icon, label, value, source }: { icon: typeof Users; label: string; value: string; source: string }) { return <Card className="p-3.5"><div className="flex items-center gap-2 text-[10px] text-ink-subtle"><Icon className="size-3.5 text-turf-300" />{label}</div><p className="mt-1 truncate text-[13px] font-semibold text-ink">{value}</p><p className="mt-1 text-[9px] text-ink-subtle">{source}</p></Card> }
function MetricCard({ icon: Icon, title, value, detail, source }: { icon: typeof Goal; title: string; value: string; detail: string; source: string }) { return <Card className="p-4"><div className="flex items-center justify-between gap-2"><span className="text-[11px] text-ink-muted">{title}</span><Icon className="size-4 text-turf-300" /></div><p className="mt-2 font-mono text-[21px] font-semibold text-ink">{value}</p><p className="mt-1 text-[10px] text-ink-muted">{detail}</p><Badge className="mt-2" size="sm" tone="neutral">{source}</Badge></Card> }
function WorkloadTableRow({ row }: { row: WorkloadRow }) { return <tr className="border-b border-line/50 text-[12px]"><td className="py-3 pe-3"><span className="text-ink">{row.name}</span><span className="ms-1 text-ink-subtle">#{row.shirtNumber}</span></td><td className="py-3 pe-3"><Badge size="sm" tone="neutral">{row.side}</Badge></td><td className="py-3 pe-3 text-ink-muted">{row.runCount}</td><td className="py-3 text-end font-mono text-ink">{row.distanceMeters.toFixed(1)} m</td></tr> }
function RunComparison({ baseline, alternative }: { baseline: CompletedPerformanceRun; alternative: CompletedPerformanceRun }) { const metrics: Array<[keyof SimulationRun['metrics']['home'], string, string]> = [['completedPasses', 'Completed passes', 'count'], ['attemptedPasses', 'Attempted passes', 'count'], ['zoneEntries', 'Zone entries', 'count'], ['distanceMeters', 'Team distance', 'm'], ['possessionSeconds', 'Possession', 's'], ['presses', 'Press engagements', 'count']]; return <div className="mt-4 overflow-x-auto" data-performance-comparison-result=""><table className="w-full min-w-[620px] text-left"><thead><tr className="border-b border-line text-[10px] text-ink-subtle"><th className="py-2 pr-3">Metric</th><th className="py-2 pr-3">{baseline.scenario.name}</th><th className="py-2 pr-3">{alternative.scenario.name}</th><th className="py-2">Alternative − baseline</th></tr></thead><tbody>{(['home', 'away'] as const).flatMap((side) => metrics.map(([key, label, unit]) => { const before = baseline.run.metrics[side][key]; const after = alternative.run.metrics[side][key]; const delta = after - before; const Trend = delta > 0 ? ArrowUpRight : ArrowDownRight; return <tr key={`${side}-${key}`} className="border-b border-line/50 text-[10.5px]"><td className="py-2 pr-3 text-ink-muted">{side} · {label}</td><td className="py-2 pr-3 font-mono text-ink">{before.toFixed(key === 'distanceMeters' || key === 'possessionSeconds' ? 1 : 0)} {unit}</td><td className="py-2 pr-3 font-mono text-ink">{after.toFixed(key === 'distanceMeters' || key === 'possessionSeconds' ? 1 : 0)} {unit}</td><td className="py-2 font-mono text-ink"><span className="inline-flex items-center gap-1"><Trend className="size-3 text-ink-subtle" />{delta > 0 ? '+' : ''}{delta.toFixed(key === 'distanceMeters' || key === 'possessionSeconds' ? 1 : 0)} {unit}</span></td></tr> }))}</tbody></table><p className="mt-3 text-[10px] text-ink-subtle">Source: saved {baseline.run.engineVersion} simulation runs · equal duration: {baseline.scenario.duration}s · values are not observed match performance.</p></div> }
function inputClass(): string { return 'mt-1.5 h-9 w-full rounded-lg border border-line bg-canvas/70 px-3 text-[12px] text-ink focus:border-turf-400/50' }
