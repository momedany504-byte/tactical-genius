import { useState } from 'react'
import { Clapperboard, Eye, EyeOff, Magnet } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { MATCH_FORMAT_IDS, MATCH_FORMATS } from '@/domain'
import { useStudioStore } from '@/store'
import { cn } from '@/lib/cn'
import { EDITOR_TOOLS } from './editorTools'
import { EquipmentPalette } from './EquipmentPalette'
import { ProjectStatus } from '@/features/sessions/ProjectStatus'
import { StudioExportMenu } from '@/features/studio/StudioExportMenu'
import { useLanguage } from '@/services/localization'
import { ProBadge } from '@/components/ui/ProBadge'
import { canUseProFeature } from '@/config/entitlements'
import { useCapabilities } from '@/services/auth/capabilities'
import { openEarlyAccess } from '@/features/early-access/earlyAccessState'
import { ShareLinkButton } from '@/features/share/ShareLinkButton'

export function EditorToolbar() {
  const { t } = useLanguage()
  const tool = useStudioStore((state) => state.editorTool)
  const message = useStudioStore((state) => state.editorMessage)
  const format = useStudioStore((state) => state.session.activeFormat)
  const setFormat = useStudioStore((state) => state.setActiveFormat)
  const count = useStudioStore((state) => state.session.workspaces[state.session.activeFormat]!.drawings.length)
  const selectedDrawing = useStudioStore((state) => state.selectedDrawingId)
  const selectedEquipment = useStudioStore((state) => state.selectedEquipmentId)
  const selectedPlayer = useStudioStore((state) => state.selectedSlot)
  const selectedLayer = useStudioStore((state) => state.selectedLayerId)
  const history = useStudioStore((state) => state.history)
  const setTool = useStudioStore((state) => state.setEditorTool)
  const undo = useStudioStore((state) => state.undo)
  const redo = useStudioStore((state) => state.redo)
  const clear = useStudioStore((state) => state.clearDrawings)
  const simulationMode = useStudioStore((state) => state.simulationMode)
  const smartBallSnap = useStudioStore((state) => state.smartBallSnap)
  const setSimulationMode = useStudioStore((state) => state.setSimulationMode)
  const setSmartBallSnap = useStudioStore((state) => state.setSmartBallSnap)
  const layerCount = useStudioStore((state) => state.session.workspaces[state.session.activeFormat]!.tacticalLayers?.length ?? 0)
  const showLayers = useStudioStore((state) => state.showTacticalLayers)
  const setShowLayers = useStudioStore((state) => state.setShowTacticalLayers)
  const entitlement = useCapabilities()
  const chooseTool = (item: (typeof EDITOR_TOOLS)[number]) => {
    if (item.pro && !canUseProFeature('pressing_tools', entitlement)) {
      openEarlyAccess('pro_feature')
      return
    }
    setTool(item.id)
  }
  const [confirmClear, setConfirmClear] = useState(false)
  const commonTools = EDITOR_TOOLS.filter((item) => ['select', 'pass', 'movement', 'run', 'pressing-zone'].includes(item.id))
  const moreTools = EDITOR_TOOLS.filter((item) => !commonTools.includes(item))
  return <Card className="p-3" data-editor-toolbar="">
    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-muted">
      <span>{MATCH_FORMATS[format].name} · <span data-drawing-count={count}>{count} drawings</span> · {selectedDrawing ? 'Drawing selected' : selectedLayer ? 'Layer selected' : selectedEquipment ? 'Equipment selected' : selectedPlayer ? 'Player selected' : 'No selection'}</span>
      <ProjectStatus />
      <div className="flex flex-wrap items-center gap-1.5">
        <ShareLinkButton />
        <StudioExportMenu />
      </div>
    </div>
    <div className="mt-2 flex flex-wrap items-center gap-2" data-studio-format-switcher="">
      <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-subtle">{t('Pitch format')}</span>
      <div role="group" aria-label={t('Pitch format')} className="inline-flex flex-wrap gap-1">
        {MATCH_FORMAT_IDS.map((id) => {
          const active = format === id
          return (
            <button
              key={id}
              type="button"
              data-format-switcher={id}
              aria-pressed={active}
              onClick={() => { if (!active) setFormat(id) }}
              className={cn(
                'inline-flex h-8 items-center rounded-lg border px-2.5 text-[10.5px] font-semibold transition-colors',
                active ? 'border-turf-400/40 bg-turf-400/10 text-turf-100' : 'border-line bg-canvas/40 text-ink-muted hover:text-ink',
              )}
            >
              {t(MATCH_FORMATS[id].name)}
            </button>
          )
        })}
      </div>
    </div>
    <div role="toolbar" aria-label={t('Tactical drawing tools')} className="mt-2 flex flex-wrap gap-1.5 pb-1">
      {commonTools.map((item) => <button key={item.id} type="button" data-editor-tool={item.id}
        aria-pressed={tool === item.id} aria-keyshortcuts={item.key} title={item.hint}
        onClick={() => chooseTool(item)} className={cn('min-h-10 shrink-0 rounded-lg border px-3 text-[11px] font-semibold transition-colors',
          tool === item.id ? 'border-turf-400/40 bg-turf-400/10 text-turf-100' : 'border-line bg-canvas/40 text-ink-muted hover:text-ink')}>
        {t(item.label)} <kbd className="ms-1.5 font-mono text-[9px] opacity-60">{item.key}</kbd>
      </button>)}
      <details className="relative shrink-0">
        <summary className="flex min-h-10 cursor-pointer list-none items-center rounded-lg border border-line bg-canvas/40 px-3 text-[11px] font-semibold text-ink-muted">{t('More tools')}</summary>
        <div role="toolbar" aria-label={t('More tactical drawing tools')} className="absolute start-0 top-11 z-20 grid min-w-52 gap-1 rounded-xl border border-line bg-surface p-2 shadow-panel">
          {moreTools.map((item) => <button key={item.id} type="button" data-editor-tool={item.id}
            aria-pressed={tool === item.id} aria-keyshortcuts={item.key} title={item.hint}
            onClick={() => chooseTool(item)} className={cn('min-h-10 rounded-lg border px-3 text-start text-[11px] font-semibold transition-colors',
              tool === item.id ? 'border-turf-400/40 bg-turf-400/10 text-turf-100' : 'border-line bg-canvas/40 text-ink-muted hover:text-ink')}>
            {t(item.label)} {item.pro ? <ProBadge className="ms-1.5" /> : null}<kbd className="ms-1.5 font-mono text-[9px] opacity-60">{item.key}</kbd>
          </button>)}
        </div>
      </details>
      <EquipmentPalette />
      <button
        type="button"
        data-tactical-layers-toggle=""
        aria-pressed={showLayers}
        title={t(showLayers ? 'Hide layers' : 'Show layers')}
        onClick={() => setShowLayers(!showLayers)}
        className={cn('inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-[11px] font-semibold transition-colors',
          showLayers ? 'border-turf-400/35 bg-turf-400/10 text-turf-100' : 'border-line bg-canvas/40 text-ink-muted hover:text-ink')}
      >
        {showLayers ? <Eye className="size-3.5" aria-hidden="true" /> : <EyeOff className="size-3.5" aria-hidden="true" />}
        {t(showLayers ? 'Hide layers' : 'Show layers')} {layerCount ? `· ${layerCount}` : ''}
      </button>
      <span className="mx-0.5 hidden h-9 w-px self-center bg-line sm:inline-block" aria-hidden="true" />
      <button
        type="button"
        data-simulation-mode-button=""
        aria-pressed={simulationMode}
        aria-label={t('Simulation Mode')}
        title={t('Simulate this tactic with keyframes on the board')}
        onClick={() => setSimulationMode(!simulationMode)}
        className={cn('inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-[11px] font-semibold transition-colors',
          simulationMode ? 'border-gold-300/60 bg-gold-300/15 text-gold-100' : 'border-line bg-canvas/40 text-ink-muted hover:text-ink')}
      >
        <Clapperboard className="size-3.5" strokeWidth={1.9} aria-hidden="true" />{t('Simulation Mode')}
      </button>
      <button
        type="button"
        data-smart-ball-snap-toggle=""
        aria-pressed={smartBallSnap}
        aria-label={t('Smart Ball Snap')}
        title={t('Snap the ball to a player\'s feet when dragged close')}
        onClick={() => setSmartBallSnap(!smartBallSnap)}
        className={cn('inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-[11px] font-semibold transition-colors',
          smartBallSnap ? 'border-turf-400/35 bg-turf-400/10 text-turf-100' : 'border-line bg-canvas/40 text-ink-muted hover:text-ink')}
      >
        <Magnet className="size-3.5" strokeWidth={1.9} aria-hidden="true" />{t('Smart Ball Snap')}
      </button>
    </div>
    <div className="mt-3 flex flex-wrap items-center gap-2">
      <Button variant="secondary" onClick={undo} disabled={!history.past.length && !history.group} data-editor-undo="">Undo</Button>
      <Button variant="secondary" onClick={redo} disabled={!history.future.length} data-editor-redo="">Redo</Button>
      <Button variant="secondary" onClick={() => setConfirmClear(true)} disabled={!count} data-clear-drawings="">Clear drawings</Button>
      <span className="text-[10px] text-ink-subtle">Ctrl/Cmd+Z · Shift+Z or Ctrl+Y</span>
    </div>
    <p role="status" className="mt-2.5 text-[11.5px] leading-5 text-ink-muted">{message ?? EDITOR_TOOLS.find((item) => item.id === tool)?.hint}</p>
    <p className="mt-1 text-[10.5px] text-ink-subtle">Up to 200 drawings; zones support 64 corners.</p>
    <ConfirmDialog open={confirmClear} title="Clear all drawings?" description={`Remove all ${count} drawings from this ${MATCH_FORMATS[format].name} workspace. You can undo this action.`}
      confirmLabel="Clear drawings" confirmDataAttr="confirm-clear-drawings"
      onClose={() => setConfirmClear(false)} onConfirm={() => { clear(); setConfirmClear(false) }} />
  </Card>
}
