import { EDITOR_TOOLS } from './editor/editorTools'
import { useLanguage } from '@/services/localization'
import { selectEditingWorkspace, useStudioStore } from '@/store'

/**
 * Tiny muted help caption below the pitch. The canvas starts immediately under
 * the toolbar, so selection/tool guidance never consumes vertical space above it.
 */
export function StudioCanvasCaption() {
  const { t } = useLanguage()
  const tool = useStudioStore((state) => state.editorTool)
  const message = useStudioStore((state) => state.editorMessage)
  const drawingCount = useStudioStore((state) => selectEditingWorkspace(state).drawings.length)
  const hint = message ?? EDITOR_TOOLS.find((item) => item.id === tool)?.hint ?? ''
  return (
    <div data-pitch-caption="" className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 px-1 text-[10px] leading-4 text-ink-subtle">
      {hint ? <span className="min-w-0 text-ink-muted">{t(hint)}</span> : null}
      <span className="ms-auto whitespace-nowrap" data-drawing-count={drawingCount}>
        {t('Up to 200 drawings; zones support 64 corners.')} · {drawingCount} {t('drawings')}
      </span>
    </div>
  )
}
