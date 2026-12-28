import { useEffect, useId, useMemo, useRef, useState } from 'react'
import {
  Check,
  CircleAlert,
  Copy,
  Download,
  ExternalLink,
  FileText,
  GitCompareArrows,
  IdCard,
  LoaderCircle,
  MessageCircle,
  RefreshCw,
} from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Dialog } from '@/components/ui/Dialog'
import { EmptyState } from '@/components/ui/EmptyState'
import { Select } from '@/components/ui/Select'
import { Tabs } from '@/components/ui/Tabs'
import type { TabItem } from '@/components/ui/Tabs'
import { TextField } from '@/components/ui/TextField'
import { getButtonClassName } from '@/components/ui/buttonStyles'
import type { ClubBrandKit, SessionWorkspace, Squad } from '@/domain'
import { QrCode } from '@/features/matchweek/QrCode'
import { copyText } from '@/lib/clipboard'
import { cn } from '@/lib/cn'
import { downloadBlob } from '@/services/export/download'
import { captureStudioSnapshot } from '@/services/export/png'
import { useLanguage } from '@/services/localization'
import {
  COMPARISON_HEIGHT,
  COMPARISON_WIDTH,
  PLAYER_CARD_HEIGHT,
  PLAYER_CARD_WIDTH,
  buildCanvasPdf,
  buildMatchDayBrief,
  buildMatchDayReportModel,
  buildPlayerCardModel,
  buildPlayerRoleCardsModel,
  buildTacticalComparison,
  canvasToPngBlob,
  defaultPlayerCardNote,
  defaultReportFields,
  initialsOf,
  listPlayerCardCandidates,
  loadBrandLogoImage,
  matchDayPackFilename,
  packCopy,
  packFormat,
  playerRoleQrUrl,
  renderComparisonCanvas,
  renderMatchDayReportCanvas,
  renderPlayerCardCanvas,
  renderPlayerRoleCardsCanvas,
  resolvePackBranding,
  resolvePlayerCardCandidate,
  selectInitialPlayerCardKey,
  whatsappShareUrl,
} from '@/services/matchDayPack'
import type {
  MatchDayBriefModel,
  MatchDayReportFields,
  PackBranding,
  PackCopy,
  PackLanguage,
  PlayerCardCandidate,
  PlayerCardModel,
  TacticalComparisonModel,
} from '@/services/matchDayPack'
import { selectActiveWorkspace, useStudioStore } from '@/store'
import { useProjectStore } from '@/store/projectStore'
import { useCapabilities } from '@/services/auth/capabilities'
import { canUseProFeature } from '@/config/entitlements'
import { createShareLink, ShareLinkError } from '@/services/share/shareLinks'
import { buildSharedBoardPayload } from '@/services/share/sharePayload'

export interface MatchDayPackDialogProps {
  open: boolean
  onClose: () => void
  /** Optional extra classes for the dialog body. */
  className?: string
  /** Optional analysis text appended to the WhatsApp brief. */
  analysisSummary?: string | null
}

type PackTab = 'report' | 'comparison' | 'player-card' | 'roles' | 'brief'

/**
 * Unified Match Day Pack (Pro). Mount once from Studio with `open` / `onClose`.
 * It reads the live Studio workspace, squads, custom formations and Club Brand
 * Kit itself; no additional data props are required.
 */
/** Loads a player portrait (PNG/JPEG/WebP data URL) for the Player Card canvas. */
function loadPlayerPhotoImage(dataUrl: string | null): Promise<HTMLImageElement | null> {
  if (!dataUrl || !/^data:image\/(?:png|jpeg|webp);base64,/i.test(dataUrl)) return Promise.resolve(null)
  return new Promise((resolve) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => resolve(null)
    image.src = dataUrl
  })
}

export function MatchDayPackDialog({ open, onClose, className, analysisSummary }: MatchDayPackDialogProps) {
  if (!open) return null
  return (
    <MatchDayPackPanel
      onClose={onClose}
      className={className}
      analysisSummary={analysisSummary ?? null}
    />
  )
}

