import { useState } from 'react'
import { ChevronDown, Download, FileImage, FileText, FolderInput, LoaderCircle } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { PopoverMenu, toolbarMenuItemClassName } from '@/components/ui/PopoverMenu'
import { ProBadge } from '@/components/ui/ProBadge'
import { canUseProFeature } from '@/config/entitlements'
import { openEarlyAccess } from '@/features/early-access/earlyAccessState'
import { MatchDayPackDialog } from '@/features/match-day-pack/MatchDayPackDialog'
import { downloadBlob } from '@/services/export/download'
import {
  buildDrillCardModel,
  buildDrillCardPdf,
  buildDrillCardPng,
  defaultDrillCardFields,
  drillCardFilename,
  loadDrillCardBrandLogo,
  renderDrillCardCanvas,
} from '@/services/export/drillCard'
import type { DrillCardFields } from '@/services/export/drillCard'
import { captureStudioSnapshot, exportStudioPng } from '@/services/export/png'
import { useLanguage } from '@/services/localization'
import { useStudioStore } from '@/store'
import { useProjectFileTransfer } from '@/features/project-files/useProjectFileTransfer'
import { useProjectStore } from '@/store/projectStore'
import { useCapabilities } from '@/services/auth/capabilities'

type DrillExportFormat = 'pdf' | 'png'

/**
 * Studio-only export group, collapsed into one compact dropdown. Every existing
 * PNG, Drill Card, Match Day Pack and Project File handler is preserved; video
 * exports live exclusively in Performance Analysis.
 */
