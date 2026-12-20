import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { TextField } from '@/components/ui/TextField'
import { DRAWING_KIND_INFO } from '@/domain'
import type { TacticalDrawing } from '@/domain'
import { useStudioStore } from '@/store'
import { useLanguage } from '@/services/localization'

export function DrawingInspector() {
  const { t } = useLanguage()
  const drawings = useStudioStore((state) => state.session.workspaces[state.session.activeFormat]!.drawings)
  const selectedId = useStudioStore((state) => state.selectedDrawingId)
  const select = useStudioStore((state) => state.selectDrawing)
  const selected = drawings.find((drawing) => drawing.id === selectedId)
  return <Card className="p-4" data-drawing-inspector="">
    <h2 className="text-[12px] font-semibold text-ink">{t('Tactical drawings')}</h2>
    {!drawings.length ? <p className="mt-2 text-[11.5px] leading-5 text-ink-subtle">{t('Choose a drawing tool above the pitch to add your first annotation.')}</p> :
      <div className="mt-2 grid max-h-40 gap-1 overflow-y-auto" aria-label={t('Drawings')}>
        {drawings.map((drawing, index) => <button key={drawing.id} type="button" data-drawing-item={drawing.id} onClick={() => select(drawing.id)} aria-pressed={selectedId === drawing.id}
          className="rounded-md border border-line px-2 py-1.5 text-left text-[11px] text-ink-muted aria-pressed:border-gold-300/50 aria-pressed:text-gold-200">
          {index + 1}. {t(DRAWING_KIND_INFO[drawing.kind].label)}{drawing.label ? ` · ${drawing.label}` : ''}
        </button>)}
      </div>}
    {selected ? <DrawingStyleForm key={`${selected.id}:${JSON.stringify(selected.style)}:${selected.label}`} drawing={selected} /> : null}
  </Card>
}

function DrawingStyleForm({ drawing }: { drawing: TacticalDrawing }) {
  const { t } = useLanguage()
  const [style, setStyle] = useState(drawing.style)
  const [label, setLabel] = useState(drawing.label ?? '')
  const [error, setError] = useState(false)
  const update = useStudioStore((state) => state.updateDrawing)
  const remove = useStudioStore((state) => state.deleteSelectedDrawing)
  return <form data-drawing-style-form="" className="mt-3 space-y-3 border-t border-line pt-3" onSubmit={(event) => {
    event.preventDefault()
    setError(!update(drawing.id, { style, label: label.trim() || null }))
  }}>
    <TextField label={t(drawing.kind === 'note' ? 'Note text' : 'Caption')} value={label} onChange={setLabel} maxLength={240} data-drawing-label-input="" />
    <div className="space-y-2">
      <label className="flex min-h-11 items-center gap-3 rounded-lg border border-line bg-canvas/40 px-3 text-[11px] font-medium text-ink-muted">
        <input aria-label={t('Choose drawing colour')} type="color" value={/^#[0-9a-fA-F]{6}$/.test(style.color) ? style.color : '#3fc884'} onChange={(event) => setStyle({ ...style, color: event.target.value })} className="size-9 cursor-pointer rounded-md border-0 bg-transparent p-0" />
        <span>{t('Drawing colour')}</span>
        <span aria-label={`${t('Colour preview')} ${style.color}`} className="ml-auto size-5 rounded-full border border-white/30" style={{ backgroundColor: style.color }} />
      </label>
      <TextField label={t('HEX value (optional)')} value={style.color} onChange={(color) => setStyle({ ...style, color })} maxLength={7} data-drawing-color-input="" />
    </div>
    <label className="block text-[11px] text-ink-muted">{t('Stroke width')} · {style.lineWidthMeters} m
      <input aria-label={t('Stroke width')} type="range" min="0.05" max="1.5" step="0.05" value={style.lineWidthMeters} onChange={(event) => setStyle({ ...style, lineWidthMeters: Number(event.target.value) })} className="mt-1 block w-full accent-emerald-400" />
    </label>
    <label className="block text-[11px] text-ink-muted">{t('Opacity')} · {Math.round(style.opacity * 100)}%
      <input aria-label={t('Drawing opacity')} type="range" min="0.1" max="1" step="0.05" value={style.opacity} onChange={(event) => setStyle({ ...style, opacity: Number(event.target.value) })} className="mt-1 block w-full accent-emerald-400" />
    </label>
    <label className="flex items-center gap-2 text-[11px] text-ink-muted"><input type="checkbox" checked={style.dashed} onChange={(event) => setStyle({ ...style, dashed: event.target.checked })} />{t('Dashed line')}</label>
    {error ? <p role="alert" className="text-[11px] text-red-300">{t('Use a six-digit hex colour, valid stroke values and a non-empty text note.')}</p> : null}
    <div className="flex flex-wrap gap-2"><Button type="submit" data-apply-drawing-style="">{t('Apply style')}</Button><Button type="button" variant="danger" onClick={remove} data-delete-drawing="">{t('Delete')}</Button></div>
  </form>
}
