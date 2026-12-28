import { useRef, useState } from 'react'
import { ImagePlus, LockKeyhole, Save, ShieldCheck, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { ImageCropperModal } from '@/components/media/ImageCropperModal'
import { ProBadge } from '@/components/ui/ProBadge'
import { TextField } from '@/components/ui/TextField'
import { canUseProFeature } from '@/config/entitlements'
import { brandKitLogoSource, emptyBrandKit, isValidBrandKit } from '@/domain'
import type { ClubBrandKit } from '@/domain'
import { nowIso } from '@/lib/id'
import { openEarlyAccess } from '@/features/early-access/earlyAccessState'
import { downscaleBrandLogoFile, validateBrandLogoFile } from '@/services/brandKit/logo'
import type { BrandLogoError } from '@/services/brandKit/logo'
import { uploadImageDataUrl } from '@/services/storage/r2'
import { useLanguage } from '@/services/localization'
import { useCapabilities } from '@/services/auth/capabilities'
import { saveBrandKit, useProjectStore } from '@/store/projectStore'

const LOGO_ERROR_KEYS: Record<BrandLogoError, string> = {
  empty: 'Choose a PNG, JPG or WebP image for the team logo.',
  'svg-not-allowed': 'SVG files are not accepted for team logos. Choose a PNG, JPG or WebP image.',
  'unsupported-type': 'Choose a PNG, JPG or WebP image for the team logo.',
  'too-large': 'The logo file is too large. Choose an image under 10 MB.',
  'decode-failed': 'The logo could not be read. Try another PNG, JPG or WebP image.',
  'encode-failed': 'The logo could not be prepared. Try a smaller PNG, JPG or WebP image.',
}

function initialDraft(kit: ClubBrandKit | null): ClubBrandKit {
  return kit ? structuredClone(kit) : emptyBrandKit()
}

export function BrandKitCard() {
  const entitlement = useCapabilities()
  const saved = useProjectStore((state) => state.brandKit)
  const unlocked = canUseProFeature('brand_kit', entitlement)

  if (!unlocked) return <BrandKitPreview kit={saved} />

  return <BrandKitEditor saved={saved} />
}

function BrandKitPreview({ kit }: { kit: ClubBrandKit | null }) {
  const { t } = useLanguage()
  const logoSource = brandKitLogoSource(kit)
  return (
    <>
      <Card className="overflow-hidden p-0" data-brand-kit-preview="">
        <button
          type="button"
          onClick={() => openEarlyAccess('pro_feature')}
          className="block w-full p-5 text-start transition-colors hover:bg-turf-400/[0.03] sm:p-6"
          aria-label={`${t('Club Brand Kit')} — ${t('Pro Feature — In Final Release Prep')}`}
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-turf-300">{t('Club Identity')}</p>
              <h2 className="mt-1 text-[17px] font-semibold tracking-[-0.02em] text-ink">{t('Club Brand Kit')}</h2>
            </div>
            <ProBadge />
          </div>
          <div className="mt-4 flex items-center gap-3 rounded-xl border border-line bg-canvas/40 p-3">
            <span className="size-11 shrink-0 overflow-hidden rounded-full border border-line-strong" style={{ background: kit?.primaryColor ?? '#2FBF7A' }}>
              {logoSource ? <img src={logoSource} alt="" className="size-full object-cover" /> : null}
            </span>
            <span>
              <span className="block text-[12.5px] font-semibold text-ink">{kit?.teamName || t('Your club identity')}</span>
              <span className="mt-1 flex items-center gap-1.5">
                <span className="size-3 rounded-full border border-white/20" style={{ background: kit?.primaryColor ?? '#2FBF7A' }} />
                <span className="size-3 rounded-full border border-white/20" style={{ background: kit?.secondaryColor ?? '#0B1F16' }} />
                <span className="ms-1 text-[10.5px] text-ink-subtle">{t('Colors, crest and coach name in one place.')}</span>
              </span>
            </span>
          </div>
          <p className="mt-3 flex items-center gap-1.5 text-[11px] leading-5 text-ink-muted">
            <LockKeyhole className="size-3.5 shrink-0" aria-hidden="true" />
            {t('Club Brand Kit is in final preparation. Choose your plan to reserve early access.')}
          </p>
        </button>
      </Card>
      <Card className="p-5 sm:p-6" data-brand-live-preview-locked="">
        <BrandLivePreview kit={kit ?? emptyBrandKit()} logoSource={logoSource} />
      </Card>
    </>
  )
}

function BrandKitEditor({ saved }: { saved: ClubBrandKit | null }) {
  const { t } = useLanguage()
  const [draft, setDraft] = useState<ClubBrandKit>(() => initialDraft(saved))
  const [logoError, setLogoError] = useState<BrandLogoError | null>(null)
  const [logoBusy, setLogoBusy] = useState(false)
  const [logoCropFile, setLogoCropFile] = useState<File | null>(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const logoInput = useRef<HTMLInputElement>(null)
  const update = (patch: Partial<ClubBrandKit>) => setDraft((current) => ({ ...current, ...patch }))
  const logoSource = brandKitLogoSource(draft)

  const uploadLogo = async (file: File | null | undefined) => {
    if (!file || logoBusy) return
    setMessage('')
    setError('')
    const problem = validateBrandLogoFile(file)
    if (problem) { setLogoError(problem); return }
    setLogoError(null)
    setLogoBusy(true)
    try {
      const dataUrl = await downscaleBrandLogoFile(file)
      // Signed-in users with R2 configured get a public URL; the cloud database
      // then stores only that URL. Everyone else keeps the existing inline fallback.
      const uploaded = await uploadImageDataUrl(dataUrl, 'brand-kit-logo')
      if (uploaded.ok) update({ logoUrl: uploaded.url, logoDataUrl: null })
      else update({ logoDataUrl: dataUrl, logoUrl: null })
    } catch (reason) {
      const code = reason instanceof Error ? reason.message : 'decode-failed'
      setLogoError((Object.hasOwn(LOGO_ERROR_KEYS, code) ? code : 'decode-failed') as BrandLogoError)
    } finally {
      setLogoBusy(false)
      if (logoInput.current) logoInput.current.value = ''
    }
  }

  const save = () => {
    setMessage('')
    setError('')
    const candidate: ClubBrandKit = {
      ...draft,
      teamName: draft.teamName.trim(),
      coachName: draft.coachName?.trim() || undefined,
      updatedAt: nowIso(),
    }
    if (!isValidBrandKit(candidate)) {
      setError(t('Add a team name and valid six-digit colors before saving.'))
      return
    }
    if (!saveBrandKit(candidate)) {
      setError(t('The Club Brand Kit could not be saved. Export your project as .json to keep a backup.'))
      return
    }
    setDraft(candidate)
    setMessage(t('Club Brand Kit saved on this device.'))
  }

  return (
    <Card className="p-5 sm:p-6" data-brand-kit-editor="">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-turf-300">{t('Club Identity')}</p>
          <h2 className="mt-1 text-[17px] font-semibold tracking-[-0.02em] text-ink">{t('Club Brand Kit')}</h2>
          <p className="mt-1 max-w-xl text-[12px] leading-5 text-ink-muted">{t('Team name, colors, optional coach name and crest for your printable coaching documents.')}</p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-turf-400/30 bg-turf-400/[0.07] px-2.5 py-1 text-[10px] font-semibold text-turf-100">
          <ShieldCheck className="size-3.5" aria-hidden="true" />{t('Saved locally')}
        </span>
      </div>

      <BrandLivePreview kit={draft} logoSource={logoSource} />

      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <TextField label={t('Team Name')} value={draft.teamName} onChange={(value) => update({ teamName: value })} maxLength={120} data-brand-team-name="" />
        <TextField label={t('Coach Name (optional)')} value={draft.coachName ?? ''} onChange={(value) => update({ coachName: value })} maxLength={120} data-brand-coach-name="" />
        <label className="block text-[11px] font-semibold text-ink-muted">
          {t('Primary Color')}
          <span className="mt-1.5 flex items-center gap-2">
            <input type="color" aria-label={t('Primary Color')} value={draft.primaryColor} onChange={(event) => update({ primaryColor: event.target.value })} className="size-10 cursor-pointer rounded-md border border-line bg-transparent p-0.5" data-brand-primary-color="" />
            <span className="font-mono text-[11px] text-ink-muted">{draft.primaryColor}</span>
          </span>
        </label>
        <label className="block text-[11px] font-semibold text-ink-muted">
          {t('Secondary Color')}
          <span className="mt-1.5 flex items-center gap-2">
            <input type="color" aria-label={t('Secondary Color')} value={draft.secondaryColor} onChange={(event) => update({ secondaryColor: event.target.value })} className="size-10 cursor-pointer rounded-md border border-line bg-transparent p-0.5" data-brand-secondary-color="" />
            <span className="font-mono text-[11px] text-ink-muted">{draft.secondaryColor}</span>
          </span>
        </label>
      </div>

      <div className="mt-4 rounded-xl border border-line bg-canvas/40 p-3">
        <p className="text-[11px] font-semibold text-ink-muted">{t('Team Logo')}</p>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <span className="grid size-16 place-items-center overflow-hidden rounded-xl border border-line bg-surface/70">
            {logoSource ? <img src={logoSource} alt={t('Team Logo preview')} className="size-full object-cover" /> : <ImagePlus className="size-5 text-ink-subtle" aria-hidden="true" />}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" type="button" onClick={() => logoInput.current?.click()} disabled={logoBusy} data-brand-logo-upload="">
                {logoBusy ? t('Preparing logo…') : t('Upload Team Logo')}
              </Button>
              {logoSource ? (
                <Button size="sm" variant="ghost" type="button" onClick={() => update({ logoDataUrl: null, logoUrl: null })} data-brand-logo-remove="">
                  <Trash2 className="size-3.5" aria-hidden="true" />{t('Remove')}
                </Button>
              ) : null}
            </div>
            <p className="mt-1.5 text-[10.5px] leading-4 text-ink-subtle">{t('PNG, JPG or WebP only. The crest is resized to 256×256 automatically.')}</p>
            <input ref={logoInput} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" tabIndex={-1} aria-hidden="true" data-brand-logo-input="" onChange={(event) => {
              const file = event.currentTarget.files?.[0]
              event.currentTarget.value = ''
              if (!file || logoBusy) return
              setMessage('')
              setError('')
              const problem = validateBrandLogoFile(file)
              if (problem) { setLogoError(problem); return }
              setLogoError(null)
              setLogoCropFile(file)
            }} />
          </div>
        </div>
        {logoError ? <p role="alert" className="mt-2 text-[11px] leading-5 text-gold-200">{t(LOGO_ERROR_KEYS[logoError])}</p> : null}
      </div>

      <p className="mt-4 rounded-lg border border-line bg-canvas/40 px-3 py-2 text-[10.5px] leading-5 text-ink-subtle">
        {t('Export a project as .json to keep your Club Brand Kit backed up with your boards.')}
      </p>
      {error ? <p role="alert" className="mt-3 text-[11px] leading-5 text-red-300">{t(error)}</p> : null}
      {message ? <p role="status" className="mt-3 text-[11px] leading-5 text-turf-200">{message}</p> : null}
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <Button type="button" onClick={save} data-brand-kit-save="">
          <Save className="size-4" aria-hidden="true" />{t('Save Club Brand Kit')}
        </Button>
      </div>
      <ImageCropperModal
        open={logoCropFile !== null}
        file={logoCropFile}
        initialPreset="circle"
        maxDimension={512}
        title={t('Crop team logo')}
        onCancel={() => setLogoCropFile(null)}
        onConfirm={async (cropped) => {
          const extension = cropped.blob.type === 'image/png' ? 'png' : 'webp'
          await uploadLogo(new File([cropped.blob], `team-logo.${extension}`, { type: cropped.blob.type }))
          setLogoCropFile(null)
          if (logoInput.current) logoInput.current.value = ''
        }}
      />
    </Card>
  )
}

