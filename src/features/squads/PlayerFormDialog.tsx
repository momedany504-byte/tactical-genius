import { useRef, useState } from 'react'
import type { ChangeEvent } from 'react'
import { ImagePlus, Trash2, UserRound } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { ImageCropperModal } from '@/components/media/ImageCropperModal'
import type { ImageCropResult } from '@/components/media/ImageCropperModal'
import { Select } from '@/components/ui/Select'
import { TextField } from '@/components/ui/TextField'
import { PLAYER_ATTRIBUTE_KEYS, validatePlayerDraft } from '@/domain'
import type { Player, PlayerPosition, Squad } from '@/domain'
import { uploadImageDataUrl } from '@/services/storage/r2'
import {
  ATTRIBUTE_LABELS,
  POSITION_OPTIONS,
  attributesToInputs,
  inputsToAttributes,
  parseAttributeValue,
  parseShirtNumber,
  readPhotoFile,
  type PlayerDraft,
} from './squadUi'

interface PlayerFormDialogProps {
  squad: Squad
  player: Player | null
  onSubmit: (draft: PlayerDraft) => boolean
  onClose: () => void
}

const MAIN_POSITION_OPTIONS = [{ value: '', label: 'Choose position…' }, ...POSITION_OPTIONS]
const SECONDARY_POSITION_OPTIONS = [
  { value: '', label: 'None — single position' },
  ...POSITION_OPTIONS,
]

/**
 * Add / edit player dialog. Captures identity, shirt number (validated for
 * duplicates inline), positions, tactical role, optional coach-entered
 * attributes (blank = unset) and an optional photo stored as a data URL.
 */
