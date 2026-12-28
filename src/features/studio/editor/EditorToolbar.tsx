import { useState } from 'react'
import {
  ArrowRight,
  ChevronDown,
  Clapperboard,
  Eraser,
  Eye,
  EyeOff,
  GitCompareArrows,
  Magnet,
  MousePointer2,
  Redo2,
  Route,
  Spline,
  SquareDashed,
  Undo2,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { Card } from '@/components/ui/Card'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { IconButton } from '@/components/ui/IconButton'
import { PopoverMenu, toolbarMenuItemClassName } from '@/components/ui/PopoverMenu'
import { ProBadge } from '@/components/ui/ProBadge'
import { Tooltip } from '@/components/ui/Tooltip'
import { canUseProFeature } from '@/config/entitlements'
import { openEarlyAccess } from '@/features/early-access/earlyAccessState'
import { ProjectStatus } from '@/features/sessions/ProjectStatus'
import { ShareLinkButton } from '@/features/share/ShareLinkButton'
import { useCapabilities } from '@/services/auth/capabilities'
import { useLanguage } from '@/services/localization'
import type { EditorTool } from '@/domain/drawing'
import { cn } from '@/lib/cn'
import { selectEditingWorkspace, useStudioStore } from '@/store'
import { StudioExportMenu } from '@/features/studio/StudioExportMenu'
import { EDITOR_TOOLS } from './editorTools'
import { EquipmentPalette } from './EquipmentPalette'

const TOOL_ICONS: Readonly<Record<EditorTool, LucideIcon>> = {
  select: MousePointer2,
  pass: Route,
  movement: ArrowRight,
  run: Spline,
  'defensive-line': ArrowRight,
  'pressing-zone': SquareDashed,
  'tactical-area': SquareDashed,
  freehand: Spline,
  note: MousePointer2,
  'press-zone': SquareDashed,
  'cover-shadow': SquareDashed,
}

const compactLabel = 'hidden min-[1700px]:inline'

export function EditorToolbar() {
  const { t } = useLanguage()
  const tool = useStudioStore((state) => state.editorTool)
  const count = useStudioStore((state) => selectEditingWorkspace(state).drawings.length)
  const history = useStudioStore((state) => state.history)
  const compareMode = useStudioStore((state) => state.compareMode)
  const setTool = useStudioStore((state) => state.setEditorTool)
  const undo = useStudioStore((state) => state.undo)
  const redo = useStudioStore((state) => state.redo)
  const clear = useStudioStore((state) => state.clearDrawings)
  const simulationMode = useStudioStore((state) => state.simulationMode)
  const smartBallSnap = useStudioStore((state) => state.smartBallSnap)
  const setSimulationMode = useStudioStore((state) => state.setSimulationMode)
  const setSmartBallSnap = useStudioStore((state) => state.setSmartBallSnap)
  const layerCount = useStudioStore((state) => selectEditingWorkspace(state).tacticalLayers?.length ?? 0)
  const showLayers = useStudioStore((state) => state.showTacticalLayers)
  const setShowLayers = useStudioStore((state) => state.setShowTacticalLayers)
  const setCompareMode = useStudioStore((state) => state.setCompareMode)
  const entitlement = useCapabilities()
  const [confirmClear, setConfirmClear] = useState(false)

  const chooseTool = (item: (typeof EDITOR_TOOLS)[number]) => {
    if (item.pro && !canUseProFeature('pressing_tools', entitlement)) {
      openEarlyAccess('pro_feature')
      return
    }
    setTool(item.id)
  }
  const commonTools = EDITOR_TOOLS.filter((item) => ['select', 'pass', 'movement', 'run', 'pressing-zone'].includes(item.id))
  const moreTools = EDITOR_TOOLS.filter((item) => !commonTools.includes(item))
  const hintFor = (item: (typeof EDITOR_TOOLS)[number]) => `${t(item.label)} (${item.key}) — ${t(item.hint)}`

  return <Card className="p-2.5" data-editor-toolbar="">
    <div role="toolbar" aria-label={t('Primary actions')} className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
        <ProjectStatus />
        <ShareLinkButton />
        <button
          type="button"
          data-compare-toggle=""
          aria-pressed={compareMode}
          title={t(compareMode ? 'Close side-by-side comparison' : 'Compare Plan A with Plan B side by side')}
          onClick={() => setCompareMode(!compareMode)}
          className={cn(
            'inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-[11.5px] font-semibold transition-colors',
            compareMode
              ? 'border-turf-400/45 bg-turf-400/10 text-turf-100'
              : 'border-line bg-surface/60 text-ink-muted hover:border-line-strong hover:text-ink',
          )}
        >
          <GitCompareArrows className="size-3.5" aria-hidden="true" />
          {t('Compare (A vs B)')}
        </button>
      </div>
      <StudioExportMenu />
    </div>

    <div role="toolbar" aria-label={t('Tactical drawing tools')} className="mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-1.5 border-t border-line/70 pt-2">
      <div className="flex min-w-0 flex-wrap items-center gap-1">
        {commonTools.map((item) => {
          const Icon = TOOL_ICONS[item.id]
          return <button
            key={item.id}
            type="button"
            data-editor-tool={item.id}
            aria-label={t(item.label)}
            aria-pressed={tool === item.id}
            aria-keyshortcuts={item.key}
            title={hintFor(item)}
            onClick={() => chooseTool(item)}
            className={cn(
              'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border px-2 text-[10.5px] font-semibold transition-colors',
              tool === item.id
                ? 'border-turf-400/40 bg-turf-400/10 text-turf-100'
                : 'border-line bg-canvas/40 text-ink-muted hover:text-ink',
            )}
          >
            {Icon ? <Icon className="size-3.5" strokeWidth={1.9} aria-hidden="true" /> : null}
            <span className={compactLabel}>{t(item.label)}</span>
          </button>
        })}
        <PopoverMenu
          label={t('More tools')}
          trigger={<><span>{t('More')}</span><ChevronDown className="size-3.5" aria-hidden="true" /></>}
          menuClassName="min-w-[236px]"
        >
          {(close) => moreTools.map((item) => {
            const Icon = TOOL_ICONS[item.id]
            return <button
              key={item.id}
              type="button"
              role="menuitem"
              data-editor-tool={item.id}
              aria-pressed={tool === item.id}
              aria-keyshortcuts={item.key}
              title={hintFor(item)}
              onClick={() => { chooseTool(item); close() }}
              className={cn(toolbarMenuItemClassName, tool === item.id && 'bg-turf-400/10 text-turf-100')}
            >
              {Icon ? <Icon className="size-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" /> : null}
              <span className="min-w-0 flex-1">{t(item.label)}</span>
              {item.pro ? <ProBadge /> : null}
              <kbd className="font-mono text-[9px] opacity-60">{item.key}</kbd>
            </button>
          })}
        </PopoverMenu>
      </div>

      <div role="group" aria-label={t('Board tools')} className="flex items-center gap-1 rounded-lg border border-line/80 bg-canvas/25 p-0.5">
        <EquipmentPalette compact />
        <button
          type="button"
          data-simulation-mode-button=""
          aria-pressed={simulationMode}
          aria-label={t('Simulation Mode')}
          title={compareMode ? t('Exit compare to use Simulation Mode') : t('Simulate this tactic with keyframes on the board')}
          disabled={compareMode}
          onClick={() => setSimulationMode(!simulationMode)}
          className={cn(
            'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border-0 px-2 text-[10.5px] font-semibold transition-colors disabled:pointer-events-none disabled:opacity-40',
            simulationMode ? 'bg-gold-300/15 text-gold-100' : 'text-ink-muted hover:bg-white/[0.04] hover:text-ink',
          )}
        >
          <Clapperboard className="size-3.5" strokeWidth={1.9} aria-hidden="true" />
          <span className="sr-only">{t('Simulation Mode')}</span>
        </button>
        <button
          type="button"
          data-smart-ball-snap-toggle=""
          aria-pressed={smartBallSnap}
          aria-label={t('Smart Ball Snap')}
          title={t("Snap the ball to a player's feet when dragged close")}
          onClick={() => setSmartBallSnap(!smartBallSnap)}
          className={cn(
            'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border-0 px-2 text-[10.5px] font-semibold transition-colors',
            smartBallSnap ? 'bg-turf-400/10 text-turf-100' : 'text-ink-muted hover:bg-white/[0.04] hover:text-ink',
          )}
        >
          <Magnet className="size-3.5" strokeWidth={1.9} aria-hidden="true" />
          <span className="sr-only">{t('Smart Ball Snap')}</span>
        </button>
      </div>

      <div className="ms-auto flex shrink-0 items-center gap-0.5" role="group" aria-label={t('Edit actions')}>
        <Tooltip content={`${t('Undo')} · Ctrl+Z`}>
          <IconButton variant="outline" size="sm" label={t('Undo')} icon={Undo2} onClick={undo} disabled={!history.past.length && !history.group} data-editor-undo="" />
        </Tooltip>
        <Tooltip content={`${t('Redo')} · Ctrl+Y`}>
          <IconButton variant="outline" size="sm" label={t('Redo')} icon={Redo2} onClick={redo} disabled={!history.future.length} data-editor-redo="" />
        </Tooltip>
        <Tooltip content={`${t(showLayers ? 'Hide layers' : 'Show layers')}${layerCount ? ` · ${layerCount}` : ''}`}>
          <IconButton
            variant="outline"
            size="sm"
            label={t(showLayers ? 'Hide layers' : 'Show layers')}
            icon={showLayers ? Eye : EyeOff}
            aria-pressed={showLayers}
            onClick={() => setShowLayers(!showLayers)}
            data-tactical-layers-toggle=""
            className={showLayers ? 'border-turf-400/35 bg-turf-400/10 text-turf-100' : undefined}
          />
        </Tooltip>
        <Tooltip content={`${t('Clear drawings')}${count ? ` · ${count}` : ''}`}>
          <IconButton variant="outline" size="sm" label={t('Clear drawings')} icon={Eraser} onClick={() => setConfirmClear(true)} disabled={!count} data-clear-drawings="" />
        </Tooltip>
      </div>
    </div>

    <ConfirmDialog
      open={confirmClear}
      title={t('Clear all drawings?')}
      description={`${t('Remove all drawings from this workspace. You can undo this action.')} (${count})`}
      confirmLabel={t('Clear drawings')}
      confirmDataAttr="confirm-clear-drawings"
      onClose={() => setConfirmClear(false)}
      onConfirm={() => { clear(); setConfirmClear(false) }}
    />
  </Card>
}