/**
 * Live mini match-report masthead. Every value comes directly from the local
 * form draft, so logo, names and colours update before anything is saved.
 */
function BrandLivePreview({ kit, logoSource }: { kit: ClubBrandKit; logoSource: string | null }) {
  const { t } = useLanguage()
  const teamName = kit.teamName.trim()
  const coachName = kit.coachName?.trim()
  return <section className="mt-5" data-brand-live-preview="" aria-label={t('Live Brand Preview')}>
    <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
      <div>
        <h3 className="text-[12px] font-semibold text-ink">{t('Live Brand Preview')}</h3>
        <p className="mt-0.5 text-[10.5px] leading-4 text-ink-subtle">{t('See how your Club Identity will look in exports before saving.')}</p>
      </div>
      <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-turf-300">{t('Match Report header')}</span>
    </div>
    <div className="overflow-hidden rounded-xl border border-line bg-[#f4f2ea] text-[#13251c] shadow-panel/40" data-brand-live-preview-card="">
      <div
        data-brand-live-preview-header=""
        className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5"
        style={{ background: `linear-gradient(120deg, ${kit.primaryColor} 0%, ${kit.secondaryColor} 100%)` }}
      >
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-xl border border-white/30 bg-white/95 text-[13px] font-extrabold text-[#0b2419]">
            {logoSource
              ? <img src={logoSource} alt={t('Team Logo preview')} className="size-full object-cover" />
              : <ImagePlus className="size-5" aria-hidden="true" />}
          </span>
          <span className="min-w-0">
            <span className="block truncate text-[14px] font-bold leading-tight text-white" data-brand-live-preview-team="">
              {teamName || t('Your team name')}
            </span>
            {coachName
              ? <span className="mt-1 block truncate text-[10px] font-medium text-white/80" data-brand-live-preview-coach="">{t('Coach')}: {coachName}</span>
              : <span className="mt-1 block text-[10px] font-medium text-white/65">{t('Club identity header')}</span>}
          </span>
        </div>
        <span className="rounded-md border border-white/25 bg-black/10 px-2 py-1 text-[8px] font-semibold uppercase tracking-[0.14em] text-white/85">
          {t('Tactical Genius')}
        </span>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
        <div className="min-w-0">
          <p className="text-[9px] font-bold uppercase tracking-[0.12em] text-[#1b5b3f]">{t('Tactical Studio')}</p>
          <p className="mt-0.5 text-[8px] text-[#52675c]">{t('Brand colours, crest and coach name flow into reports and cards.')}</p>
        </div>
        <div className="flex items-center gap-2" role="img" aria-label={t('Brand colour palette')}>
          <span className="flex items-center gap-1.5 rounded-full border border-[#c9d9cf] bg-white px-2 py-1 text-[8px] font-semibold text-[#31473e]">
            <span className="size-2.5 rounded-full border border-black/10" style={{ backgroundColor: kit.primaryColor }} data-brand-preview-primary="" />
            {t('Primary Color')}
          </span>
          <span className="flex items-center gap-1.5 rounded-full border border-[#c9d9cf] bg-white px-2 py-1 text-[8px] font-semibold text-[#31473e]">
            <span className="size-2.5 rounded-full border border-black/10" style={{ backgroundColor: kit.secondaryColor }} data-brand-preview-secondary="" />
            {t('Secondary Color')}
          </span>
        </div>
      </div>
    </div>
  </section>
}