function MatchDayPackPanel({
  onClose,
  className,
  analysisSummary,
}: {
  onClose: () => void
  className?: string
  analysisSummary: string | null
}) {
  const { language } = useLanguage()
  const workspace = useStudioStore(selectActiveWorkspace)
  const sessionName = useStudioStore((state) => state.session.name)
  const squads = useStudioStore((state) => state.squads)
  const customFormations = useStudioStore((state) => state.customFormations)
  const selectedSlot = useStudioStore((state) => state.selectedSlot)
  const brandKit = useProjectStore((state) => state.brandKit)
  const entitlement = useCapabilities()
  const proOutputAccess = canUseProFeature('brand_kit', entitlement)
  const shareLinkAccess = canUseProFeature('share_link', entitlement)
  const [now] = useState(() => new Date())
  const copy = packCopy(language)
  const [tab, setTab] = useState<PackTab>('report')

  // Report fields are shared with the WhatsApp brief's key notes.
  const [reportFields, setReportFields] = useState<MatchDayReportFields>(() =>
    defaultReportFields(workspace, sessionName, language),
  )
  const [reportFieldsEdited, setReportFieldsEdited] = useState(false)
  useEffect(() => {
    if (!reportFieldsEdited) setReportFields(defaultReportFields(workspace, sessionName, language))
  }, [language, workspace, sessionName, reportFieldsEdited])
  const updateReportField = (key: keyof MatchDayReportFields, value: string) => {
    setReportFields((current) => ({ ...current, [key]: value }))
    setReportFieldsEdited(true)
  }

  // WhatsApp brief: editable draft that follows generated changes until edited.
  const generatedBrief: MatchDayBriefModel = useMemo(
    () => buildMatchDayBrief({
      workspace,
      squads,
      language,
      sessionName,
      title: reportFields.title,
      notes: reportFields.notes,
      analysisSummary,
    }),
    [workspace, squads, language, sessionName, reportFields.title, reportFields.notes, analysisSummary],
  )
  const [briefDraft, setBriefDraft] = useState(generatedBrief.text)
  const [briefEdited, setBriefEdited] = useState(false)
  useEffect(() => {
    if (!briefEdited) setBriefDraft(generatedBrief.text)
  }, [generatedBrief.text, briefEdited])

  // Player card: default to the selected Studio slot or the first assigned player.
  const candidates = useMemo(() => listPlayerCardCandidates(workspace, squads), [workspace, squads])
  const [playerCardKey, setPlayerCardKey] = useState<string>(
    () => selectInitialPlayerCardKey(candidates, selectedSlot) ?? '',
  )
  const [playerCardNote, setPlayerCardNote] = useState<string | null>(null)
  const playerCardCandidate = useMemo(
    () => resolvePlayerCardCandidate(candidates, playerCardKey),
    [candidates, playerCardKey],
  )
  const playerCardNoteValue = playerCardCandidate
    ? (playerCardNote ?? defaultPlayerCardNote(playerCardCandidate, language))
    : ''
  const playerCardModel = useMemo(
    () => buildPlayerCardModel({
      workspace,
      squads,
      candidateKey: playerCardCandidate?.key ?? null,
      note: playerCardNote === null ? undefined : playerCardNote,
      language,
      brandKit,
      isPro: proOutputAccess,
      date: now,
    }),
    [workspace, squads, playerCardCandidate, playerCardNote, language, brandKit, now, proOutputAccess],
  )
  const selectPlayer = (key: string) => {
    setPlayerCardKey(key)
    setPlayerCardNote(null)
  }

  const comparisonModel = useMemo(
    () => buildTacticalComparison({ workspace, customFormations, squads, language, brandKit, isPro: proOutputAccess }),
    [workspace, customFormations, squads, language, brandKit, proOutputAccess],
  )

  const tabItems: readonly TabItem<PackTab>[] = [
    { value: 'report', label: copy.tabReport, icon: FileText },
    { value: 'comparison', label: copy.tabComparison, icon: GitCompareArrows },
    { value: 'player-card', label: copy.tabPlayerCard, icon: IdCard },
    { value: 'roles', label: copy.tabPlayerRoles, icon: IdCard },
    { value: 'brief', label: copy.tabBrief, icon: MessageCircle },
  ]

  return (
    <Dialog
      open
      onClose={onClose}
      size="lg"
      title={copy.packTitle}
      description={copy.packDescription}
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] leading-4 text-ink-subtle">{copy.packLocalNote}</span>
          <Button variant="secondary" onClick={onClose}>{copy.close}</Button>
        </div>
      }
    >
      <div
        dir={language === 'ar' ? 'rtl' : 'ltr'}
        className={cn('grid gap-1', className)}
        data-match-day-pack=""
      >
        <Tabs
          items={tabItems}
          value={tab}
          onChange={setTab}
          idPrefix="match-day-pack"
          label={copy.tabListLabel}
        >
          {tab === 'report' ? (
            <ReportTab
              language={language}
              copy={copy}
              workspace={workspace}
              squads={squads}
              sessionName={sessionName}
              brandKit={brandKit}
              isPro={proOutputAccess}
              fields={reportFields}
              onFieldChange={updateReportField}
            />
          ) : null}
          {tab === 'comparison' ? (
            <ComparisonTab
              language={language}
              copy={copy}
              model={comparisonModel}
              sessionName={sessionName}
              brandKit={brandKit}
              isPro={proOutputAccess}
            />
          ) : null}
          {tab === 'player-card' ? (
            <PlayerCardTab
              language={language}
              copy={copy}
              candidates={candidates}
              candidate={playerCardCandidate}
              noteValue={playerCardNoteValue}
              model={playerCardModel}
              onSelectPlayer={selectPlayer}
              onNoteChange={setPlayerCardNote}
              onResetNote={() => setPlayerCardNote(null)}
            />
          ) : null}
          {tab === 'roles' ? (
            <PlayerRolesTab
              language={language}
              copy={copy}
              workspace={workspace}
              squads={squads}
              sessionName={sessionName}
              brandKit={brandKit}
              isPro={proOutputAccess}
              shareLinkAccess={shareLinkAccess}
            />
          ) : null}
          {tab === 'brief' ? (
            <BriefTab
              language={language}
              copy={copy}
              text={briefDraft}
              analysisIncluded={Boolean(analysisSummary?.trim())}
              onChange={(value) => {
                setBriefDraft(value)
                setBriefEdited(true)
              }}
              onRebuild={() => {
                setBriefDraft(generatedBrief.text)
                setBriefEdited(false)
              }}
            />
          ) : null}
        </Tabs>
      </div>
    </Dialog>
  )
}

