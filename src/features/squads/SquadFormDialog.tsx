import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { ImageCropperModal } from '@/components/media/ImageCropperModal'
import type { ImageCropResult } from '@/components/media/ImageCropperModal'
import { Select } from '@/components/ui/Select'
import { TextField } from '@/components/ui/TextField'
import { validateSquadDraft } from '@/domain'
import { KIT_PATTERNS, kitAccentOf, kitPatternOf } from '@/domain'
import type { KitPatternId, Squad } from '@/domain'
import { cn } from '@/lib/cn'
import { useStudioStore } from '@/store'
import { uploadImageDataUrl } from '@/services/storage/r2'
import {
  FORMAT_SCOPE_OPTIONS,
  KIT_COLOR_FIELDS,
  type KitColorKey,
  readSquadPhotoFile,
  swatchColor,
  type SquadDraft,
} from './squadUi'
import { useLanguage } from '@/services/localization'

interface SquadFormDialogProps {
  mode: 'create' | 'edit' | 'duplicate'
  squad: Squad | null
  initialDraft: SquadDraft
  onSubmit: (draft: SquadDraft) => boolean
  onClose: () => void
}

const COPY = {
  create: { title: 'New squad', description: 'Create a reusable squad profile. Players are added to the roster afterwards.', submit: 'Create squad' },
  edit: { title: 'Edit squad', description: 'Update the squad profile. Linked Studio teams pick up the new name and kit colours.', submit: 'Save changes' },
  duplicate: { title: 'Duplicate squad', description: 'Copy the profile and kit colours into a new empty squad. Players are not copied.', submit: 'Duplicate squad' },
} as const

/**
 * Create / edit / duplicate dialog for a squad profile: name, short name, kit
 * colours, format scope and notes. Validation mirrors the domain draft rules.
 */
