import { useState } from 'react'
import { Package, RotateCw, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { EQUIPMENT_CONFIG_LIMITS, MAX_EQUIPMENT, resolveEquipmentConfig } from '@/domain'
import type { TrainingEquipmentItem } from '@/domain'
import { selectEditingWorkspace, useStudioStore } from '@/store'
import { useLanguage } from '@/services/localization'
import { EQUIPMENT_COLOR_SWATCHES, EQUIPMENT_TYPE_ICONS } from './equipmentUi'

const EMPTY_EQUIPMENT: readonly TrainingEquipmentItem[] = []

/** Inspector card for selecting, rotating, recolouring and deleting placed training equipment. */
export function EquipmentInspector({ equipment: equipmentOverride }: { equipment?: readonly TrainingEquipmentItem[] } = {}) {
  const { t } = useLanguage()
  const storedEquipment = useStudioStore((state) => selectEditingWorkspace(state).equipment ?? EMPTY_EQUIPMENT)
  const equipment = equipmentOverride ?? storedEquipment
  const selectedId = useStudioStore((state) => state.selectedEquipmentId)
  const selectEquipment = useStudioStore((state) => state.selectEquipment)
  const clearEquipment = useStudioStore((state) => state.clearEquipment)
  const selected = equipment.find((item) => item.id === selectedId)
  // The card is only useful once the coach has placed equipment on the pitch.
  if (equipment.length === 0) return null

  return <Card className="p-4" data-equipment-inspector="">
    <div className="flex items-center justify-between gap-2">
      <h2 className="flex items-center gap-2 text-[12px] font-semibold text-ink">
        <Package className="size-3.5 text-turf-300" strokeWidth={1.9} aria-hidden="true" />
        {t('Training Equipment')}
      </h2>
      <span className="font-mono text-[10px] text-ink-subtle">{equipment.length}/{MAX_EQUIPMENT}</span>
    </div>
    <div className="mt-2 grid max-h-40 gap-1 overflow-y-auto" aria-label={t('Placed equipment')}>
          {equipment.map((item) => {
            const Icon = EQUIPMENT_TYPE_ICONS[item.type]
            const active = item.id === selectedId
            return <button key={item.id} type="button" data-equipment-item={item.id} aria-pressed={active} onClick={() => selectEquipment(item.id)}
              className="flex items-center gap-2 rounded-md border border-line px-2 py-1.5 text-start text-[11px] text-ink-muted aria-pressed:border-gold-300/50 aria-pressed:text-gold-200">
              <Icon className="size-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" style={{ color: item.color }} />
              <span className="min-w-0 flex-1 truncate">{t(item.label)}</span>
              <span className="size-2.5 shrink-0 rounded-full border border-white/25" style={{ backgroundColor: item.color }} aria-hidden="true" />
            </button>
          })}
    </div>
    <button type="button" data-clear-equipment="" onClick={clearEquipment} className="mt-2 text-[10.5px] font-semibold text-ink-subtle hover:text-red-200">{t('Clear equipment')}</button>
    {selected ? <EquipmentControls key={selected.id} item={selected} /> : null}
  </Card>
}

function EquipmentControls({ item }: { item: TrainingEquipmentItem }) {
  const { t } = useLanguage()
  const rotateEquipment = useStudioStore((state) => state.rotateEquipment)
  const setEquipmentConfig = useStudioStore((state) => state.setEquipmentConfig)
  const setEquipmentColor = useStudioStore((state) => state.setEquipmentColor)
  const deleteEquipment = useStudioStore((state) => state.deleteEquipment)
  const beginEditGroup = useStudioStore((state) => state.beginEditGroup)
  const endEditGroup = useStudioStore((state) => state.endEditGroup)
  const [hexDraft, setHexDraft] = useState(item.color)
  const [hexError, setHexError] = useState(false)
  const Icon = EQUIPMENT_TYPE_ICONS[item.type]
  const config = resolveEquipmentConfig(item.type, item.config)

  const applyColor = (color: string) => {
    setHexError(false)
    setHexDraft(color)
    setEquipmentColor(item.id, color)
  }

  return <div data-equipment-controls="" className="mt-3 space-y-3 border-t border-line pt-3">
    <p className="flex items-center gap-2 text-[11px] font-semibold text-ink">
      <Icon className="size-3.5" strokeWidth={1.9} aria-hidden="true" style={{ color: item.color }} />
      {t(item.label)}
      <span className="ms-auto font-mono text-[9.5px] font-normal text-ink-subtle">x {item.x.toFixed(2)} · y {item.y.toFixed(2)}</span>
    </p>
    <label className="block text-[11px] text-ink-muted">
      <span className="flex items-center gap-1.5"><RotateCw className="size-3" aria-hidden="true" />{t('Rotation')} · {Math.round(item.rotation)}°</span>
      <input type="range" min="0" max="360" step="1" value={item.rotation} aria-label={t('Rotation')}
        onPointerDown={beginEditGroup} onPointerUp={endEditGroup} onKeyDown={beginEditGroup} onKeyUp={endEditGroup}
        onChange={(event) => rotateEquipment(item.id, Number(event.target.value))} className="mt-1 block w-full accent-emerald-400" />
      <span className="mt-1 flex items-center gap-2">
        <input type="number" min="0" max="360" step="1" value={Math.round(item.rotation)} aria-label={t('Rotation degrees')} data-equipment-rotation-input=""
          onChange={(event) => rotateEquipment(item.id, Number(event.target.value))}
          className="min-h-9 w-20 rounded-lg border border-line bg-canvas/50 px-2 text-[11px] text-ink outline-none focus:border-turf-400/50" />
        <span className="flex flex-wrap gap-1">
          {[45, 90, 180, 270].map((step) => <button key={step} type="button" onClick={() => rotateEquipment(item.id, item.rotation + step)}
            className="rounded-md border border-line px-2 py-1 font-mono text-[10px] text-ink-muted hover:border-line-strong hover:text-ink">+{step}°</button>)}
        </span>
      </span>
    </label>
    <div className="space-y-1.5">
      <div className="flex items-center gap-2 text-[11px] text-ink-muted">
        <label className="flex min-h-10 flex-1 items-center gap-2 rounded-lg border border-line bg-canvas/40 px-2.5">
          <input aria-label={t('Choose equipment colour')} type="color" value={item.color} data-equipment-color-input=""
            onPointerDown={beginEditGroup} onPointerUp={endEditGroup}
            onChange={(event) => applyColor(event.target.value)} className="size-7 cursor-pointer rounded border-0 bg-transparent p-0" />
          <span>{t('Equipment colour')}</span>
          <span className="ms-auto font-mono text-[10px] uppercase text-ink-subtle">{item.color}</span>
        </label>
      </div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('Colour presets')}>
        {EQUIPMENT_COLOR_SWATCHES.map((swatch) => <button key={swatch} type="button" aria-label={`${t('Set colour')} ${swatch}`} aria-pressed={item.color.toLowerCase() === swatch.toLowerCase()}
          onClick={() => applyColor(swatch)} className="size-5 rounded-full border border-white/25 aria-pressed:ring-2 aria-pressed:ring-gold-200" style={{ backgroundColor: swatch }} />)}
      </div>
      <form className="flex items-center gap-1.5" onSubmit={(event) => {
        event.preventDefault()
        if (!/^#[0-9a-f]{6}$/i.test(hexDraft)) { setHexError(true); return }
        applyColor(hexDraft)
      }}>
        <input value={hexDraft} onChange={(event) => { setHexDraft(event.target.value); setHexError(false) }} maxLength={7} aria-label={t('HEX value (optional)')} placeholder="#F59E0B"
          className="min-h-9 min-w-0 flex-1 rounded-lg border border-line bg-canvas/50 px-2 font-mono text-[11px] uppercase text-ink outline-none focus:border-turf-400/50" />
        <button type="submit" className="min-h-9 rounded-lg border border-line px-2.5 text-[10.5px] font-semibold text-ink-muted hover:text-ink">{t('Apply')}</button>
      </form>
      {hexError ? <p role="alert" className="text-[10.5px] text-red-300">{t('Use a six-digit hex colour, such as #F59E0B.')}</p> : null}
    </div>
    {item.type === 'mannequin' ? <div className="grid gap-2 rounded-lg border border-line/80 bg-canvas/35 p-2.5">
      <label className="flex items-center justify-between gap-2 text-[11px] text-ink-muted">
        <span>{t('Mannequins in wall')}</span>
        <input type="number" min={EQUIPMENT_CONFIG_LIMITS.count.min} max={EQUIPMENT_CONFIG_LIMITS.count.max} step={1}
          value={config.count} onChange={(event) => setEquipmentConfig(item.id, { count: Number(event.target.value) })}
          data-equipment-config="count" aria-label={t('Mannequins in wall')}
          className="h-8 w-16 rounded-md border border-line bg-canvas/70 px-2 text-center font-mono text-[11px] text-ink" />
      </label>
      <label className="flex min-h-9 items-center gap-2 text-[11px] text-ink-muted">
        <input type="checkbox" checked={config.linked} onChange={(event) => setEquipmentConfig(item.id, { linked: event.target.checked })}
          data-equipment-config="linked" className="size-4 accent-emerald-400" />
        {t('Connect wall figures')}
      </label>
    </div> : null}
    {item.type === 'agility-ladder' ? <label className="flex items-center justify-between gap-2 rounded-lg border border-line/80 bg-canvas/35 p-2.5 text-[11px] text-ink-muted">
      <span>{t('Ladder rungs')}</span>
      <input type="number" min={EQUIPMENT_CONFIG_LIMITS.rungs.min} max={EQUIPMENT_CONFIG_LIMITS.rungs.max} step={1}
        value={config.rungs} onChange={(event) => setEquipmentConfig(item.id, { rungs: Number(event.target.value) })}
        data-equipment-config="rungs" aria-label={t('Ladder rungs')}
        className="h-8 w-16 rounded-md border border-line bg-canvas/70 px-2 text-center font-mono text-[11px] text-ink" />
    </label> : null}
    {item.type === 'hurdle' ? <label className="grid gap-1.5 rounded-lg border border-line/80 bg-canvas/35 p-2.5 text-[11px] text-ink-muted">
      <span className="flex items-center justify-between gap-2">{t('Hurdle height (cm)')} <span className="font-mono">{config.heightCm} cm</span></span>
      <input type="range" min={EQUIPMENT_CONFIG_LIMITS.heightCm.min} max={EQUIPMENT_CONFIG_LIMITS.heightCm.max} step={5}
        value={config.heightCm} onChange={(event) => setEquipmentConfig(item.id, { heightCm: Number(event.target.value) })}
        data-equipment-config="heightCm" aria-label={t('Hurdle height (cm)')} className="w-full accent-emerald-400" />
    </label> : null}
    {item.type === 'slalom-pole' ? <label className="flex min-h-9 items-center gap-2 rounded-lg border border-line/80 bg-canvas/35 p-2.5 text-[11px] text-ink-muted">
      <input type="checkbox" checked={config.paired} onChange={(event) => setEquipmentConfig(item.id, { paired: event.target.checked })}
        data-equipment-config="paired" className="size-4 accent-emerald-400" />
      {t('Pair poles as a passing gate')}
    </label> : null}
    {item.type === 'mini-goal' ? <label className="grid gap-1.5 rounded-lg border border-line/80 bg-canvas/35 p-2.5 text-[11px] text-ink-muted">
      {t('Goal type')}
      <select value={config.variant} onChange={(event) => setEquipmentConfig(item.id, { variant: event.target.value as 'standard' | 'target' })}
        data-equipment-config="variant" aria-label={t('Goal type')}
        className="h-9 rounded-lg border border-line bg-canvas/70 px-2 text-[11px] text-ink">
        <option value="standard">{t('Standard mini goal')}</option>
        <option value="target">{t('Target goal')}</option>
      </select>
    </label> : null}
    {item.type === 'shaded-zone' ? <label className="grid gap-1.5 rounded-lg border border-line/80 bg-canvas/35 p-2.5 text-[11px] text-ink-muted">
      {t('Zone shape')}
      <select value={config.shape} onChange={(event) => setEquipmentConfig(item.id, { shape: event.target.value as 'rect' | 'circle' })}
        data-equipment-config="shape" aria-label={t('Zone shape')}
        className="h-9 rounded-lg border border-line bg-canvas/70 px-2 text-[11px] text-ink">
        <option value="rect">{t('Rectangle')}</option>
        <option value="circle">{t('Circle')}</option>
      </select>
    </label> : null}
    <Button type="button" variant="danger" onClick={() => deleteEquipment(item.id)} data-delete-equipment="" className="w-full">
      <Trash2 className="size-3.5" aria-hidden="true" />{t('Delete equipment')}
    </Button>
    <p className="text-[10px] leading-4 text-ink-subtle">{t('Drag the item on the pitch to reposition it.')}</p>
  </div>
}