function PlayerRolesTab({
  language,
  copy,
  workspace,
  squads,
  sessionName,
  brandKit,
  isPro,
  shareLinkAccess,
}: {
  language: PackLanguage
  copy: PackCopy
  workspace: SessionWorkspace
  squads: readonly Squad[]
  sessionName: string
  brandKit: ClubBrandKit | null
  isPro: boolean
  shareLinkAccess: boolean
}) {
  const [shareUrl, setShareUrl] = useState<string | null>(null)
  const [linking, setLinking] = useState(false)
  const [printing, setPrinting] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const model = useMemo(() => buildPlayerRoleCardsModel({
    workspace, squads, language, title: sessionName || copy.playerRoleCardsTitle,
    shareUrl, isPro, brandKit,
  }), [workspace, squads, language, sessionName, copy.playerRoleCardsTitle, shareUrl, isPro, brandKit])
  const teamQr = playerRoleQrUrl(shareUrl, null, isPro)

  const createQrLinks = async () => {
    if (linking) return
    setLinking(true)
    setMessage('')
    setError('')
    try {
      const payload = buildSharedBoardPayload({
        session: {
          name: sessionName.trim() || copy.playerRoleCardsTitle,
          description: copy.playerRolesIntro,
        },
        workspace,
        squads,
        language,
        notes: '',
        branding: resolvePackBranding(brandKit, { pro: isPro }),
      })
      const result = await createShareLink(payload)
      setShareUrl(result.url)
      setMessage(copy.playerRolesLinkReady)
    } catch (caught) {
      if (caught instanceof ShareLinkError && caught.code === 'pro_required') {
        setError(shareLinkAccess ? copy.playerRolesLinkError : copy.playerRoleCardsFooter)
      } else {
        setError(copy.playerRolesLinkError)
      }
    } finally {
      setLinking(false)
    }
  }

  const exportRoleCards = async () => {
    if (printing) return
    setPrinting(true)
    setMessage('')
    setError('')
    try {
      const canvas = renderPlayerRoleCardsCanvas(model)
      const pdf = buildCanvasPdf(canvas)
      const filename = matchDayPackFilename('player-card', `${sessionName || copy.playerRoleCardsTitle}-roles`, language, 'pdf')
      downloadBlob(pdf, filename)
      setMessage(`${copy.playerRolesDownloaded} ${filename}`)
    } catch {
      setError(copy.playerRolesError)
    } finally {
      setPrinting(false)
    }
  }

  return <div data-match-day-pack-section="player-roles" className="grid gap-3.5">
    <p className="text-[12.5px] leading-5 text-ink-muted">{copy.playerRolesIntro}</p>
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-canvas/35 p-3">
      <div className="min-w-0">
        {teamQr ? (
          <div className="flex items-center gap-3" data-player-roles-team-qr="">
            <QrCode value={teamQr} label={copy.playerRolesTeamQr} className="size-16" />
            <div>
              <p className="text-[11.5px] font-semibold text-ink">{copy.playerRolesTeamQr}</p>
              <p className="mt-0.5 text-[10.5px] leading-4 text-ink-subtle">{copy.playerRolesLinkReady}</p>
            </div>
          </div>
        ) : <p className="text-[11px] leading-5 text-ink-muted">{copy.playerRolesQrHint}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {!teamQr ? (
          <Button type="button" variant="secondary" size="sm" onClick={() => { void createQrLinks() }} disabled={linking} data-player-roles-create-link="">
            {linking ? <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" /> : <RefreshCw className="size-3.5" aria-hidden="true" />}
            {linking ? copy.playerRolesCreatingLink : copy.playerRolesCreateLink}
          </Button>
        ) : null}
        <Button type="button" size="sm" onClick={() => { void exportRoleCards() }} disabled={printing || !model.cards.length} data-player-roles-export="">
          {printing ? <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" /> : <Download className="size-3.5" aria-hidden="true" />}
          {printing ? copy.playerRolesPrinting : copy.playerRolesPrint}
        </Button>
      </div>
    </div>
    {!shareUrl ? <p className="text-[10.5px] leading-4 text-ink-subtle">{copy.playerRolesNoLink}</p> : null}
    {!model.cards.length ? <EmptyState icon={IdCard} title={copy.playerRoleCardsTitle} description={copy.playerRoleCardsEmpty} compact /> : (
      <div className="grid gap-2 sm:grid-cols-2" data-player-role-card-grid="">
        {model.cards.map((card) => {
          const qrValue = playerRoleQrUrl(shareUrl, card, isPro)
          return <article key={card.key} data-player-role-card={card.key} className="rounded-xl border border-line bg-canvas/40 p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <p className="text-[11.5px] font-semibold text-ink"><span className="font-mono text-turf-300">#{card.shirtNumber}</span> <bdi>{card.playerName}</bdi></p>
                <p className="mt-0.5 text-[10px] font-medium text-ink-muted"><bdi>{card.positionLabel} · {card.role}</bdi></p>
              </div>
              {isPro && qrValue ? <QrCode value={qrValue} label={`${copy.playerRolesPlayerQr} — ${card.playerName}`} className="size-14" /> : null}
            </div>
            <dl className="mt-2.5 grid gap-1.5 text-[10px] leading-4">
              <div><dt className="font-semibold text-turf-200">{copy.roleAttackLabel}</dt><dd className="text-ink-muted"><bdi>{card.attack}</bdi></dd></div>
              <div><dt className="font-semibold text-sky-100">{copy.roleDefenseLabel}</dt><dd className="text-ink-muted"><bdi>{card.defense}</bdi></dd></div>
              <div><dt className="font-semibold text-gold-200">{copy.roleSetPiecesLabel}</dt><dd className="text-ink-muted"><bdi>{card.setPieces}</bdi></dd></div>
            </dl>
          </article>
        })}
      </div>
    )}
    {message ? <p role="status" className="text-[11px] text-turf-200">{message}</p> : null}
    {error ? <p role="alert" className="rounded-lg border border-gold-300/25 bg-gold-300/[0.05] px-3 py-2 text-[11px] leading-5 text-gold-100">{error}</p> : null}
  </div>
}

function ReportTab({
  language,
  copy,
  workspace,
  squads,
  sessionName,
  brandKit,
  isPro,
  fields,
  onFieldChange,
}: {
  language: PackLanguage
  copy: PackCopy
  workspace: SessionWorkspace
  squads: readonly Squad[]
  sessionName: string
  brandKit: ClubBrandKit | null
  isPro: boolean
  fields: MatchDayReportFields
  onFieldChange: (key: keyof MatchDayReportFields, value: string) => void
}) {
  const branding = useMemo(() => resolvePackBranding(brandKit, { pro: isPro }), [brandKit, isPro])
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const exportReport = async () => {
    if (busy) return
    setBusy(true)
    setMessage('')
    setError('')
    try {
      let snapshot: Awaited<ReturnType<typeof captureStudioSnapshot>>
      try {
        snapshot = await captureStudioSnapshot()
      } catch {
        setError(copy.snapshotError)
        return
      }
      const model = buildMatchDayReportModel({
        workspace,
        squads,
        sessionName,
        fields,
        brandKit,
        isPro,
        language,
        date: new Date(),
      })
      const logo = await loadBrandLogoImage(model.branding.logoDataUrl)
      const canvas = renderMatchDayReportCanvas(model, {
        snapshot: snapshot.canvas,
        snapshotWidth: snapshot.width,
        snapshotHeight: snapshot.height,
        logo,
      })
      const pdf = buildCanvasPdf(canvas)
      const filename = matchDayPackFilename('report', fields.title.trim() || sessionName || model.title, language, 'pdf')
      downloadBlob(pdf, filename)
      setMessage(`${copy.reportDownloaded} ${filename}`)
    } catch {
      setError(copy.reportError)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div data-match-day-pack-section="report" className="grid gap-3.5">
      <p className="text-[12.5px] leading-5 text-ink-muted">{copy.reportIntro}</p>
      <BrandingPanel branding={branding} copy={copy} />
      <TextField
        label={copy.reportTitleLabel}
        value={fields.title}
        onChange={(value) => onFieldChange('title', value)}
        maxLength={120}
        name="match-day-report-title"
      />
      <TextAreaField
        label={copy.keyNotesLabel}
        value={fields.notes}
        onChange={(value) => onFieldChange('notes', value)}
        hint={copy.keyNotesHint}
        placeholder={copy.notesPlaceholder}
        maxLength={1800}
        rows={4}
        name="match-day-report-notes"
      />
      <p className="flex items-start gap-2 rounded-xl border border-line bg-canvas/35 px-3 py-2.5 text-[11px] leading-5 text-ink-subtle">
        <FileText className="mt-0.5 size-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
        <span>{copy.reportAutoInstructionsNote}</span>
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="primary" onClick={() => { void exportReport() }} disabled={busy} data-match-day-pack-export="report">
          {busy
            ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
            : <Download className="size-4" aria-hidden="true" />}
          {busy ? copy.preparingReport : copy.exportReport}
        </Button>
        <Badge tone="gold" size="sm">{copy.badgeA4Pdf}</Badge>
        <Badge tone="turf" size="sm">{copy.badgePrintReady}</Badge>
      </div>
      {message ? <p role="status" className="break-words text-[11px] leading-5 text-turf-200">{message}</p> : null}
      {error ? <p role="alert" className="break-words text-[11px] leading-5 text-red-300">{error}</p> : null}
    </div>
  )
}

function BrandingPanel({ branding, copy }: { branding: PackBranding; copy: PackCopy }) {
  const [logoFailed, setLogoFailed] = useState(false)
  useEffect(() => {
    setLogoFailed(false)
  }, [branding.logoDataUrl])
  return (
    <Card className="p-3.5">
      <div className="flex items-start gap-3">
        <span className="relative grid size-11 shrink-0 place-items-center overflow-hidden rounded-xl border border-line bg-white/[0.04] text-[13px] font-semibold text-gold-200">
          <span aria-hidden="true">{initialsOf(branding.teamName)}</span>
          {branding.logoDataUrl && !logoFailed ? (
            <img
              src={branding.logoDataUrl}
              alt=""
                  className="absolute inset-0 size-full object-cover"
              onError={() => setLogoFailed(true)}
            />
          ) : null}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-subtle">{copy.brandingLabel}</p>
          <p className="truncate text-[13px] font-semibold text-ink">{branding.teamName}</p>
          {branding.coachName ? (
            <p className="truncate text-[11px] text-ink-muted">{copy.coachLabel}: {branding.coachName}</p>
          ) : null}
        </div>
        <div
          className="flex shrink-0 items-center gap-1.5"
          role="img"
          aria-label={copy.brandingColorsLabel}
        >
          <span
            className="size-5 rounded-md border border-white/20"
            style={{ backgroundColor: branding.primaryColor }}
            aria-hidden="true"
          />
          <span
            className="size-5 rounded-md border border-white/20"
            style={{ backgroundColor: branding.secondaryColor }}
            aria-hidden="true"
          />
        </div>
      </div>
      <p className="mt-2.5 text-[11px] leading-4 text-ink-subtle">
        {branding.source === 'club' ? copy.brandingApplied : copy.brandingFallback}
      </p>
    </Card>
  )
}

function ComparisonTab({
  language,
  copy,
  model,
  sessionName,
}: {
  language: PackLanguage
  copy: PackCopy
  model: TacticalComparisonModel | null
  sessionName: string
  brandKit: ClubBrandKit | null
  isPro: boolean
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [preview, setPreview] = useState<'loading' | 'ready' | 'error'>('loading')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    if (!model) return
    const canvas = canvasRef.current
    if (!canvas) return
    setPreview('loading')
    try {
      renderComparisonCanvas(model, canvas)
      setPreview('ready')
    } catch {
      setPreview('error')
    }
  }, [model])

  const exportComparison = async () => {
    if (busy || !model) return
    setBusy(true)
    setMessage('')
    setError('')
    try {
      const canvas = canvasRef.current
      if (!canvas) throw new Error('The comparison preview is not ready.')
      renderComparisonCanvas(model, canvas)
      const blob = await canvasToPngBlob(canvas)
      const filename = matchDayPackFilename('comparison', sessionName || model.title, language, 'png')
      downloadBlob(blob, filename)
      setMessage(`${copy.comparisonDownloaded} ${filename}`)
    } catch {
      setError(copy.comparisonError)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div data-match-day-pack-section="comparison" className="grid gap-3.5">
      <p className="text-[12.5px] leading-5 text-ink-muted">{copy.comparisonIntro}</p>
      {!model ? (
        <EmptyState
          icon={GitCompareArrows}
          title={copy.comparisonUnavailableTitle}
          description={copy.comparisonUnavailable}
          compact
        />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={model.mode === 'keyframes' ? 'gold' : 'turf'}>{model.sourceLabel}</Badge>
            {model.framesSummary ? <Badge tone="neutral">{model.framesSummary}</Badge> : null}
          </div>
          <div className="grid gap-1">
            <p className="text-[12px] leading-5 text-ink-muted">{model.description}</p>
            <p className="text-[11px] leading-4 text-ink-subtle">{copy.comparisonDescribeMethod}</p>
          </div>
          <div
            dir="ltr"
            className="relative overflow-hidden rounded-2xl border border-line bg-black/50"
          >
            <canvas
              ref={canvasRef}
              width={COMPARISON_WIDTH}
              height={COMPARISON_HEIGHT}
              className={preview === 'ready' ? 'block h-auto w-full' : 'hidden'}
              aria-label={`${copy.comparisonPreviewAria}: ${model.description}`}
              data-match-day-pack-preview="comparison"
            />
            {preview !== 'ready' ? (
              <div
                role={preview === 'error' ? 'alert' : 'status'}
                className="flex min-h-44 flex-col items-center justify-center gap-2 p-6 text-center text-[12px] leading-5 text-ink-muted"
              >
                {preview === 'loading'
                  ? <LoaderCircle className="size-5 animate-spin text-turf-300" aria-hidden="true" />
                  : <CircleAlert className="size-5 text-red-300" aria-hidden="true" />}
                <span>{preview === 'loading' ? copy.comparisonRendering : copy.comparisonError}</span>
              </div>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="primary"
              onClick={() => { void exportComparison() }}
              disabled={busy || preview !== 'ready'}
              data-match-day-pack-export="comparison"
            >
              {busy
                ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                : <Download className="size-4" aria-hidden="true" />}
              {busy ? copy.comparisonExporting : copy.comparisonExport}
            </Button>
          </div>
          {message ? <p role="status" className="break-words text-[11px] leading-5 text-turf-200">{message}</p> : null}
          {error ? <p role="alert" className="break-words text-[11px] leading-5 text-red-300">{error}</p> : null}
        </>
      )}
    </div>
  )
}

function PlayerCardTab({
  language,
  copy,
  candidates,
  candidate,
  noteValue,
  model,
  onSelectPlayer,
  onNoteChange,
  onResetNote,
}: {
  language: PackLanguage
  copy: PackCopy
  candidates: readonly PlayerCardCandidate[]
  candidate: PlayerCardCandidate | null
  noteValue: string
  model: PlayerCardModel | null
  onSelectPlayer: (key: string) => void
  onNoteChange: (value: string) => void
  onResetNote: () => void
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [preview, setPreview] = useState<'loading' | 'ready' | 'error'>('loading')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    if (!model) return
    let cancelled = false
    setPreview('loading')
    void (async () => {
      try {
        const [logo, photo] = await Promise.all([
          loadBrandLogoImage(model.branding.logoDataUrl),
          loadPlayerPhotoImage(model.photoUrl),
        ])
        if (cancelled) return
        const canvas = canvasRef.current
        if (!canvas) return
        renderPlayerCardCanvas(model, { logo, photo }, canvas)
        if (!cancelled) setPreview('ready')
      } catch {
        if (!cancelled) setPreview('error')
      }
    })()
    return () => { cancelled = true }
  }, [model])

  const exportCard = async () => {
    if (busy || !model) return
    setBusy(true)
    setMessage('')
    setError('')
    try {
      const [logo, photo] = await Promise.all([
        loadBrandLogoImage(model.branding.logoDataUrl),
        loadPlayerPhotoImage(model.photoUrl),
      ])
      const canvas = document.createElement('canvas')
      renderPlayerCardCanvas(model, { logo, photo }, canvas)
      const blob = await canvasToPngBlob(canvas)
      const filename = matchDayPackFilename(
        'player-card',
        `${model.playerName} ${model.shirtNumberText}`,
        language,
        'png',
      )
      downloadBlob(blob, filename)
      setMessage(`${copy.playerCardDownloaded} ${filename}`)
    } catch {
      setError(copy.playerCardError)
    } finally {
      setBusy(false)
    }
  }

  const defaultNote = candidate ? defaultPlayerCardNote(candidate, language) : ''
  const options = candidates.map((entry) => ({
    value: entry.key,
    label: `${entry.teamName || copy[entry.side]} · #${entry.shirtNumber} ${entry.playerName}`,
  }))

  return (
    <div data-match-day-pack-section="player-card" className="grid gap-3.5">
      <p className="text-[12.5px] leading-5 text-ink-muted">{copy.playerCardIntro}</p>
      <p className="text-[11px] leading-4 text-ink-subtle">{copy.playerCardFormatHint}</p>
      {!candidate || !model ? (
        <EmptyState
          icon={IdCard}
          title={copy.playerCardNoPlayerTitle}
          description={copy.playerCardNoPlayer}
          compact
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_232px]">
          <div className="grid content-start gap-3">
            <div data-match-day-pack-player-select="">
              <Select
                label={copy.playerCardSelectLabel}
                value={candidate.key}
                onChange={onSelectPlayer}
                options={options}
              />
            </div>
            <div className="grid gap-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="match-day-pack-player-note" className="text-[11px] font-semibold text-ink-muted">
                  {copy.playerCardNoteLabel}
                </label>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={onResetNote}
                  disabled={noteValue === defaultNote}
                  data-match-day-pack-reset-note=""
                >
                  <RefreshCw className="size-3" aria-hidden="true" />
                  {copy.playerCardResetNote}
                </Button>
              </div>
              <textarea
                id="match-day-pack-player-note"
                name="match-day-pack-player-note"
                value={noteValue}
                rows={4}
                maxLength={360}
                onChange={(event) => onNoteChange(event.target.value)}
                placeholder={copy.playerCardNoteHint}
                dir={language === 'ar' ? 'rtl' : 'ltr'}
                className="resize-y rounded-lg border border-line bg-canvas/70 px-3 py-2 text-[12.5px] font-normal leading-5 text-ink outline-none placeholder:text-ink-subtle focus:border-turf-400/50"
              />
              <p className="text-[10px] leading-4 text-ink-subtle">{copy.playerCardNoteHint}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="primary"
                onClick={() => { void exportCard() }}
                disabled={busy}
                data-match-day-pack-export="player-card"
              >
                {busy
                  ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                  : <Download className="size-4" aria-hidden="true" />}
                {busy ? copy.playerCardExporting : copy.exportPlayerCard}
              </Button>
            </div>
            {message ? <p role="status" className="break-words text-[11px] leading-5 text-turf-200">{message}</p> : null}
            {error ? <p role="alert" className="break-words text-[11px] leading-5 text-red-300">{error}</p> : null}
          </div>
          <div className="relative mx-auto w-[232px] max-w-full self-start overflow-hidden rounded-[22px] border border-line bg-canvas/70">
            <canvas
              ref={canvasRef}
              width={PLAYER_CARD_WIDTH}
              height={PLAYER_CARD_HEIGHT}
              className="block h-auto w-full"
              aria-label={`${copy.playerCardPreviewAria}: ${model.playerName}`}
              data-match-day-pack-preview="player-card"
            />
            {preview !== 'ready' ? (
              <div
                role={preview === 'error' ? 'alert' : 'status'}
                className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-canvas/85 p-4 text-center text-[11px] leading-5 text-ink-muted"
              >
                {preview === 'loading'
                  ? <LoaderCircle className="size-5 animate-spin text-turf-300" aria-hidden="true" />
                  : <CircleAlert className="size-5 text-red-300" aria-hidden="true" />}
                <span>{preview === 'loading' ? copy.playerCardRendering : copy.playerCardPreviewError}</span>
              </div>
            ) : null}
          </div>
        </div>
      )}
    </div>
  )
}

function BriefTab({
  language,
  copy,
  text,
  analysisIncluded,
  onChange,
  onRebuild,
}: {
  language: PackLanguage
  copy: PackCopy
  text: string
  analysisIncluded: boolean
  onChange: (value: string) => void
  onRebuild: () => void
}) {
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle')
  useEffect(() => {
    setCopyState('idle')
  }, [text])
  const empty = text.trim().length === 0
  const characters = Array.from(text).length
  const shareUrl = whatsappShareUrl(text)

  const handleCopy = async () => {
    if (empty) return
    const copied = await copyText(text)
    setCopyState(copied ? 'copied' : 'failed')
  }

  return (
    <div data-match-day-pack-section="brief" className="grid gap-3">
      <p className="text-[12.5px] leading-5 text-ink-muted">{copy.briefIntro}</p>
      {analysisIncluded ? <div className="flex flex-wrap gap-2"><Badge tone="info">{copy.briefIncludesAnalysis}</Badge></div> : null}
      {empty ? (
        <p role="status" className="rounded-xl border border-dashed border-line-strong/70 bg-canvas/35 px-3 py-2.5 text-[11.5px] leading-5 text-ink-muted">
          {copy.briefEmpty}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor="match-day-pack-brief-preview" className="text-[11px] font-semibold text-ink-muted">
          {copy.briefPreviewLabel}
        </label>
        <Button
          variant="ghost"
          size="sm"
          onClick={onRebuild}
          data-match-day-pack-rebuild-brief=""
        >
          <RefreshCw className="size-3.5" aria-hidden="true" />
          {copy.regenerateBrief}
        </Button>
      </div>
      <textarea
        id="match-day-pack-brief-preview"
        name="match-day-pack-brief-preview"
        value={text}
        rows={16}
        maxLength={12000}
        onChange={(event) => onChange(event.target.value)}
        placeholder={copy.briefPlaceholder}
        dir={language === 'ar' ? 'rtl' : 'ltr'}
        data-match-day-pack-brief=""
        className="resize-y rounded-xl border border-line bg-canvas/70 p-3 text-[12.5px] font-normal leading-6 text-ink outline-none placeholder:text-ink-subtle focus:border-turf-400/50"
      />
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] leading-4 text-ink-subtle">
        <span>{packFormat(language, 'briefCharacters', { count: characters })}</span>
        <span className="min-w-0">{copy.briefHint}</span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="secondary"
          onClick={() => { void handleCopy() }}
          disabled={empty}
          data-match-day-pack-copy-brief=""
        >
          {copyState === 'copied'
            ? <Check className="size-4" aria-hidden="true" />
            : <Copy className="size-4" aria-hidden="true" />}
          {copy.copyBrief}
        </Button>
        {empty ? (
          <Button variant="primary" disabled>
            <ExternalLink className="size-4" aria-hidden="true" />
            {copy.openWhatsApp}
          </Button>
        ) : (
          <a
            href={shareUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={getButtonClassName({ variant: 'primary' })}
            data-match-day-pack-whatsapp=""
          >
            <ExternalLink className="size-4" aria-hidden="true" />
            {copy.openWhatsApp}
          </a>
        )}
      </div>
      {copyState === 'copied' ? <p role="status" className="text-[11px] text-turf-200">{copy.copiedBrief}</p> : null}
      {copyState === 'failed' ? <p role="alert" className="text-[11px] text-red-300">{copy.copyFailed}</p> : null}
      <p className="text-[11px] leading-4 text-ink-subtle">{copy.briefLinkHint}</p>
    </div>
  )
}

function TextAreaField({
  label,
  value,
  onChange,
  hint,
  placeholder,
  maxLength,
  rows = 3,
  name,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  hint?: string
  placeholder?: string
  maxLength?: number
  rows?: number
  name?: string
}) {
  const id = useId()
  const hintId = hint ? `${id}-hint` : undefined
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-[11px] font-semibold text-ink-muted">{label}</label>
      <textarea
        id={id}
        name={name}
        value={value}
        rows={rows}
        maxLength={maxLength}
        placeholder={placeholder}
        aria-describedby={hintId}
        onChange={(event) => onChange(event.target.value)}
        className="resize-y rounded-lg border border-line bg-canvas/70 px-3 py-2 text-[12.5px] font-normal leading-5 text-ink outline-none placeholder:text-ink-subtle focus:border-turf-400/50"
      />
      {hint ? <span id={hintId} className="text-[10px] leading-4 text-ink-subtle">{hint}</span> : null}
    </div>
  )
}