export function PlayerFormDialog({ squad, player, onSubmit, onClose }: PlayerFormDialogProps) {
  const editing = player !== null
  const [fullName, setFullName] = useState(player?.fullName ?? '')
  const [shirtInput, setShirtInput] = useState(player ? String(player.shirtNumber) : '')
  const [mainPosition, setMainPosition] = useState<string>(player?.mainPosition ?? '')
  const [secondaryPosition, setSecondaryPosition] = useState<string>(player?.secondaryPosition ?? '')
  const [tacticalRole, setTacticalRole] = useState(player?.tacticalRole ?? '')
  const [attributeInputs, setAttributeInputs] = useState(() => attributesToInputs(player?.attributes ?? {}))
  const [photoUrl, setPhotoUrl] = useState<string | null>(player?.photoUrl ?? null)
  const [photoError, setPhotoError] = useState<string | null>(null)
  const [photoCropFile, setPhotoCropFile] = useState<File | null>(null)
  const [photoBusy, setPhotoBusy] = useState(false)
  const [touched, setTouched] = useState<Record<string, boolean>>({})
  const [submitted, setSubmitted] = useState(false)
  const fileRef = useRef<HTMLInputElement | null>(null)

  const draft: PlayerDraft = {
    fullName,
    shirtNumber: parseShirtNumber(shirtInput),
    mainPosition: mainPosition as PlayerPosition,
    secondaryPosition: secondaryPosition === '' ? null : (secondaryPosition as PlayerPosition),
    tacticalRole,
    photoUrl,
    attributes: inputsToAttributes(attributeInputs),
  }
  const validation = validatePlayerDraft(draft, squad.players, player?.id)
  const errors = validation.errors
  const show = (field: string) => submitted || touched[field] === true
  const mark = (field: string) => setTouched((current) => ({ ...current, [field]: true }))

  const handlePhotoChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    mark('photoUrl')
    setPhotoError(null)
    setPhotoCropFile(file)
  }

  const handlePhotoCropped = async (cropped: ImageCropResult) => {
    const extension = cropped.blob.type === 'image/png' ? 'png' : 'webp'
    const file = new File([cropped.blob], `player-photo.${extension}`, { type: cropped.blob.type })
    const result = await readPhotoFile(file)
    if (!result.ok) {
      setPhotoError(result.error)
      return
    }
    setPhotoBusy(true)
    try {
      // Prefer the R2 public URL so synced Supabase payloads never carry Base64.
      const uploaded = await uploadImageDataUrl(result.dataUrl, 'player-photo')
      setPhotoError(null)
      setPhotoUrl(uploaded.ok ? uploaded.url : result.dataUrl)
      setPhotoCropFile(null)
    } finally {
      setPhotoBusy(false)
    }
  }

  const handleRemovePhoto = () => {
    mark('photoUrl')
    setPhotoError(null)
    setPhotoUrl(null)
    setPhotoCropFile(null)
    if (fileRef.current) fileRef.current.value = ''
  }

  const handleSubmit = () => {
    setSubmitted(true)
    if (!validation.valid) return
    if (onSubmit(draft)) onClose()
  }

  const photoMessage = photoError ?? (show('photoUrl') ? errors.photoUrl : undefined)

  return (
    <Dialog
      open
      onClose={onClose}
      title={editing ? `Edit ${player.fullName}` : `Add player to ${squad.name}`}
      description="Only details you enter are stored. Attributes are optional coach estimates — no ratings are generated."
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={handleSubmit} disabled={photoBusy} data-save-player={editing ? 'edit' : 'add'}>
            {editing ? 'Save player' : 'Add player'}
          </Button>
        </>
      }
    >
      <div data-player-form={editing ? 'edit' : 'add'} className="grid gap-4">
        <div className="grid gap-3.5 sm:grid-cols-[minmax(0,1fr)_150px]">
          <TextField
            label="Full name"
            value={fullName}
            onChange={(value) => {
              mark('fullName')
              setFullName(value)
            }}
            placeholder="e.g. Alex Morgan"
            maxLength={80}
            autoFocus
            error={show('fullName') ? errors.fullName : undefined}
            data-field="player-name"
          />
          <TextField
            label="Shirt number"
            value={shirtInput}
            onChange={(value) => {
              mark('shirtNumber')
              setShirtInput(value.replace(/[^\d]/g, '').slice(0, 2))
            }}
            placeholder="1–99"
            inputMode="numeric"
            hint="1–99, unique in squad"
            error={show('shirtNumber') ? errors.shirtNumber : undefined}
            data-field="shirt-number"
          />
        </div>

        <div className="grid gap-3.5 sm:grid-cols-2">
          <div data-field="main-position">
            <Select
              label="Main position"
              value={mainPosition}
              onChange={(value) => {
                mark('mainPosition')
                setMainPosition(value)
              }}
              options={MAIN_POSITION_OPTIONS}
            />
            {show('mainPosition') && errors.mainPosition ? (
              <p className="mt-1.5 text-[11px] leading-4 text-red-300">{errors.mainPosition}</p>
            ) : null}
          </div>
          <div data-field="secondary-position">
            <Select
              label="Secondary position (optional)"
              value={secondaryPosition}
              onChange={(value) => {
                mark('secondaryPosition')
                setSecondaryPosition(value)
              }}
              options={SECONDARY_POSITION_OPTIONS}
            />
            {show('secondaryPosition') && errors.secondaryPosition ? (
              <p className="mt-1.5 text-[11px] leading-4 text-red-300">{errors.secondaryPosition}</p>
            ) : null}
          </div>
        </div>

        <TextField
          label="Tactical role (optional)"
          value={tacticalRole}
          onChange={(value) => {
            mark('tacticalRole')
            setTacticalRole(value)
          }}
          placeholder="e.g. Inverted full-back, deep-lying playmaker"
          maxLength={60}
          error={show('tacticalRole') ? errors.tacticalRole : undefined}
          data-field="tactical-role"
        />

        <fieldset className="rounded-xl border border-line/80 bg-canvas/40 p-3.5" data-attributes-group="">
          <legend className="px-1 text-[11px] font-semibold text-ink-muted">
            Attributes (optional, 0–100)
          </legend>
          <p className="mb-2.5 text-[10.5px] leading-4 text-ink-subtle">
            Leave any attribute blank to keep it unset. Only values you enter are shown.
          </p>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {PLAYER_ATTRIBUTE_KEYS.map((key) => (
              <TextField
                key={key}
                label={ATTRIBUTE_LABELS[key]}
                type="number"
                inputMode="numeric"
                min={0}
                max={100}
                step={1}
                placeholder="—"
                value={attributeInputs[key]}
                onChange={(value) => {
                  mark('attributes')
                  const parsed = parseAttributeValue(value)
                  setAttributeInputs((current) => ({
                    ...current,
                    [key]: parsed !== undefined && Number.isFinite(parsed) ? String(parsed) : value,
                  }))
                }}
                data-attribute={key}
              />
            ))}
          </div>
          {show('attributes') && errors.attributes ? (
            <p className="mt-2 text-[11px] leading-4 text-red-300">{errors.attributes}</p>
          ) : null}
        </fieldset>

        <fieldset className="rounded-xl border border-line/80 bg-canvas/40 p-3.5" data-photo-group="">
          <legend className="px-1 text-[11px] font-semibold text-ink-muted">
            Player photo (optional)
          </legend>
          <div className="flex flex-wrap items-center gap-3">
            {photoUrl ? (
              <img
                src={photoUrl}
                alt="Player photo preview"
                data-photo-preview=""
                className="size-16 shrink-0 rounded-xl border border-line object-cover"
              />
            ) : (
              <span className="flex size-16 shrink-0 items-center justify-center rounded-xl border border-dashed border-line-strong text-ink-subtle">
                <UserRound className="size-6" strokeWidth={1.6} aria-hidden="true" />
              </span>
            )}
            <div className="min-w-0 flex-1 basis-52">
              <label
                htmlFor="player-photo-file"
                className="flex items-center gap-1.5 text-[11px] font-semibold text-ink-muted"
              >
                <ImagePlus className="size-3.5 text-turf-300" strokeWidth={1.9} aria-hidden="true" />
                Photo file
              </label>
              <input
                ref={fileRef}
                id="player-photo-file"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handlePhotoChange}
                data-field="player-photo"
                className="mt-1.5 block w-full cursor-pointer rounded-lg border border-line bg-canvas/60 text-[11px] text-ink-muted file:mr-3 file:cursor-pointer file:border-0 file:border-r file:border-line file:bg-surface-strong file:px-2.5 file:py-2 file:text-[11px] file:font-semibold file:text-ink"
              />
              <p className="mt-1.5 text-[10.5px] leading-4 text-ink-subtle">
                PNG, JPEG or WebP up to 400 KB. Saved in this browser — nothing is uploaded.
              </p>
            </div>
            {photoUrl ? (
              <Button variant="secondary" size="sm" onClick={handleRemovePhoto} data-remove-photo="">
                <Trash2 className="size-3.5" strokeWidth={1.9} aria-hidden="true" />
                Remove photo
              </Button>
            ) : null}
          </div>
          {photoMessage ? (
            <p className="mt-2 text-[11px] leading-4 text-red-300" data-photo-error="">
              {photoMessage}
            </p>
          ) : null}
        </fieldset>
      </div>
      <ImageCropperModal
        open={photoCropFile !== null}
        file={photoCropFile}
        initialPreset="circle"
        maxDimension={384}
        title={editing ? `Crop ${player.fullName}'s photo` : 'Crop player photo'}
        onCancel={() => {
          setPhotoCropFile(null)
          if (fileRef.current) fileRef.current.value = ''
        }}
        onConfirm={handlePhotoCropped}
      />
    </Dialog>
  )
}
