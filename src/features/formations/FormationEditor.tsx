import { useState } from 'react'
import type { FormEvent } from 'react'
import { Check, Save, TriangleAlert, X } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { TextField } from '@/components/ui/TextField'
import type { EntityId, FormationSlot, MatchFormatId } from '@/domain'
import { cn } from '@/lib/cn'
import { useStudioStore } from '@/store'
import { FormationEditorPitch } from './FormationEditorPitch'
import { FormationSlotControls } from './FormationSlotControls'
import {
  formatTitle,
  validateFormationDraft,
  type FormationDraft,
} from './formationUi'

interface FormationEditorProps {
  mode: 'create' | 'edit'
  format: MatchFormatId
  initialDraft: FormationDraft
  editingId: EntityId | null
  templateLabel?: string
  onSave: (draft: FormationDraft) => boolean
  onCancel: () => void
}

function coordText(value: number): string {
  return Number.isFinite(value) ? String(value) : ''
}

function parseCoordInput(raw: string): number {
  const trimmed = raw.trim()
  return trimmed === '' ? Number.NaN : Number(trimmed)
}

/**
 * Inline create/edit editor for a custom formation: name, description,
 * draggable top-view slots, slot selector and accessible label, position, key
 * and numeric coordinate controls. Validation mirrors the domain rules.
 */
