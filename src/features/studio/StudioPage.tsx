import { useCallback, useState } from 'react'
import { Check } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { Card } from '@/components/ui/Card'
import { SectionHeader } from '@/components/ui/SectionHeader'
import { FormatSpecExplorer } from '@/features/formats/FormatSpecExplorer'
import { useDocumentTitle } from '@/hooks/useDocumentTitle'
import {
  selectActiveCameraPreset,
  selectActiveFormat,
  selectActiveWorkspace,
  useStudioStore,
} from '@/store'
import type { RenderMetrics } from './scene/sceneTelemetry'
import { StudioHeader } from './StudioHeader'
import { StudioInspector } from './StudioInspector'
import { StudioViewport } from './StudioViewport'
import { EditorToolbar } from './editor/EditorToolbar'
import { NoteDialog } from './editor/NoteDialog'
import { useEditorKeyboard } from './editor/useEditorKeyboard'
import type { SimulationFrame } from '@/domain/simulation'
import { useStudioSimulation } from './simulation/useStudioSimulation'
import { SimulationTimelineBar } from './simulation/SimulationTimelineBar'

/**
 * Live Tactical Studio (Phase 3): 3D pitch engine, per-format workspaces,
 * squad-linked lineups with draggable player tokens, custom formations and
 * player label modes.
 */
export function StudioPage({ embedded = false, simulationFrame }: { embedded?: boolean; simulationFrame?: SimulationFrame | null }) {
  useEditorKeyboard()
  useDocumentTitle(embedded ? 'Live Lecture' : 'Tactical Studio')
  const format = useStudioStore(selectActiveFormat)
  const workspace = useStudioStore(selectActiveWorkspace)
  const preset = useStudioStore(selectActiveCameraPreset)
  const resetNonce = useStudioStore((state) => state.cameraResetNonce)
  const quality = useStudioStore((state) => state.displayQuality)
  const squads = useStudioStore((state) => state.squads)
  const selectedSlot = useStudioStore((state) => state.selectedSlot)
  const setActiveFormat = useStudioStore((state) => state.setActiveFormat)
  const setCameraPreset = useStudioStore((state) => state.setCameraPreset)
  const resetActiveCamera = useStudioStore((state) => state.resetActiveCamera)
  const selectSlot = useStudioStore((state) => state.selectSlot)
  const moveLineupSlot = useStudioStore((state) => state.moveLineupSlot)
  const clearSlotSelection = useStudioStore((state) => state.clearSlotSelection)
  const [metrics, setMetrics] = useState<RenderMetrics | null>(null)
  const handleMetrics = useCallback((next: RenderMetrics) => setMetrics(next), [])
  const simulation = useStudioSimulation(workspace)
  const displayWorkspace = simulation.displayWorkspace

  const homeSquad = workspace.home.squadId
    ? (squads.find((squad) => squad.id === workspace.home.squadId) ?? null)
    : null
  const awaySquad = workspace.away.squadId
    ? (squads.find((squad) => squad.id === workspace.away.squadId) ?? null)
    : null

  return (
    <div className="mx-auto w-full max-w-[1240px] px-5 py-6 sm:px-8 sm:py-8 lg:px-10 lg:py-10">
      <div className="space-y-5 sm:space-y-6">
        <StudioHeader
          format={format}
          standard={workspace.pitch.standard}
          onFormatChange={setActiveFormat}
        />

        <NoteDialog />
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px] xl:items-start">
          <div className="min-w-0 space-y-3">
          <EditorToolbar />
          <StudioViewport
            format={format}
            pitch={workspace.pitch}
            preset={preset}
            resetNonce={resetNonce}
            quality={quality}
            homeTeam={displayWorkspace.home}
            awayTeam={displayWorkspace.away}
            homeSquad={homeSquad}
            awaySquad={awaySquad}
            labelMode={workspace.display.playerLabelMode}
            selectedSlot={selectedSlot}
            onSelectSlot={selectSlot}
            onMoveSlot={moveLineupSlot}
            onClearSlotSelection={clearSlotSelection}
            onSelectPreset={setCameraPreset}
            onResetCamera={resetActiveCamera}
            onMetrics={handleMetrics}
            simulationFrame={simulationFrame}
            ball={displayWorkspace.ball}
            equipmentOverride={displayWorkspace.equipment}
            hiddenDrawingIds={simulation.hiddenDrawingIds}
            locked={simulation.locked}
            drawingsInteractive={!simulation.simulationMode}
          />
          {simulation.simulationMode ? <SimulationTimelineBar simulation={simulation} workspace={workspace} /> : null}
          </div>
          <StudioInspector format={format} workspace={displayWorkspace} quality={quality} metrics={metrics} />
        </div>

        {!embedded && <section
          id="formats"
          aria-labelledby="studio-formats-heading"
          className="tg-rise tg-rise-3 scroll-mt-24"
        >
          <Card className="p-5 sm:p-6">
            <SectionHeader
              id="studio-formats-heading"
              eyebrow="Format reference"
              title="Official dimensions behind every environment"
              description="The 3D pitch is generated from this domain data. Compare the official markings, training ranges and goal sizes that drive all three environments."
              actions={
                <Badge tone="turf" icon={Check} size="sm">
                  Live data
                </Badge>
              }
            />
            <FormatSpecExplorer idPrefix="studio-format-tabs" className="mt-5" />
          </Card>
        </section>}
      </div>
    </div>
  )
}
