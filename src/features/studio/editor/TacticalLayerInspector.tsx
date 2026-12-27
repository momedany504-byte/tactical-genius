import { useState } from 'react'
import { Eye, EyeOff, Layers3, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { useLanguage } from '@/services/localization'
import { useStudioStore } from '@/store'

/**
 * Layer list plus cover-shadow controls (direction, spread angle and range).
 * Selecting a layer never touches base player positions; undo/redo snapshots
 * the whole workspace layer array.
 */
export function TacticalLayerInspector() {
  const { t } = useLanguage()
  const layers = useStudioStore((state) => state.session.workspaces[state.session.activeFormat]!.tacticalLayers)
  const selectedId = useStudioStore((state) => state.selectedLayerId)
  const selectLayer = useStudioStore((state) => state.selectLayer)
  const deleteSelectedLayer = useStudioStore((state) => state.deleteSelectedLayer)
  const visible = useStudioStore((state) => state.showTacticalLayers)
  const setVisible = useStudioStore((state) => state.setShowTacticalLayers)
  if (!layers?.length) return null
  const selected = layers.find((layer) => layer.id === selectedId)
  return (
    <Card className="p-4" data-tactical-layer-inspector="">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-[12px] font-semibold text-ink">
          <Layers3 className="size-3.5 text-turf-300" strokeWidth={1.9} aria-hidden="true" />
          {t('Tactical layers')}
        </h2>
        <button
          type="button"
          data-tactical-layers-toggle=""
          aria-pressed={visible}
          onClick={() => setVisible(!visible)}
          className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[10px] font-semibold text-ink-subtle hover:text-ink"
        >
          {visible ? <Eye className="size-3.5" aria-hidden="true" /> : <EyeOff className="size-3.5" aria-hidden="true" />}
          {t(visible ? 'Hide layers' : 'Show layers')}
        </button>
      </div>
      <div className="mt-2 grid max-h-40 gap-1 overflow-y-auto" aria-label={t('Tactical layers')}>
        {layers.map((layer, index) => (
          <button
            key={layer.id}
            type="button"
            data-layer-item={layer.id}
            onClick={() => selectLayer(layer.id)}
            aria-pressed={selectedId === layer.id}
            className="rounded-md border border-line px-2 py-1.5 text-start text-[11px] text-ink-muted aria-pressed:border-gold-300/50 aria-pressed:text-gold-200"
          >
            {index + 1}. {t(layer.kind === 'press_zone' ? 'Press Zone' : 'Cover Shadow')}{layer.label ? ` · ${layer.label}` : ''}
          </button>
        ))}
      </div>
      {selected ? <LayerForm key={selected.id} layerId={selected.id} /> : null}
      {selected ? (
        <div className="mt-3 border-t border-line pt-3">
          <Button type="button" size="sm" variant="danger" onClick={deleteSelectedLayer} data-delete-layer="">
            <Trash2 className="size-3.5" aria-hidden="true" />{t('Delete layer')}
          </Button>
        </div>
      ) : null}
    </Card>
  )
}

function LayerForm({ layerId }: { layerId: string }) {
  const { t } = useLanguage()
  const layer = useStudioStore((state) => state.session.workspaces[state.session.activeFormat]!.tacticalLayers?.find((item) => item.id === layerId))
  const update = useStudioStore((state) => state.updateTacticalLayer)
  const [label, setLabel] = useState(layer?.label ?? '')
  const [direction, setDirection] = useState(layer?.directionDeg ?? 0)
  const [angle, setAngle] = useState(layer?.angleDeg ?? 60)
  const [range, setRange] = useState(layer?.rangeMeters ?? 12)
  const [error, setError] = useState(false)
  if (!layer) return null
  return (
    <form
      data-layer-form={layer.kind}
      className="mt-3 space-y-3 border-t border-line pt-3"
      onSubmit={(event) => {
        event.preventDefault()
        const ok = update(layer.id, layer.kind === 'cover_shadow'
          ? { label: label.trim() || null, directionDeg: direction, angleDeg: angle, rangeMeters: range }
          : { label: label.trim() || null })
        setError(!ok)
      }}
    >
      <label className="grid gap-1 text-[11px] font-semibold text-ink-muted">
        {t('Layer label')}
        <input
          value={label}
          maxLength={240}
          onChange={(event) => setLabel(event.target.value)}
          className="h-9 rounded-lg border border-line bg-canvas/70 px-2.5 text-[12px] font-normal text-ink outline-none focus:border-turf-400/50"
          data-layer-label-input=""
        />
      </label>
      {layer.kind === 'cover_shadow' ? (
        <>
          <label className="block text-[11px] text-ink-muted">
            {t('Direction')} · {Math.round(direction)}°
            <input aria-label={t('Direction')} type="range" min="0" max="355" step="5" value={direction} onChange={(event) => setDirection(Number(event.target.value))} className="mt-1 block w-full accent-emerald-400" data-layer-direction="" />
          </label>
          <label className="block text-[11px] text-ink-muted">
            {t('Angle')} · {Math.round(angle)}°
            <input aria-label={t('Angle')} type="range" min="15" max="140" step="5" value={angle} onChange={(event) => setAngle(Number(event.target.value))} className="mt-1 block w-full accent-emerald-400" data-layer-angle="" />
          </label>
          <label className="block text-[11px] text-ink-muted">
            {t('Range')} · {Math.round(range)} m
            <input aria-label={t('Range')} type="range" min="2" max="60" step="1" value={range} onChange={(event) => setRange(Number(event.target.value))} className="mt-1 block w-full accent-emerald-400" data-layer-range="" />
          </label>
        </>
      ) : null}
      {error ? <p role="alert" className="text-[11px] text-red-300">{t('Use valid layer values and try again.')}</p> : null}
      <Button type="submit" size="sm" data-apply-layer="">{t('Apply layer')}</Button>
    </form>
  )
}