export function FormationEditor({
  mode,
  format,
  initialDraft,
  editingId,
  templateLabel,
  onSave,
  onCancel,
}: FormationEditorProps) {
  const customFormations = useStudioStore((state) => state.customFormations)
  const [name, setName] = useState(initialDraft.name)
  const [description, setDescription] = useState(initialDraft.description)
  const [slots, setSlots] = useState<FormationSlot[]>(() => initialDraft.slots.map((slot) => ({ ...slot })))
  const [selectedIndex, setSelectedIndex] = useState(0)
  const firstSlot = initialDraft.slots[0]
  const [xText, setXText] = useState(firstSlot ? coordText(firstSlot.x) : '')
  const [yText, setYText] = useState(firstSlot ? coordText(firstSlot.y) : '')
  const [draggingIndex, setDraggingIndex] = useState<number | null>(null)
  const [touched, setTouched] = useState<Record<string, boolean>>({})
  const [submitted, setSubmitted] = useState(false)

  const validation = validateFormationDraft(
    format,
    { name, description, slots },
    customFormations,
    editingId ?? undefined,
  )
  const errors = validation.errors
  const showErrors = submitted || touched.name === true || touched.slots === true
  const selectedSlot = slots[selectedIndex] ?? slots[0] ?? null
  const label = formatTitle(format)

  const mark = (field: string) => setTouched((current) => ({ ...current, [field]: true }))

  const selectSlot = (index: number) => {
    setSelectedIndex(index)
    const slot = slots[index]
    if (slot) {
      setXText(coordText(slot.x))
      setYText(coordText(slot.y))
    }
  }

  const handleDragSlot = (index: number, x: number, y: number) => {
    setSlots((current) =>
      current.map((slot, candidate) => (candidate === index ? { ...slot, x, y } : slot)),
    )
    if (index === selectedIndex) {
      setXText(String(x))
      setYText(String(y))
    }
  }

  const updateSelected = (patch: Partial<FormationSlot>) => {
    mark('slots')
    setSlots((current) =>
      current.map((slot, index) => (index === selectedIndex ? { ...slot, ...patch } : slot)),
    )
  }

  const handleCoordinateChange = (axis: 'x' | 'y', raw: string) => {
    mark('slots')
    if (axis === 'x') setXText(raw)
    else setYText(raw)
    updateSelected({ [axis]: parseCoordInput(raw) })
  }

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSubmitted(true)
    if (!validation.valid) return
    onSave({ name, description, slots })
  }

  return (
    <Card className="min-w-0 p-4 sm:p-5" data-formation-editor={mode}>
      <form onSubmit={handleSubmit} noValidate data-editor-format={format}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-ink-subtle">
              {mode === 'edit' ? 'Edit custom formation' : 'New custom formation'} · {label}
            </p>
            <h2 id="formation-editor-heading" className="mt-1.5 text-[17px] font-semibold tracking-[-0.02em] text-ink">
              {mode === 'edit' ? name.trim() || 'Untitled formation' : 'Design a custom shape'}
            </h2>
            {mode === 'create' && templateLabel ? (
              <p className="mt-1 text-[11.5px] text-ink-subtle" data-editor-template="">
                Starting template: {templateLabel} — {slots.length} slots copied, edit freely.
              </p>
            ) : null}
          </div>
          <span data-editor-validity={validation.valid ? 'valid' : 'invalid'}>
            <Badge
              size="sm"
              tone={validation.valid ? 'turf' : 'gold'}
              icon={validation.valid ? Check : TriangleAlert}
            >
              {validation.valid
                ? 'Valid formation'
                : `${errors.length} ${errors.length === 1 ? 'issue' : 'issues'}`}
            </Badge>
          </span>
        </div>

        <div className="mt-4 grid gap-5 lg:grid-cols-[minmax(0,250px)_minmax(0,1fr)] xl:grid-cols-[minmax(0,285px)_minmax(0,1fr)]">
          <div className="rounded-2xl border border-line/80 bg-canvas/50 p-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-subtle">
                Live preview
              </p>
              <span className="font-mono text-[10px] text-turf-200" data-editor-selected-coords="">
                {selectedSlot ? `${selectedSlot.label} · X ${coordText(selectedSlot.x) || '—'} · Y ${coordText(selectedSlot.y) || '—'}` : '—'}
              </span>
            </div>
            <div className="mx-auto mt-2.5 max-w-[290px]">
              <FormationEditorPitch
                slots={slots}
                selectedIndex={selectedIndex}
                draggingIndex={draggingIndex}
                onSelectSlot={selectSlot}
                onDragSlot={handleDragSlot}
                onDragStateChange={setDraggingIndex}
              />
            </div>
            <p className="mt-2.5 text-[10.5px] leading-4 text-ink-subtle">
              Drag any slot to reposition it. Own goal is at the bottom — the team attacks upward.
            </p>
          </div>

          <div className="grid min-w-0 content-start gap-3.5">
            <div className="grid gap-3.5 sm:grid-cols-2">
              <TextField
                label="Formation name"
                value={name}
                onChange={(value) => {
                  mark('name')
                  setName(value)
                }}
                placeholder="e.g. 4-1-4-1 high press"
                maxLength={48}
                error={showErrors ? validation.nameError : undefined}
                data-field="formation-name"
              />
              <TextField
                label="Short description (optional)"
                value={description}
                onChange={(value) => setDescription(value)}
                placeholder="Shape, pressing trigger or build-up idea"
                maxLength={160}
                data-field="formation-description"
              />
            </div>

            <div>
              <p className="text-[11px] font-semibold text-ink-muted">
                Slots ({slots.length}) — choose one to edit
              </p>
              <div role="group" aria-label="Formation slots" className="mt-2 flex flex-wrap gap-1.5">
                {slots.map((slot, index) => {
                  const active = index === selectedIndex
                  return (
                    <button
                      key={index}
                      type="button"
                      aria-pressed={active}
                      data-editor-slot={slot.key}
                      data-editor-slot-index={index}
                      onClick={() => selectSlot(index)}
                      className={cn(
                        'inline-flex h-7 items-center gap-1 rounded-lg border px-2 font-mono text-[10px] font-semibold transition-colors duration-150',
                        active
                          ? 'border-gold-300/60 bg-gold-300/10 text-gold-200'
                          : 'border-line bg-canvas/40 text-ink-muted hover:border-line-strong hover:text-ink',
                      )}
                    >
                      <span>{slot.label || '?'}</span>
                      <span className="text-[9px] text-ink-subtle">{slot.position}</span>
                    </button>
                  )
                })}
              </div>
            </div>

            {selectedSlot ? (
              <FormationSlotControls slot={selectedSlot} xText={xText} yText={yText}
                onUpdate={updateSelected} onCoordinateChange={handleCoordinateChange} />
            ) : null}
          </div>
        </div>

        {showErrors && errors.length > 0 ? (
          <div
            role="alert"
            data-formation-errors=""
            className="mt-4 flex items-start gap-2.5 rounded-xl border border-red-400/25 bg-red-500/[0.07] px-3.5 py-3 text-[11.5px] leading-5 text-red-200"
          >
            <TriangleAlert className="mt-0.5 size-4 shrink-0" strokeWidth={1.9} aria-hidden="true" />
            <ul className="min-w-0 list-disc space-y-0.5 pl-4">
              {errors.map((message) => (
                <li key={message}>{message}</li>
              ))}
            </ul>
          </div>
        ) : null}

        <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-line/70 pt-4">
          <Button variant="secondary" onClick={onCancel} data-cancel-formation-editor="">
            <X className="size-4" strokeWidth={2} aria-hidden="true" />
            Cancel
          </Button>
          <Button variant="primary" type="submit" data-save-formation="">
            <Save className="size-4" strokeWidth={1.9} aria-hidden="true" />
            {mode === 'edit' ? 'Save formation' : 'Create formation'}
          </Button>
        </div>
      </form>
    </Card>
  )
}
