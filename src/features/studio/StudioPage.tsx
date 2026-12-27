import { useDocumentTitle } from '@/hooks/useDocumentTitle'
import {
  selectActiveCameraPreset,
  selectActiveFormat,
  selectActiveWorkspace,
  useStudioStore,
} from '@/store'
import { StudioHeader } from './StudioHeader'
import { StudioInspector } from './StudioInspector'
import { StudioViewport } from './StudioViewport'
import { EditorToolbar } from './editor/EditorToolbar'
import { NoteDialog } from './editor/NoteDialog'
import { useEditorKeyboard } from './editor/useEditorKeyboard'
import { useStudioSimulation } from './simulation/useStudioSimulation'
import { SimulationTimelineBar } from './simulation/SimulationTimelineBar'

/**
 * Live Tactical Studio (Phase 3): 3D pitch engine, per-format workspaces,
 * squad-linked lineups with draggable player tokens, custom formations and
 * player label modes.
 */
export function StudioPage() {
  useEditorKeyboard()
  useDocumentTitle('Tactical Studio')
  const format = useStudioStore(selectActiveFormat)
  const workspace = useStudioStore(selectActiveWorkspace)
  const preset = useStudioStore(selectActiveCameraPreset)
  const resetNonce = useStudioStore((state) => state.cameraResetNonce)
  const quality = useStudioStore((state) => state.displayQuality)
  const representation = useStudioStore((state) => state.playerRepresentation)
  const setRepresentation = useStudioStore((state) => state.setPlayerRepresentation)
  const squads = useStudioStore((state) => state.squads)
  const selectedSlot = useStudioStore((state) => state.selectedSlot)
  const setCameraPreset = useStudioStore((state) => state.setCameraPreset)
  const resetActiveCamera = useStudioStore((state) => state.resetActiveCamera)
  const selectSlot = useStudioStore((state) => state.selectSlot)
  const moveLineupSlot = useStudioStore((state) => state.moveLineupSlot)
  const clearSlotSelection = useStudioStore((state) => state.clearSlotSelection)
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
            ball={displayWorkspace.ball}
            equipmentOverride={displayWorkspace.equipment}
            hiddenDrawingIds={simulation.hiddenDrawingIds}
            locked={simulation.locked}
            drawingsInteractive={!simulation.simulationMode}
            liveSimulation={simulation.liveRef}
            representation={representation}
            onRepresentationChange={setRepresentation}
          />
          {simulation.simulationMode ? <SimulationTimelineBar simulation={simulation} workspace={workspace} /> : null}
          </div>
          <StudioInspector format={format} workspace={displayWorkspace} quality={quality} />
        </div>

      </div>
    </div>
  )
}
