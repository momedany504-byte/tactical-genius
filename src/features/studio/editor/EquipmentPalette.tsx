import { useEffect, useRef, useState } from 'react'
import { ChevronDown, Package } from 'lucide-react'
import { clamp, EQUIPMENT_CATEGORIES, EQUIPMENT_ITEM_INFO, EQUIPMENT_TYPES_BY_CATEGORY } from '@/domain'
import type { EquipmentType } from '@/domain'
import { cn } from '@/lib/cn'
import { useLanguage } from '@/services/localization'
import { useClampedPosition } from '@/hooks/useClampedPosition'
import { selectEditingWorkspace, useStudioStore } from '@/store'
import { EQUIPMENT_CATEGORY_ICONS, EQUIPMENT_COLOR_SWATCHES, EQUIPMENT_DRAG_COLOR_MIME, EQUIPMENT_DRAG_MIME, EQUIPMENT_TYPE_ICONS } from './equipmentUi'

/** Compact toolbar entry point for the categorized training-equipment palette. */
export function EquipmentPalette({ compact = false }: { compact?: boolean }) {
  const { t } = useLanguage()
  const [open, setOpen] = useState(false)
  const [placementColor, setPlacementColor] = useState<string>(EQUIPMENT_COLOR_SWATCHES[0])
  const rootRef = useRef<HTMLDivElement>(null)
  const toggleRef = useRef<HTMLButtonElement>(null)
  const count = useStudioStore((state) => selectEditingWorkspace(state).equipment?.length ?? 0)
  const { contentRef: paletteRef, style: paletteStyle } = useClampedPosition<HTMLDivElement>({
    open,
    anchorRef: toggleRef,
    ownerRef: rootRef,
    gap: 8,
  })
  const addEquipment = useStudioStore((state) => state.addEquipment)
  const setEquipmentColor = useStudioStore((state) => state.setEquipmentColor)
  const clearEquipment = useStudioStore((state) => state.clearEquipment)

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) setOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.stopPropagation(); setOpen(false) }
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  const placeAtDefault = (type: EquipmentType) => {
    const offset = (count % 5) - 2
    const row = Math.floor(count / 5) % 5 - 2
    const id = addEquipment(type, { x: clamp(0.5 + offset * 0.055, 0.1, 0.9), y: clamp(0.5 + row * 0.06, 0.1, 0.9) })
    if (id && type !== 'extra-ball') setEquipmentColor(id, placementColor)
    setOpen(false)
  }

  const startDrag = (event: React.DragEvent<HTMLButtonElement>, type: EquipmentType) => {
    event.dataTransfer.setData(EQUIPMENT_DRAG_MIME, type)
    event.dataTransfer.setData(EQUIPMENT_DRAG_COLOR_MIME, placementColor)
    event.dataTransfer.effectAllowed = 'copy'
    setOpen(false)
  }

  return <div ref={rootRef} className="relative shrink-0" data-training-equipment="">
    <button
      ref={toggleRef}
      type="button"
      data-training-equipment-toggle=""
      aria-haspopup="dialog"
      aria-expanded={open}
      onClick={() => setOpen((value) => !value)}
      title={t('Training Equipment')}
      className={cn('inline-flex shrink-0 items-center gap-1.5 rounded-lg border font-semibold transition-colors',
        compact ? 'h-8 px-2 text-[10.5px]' : 'min-h-10 px-3 text-[11px]',
        open ? 'border-turf-400/40 bg-turf-400/10 text-turf-100' : 'border-line bg-canvas/40 text-ink-muted hover:text-ink')}
    >
      <Package className="size-3.5" strokeWidth={1.9} aria-hidden="true" />
      <span className={compact ? 'sr-only' : undefined}>{t('Training Equipment')}</span>
      {count > 0 ? <span data-equipment-count={count} className="rounded-full bg-turf-400/15 px-1.5 py-0.5 font-mono text-[9.5px] text-turf-200">{count}</span> : <span data-equipment-count="0" className="sr-only">0</span>}
      <ChevronDown className={cn('size-3.5 transition-transform', open && 'rotate-180')} strokeWidth={1.9} aria-hidden="true" />
    </button>
    {open ? <div
      ref={paletteRef}
      style={paletteStyle}
      role="dialog"
      aria-label={t('Training Equipment')}
      data-equipment-palette=""
      className="absolute top-[calc(100%+0.45rem)] z-40 max-h-[min(70vh,540px)] w-[min(92vw,360px)] overflow-y-auto rounded-xl border border-line-strong bg-surface p-3 shadow-panel"
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-[12px] font-semibold text-ink">{t('Training Equipment')}</p>
          <p className="mt-0.5 text-[10.5px] leading-4 text-ink-subtle">{t('Drag any item onto the pitch, or tap it to place it in the middle.')}</p>
        </div>
        {count > 0 ? <button type="button" data-clear-equipment="" onClick={() => { clearEquipment(); setOpen(false) }}
          className="shrink-0 rounded-md border border-line px-2 py-1 text-[10px] font-semibold text-ink-muted hover:border-red-300/40 hover:text-red-200">{t('Clear equipment')}</button> : null}
      </div>
      <label className="mt-2 flex min-h-9 items-center gap-2 rounded-lg border border-line bg-canvas/40 px-2.5 text-[10.5px] font-semibold text-ink-muted">
        <input type="color" value={placementColor} onChange={(event) => setPlacementColor(event.target.value)}
          aria-label={t('New equipment colour')} data-equipment-placement-color=""
          className="size-6 cursor-pointer rounded border-0 bg-transparent p-0" />
        {t('New equipment colour')}
        <span className="ms-auto font-mono text-[9.5px] font-normal uppercase text-ink-subtle">{placementColor}</span>
      </label>
      <div className="mt-3 space-y-3">
        {EQUIPMENT_CATEGORIES.map((category) => {
          const CategoryIcon = EQUIPMENT_CATEGORY_ICONS[category.id]
          return <section key={category.id} data-equipment-category={category.id}>
            <h3 className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-subtle">
              <CategoryIcon className="size-3.5 text-turf-300" strokeWidth={1.9} aria-hidden="true" />
              {t(category.label)}
            </h3>
            <div className="mt-1.5 grid grid-cols-2 gap-1.5">
              {EQUIPMENT_TYPES_BY_CATEGORY[category.id].map((type) => {
                const info = EQUIPMENT_ITEM_INFO[type]
                const ItemIcon = EQUIPMENT_TYPE_ICONS[type]
                return <button
                  key={type}
                  type="button"
                  draggable
                  data-equipment-type={type}
                  title={t('Drag onto the pitch')}
                  onDragStart={(event) => startDrag(event, type)}
                  onClick={() => placeAtDefault(type)}
                  className="flex min-h-11 cursor-grab items-center gap-2 rounded-lg border border-line bg-canvas/45 px-2.5 py-1.5 text-start text-[11px] font-semibold text-ink-muted transition-colors hover:border-turf-400/35 hover:text-ink active:cursor-grabbing"
                >
                  <span className="grid size-6 shrink-0 place-items-center rounded-md border border-line/80" style={{ color: info.defaultColor }}>
                    <ItemIcon className="size-3.5" strokeWidth={1.9} aria-hidden="true" />
                  </span>
                  <span className="min-w-0 leading-4">{t(info.label)}</span>
                </button>
              })}
            </div>
          </section>
        })}
      </div>
    </div> : null}
  </div>
}