export function StudioExportMenu() {
  const { t, language } = useLanguage()
  const [busyPng, setBusyPng] = useState(false)
  const [error, setError] = useState('')
  const [drillOpen, setDrillOpen] = useState(false)
  const [matchDayOpen, setMatchDayOpen] = useState(false)
  const entitlement = useCapabilities()
  const brandKit = useProjectStore((state) => state.brandKit)
  const proOutputAccess = canUseProFeature('brand_kit', entitlement)
  const matchDayUnlocked = canUseProFeature('match_pack_pdf', entitlement)
  const projectFile = useProjectFileTransfer()

  const exportPng = async () => {
    if (busyPng) return
    setBusyPng(true)
    setError('')
    try {
      const state = useStudioStore.getState()
      await exportStudioPng(state.session.name, state.session.activeFormat, {
        brandKit, isPro: proOutputAccess, language,
      })
    } catch {
      setError(t('The pitch image could not be exported. Please try again.'))
    } finally {
      setBusyPng(false)
    }
  }

  return <div className="flex items-center" data-export-menu="">
    <PopoverMenu
      label={t('Export')}
      align="end"
      trigger={<>{t('Export')}<ChevronDown className="size-3.5" aria-hidden="true" /></>}
      menuClassName="min-w-[248px]"
    >
      {(close) => <>
        <button
          type="button"
          role="menuitem"
          data-export-png=""
          aria-label={t('Export Image (PNG)')}
          title={t('Download a clean pitch snapshot as PNG')}
          disabled={busyPng}
          onClick={() => { close(); void exportPng() }}
          className={toolbarMenuItemClassName}
        >
          {busyPng ? <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" /> : <FileImage className="size-3.5" aria-hidden="true" />}
          {busyPng ? t('Exporting…') : t('Export Image (PNG)')}
        </button>
        <button
          type="button"
          role="menuitem"
          data-export-drill-card=""
          aria-label={t('Export Drill Card (PDF / PNG)')}
          title={t('Create a printable coaching sheet')}
          disabled={busyPng}
          onClick={() => { close(); setDrillOpen(true) }}
          className={toolbarMenuItemClassName}
        >
          <FileText className="size-3.5" aria-hidden="true" />
          {t('Drill Card')}
        </button>
        <button
          type="button"
          role="menuitem"
          data-export-match-day-pack=""
          aria-label={t('Unified Match Day Pack')}
          title={t('Match Day Report, Before & After, Player Card and WhatsApp Brief')}
          onClick={() => { close(); if (!matchDayUnlocked) { openEarlyAccess('pro_feature'); return } setMatchDayOpen(true) }}
          className={toolbarMenuItemClassName}
        >
          <FileText className="size-3.5" aria-hidden="true" />
          {t('Match Day Pack')}
          {!matchDayUnlocked ? <ProBadge className="ms-0.5" /> : null}
        </button>
        <div className="my-1 border-t border-line/70" aria-hidden="true" />
        <p className="px-2.5 pb-0.5 pt-1 text-[9.5px] font-semibold uppercase tracking-[0.14em] text-ink-subtle">{t('Project File')}</p>
        <div data-export-project-file="" className="grid gap-0.5">
          <button type="button" role="menuitem" onClick={() => { close(); projectFile.exportProject() }} data-export-project-json="" className={toolbarMenuItemClassName}>
            <Download className="size-3.5" aria-hidden="true" />{t('Export Project (.json)')}
          </button>
          <button type="button" role="menuitem" onClick={() => { close(); projectFile.openImport() }} disabled={projectFile.busy} data-import-project-json="" className={toolbarMenuItemClassName}>
            <FolderInput className="size-3.5" aria-hidden="true" />{t('Import Project (.json)')}
          </button>
        </div>
        {projectFile.input}
      </>}
    </PopoverMenu>
    {error ? <p role="alert" className="fixed bottom-4 end-4 z-[100] max-w-sm rounded-lg border border-red-300/30 bg-[#21100f] px-3 py-2 text-[11px] text-red-200 shadow-panel">{error}</p> : null}
    {projectFile.message ? <p role={projectFile.message.tone === 'error' ? 'alert' : 'status'} className={projectFile.message.tone === 'error' ? 'fixed bottom-4 end-4 z-[100] max-w-sm rounded-lg border border-red-300/30 bg-[#21100f] px-3 py-2 text-[11px] text-red-200 shadow-panel' : 'fixed bottom-4 end-4 z-[100] max-w-sm rounded-lg border border-turf-400/30 bg-[#0c2118] px-3 py-2 text-[11px] text-turf-200 shadow-panel'}>{projectFile.message.text}</p> : null}
    {drillOpen ? <DrillCardDialog language={language} onClose={() => setDrillOpen(false)} isPro={proOutputAccess} /> : null}
    {matchDayOpen ? <MatchDayPackDialog open onClose={() => setMatchDayOpen(false)} /> : null}
  </div>
}

function DrillCardDialog({ language, onClose, isPro }: { language: 'en' | 'ar'; onClose: () => void; isPro: boolean }) {
  const { t } = useLanguage()
  const workspace = useStudioStore((state) => state.session.workspaces[state.session.activeFormat]!)
  const sessionName = useStudioStore((state) => state.session.name)
  const simulationMode = useStudioStore((state) => state.simulationMode)
  const simulationFrameIndex = useStudioStore((state) => state.simulationFrameIndex)
  const brandKit = useProjectStore((state) => state.brandKit)
  const [fields, setFields] = useState<DrillCardFields>(() => ({
    ...defaultDrillCardFields(language),
    title: sessionName,
  }))
  const [busy, setBusy] = useState<DrillExportFormat | null>(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const update = (key: keyof DrillCardFields, value: string) =>
    setFields((current) => ({ ...current, [key]: value }))

  const exportCard = async (format: DrillExportFormat) => {
    if (busy) return
    setBusy(format)
    setMessage('')
    setError('')
    try {
      const snapshot = await captureStudioSnapshot()
      const currentFrame = simulationMode
        ? workspace.simulation?.frames[Math.min(simulationFrameIndex, Math.max(0, (workspace.simulation?.frames.length ?? 1) - 1))]
        : undefined
      const activePlayerKeys = currentFrame ? Object.keys(currentFrame.players) : null
      const model = buildDrillCardModel(workspace, fields, { activePlayerKeys, brandKit, isPro })
      model.logoImage = await loadDrillCardBrandLogo(model.brandKit)
      const card = renderDrillCardCanvas(model, snapshot.canvas, snapshot.width, snapshot.height)
      const blob = format === 'pdf' ? buildDrillCardPdf(card) : await buildDrillCardPng(card)
      const filename = drillCardFilename(fields.title || sessionName, language, format)
      downloadBlob(blob, filename)
      setMessage(`${t('Drill Card downloaded:')} ${filename}`)
    } catch {
      setError(t('The Drill Card could not be exported. Please try again.'))
    } finally {
      setBusy(null)
    }
  }

  return <Dialog
    open
    onClose={onClose}
    size="lg"
    title={t('Export Drill Card')}
    description={t('Add the coaching brief, check the automatic inventory, then download a printable PDF or PNG.')}
    footer={<>
      <Button variant="secondary" onClick={onClose} disabled={busy !== null}>{t('Cancel')}</Button>
      <Button variant="secondary" onClick={() => { void exportCard('png') }} disabled={busy !== null} data-drill-export="png">
        {busy === 'png' ? <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" /> : <FileImage className="size-3.5" aria-hidden="true" />}
        {t('Download PNG')}
      </Button>
      <Button onClick={() => { void exportCard('pdf') }} disabled={busy !== null} data-drill-export="pdf">
        {busy === 'pdf' ? <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" /> : <Download className="size-3.5" aria-hidden="true" />}
        {t('Download PDF')}
      </Button>
    </>}
  >
    <div data-drill-card-fields="" className="grid gap-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('Drill title')} value={fields.title} onChange={(value) => update('title', value)} maxLength={100} />
        <Field label={t('Team / academy header (optional)')} value={fields.teamHeader} onChange={(value) => update('teamHeader', value)} maxLength={80} />
      </div>
      <Field label={t('Tactical / technical objective')} value={fields.objective} onChange={(value) => update('objective', value)} multiline maxLength={500} />
      <Field label={t('Coaching points')} value={fields.coachingPoints} onChange={(value) => update('coachingPoints', value)} multiline maxLength={1200}
        hint={t('One point per line. Keep each cue short and actionable.')} />
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label={t('Duration')} value={fields.duration} onChange={(value) => update('duration', value)} placeholder="15 min" maxLength={30} />
        <Field label={t('Sets')} value={fields.sets} onChange={(value) => update('sets', value)} placeholder="4" maxLength={30} />
        <Field label={t('Rest')} value={fields.rest} onChange={(value) => update('rest', value)} placeholder="60 s" maxLength={30} />
      </div>
      <p className="rounded-lg border border-line bg-canvas/40 px-3 py-2 text-[10.5px] leading-4 text-ink-subtle">
        {t('Players, equipment types and cone colours are counted automatically from the board.')}
      </p>
      {message ? <p role="status" className="text-[11px] text-turf-200">{message}</p> : null}
      {error ? <p role="alert" className="text-[11px] text-red-300">{error}</p> : null}
    </div>
  </Dialog>
}

function Field({
  label,
  value,
  onChange,
  multiline = false,
  maxLength,
  placeholder,
  hint,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  multiline?: boolean
  maxLength: number
  placeholder?: string
  hint?: string
}) {
  return <label className="grid gap-1.5 text-[11px] font-semibold text-ink-muted">
    {label}
    {multiline ? <textarea rows={3} value={value} maxLength={maxLength} placeholder={placeholder}
      onChange={(event) => onChange(event.target.value)}
      className="resize-y rounded-lg border border-line bg-canvas/70 px-3 py-2 text-[12px] font-normal leading-5 text-ink outline-none focus:border-turf-400/50" />
      : <input value={value} maxLength={maxLength} placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
        className="h-10 rounded-lg border border-line bg-canvas/70 px-3 text-[12px] font-normal text-ink outline-none focus:border-turf-400/50" />}
    {hint ? <span className="text-[10px] font-normal leading-4 text-ink-subtle">{hint}</span> : null}
  </label>
}
