import { useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { ArrowLeftRight, Camera, Copy, Download, GitCompareArrows, LoaderCircle, RotateCcw } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { CAMERA_PRESETS } from '@/config/studio'
import { MATCH_FORMAT_IDS, MATCH_FORMATS } from '@/domain'
import type { NormalizedPoint, SessionWorkspace, TacticalLayer, TeamSide } from '@/domain'
import { cn } from '@/lib/cn'
import { exportComparisonPng } from '@/services/export/comparison'
import { captureStudioSnapshot } from '@/services/export/png'
import { useLanguage } from '@/services/localization'
import {
  selectActiveFormat,
  useStudioStore,
} from '@/store'
import { useProjectStore } from '@/store/projectStore'
import { StudioViewport } from './StudioViewport'
import { StudioCanvasCaption } from './StudioCanvasCaption'

const EMPTY_LAYERS: readonly TacticalLayer[] = []

/**
 * Plan A/B comparison workspace. The two viewports share one camera preset and
 * format, while player and drawing edits are written to whichever plan the
 * coach explicitly activates. The header label and canvas click both activate it.
 */
export function ComparisonView() {
  const { t, language } = useLanguage()
  const format = useStudioStore(selectActiveFormat)
  const workspaceA = useStudioStore((state) => state.session.workspaces[state.session.activeFormat]!)
  const comparison = useStudioStore((state) => state.session.comparisons?.[state.session.activeFormat] ?? null)
  const activeSide = useStudioStore((state) => state.compareSide)
  const setCompareSide = useStudioStore((state) => state.setCompareSide)
  const setCompareFormat = useStudioStore((state) => state.setCompareFormat)
  const setComparisonLabel = useStudioStore((state) => state.setComparisonLabel)
  const copyPlanAToPlanB = useStudioStore((state) => state.copyPlanAToPlanB)
  const swapComparisonPlans = useStudioStore((state) => state.swapComparisonPlans)
  const squads = useStudioStore((state) => state.squads)
  const selectedSlot = useStudioStore((state) => state.selectedSlot)
  const preset = useStudioStore((state) => state.cameraPresetByFormat[state.session.activeFormat] ?? 'broadcast')
  const resetNonce = useStudioStore((state) => state.cameraResetNonce)
  const quality = useStudioStore((state) => state.displayQuality)
  const representation = useStudioStore((state) => state.playerRepresentation)
  const setRepresentation = useStudioStore((state) => state.setPlayerRepresentation)
  const moveLineupSlot = useStudioStore((state) => state.moveLineupSlot)
  const selectSlot = useStudioStore((state) => state.selectSlot)
  const clearSlotSelection = useStudioStore((state) => state.clearSlotSelection)
  const setCameraPreset = useStudioStore((state) => state.setCameraPreset)
  const resetActiveCamera = useStudioStore((state) => state.resetActiveCamera)
  const sessionName = useStudioStore((state) => state.session.name)
  const brandKit = useProjectStore((state) => state.brandKit)
  const panelARef = useRef<HTMLDivElement>(null)
  const panelBRef = useRef<HTMLDivElement>(null)
  const [labelA, setLabelA] = useState(comparison?.aLabel ?? 'Plan A')
  const [labelB, setLabelB] = useState(comparison?.bLabel ?? 'Plan B')
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState('')

  useEffect(() => {
    setLabelA(comparison?.aLabel ?? 'Plan A')
    setLabelB(comparison?.bLabel ?? 'Plan B')
  }, [format, comparison?.aLabel, comparison?.bLabel])

  if (!comparison) return null
  const workspaceB = comparison.planB
  const shownLabelA = labelA === 'Plan A' ? t('Plan A') : labelA
  const shownLabelB = labelB === 'Plan B' ? t('Plan B') : labelB
  const homeSquadA = workspaceA.home.squadId ? (squads.find((squad) => squad.id === workspaceA.home.squadId) ?? null) : null
  const awaySquadA = workspaceA.away.squadId ? (squads.find((squad) => squad.id === workspaceA.away.squadId) ?? null) : null
  const homeSquadB = workspaceB.home.squadId ? (squads.find((squad) => squad.id === workspaceB.home.squadId) ?? null) : null
  const awaySquadB = workspaceB.away.squadId ? (squads.find((squad) => squad.id === workspaceB.away.squadId) ?? null) : null

  const activate = (side: 'a' | 'b') => setCompareSide(side)
  const editWithSide = (
    side: 'a' | 'b',
    onSelect: (teamSide: TeamSide, slotId: string) => void,
    onMove: (teamSide: TeamSide, slotId: string, point: NormalizedPoint) => void,
    onClear: () => void,
  ) => ({
    onSelectSlot: (teamSide: TeamSide, slotId: string) => { activate(side); onSelect(teamSide, slotId) },
    onMoveSlot: (teamSide: TeamSide, slotId: string, point: NormalizedPoint) => { activate(side); onMove(teamSide, slotId, point) },
    onClearSlotSelection: () => { activate(side); onClear() },
  })

  const commitLabel = (side: 'a' | 'b', next: string, fallback: string) => {
    if (next.trim()) {
      setComparisonLabel(side, next)
      return
    }
    setComparisonLabel(side, fallback)
    if (side === 'a') setLabelA(fallback)
    else setLabelB(fallback)
  }

  const exportComparison = async () => {
    if (exporting) return
    setExporting(true)
    setExportError('')
    try {
      if (!panelARef.current || !panelBRef.current) throw new Error('Comparison panels are not visible.')
      const [snapshotA, snapshotB] = await Promise.all([
        captureStudioSnapshot(panelARef.current),
        captureStudioSnapshot(panelBRef.current),
      ])
      await exportComparisonPng({
        planA: snapshotA.canvas,
        planB: snapshotB.canvas,
        planALabel: shownLabelA.trim() || t('Plan A'),
        planBLabel: shownLabelB.trim() || t('Plan B'),
        title: sessionName,
        formatLabel: t(MATCH_FORMATS[format].name),
        brandKit,
        language,
      }, `${sessionName || 'tactical'}-comparison`)
    } catch {
      setExportError(t('The comparison image could not be exported. Please try again.'))
    } finally {
      setExporting(false)
    }
  }

  const renderPanel = (side: 'a' | 'b', workspace: SessionWorkspace, ref: RefObject<HTMLDivElement | null>, label: string, setLabel: (value: string) => void, homeSquad: typeof homeSquadA, awaySquad: typeof awaySquadA) => {
    const sideName = side === 'a' ? t('Plan A') : t('Plan B')
    const active = activeSide === side
    const handlers = editWithSide(side, selectSlot, moveLineupSlot, clearSlotSelection)
    return <div
      ref={ref}
      data-compare-panel={side}
      onPointerDownCapture={() => activate(side)}
      className={cn(
        'min-w-0 overflow-hidden rounded-2xl border bg-surface/60 transition-colors',
        active ? 'border-turf-400/45 shadow-[0_0_0_1px_rgba(63,200,132,0.12)]' : 'border-line',
      )}
    >
      <div className="flex flex-wrap items-center gap-2 border-b border-line/80 bg-canvas/35 px-2.5 py-2">
        <Badge size="sm" tone={side === 'a' ? 'turf' : 'gold'}>{side === 'a' ? 'A' : 'B'}</Badge>
        <label className="min-w-[120px] flex-1">
          <span className="sr-only">{side === 'a' ? t('Plan A label') : t('Plan B label')}</span>
          <input
            value={label}
            maxLength={80}
            data-compare-label={side}
            onChange={(event) => {
              const next = event.target.value
              setLabel(next)
              if (next.trim()) setComparisonLabel(side, next)
            }}
            onBlur={() => commitLabel(side, label, sideName)}
            onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur() }}
            className="h-8 w-full rounded-lg border border-line bg-canvas/55 px-2.5 text-[11.5px] font-semibold text-ink outline-none placeholder:text-ink-subtle focus:border-turf-400/50"
            placeholder={sideName}
          />
        </label>
        <button
          type="button"
          data-compare-activate={side}
          aria-pressed={active}
          onClick={() => activate(side)}
          className={cn(
            'inline-flex h-7 shrink-0 items-center rounded-md px-2 text-[10px] font-semibold transition-colors',
            active ? 'bg-turf-400/15 text-turf-100' : 'border border-line bg-surface/50 text-ink-muted hover:text-ink',
          )}
        >
          {active ? t('Editing') : t('Edit')} {side === 'a' ? 'A' : 'B'}
        </button>
      </div>
      <StudioViewport
        compact
        format={format}
        pitch={workspace.pitch}
        preset={preset}
        resetNonce={resetNonce}
        quality={quality}
        homeTeam={workspace.home}
        awayTeam={workspace.away}
        homeSquad={homeSquad}
        awaySquad={awaySquad}
        labelMode={workspace.display.playerLabelMode}
        selectedSlot={active ? selectedSlot : null}
        onSelectSlot={handlers.onSelectSlot}
        onMoveSlot={handlers.onMoveSlot}
        onClearSlotSelection={handlers.onClearSlotSelection}
        onSelectPreset={setCameraPreset}
        onResetCamera={resetActiveCamera}
        ball={workspace.ball}
        equipmentOverride={workspace.equipment}
        drawingsInteractive
        drawingsOverride={workspace.drawings}
        tacticalLayersOverride={workspace.tacticalLayers ?? EMPTY_LAYERS}
        representation={representation}
        onRepresentationChange={setRepresentation}
      />
    </div>
  }

  return <section aria-label={t('Plan A vs Plan B comparison')} data-compare-view="" className="space-y-2.5">
    <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-line/80 bg-surface/50 px-3 py-2">
      <span className="inline-flex items-center gap-2 text-[11.5px] font-semibold text-ink">
        <GitCompareArrows className="size-4 text-turf-300" aria-hidden="true" />
        {t('Plan A vs Plan B')}
      </span>
      <span className="hidden text-[10.5px] text-ink-subtle sm:inline">{t('Select a plan header or move a token to edit that side.')}</span>
      <div className="ms-auto flex flex-wrap items-center gap-1.5">
        <Button size="sm" variant="secondary" data-compare-copy="a-to-b" onClick={copyPlanAToPlanB} title={t('Replace Plan B with a copy of Plan A')}>
          <Copy className="size-3.5" aria-hidden="true" />{t('Copy A → B')}
        </Button>
        <Button size="sm" variant="secondary" data-compare-swap="" onClick={swapComparisonPlans} title={t('Swap Plan A and Plan B')}>
          <ArrowLeftRight className="size-3.5" aria-hidden="true" />{t('Swap A ↔ B')}
        </Button>
        <Button size="sm" data-compare-export-png="" onClick={() => { void exportComparison() }} disabled={exporting} title={t('Export both plans as one branded PNG')}>
          {exporting ? <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" /> : <Download className="size-3.5" aria-hidden="true" />}
          {exporting ? t('Exporting…') : t('Export Comparison (PNG)')}
        </Button>
      </div>
    </div>
    {exportError ? <p role="alert" className="rounded-lg border border-red-300/30 bg-red-300/[0.05] px-3 py-2 text-[11px] text-red-200">{exportError}</p> : null}
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 xl:gap-4">
      {renderPanel('a', workspaceA, panelARef, shownLabelA, setLabelA, homeSquadA, awaySquadA)}
      {renderPanel('b', workspaceB, panelBRef, shownLabelB, setLabelB, homeSquadB, awaySquadB)}
    </div>
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line/80 bg-surface/45 px-2.5 py-1.5">
      <div role="group" aria-label={t('Pitch format')} className="inline-flex flex-wrap items-center gap-0.5 rounded-lg border border-line bg-canvas/45 p-0.5">
        {MATCH_FORMAT_IDS.map((id) => {
          const active = format === id
          return <button
            key={id}
            type="button"
            data-compare-format={id}
            aria-pressed={active}
            onClick={() => { if (!active) setCompareFormat(id) }}
            className={cn(
              'inline-flex h-7 items-center rounded-md px-2 text-[10.5px] font-semibold transition-colors',
              active ? 'bg-turf-400/15 text-turf-100' : 'text-ink-subtle hover:text-ink',
            )}
          >
            {t(MATCH_FORMATS[id].name)}
          </button>
        })}
      </div>
      <div role="group" aria-label={t('Camera presets')} className="flex flex-wrap items-center gap-0.5">
        <Camera className="mx-1 size-3.5 text-ink-subtle" aria-hidden="true" />
        {CAMERA_PRESETS.map((option) => {
          const active = option.id === preset
          return <button
            key={option.id}
            type="button"
            aria-pressed={active}
            data-camera-preset={`compare-${option.id}`}
            title={t(option.description)}
            onClick={() => setCameraPreset(option.id)}
            className={cn(
              'inline-flex h-7 items-center whitespace-nowrap rounded-md px-2 text-[10.5px] font-semibold transition-colors',
              active ? 'bg-turf-400/10 text-turf-100' : 'text-ink-muted hover:bg-white/[0.04] hover:text-ink',
            )}
          >
            {t(option.label)}
          </button>
        })}
        <button
          type="button"
          onClick={resetActiveCamera}
          className="inline-flex h-7 items-center gap-1 rounded-md border border-line bg-surface/60 px-2 text-[10.5px] font-semibold text-ink-muted hover:text-ink"
        >
          <RotateCcw className="size-3" aria-hidden="true" />{t('Reset view')}
        </button>
      </div>
    </div>
    <StudioCanvasCaption />
  </section>
}
