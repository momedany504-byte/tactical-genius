import { useEffect, useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useDocumentTitle } from '@/hooks/useDocumentTitle'
import { MATCH_FORMAT_IDS } from '@/domain'
import type { MatchFormatId } from '@/domain'
import { suggestedDrawingsToTactical } from '@/services/analysis/overlay'
import {
  selectActiveCameraPreset,
  selectActiveFormat,
  selectActiveWorkspace,
  selectEditingWorkspace,
  useStudioStore,
} from '@/store'
import { StudioHeader } from './StudioHeader'
import { StudioInspector } from './StudioInspector'
import { StudioViewport } from './StudioViewport'
import { EditorToolbar } from './editor/EditorToolbar'
import { ComparisonView } from './ComparisonView'
import { StudioCanvasCaption } from './StudioCanvasCaption'
import { NoteDialog } from './editor/NoteDialog'
import { useEditorKeyboard } from './editor/useEditorKeyboard'
import { useStudioSimulation } from './simulation/useStudioSimulation'
import { SimulationTimelineBar } from './simulation/SimulationTimelineBar'
import { openProjectSession, useProjectStore } from '@/store/projectStore'

/**
 * Live Tactical Studio (Phase 3): 3D pitch engine, per-format workspaces,
 * squad-linked lineups with draggable player tokens, custom formations and
 * player label modes.
 */
export function StudioPage() {
  useEditorKeyboard()
  useDocumentTitle('Tactical Studio')
  const [searchParams] = useSearchParams()
  const projectReady = useProjectStore((state) => state.ready)
  const requestedSession = searchParams.get('session')
  const requestedFormat = searchParams.get('format')
  const requestedCompare = searchParams.get('compare') === '1'
  useEffect(() => {
    if (!projectReady) return
    const store = useStudioStore.getState()
    if (requestedSession && useProjectStore.getState().sessions.some((session) => session.id === requestedSession)) {
      if (store.session.id !== requestedSession) openProjectSession(requestedSession)
    }
    const format = MATCH_FORMAT_IDS.includes(requestedFormat as MatchFormatId) ? requestedFormat as MatchFormatId : null
    const current = useStudioStore.getState()
    if (requestedCompare) {
      if (format && current.session.activeFormat !== format) current.setCompareFormat(format)
      useStudioStore.getState().setCompareMode(true)
    } else if (format) {
      current.setActiveFormat(format)
    }
  }, [projectReady, requestedSession, requestedFormat, requestedCompare])
  const format = useStudioStore(selectActiveFormat)
  const workspace = useStudioStore(selectActiveWorkspace)
  const preset = useStudioStore(selectActiveCameraPreset)
  const resetNonce = useStudioStore((state) => state.cameraResetNonce)
  const quality = useStudioStore((state) => state.displayQuality)
  const representation = useStudioStore((state) => state.playerRepresentation)
  const setRepresentation = useStudioStore((state) => state.setPlayerRepresentation)
  const setActiveFormat = useStudioStore((state) => state.setActiveFormat)
  const compareMode = useStudioStore((state) => state.compareMode)
  const comparison = useStudioStore((state) => state.session.comparisons?.[state.session.activeFormat] ?? null)
  const editingWorkspace = useStudioStore(selectEditingWorkspace)
  const squads = useStudioStore((state) => state.squads)
  const selectedSlot = useStudioStore((state) => state.selectedSlot)
  const setCameraPreset = useStudioStore((state) => state.setCameraPreset)
  const resetActiveCamera = useStudioStore((state) => state.resetActiveCamera)
  const selectSlot = useStudioStore((state) => state.selectSlot)
  const moveLineupSlot = useStudioStore((state) => state.moveLineupSlot)
  const clearSlotSelection = useStudioStore((state) => state.clearSlotSelection)
  const simulation = useStudioSimulation(workspace)
  const displayWorkspace = simulation.displayWorkspace
  const aiOverlay = useStudioStore((state) => state.aiOverlay)
  // The AI overlay is preview-only: it is merged for rendering here and never
  // stored in the workspace until the coach explicitly keeps it as a drawing.
  const drawingsOverride = useMemo(() => {
    if (!aiOverlay || aiOverlay.format !== format) return undefined
    const overlayDrawings = suggestedDrawingsToTactical(aiOverlay.suggestions, workspace)
    return overlayDrawings.length ? [...workspace.drawings, ...overlayDrawings] : undefined
  }, [aiOverlay, format, workspace])

  const homeSquad = workspace.home.squadId
    ? (squads.find((squad) => squad.id === workspace.home.squadId) ?? null)
    : null
  const awaySquad = workspace.away.squadId
    ? (squads.find((squad) => squad.id === workspace.away.squadId) ?? null)
    : null

  return (
    <div className={compareMode ? 'mx-auto w-full max-w-[1680px] px-4 py-5 sm:px-6 sm:py-6 lg:px-8' : 'mx-auto w-full max-w-[1480px] px-5 py-6 sm:px-8 sm:py-8 lg:px-10 lg:py-10'}>
      <div className="space-y-5 sm:space-y-6">
        <StudioHeader
          format={format}
          standard={workspace.pitch.standard}
        />

        <NoteDialog />
        {compareMode && comparison ? (
          <div className="space-y-4">
            <div className="min-w-0 space-y-2.5">
              <EditorToolbar />
              <ComparisonView />
            </div>
            <StudioInspector format={format} workspace={editingWorkspace} quality={quality} />
          </div>
        ) : (
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_300px] xl:items-start">
            <div className="min-w-0 space-y-2.5">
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
                drawingsOverride={drawingsOverride}
                hiddenDrawingIds={simulation.hiddenDrawingIds}
                locked={simulation.locked}
                drawingsInteractive={!simulation.simulationMode}
                liveSimulation={simulation.liveRef}
                representation={representation}
                onRepresentationChange={setRepresentation}
                showFormatSwitcher
                onSelectFormat={setActiveFormat}
              />
              {simulation.simulationMode ? <SimulationTimelineBar simulation={simulation} workspace={workspace} /> : null}
              <StudioCanvasCaption />
            </div>
            <StudioInspector format={format} workspace={displayWorkspace} quality={quality} />
          </div>
        )}

      </div>
    </div>
  )
}