export function SquadFormDialog({ mode, squad, initialDraft, onSubmit, onClose }: SquadFormDialogProps) {
  const { t } = useLanguage()
  const squads = useStudioStore((state) => state.squads)
  const [draft, setDraft] = useState<SquadDraft>(() => ({
    ...initialDraft,
    colors: {
      ...initialDraft.colors,
      accent: kitAccentOf(initialDraft.colors),
      pattern: kitPatternOf(initialDraft.colors),
    },
  }))
  const [touched, setTouched] = useState<Record<string, boolean>>({})
  const [submitted, setSubmitted] = useState(false)
  const [photoError, setPhotoError] = useState('')
  const [photoBusy, setPhotoBusy] = useState(false)
  const [photoCropFile, setPhotoCropFile] = useState<File | null>(null)

  const validation = validateSquadDraft(draft, squads, mode === 'edit' ? (squad?.id ?? undefined) : undefined)
  const errors = validation.errors
  const show = (field: string) => submitted || touched[field] === true
  const copy = COPY[mode]

  const mark = (field: string) => setTouched((current) => ({ ...current, [field]: true }))
  const patch = (partial: Partial<SquadDraft>) => setDraft((current) => ({ ...current, ...partial }))
  const handleCroppedPhoto = async (cropped: ImageCropResult) => {
    setPhotoBusy(true)
    setPhotoError('')
    try {
      const extension = cropped.blob.type === 'image/png' ? 'png' : 'webp'
      const result = await readSquadPhotoFile(
        new File([cropped.blob], `squad-photo.${extension}`, { type: cropped.blob.type }),
      )
      if (result.ok) {
        // Route the uploaded image through R2 when the account is signed in
        // and the bucket is configured; otherwise keep the local inline fallback.
        const uploaded = await uploadImageDataUrl(result.dataUrl, 'squad-photo')
        patch({ photoUrl: uploaded.ok ? uploaded.url : result.dataUrl })
        setPhotoCropFile(null)
      } else {
        setPhotoError(result.error)
      }
    } finally {
      setPhotoBusy(false)
    }
  }
  const patchColor = (key: KitColorKey, value: string) =>
    setDraft((current) => ({ ...current, colors: { ...current.colors, [key]: value } }))
  const patchPattern = (pattern: KitPatternId) =>
    setDraft((current) => ({ ...current, colors: { ...current.colors, pattern } }))

  const handleSubmit = () => {
    setSubmitted(true)
    if (!validation.valid) return
    if (onSubmit(draft)) onClose()
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={copy.title}
      description={copy.description}
      size="md"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={handleSubmit} data-save-squad={mode}>
            {copy.submit}
          </Button>
        </>
      }
    >
      <div data-squad-form={mode} className="grid gap-3.5">
        <div className="grid gap-3.5 sm:grid-cols-[minmax(0,1fr)_140px]">
          <TextField
            label="Squad name"
            value={draft.name}
            onChange={(value) => {
              mark('name')
              patch({ name: value })
            }}
            placeholder="e.g. Northside First Team"
            maxLength={60}
            autoFocus
            error={show('name') ? errors.name : undefined}
            data-field="squad-name"
          />
          <TextField
            label="Short name"
            value={draft.shortName}
            onChange={(value) => {
              mark('shortName')
              patch({ shortName: value.toUpperCase() })
            }}
            placeholder="HOM"
            maxLength={4}
            hint="2–4 letters"
            error={show('shortName') ? errors.shortName : undefined}
            data-field="squad-short-name"
          />
        </div>

        <div className="rounded-xl border border-line/80 bg-canvas/35 p-3">
          <label htmlFor="squad-photo" className="text-[11px] font-semibold text-ink-muted">Squad image</label>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            {draft.photoUrl ? <img src={draft.photoUrl} alt="Squad image preview" className="size-16 rounded-lg border border-line object-cover" /> : <div className="flex size-16 items-center justify-center rounded-lg border border-dashed border-line bg-canvas/50 text-[10px] text-ink-subtle">No image</div>}
            <div className="min-w-0 flex-1">
              <input id="squad-photo" type="file" accept="image/png,image/jpeg,image/webp" disabled={photoBusy} onChange={(event) => {
                const file = event.currentTarget.files?.[0]
                event.currentTarget.value = ''
                if (!file) return
                setPhotoError('')
                setPhotoCropFile(file)
              }} data-squad-photo-input="" className="block w-full text-[11px] text-ink-muted file:me-2 file:min-h-10 file:rounded-lg file:border file:border-line file:bg-surface file:px-3 file:font-semibold file:text-ink" />
              <p className="mt-1 text-[10px] leading-4 text-ink-subtle">JPEG, PNG or WebP. Images are resized before saving; compressed image limit is 2 MB.</p>
            </div>
            {draft.photoUrl ? <Button type="button" size="sm" variant="ghost" onClick={() => { patch({ photoUrl: null }); setPhotoError('') }}>Remove image</Button> : null}
          </div>
          {photoBusy ? <p role="status" className="mt-2 text-[11px] text-ink-muted">Preparing image…</p> : null}
          {photoError || (show('photoUrl') ? errors.photoUrl : undefined) ? <p role="alert" className="mt-2 text-[11px] text-red-300">{photoError || errors.photoUrl}</p> : null}
        </div>

        <div data-field="squad-scope">
          <Select
            label="Format scope"
            value={draft.formatScope}
            onChange={(value) => patch({ formatScope: value })}
            options={FORMAT_SCOPE_OPTIONS}
          />
        </div>

        <fieldset>
          <legend className="text-[11px] font-semibold text-ink-muted">Kit colours</legend>
          <div className="mt-2 grid gap-2.5 sm:grid-cols-2">
            {KIT_COLOR_FIELDS.map((field) => {
              const value = draft.colors[field.key] ?? ''
              const invalid = !/^#[0-9a-fA-F]{6}$/.test(value.trim())
              return (
                <div key={field.key} className="rounded-xl border border-line/80 bg-canvas/40 p-2.5">
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      aria-label={`${field.label} colour picker`}
                      value={swatchColor(value)}
                      onChange={(event) => {
                        mark('colors')
                        patchColor(field.key, event.target.value.toUpperCase())
                      }}
                      data-color-picker={field.key}
                      className="size-7 shrink-0 cursor-pointer rounded-md border border-line bg-transparent p-0"
                    />
                    <span className="min-w-0 truncate text-[10.5px] font-semibold text-ink-muted">
                      {field.label}
                    </span>
                  </div>
                  <input
                    type="text"
                    aria-label={`${field.label} hex colour`}
                    value={value}
                    maxLength={7}
                    spellCheck={false}
                    onChange={(event) => {
                      mark('colors')
                      patchColor(field.key, event.target.value)
                    }}
                    data-color-text={field.key}
                    className={cn(
                      'mt-2 h-8 w-full rounded-lg border border-line bg-canvas/70 px-2 font-mono text-[11.5px] uppercase text-ink outline-none focus:border-turf-400/50',
                      invalid && 'border-red-400/60',
                    )}
                  />
                </div>
              )
            })}
          </div>
          {show('colors') && errors.colors ? (
            <p className="mt-1.5 text-[11px] leading-4 text-red-300">{errors.colors}</p>
          ) : null}
          <label className="mt-3 block text-[11px] font-semibold text-ink-muted">
            {t('Kit pattern')}
            <select
              aria-label={t('Kit pattern')}
              value={kitPatternOf(draft.colors)}
              onChange={(event) => patchPattern(event.target.value as KitPatternId)}
              data-kit-pattern=""
              className="mt-1.5 h-10 w-full rounded-lg border border-line bg-canvas/70 px-3 text-[12px] text-ink outline-none focus:border-turf-400/50"
            >
              {KIT_PATTERNS.map((pattern) => <option key={pattern.id} value={pattern.id}>{t(pattern.label)}</option>)}
            </select>
            <span className="mt-1 block text-[10px] font-normal leading-4 text-ink-subtle">
              {t('The pattern appears on both 3D jerseys and flat player discs.')}
            </span>
          </label>
        </fieldset>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="squad-notes" className="text-[11px] font-semibold text-ink-muted">
            Notes (optional)
          </label>
          <textarea
            id="squad-notes"
            value={draft.notes}
            rows={3}
            maxLength={300}
            onChange={(event) => patch({ notes: event.target.value })}
            placeholder="Playing style, training night, coach notes…"
            data-field="squad-notes"
            className="w-full resize-y rounded-lg border border-line bg-canvas/70 px-3 py-2 text-[13px] leading-5 text-ink placeholder:text-ink-subtle transition-colors duration-200 hover:border-line-strong focus:border-turf-400/50"
          />
          <p className="text-[11px] leading-4 text-ink-subtle">{draft.notes.length}/300 characters</p>
        </div>
        <details className="rounded-xl border border-line/80 bg-canvas/35 p-3" data-team-principles-settings="">
          <summary className="cursor-pointer text-[12px] font-semibold text-ink">Team principles (optional)</summary>
          <p className="mt-2 text-[11px] leading-4 text-ink-subtle">Describe the ideas your team wants to follow. These can guide analysis when enabled.</p>
          <textarea
            aria-label="Team principles"
            value={draft.teamPrinciples}
            rows={4}
            maxLength={1000}
            onChange={(event) => patch({ teamPrinciples: event.target.value })}
            placeholder="e.g. Protect the centre, press together after a backwards pass…"
            data-field="team-principles"
            className="mt-2 w-full resize-y rounded-lg border border-line bg-canvas/70 px-3 py-2 text-[13px] leading-5 text-ink placeholder:text-ink-subtle focus:border-turf-400/50"
          />
          <p className="mt-1 text-[11px] leading-4 text-ink-subtle">{draft.teamPrinciples.length}/1000 characters</p>
          {show('teamPrinciples') && errors.teamPrinciples ? <p className="mt-1 text-[11px] text-red-300">{errors.teamPrinciples}</p> : null}
        </details>
      </div>
      <ImageCropperModal
        open={photoCropFile !== null}
        file={photoCropFile}
        initialPreset="square"
        maxDimension={1200}
        title="Crop squad image"
        onCancel={() => setPhotoCropFile(null)}
        onConfirm={handleCroppedPhoto}
      />
    </Dialog>
  )
}
