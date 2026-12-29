import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
import {
  AlertTriangle,
  BrainCircuit,
  CheckCircle2,
  Clock3,
  Drill,
  LoaderCircle,
  Move,
  Radar,
  Settings2,
  Sparkles,
  Target,
  Users,
  XCircle,
} from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { ProBadge } from '@/components/ui/ProBadge'
import { cn } from '@/lib/cn'
import { PageHeader } from '@/components/ui/PageHeader'
import { SectionHeader } from '@/components/ui/SectionHeader'
import { MATCH_FORMATS } from '@/domain'
import type { AnalysisBoardAction, AnalysisQueueRow, QueuedAnalysisResult } from '@/domain'
import type {
  AnalysisPrinciplesInPossession,
  AnalysisPrinciplesOutOfPossession,
  AnalysisPrinciplesTransitions,
} from '@/domain'
import { useDocumentTitle } from '@/hooks/useDocumentTitle'
import { buildTacticalFacts } from '@/services/analysis/facts'
import { AnalysisClientError, enqueueAnalysis } from '@/services/analysis/client'
import { saveCachedAnalysis } from '@/services/analysis/cache'
import { hashAnalysisPayload, normalizeFramesForDigest, sha256Canonical } from '@/services/analysis/fingerprint'
import {
  readQueuedAnalysisHistory,
  replaceQueuedAnalysisHistory,
  saveQueuedAnalysisHistory,
} from '@/services/analysis/history'
import { buildAnalysisPayload, DEFAULT_ANALYSIS_MODE, linkedTeamPrinciples } from '@/services/analysis/payload'
import { guestQuotaUsed, readGuestQuotaMirror, syncGuestQuotaFromServer, writeGuestQuotaMirror } from '@/services/analysis/quota'
import { buildQueuedAnalysisResult } from '@/services/analysis/validation'
import { useAnalysisContext } from '@/services/analysis/analysisContext'
import type { ApplyBoardActionSkipReasons } from '@/services/analysis/applyBoardActions'
import { readSimulationRunDraft } from '@/services/simulation/draftRun'
import { getLocalScopeKey, scopeForKey, subscribeLocalScope } from '@/services/persistence/scope'
import { useLanguage } from '@/services/localization'
import { trackEvent } from '@/lib/analytics'
import { selectActiveFormat, selectActiveWorkspace, useStudioStore } from '@/store'
import { checkCapabilities, useCapabilities } from '@/services/auth/capabilities'
import { openEarlyAccess } from '@/features/early-access/earlyAccessState'
import { GUEST_ANALYSIS_LIFETIME_LIMIT } from '@/config/features'
import { canUseProFeature } from '@/config/entitlements'
import { PRICING } from '@/config/pricing'

/** Localized progress stages. No queue position or job identifier is ever shown. */
const STAGE_LABELS = [
  'Reading positioning and spacing between lines',
  'Analyzing Principles of Play: in possession, pressing and transitions',
  'Tracking off-ball movements and gaps',
  'Formulating exact per-player tactical adjustments',
] as const

/** Milliseconds after enqueue at which each stage becomes active. */
const STAGE_SCHEDULE: readonly { stage: number; delay: number }[] = [
  { stage: 2, delay: 3500 },
  { stage: 3, delay: 8000 },
  { stage: 4, delay: 13000 },
]

const PROGRESS_WIDTH: Record<number, string> = {
  1: 'w-[24%]',
  2: 'w-[50%]',
  3: 'w-[74%]',
  4: 'w-[92%]',
}

const IN_POSSESSION_ITEMS: ReadonlyArray<{ key: keyof AnalysisPrinciplesInPossession; label: string }> = [
  { key: 'width', label: 'Width' },
  { key: 'depth', label: 'Depth' },
  { key: 'support_and_triangles', label: 'Support and Triangles' },
  { key: 'penetration', label: 'Penetration' },
  { key: 'gk_build_up_role', label: 'Goalkeeper Build-up Role' },
]

const OUT_OF_POSSESSION_ITEMS: ReadonlyArray<{ key: keyof AnalysisPrinciplesOutOfPossession; label: string }> = [
  { key: 'compactness', label: 'Compactness' },
  { key: 'cover_and_balance', label: 'Cover and Balance' },
  { key: 'pressing_traps', label: 'Pressing Traps' },
  { key: 'rest_defense', label: 'Rest Defense' },
]

const TRANSITION_ITEMS: ReadonlyArray<{ key: keyof AnalysisPrinciplesTransitions; label: string }> = [
  { key: 'attack_to_defense', label: 'Attack to Defense' },
  { key: 'defense_to_attack', label: 'Defense to Attack' },
]

const CLIENT_ERROR_KEYS: Record<AnalysisClientError['code'], string> = {
  'not-configured': 'Analysis is not available yet. Please check back later.',
  network: 'Analysis is not available right now. Please try again in a moment.',
  invalid: 'The analysis request could not be accepted. Please review your setup and try again.',
  unauthorized: 'Your session has expired. Sign in again.',
  'quota-reached': "You've used all analyses in your current plan.",
  'in-progress': 'An analysis is already pending for your account. Please wait for it to finish.',
  'rate-limit': 'Too many requests for now. Please wait a moment and try again.',
}

export function AnalystPage() {
  const { language, t } = useLanguage()
  const navigate = useNavigate()
  useDocumentTitle(t('Tactical Operations Room'))
  const scopeKey = useSyncExternalStore(subscribeLocalScope, getLocalScopeKey, getLocalScopeKey)
  // History reads and writes stay pinned to the rendered account/guest scope, even after an async response.
  const scope = useMemo(() => scopeForKey(scopeKey), [scopeKey])
  const session = useStudioStore((state) => state.session)
  const workspace = useStudioStore(selectActiveWorkspace)
  const format = useStudioStore(selectActiveFormat)
  const squads = useStudioStore((state) => state.squads)
  const { activeJob, stage, displayed, message, submitting, startJob, setDisplayed, setMessage, setStage, setSubmitting } = useAnalysisContext()
  const [usePrinciples, setUsePrinciples] = useState(true)
  const [historyState, setHistoryState] = useState<{ key: string; items: QueuedAnalysisResult[] }>(() => ({
    key: scopeKey,
    items: readQueuedAnalysisHistory(scope),
  }))
  // Derive history for the active account/guest scope without a synchronizing effect.
  const history = historyState.key === scopeKey ? historyState.items : readQueuedAnalysisHistory(scope)
  const refreshHistory = useCallback((targetKey: string, targetScope: typeof scope) => {
    setHistoryState({ key: targetKey, items: readQueuedAnalysisHistory(targetScope) })
  }, [])
  const entitlement = useCapabilities()
  const isAdmin = entitlement.isAdmin
  const hasPaidAnalysisAccess = entitlement.isAdmin || entitlement.pro || entitlement.packCredits > 0
  const [quotaMirror, setQuotaMirror] = useState(() => readGuestQuotaMirror())
  const quotaUsed = guestQuotaUsed(quotaMirror)

  const facts = useMemo(() => buildTacticalFacts(workspace, squads), [workspace, squads])
  const linkedPrinciples = useMemo(() => linkedTeamPrinciples(workspace, squads), [workspace, squads])
  const assignedHome = workspace.home.lineup.filter((slot) => Boolean(slot.playerId)).length
  const assignedAway = workspace.away.lineup.filter((slot) => Boolean(slot.playerId)).length
  const assigned = assignedHome + assignedAway
  const hasInput = assigned > 0
  const busy = submitting || activeJob !== null
  const simulationDraft = useMemo(() => readSimulationRunDraft(scope.key, format), [scope.key, format])
  const keyframeCount = workspace.simulation?.frames.length ?? 0

  // Refresh the mirrored lifetime allowance from the server. This never queues
  // a job or calls an AI provider; the server remains the source of truth.
  useEffect(() => {
    let active = true
    void syncGuestQuotaFromServer({ isAdmin }).then((mirror) => { if (active) setQuotaMirror(mirror) })
    return () => { active = false }
  }, [isAdmin, scopeKey])

  // Advance the localized progress stages smoothly while the queued job runs.
  useEffect(() => {
    if (!activeJob) return
    const timers = STAGE_SCHEDULE.map(({ stage: nextStage, delay }) =>
      setTimeout(() => setStage(Math.max(stage, nextStage)), delay),
    )
    return () => timers.forEach((timer) => clearTimeout(timer))
  }, [activeJob])

  const settleCompleted = useCallback((row: AnalysisQueueRow, language: 'en' | 'ar', hash: string) => {
    try {
      const record: QueuedAnalysisResult = buildQueuedAnalysisResult(row)
      setDisplayed(record, language)
      saveQueuedAnalysisHistory(record, scope)
      saveCachedAnalysis(scope, hash, record)
      refreshHistory(scopeKey, scope)
      setSubmitting(false)
      setStage(4)
      setMessage(null)
      void checkCapabilities({ force: true })
    } catch {
      setSubmitting(false)
      setStage(1)
      setDisplayed(null, language)
      setMessage({ key: 'The analysis response could not be read. Please try again.' })
    }
  }, [refreshHistory, scope, scopeKey])

  const settleFailed = useCallback(() => {
    setSubmitting(false)
    setStage(1)
    setMessage({ key: 'The deep analysis could not be completed. Please try again when you are ready.' })
    void checkCapabilities({ force: true })
    void syncGuestQuotaFromServer({ isAdmin }).then(setQuotaMirror)
  }, [isAdmin])

  const runAnalysis = async () => {
    if (busy || !hasInput) return
    if (!hasPaidAnalysisAccess && quotaMirror.remaining === 0) {
      openEarlyAccess('quota_reached')
      return
    }
    setSubmitting(true)
    setMessage(null)
    setDisplayed(null, language)
    setStage(1)
    try {
      const simulation = simulationDraft ? {
        frames: simulationDraft.frames,
        events: simulationDraft.events,
        participants: simulationDraft.participants,
        frameDigest: await sha256Canonical(normalizeFramesForDigest(simulationDraft.frames)),
      } : null
      const payload = buildAnalysisPayload({
        sessionId: session.id,
        sessionName: session.name,
        format,
        workspace,
        facts,
        squads,
        language,
        includeTeamPrinciples: usePrinciples,
        mode: DEFAULT_ANALYSIS_MODE,
        includeBoardActions: canUseProFeature('apply_to_board', entitlement),
        simulation,
      })
      const payloadHash = await hashAnalysisPayload(payload)
      const receipt = await enqueueAnalysis(payload)
      if (typeof receipt.remaining_guest === 'number') {
        writeGuestQuotaMirror(receipt.remaining_guest)
        setQuotaMirror({ remaining: receipt.remaining_guest, limit: GUEST_ANALYSIS_LIFETIME_LIMIT })
      }
      if (receipt.cached_record) {
        const record = receipt.cached_record
        setDisplayed(record, language)
        saveQueuedAnalysisHistory(record, scope)
        refreshHistory(scopeKey, scope)
        saveCachedAnalysis(scope, payloadHash, record)
        setSubmitting(false)
        setStage(4)
        setMessage({ key: 'Same setup found — loaded the saved analysis without a new request.' })
        return
      }
      trackEvent('ai_analysis_requested', { language, source: 'analyst' })
      startJob(receipt.job_id, language, payloadHash, (row) => settleCompleted(row, language, payloadHash), settleFailed)
      setSubmitting(false)
    } catch (error) {
      setStage(1)
      if (error instanceof AnalysisClientError) {
        if (error.code === 'quota-reached') {
          if (!hasPaidAnalysisAccess) {
            writeGuestQuotaMirror(0)
            setQuotaMirror({ remaining: 0, limit: GUEST_ANALYSIS_LIFETIME_LIMIT })
          }
          void checkCapabilities({ force: true })
          openEarlyAccess('quota_reached')
        } else if ((error.code === 'in-progress' || error.code === 'rate-limit') && error.message) {
          setMessage({ text: error.message })
        } else {
          setMessage({ key: CLIENT_ERROR_KEYS[error.code] })
        }
      } else {
        setMessage({ key: 'Analysis could not be completed. Please try again.' })
      }
      setSubmitting(false)
    }
  }

  const selectHistory = (record: QueuedAnalysisResult) => {
    setDisplayed(record, language)
    setMessage(null)
  }

  const clearHistory = () => {
    replaceQueuedAnalysisHistory([], scope)
    setHistoryState({ key: scopeKey, items: [] })
  }

  const statusMessage = message ? (message.text ?? (message.key ? t(message.key) : '')) : ''

  return (
    <div className="mx-auto w-full max-w-[1240px] px-5 py-6 sm:px-8 sm:py-8 lg:px-10 lg:py-10">
      <div className="space-y-5 sm:space-y-6">
        <PageHeader
          eyebrow={t('Intelligence · grounded analysis')}
          title={t('Tactical Operations Room')}
          icon={BrainCircuit}
          description={t('Ask the analyst to read your current setup, counter the opponent, audit transitions between keyframes or build a matching training drill.')}
          meta={<Badge tone="gold" icon={Sparkles}>{t('Principles of Play')}</Badge>}
        />
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_340px] xl:items-start">
          <div className="min-w-0 space-y-4">
            {busy ? <OperationsProgress stage={activeJob ? stage : 1} /> : null}
            {displayed ? <ResultView key={displayed.record.analysisId} record={displayed.record} language={displayed.language} onShowOnBoard={() => navigate('/studio')} /> : null}
          </div>
          <div className="min-w-0 space-y-4">
            <Card className="p-5 sm:p-6">
              <SectionHeader
                eyebrow={t('Analysis request')}
                title={t('Review your setup')}
                headingLevel="h2"
                description={t('Your lineup, roles, opponent setup, placed equipment and geometric facts are sent securely for analysis.')}
              />
              <div className="mt-4 space-y-3">
                <div className="rounded-lg border border-line bg-canvas/40 p-3 text-[11px] leading-5 text-ink-muted">
                  <p className="text-ink">{MATCH_FORMATS[format].name} · {session.name}</p>
                  <ul className="mt-1 space-y-0.5">
                    <li>{t('Assigned players:')} {assigned} ({t('Home')} {assignedHome} · {t('Away')} {assignedAway})</li>
                    <li>{t('Placed equipment:')} {workspace.equipment?.length ?? 0}</li>
                    <li>{t('Drawings:')} {workspace.drawings.length}</li>
                    <li>{t('Response language:')} {t(language === 'ar' ? 'Arabic' : 'English')}</li>
                  </ul>
                </div>
                <div className="rounded-lg border border-line bg-canvas/40 p-3 text-[11px] leading-5 text-ink-muted" data-analysis-mode="analyst-workflow">
                  <p className="font-semibold text-ink">{t('Analyst workflow')}</p>
                  <p className="mt-1 text-[10px] leading-4 text-ink-muted">{t('One unified analysis returns Overview, Counter-Tactic, Transitions and Drill sections together.')}</p>
                  {simulationDraft ? (
                    <span className="mt-1.5 block text-[10px] text-ink-subtle">
                      {t('Simulation sequence:')} {simulationDraft.frameCount} {t('frames')} · {Math.round(simulationDraft.durationSeconds * 10) / 10} s
                    </span>
                  ) : null}
                  {keyframeCount > 0 ? (
                    <span className="mt-1.5 block text-[10px] text-ink-subtle">
                      {language === 'ar' ? `إطارات الاستوديو المفتاحية: ${keyframeCount}` : `Studio keyframes: ${keyframeCount}`}
                    </span>
                  ) : null}
                </div>
                <label className="flex items-start gap-2 rounded-lg border border-line bg-canvas/40 p-3 text-[11px] leading-5 text-ink-muted">
                  <input
                    type="checkbox"
                    checked={usePrinciples}
                    onChange={(event) => setUsePrinciples(event.target.checked)}
                    className="mt-1 accent-turf-400"
                  />
                  <span>{t('Use linked squad team principles by default')}{linkedPrinciples.length ? ` (${linkedPrinciples.length})` : ''}</span>
                </label>
                <Link to="/squads" className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-turf-200 hover:text-turf-100">
                  <Settings2 className="size-3.5" />{t('Edit team principles in squad settings')}
                </Link>
                {entitlement.pro ? (
                  <p data-analysis-quota-mirror="" className="flex items-center justify-between gap-2 rounded-lg border border-line bg-canvas/40 px-3 py-2 text-[11px] text-ink-muted">
                    <span>{t('Pro analyses remaining this month')}</span>
                    <span className="font-mono font-semibold text-ink">{entitlement.remainingAnalyses ?? 0} / {entitlement.monthlyLimit || PRICING.pro.analyses}</span>
                  </p>
                ) : entitlement.packCredits > 0 ? (
                  <p data-analysis-quota-mirror="" className="flex items-center justify-between gap-2 rounded-lg border border-line bg-canvas/40 px-3 py-2 text-[11px] text-ink-muted">
                    <span>{t('Pack analysis credits remaining')}</span>
                    <span className="font-mono font-semibold text-ink">{entitlement.packCredits}</span>
                  </p>
                ) : !isAdmin && quotaUsed !== null ? (
                  <p data-analysis-quota-mirror="" className="flex items-center justify-between gap-2 rounded-lg border border-line bg-canvas/40 px-3 py-2 text-[11px] text-ink-muted">
                    <span>{t('Free deep analyses used')}</span>
                    <span className="font-mono font-semibold text-ink">{quotaUsed} / {GUEST_ANALYSIS_LIFETIME_LIMIT}</span>
                  </p>
                ) : null}
                <Button className="w-full" onClick={() => void runAnalysis()} disabled={busy || !hasInput}>
                  {busy ? (
                    <span className="inline-flex items-center justify-center gap-2">
                      <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                      {t('Analysing your setup…')}
                    </span>
                  ) : t('Analyze Setup')}
                </Button>
                {!hasInput ? (
                  <p className="text-[11px] leading-4 text-gold-200">{t('Add at least one player to your lineup before asking for analysis.')}</p>
                ) : null}
                {statusMessage ? (
                  <p role="status" aria-live="polite" className="rounded-lg border border-line bg-canvas/50 p-3 text-[11px] leading-5 text-ink-muted">
                    {statusMessage}
                  </p>
                ) : null}
              </div>
            </Card>
            <HistoryCard history={history} onSelect={selectHistory} onClear={clearHistory} />
            <Card className="p-5 sm:p-6">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-gold-200" />
                <p className="text-[11px] leading-5 text-ink-muted">
                  {t('Decision support only. Every observation is grounded in the supplied setup, not in match events or outcomes.')}
                </p>
              </div>
            </Card>
          </div>
        </div>
      </div>
    </div>
  )
}

function OperationsProgress({ stage }: { stage: number }) {
  const { t } = useLanguage()
  const current = Math.min(4, Math.max(1, stage))
  return (
    <Card className="p-5 sm:p-6" data-operations-progress="">
      <SectionHeader
        eyebrow={t('Tactical Operations Room')}
        title={t('Analysis in progress')}
        headingLevel="h2"
        description={t('Live updates are active; the result opens here as soon as the analyst finishes.')}
      />
      <div className="mt-4" role="status" aria-live="polite">
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-canvas/80">
          <div className={`h-full rounded-full bg-gradient-to-r from-turf-400 to-sky-300 transition-[width] duration-1000 ease-out ${PROGRESS_WIDTH[current] ?? 'w-[24%]'}`} />
        </div>
        <ol className="mt-4 space-y-2.5">
          {STAGE_LABELS.map((label, index) => {
            const number = index + 1
            const done = number < current
            const active = number === current
            return (
              <li key={label} className={`flex items-start gap-2.5 rounded-lg border px-3 py-2.5 text-[12px] leading-5 transition-colors ${active ? 'border-turf-400/30 bg-turf-400/[0.07] text-ink' : done ? 'border-line/70 bg-canvas/30 text-ink-muted' : 'border-line/50 bg-transparent text-ink-subtle'}`}>
                {done ? (
                  <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-turf-300" aria-hidden="true" />
                ) : active ? (
                  <LoaderCircle className="mt-0.5 size-4 shrink-0 animate-spin text-sky-300" aria-hidden="true" />
                ) : (
                  <Clock3 className="mt-0.5 size-4 shrink-0 text-ink-subtle" aria-hidden="true" />
                )}
                <span>{t(label)}</span>
              </li>
            )
          })}
        </ol>
      </div>
    </Card>
  )
}

function HistoryCard({
  history,
  onSelect,
  onClear,
}: {
  history: QueuedAnalysisResult[]
  onSelect: (record: QueuedAnalysisResult) => void
  onClear: () => void
}) {
  const { language, t } = useLanguage()
  return (
    <Card className="p-5 sm:p-6">
      <SectionHeader
        eyebrow={t('Your history')}
        title={t('Saved analyses')}
        headingLevel="h2"
        description={t('Your analyses are kept in this browser so you can return to them.')}
      />
      {history.length ? (
        <>
          <ul className="mt-3 divide-y divide-line/70">
            {history.map((item) => (
              <li key={item.analysisId} className="flex min-w-0 items-center justify-between gap-2 py-2.5">
                <button type="button" className="min-w-0 flex-1 text-left" onClick={() => onSelect(item)}>
                  <span data-user-content="" className="block truncate text-[12px] font-semibold text-ink"><bdi>{item.result.executive_summary}</bdi></span>
                  <span className="text-[10px] text-ink-subtle">{new Date(item.createdAt).toLocaleString(language === 'ar' ? 'ar' : 'en')}</span>
                </button>
                <Clock3 className="size-3.5 shrink-0 text-ink-subtle" />
              </li>
            ))}
          </ul>
          <button type="button" onClick={onClear} className="mt-3 text-[11px] font-semibold text-ink-subtle transition-colors hover:text-ink-muted">
            {t('Clear saved analyses')}
          </button>
        </>
      ) : (
        <p className="mt-3 text-[11px] leading-5 text-ink-subtle">{t('No saved analyses yet.')}</p>
      )}
    </Card>
  )
}

function PrinciplesCard({ title, items, icon }: { title: string; items: ReadonlyArray<{ label: string; value: string }>; icon: ReactNode }) {
  const { t } = useLanguage()
  return (
    <div className="rounded-xl border border-line/80 bg-canvas/40 p-4">
      <h3 className="flex items-center gap-2 text-[12px] font-semibold text-ink">
        <span className="text-turf-300">{icon}</span>
        {t(title)}
      </h3>
      <dl className="mt-3 space-y-3">
        {items.map((item) => (
          <div key={item.label}>
            <dt className="text-[10px] font-semibold uppercase tracking-[0.14em] text-turf-200">{t(item.label)}</dt>
            <dd className="mt-1 text-[12px] leading-5 text-ink-muted"><bdi>{item.value}</bdi></dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

function ResultListCard({
  title,
  items,
  tone,
  zoneLabel,
}: {
  title: string
  items: ReadonlyArray<{ title: string; detail: string; zone: string }>
  tone: 'turf' | 'danger'
  zoneLabel: string
}) {
  const { t } = useLanguage()
  return (
    <div className="rounded-xl border border-line/80 bg-canvas/40 p-4">
      <div className="flex items-center gap-2">
        {tone === 'turf' ? <CheckCircle2 className="size-4 text-turf-300" /> : <XCircle className="size-4 text-red-300" />}
        <h3 className="text-[12px] font-semibold text-ink">{t(title)}</h3>
      </div>
      {items.length ? (
        <ul className="mt-3 space-y-3">
          {items.map((item, index) => (
            <li key={`${item.title}-${index}`} className="border-t border-line/60 pt-3 first:border-t-0 first:pt-0">
              <p className="text-[12px] font-semibold text-ink"><bdi>{item.title}</bdi></p>
              <p className="mt-1 text-[12px] leading-5 text-ink-muted"><bdi>{item.detail}</bdi></p>
              <p className="mt-2 text-[10px] leading-4 text-ink-subtle">
                {t(zoneLabel)}: <span className="font-medium text-ink-muted"><bdi>{item.zone}</bdi></span>
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-[11px] text-ink-subtle">{t('No entries returned.')}</p>
      )}
    </div>
  )
}

interface ApplyOutcomeState {
  applied: number
  skipped: number
  total: number
  skipReasons: ApplyBoardActionSkipReasons
}

type OverlayStatus =
  | { kind: 'cleared' }
  | { kind: 'kept'; added: number }
  | { kind: 'blocked' }
  | null

const EMPTY_SKIP_REASONS: ApplyBoardActionSkipReasons = { invalid: 0, stale: 0, noop: 0, limit: 0 }

/** Human-readable, localized explanation of what Apply to Board actually did. */
function describeApplyOutcome(outcome: ApplyOutcomeState, language: 'en' | 'ar'): string {
  const { applied, skipped } = outcome
  const reasons = outcome.skipReasons ?? EMPTY_SKIP_REASONS
  const reasonParts: string[] = []
  if (reasons.stale > 0) reasonParts.push(language === 'ar' ? `${reasons.stale} غير موجود على اللوحة` : `${reasons.stale} not on this board`)
  if (reasons.noop > 0) reasonParts.push(language === 'ar' ? `${reasons.noop} مطابق مسبقاً` : `${reasons.noop} already matches`)
  if (reasons.invalid > 0) reasonParts.push(language === 'ar' ? `${reasons.invalid} غير صالح` : `${reasons.invalid} invalid`)
  if (reasons.limit > 0) reasonParts.push(language === 'ar' ? `${reasons.limit} حد الرسومات` : `${reasons.limit} drawing limit`)
  const suffix = skipped > 0
    ? language === 'ar'
      ? ` تم تخطي ${skipped}${reasonParts.length ? ` (${reasonParts.join('، ')})` : ''}.`
      : ` ${skipped} skipped${reasonParts.length ? ` (${reasonParts.join(', ')})` : ''}.`
    : ''
  if (applied > 0) {
    return language === 'ar'
      ? `تم تطبيق ${applied} ${applied === 1 ? 'تعديل' : 'تعديلات'} على اللوحة. يمكنك التراجع فوراً.${suffix}`
      : `Applied ${applied} board adjustment${applied === 1 ? '' : 's'}. Undo restores the previous setup.${suffix}`
  }
  if (reasons.noop > 0 && reasons.stale === 0 && reasons.invalid === 0 && reasons.limit === 0) {
    return language === 'ar'
      ? 'اللوحة تطابق هذه الاقتراحات بالفعل — لا حاجة إلى أي تغيير.'
      : 'The board already matches these suggestions — no changes are needed.'
  }
  if (reasons.stale > 0) {
    return language === 'ar'
      ? `لم يتم تطبيق أي تغيير على اللوحة: ${reasons.stale} ${reasons.stale === 1 ? 'إجراء يشير' : 'إجراءات تشير'} إلى لاعبين غير موجودين على هذه اللوحة.`
      : `No board changes were applied: ${reasons.stale} suggested action${reasons.stale === 1 ? '' : 's'} target${reasons.stale === 1 ? 's' : ''} a player who is not on this board.`
  }
  if (reasons.limit > 0) {
    return language === 'ar'
      ? 'لم يتم تطبيق أي تغيير على اللوحة لأن اللوحة وصلت إلى الحد الأقصى للرسومات.'
      : 'No board changes were applied because this board has reached its drawing limit.'
  }
  return language === 'ar'
    ? 'لم يتم تطبيق أي تغيير على اللوحة؛ تعذّر التحقق من الإجراءات المقترحة.'
    : 'No board changes were applied. The suggested actions could not be validated for this board.'
}

export function ResultView({ record, language, onShowOnBoard }: { record: QueuedAnalysisResult; language: 'en' | 'ar'; onShowOnBoard?: () => void }) {
  const { t } = useLanguage()
  const entitlement = useCapabilities()
  const result = record.result
  const boardActions: readonly AnalysisBoardAction[] = result.board_actions ?? []
  const suggestions = result.suggested_drawings ?? []
  const canApply = canUseProFeature('apply_to_board', entitlement)
  const [applyOutcome, setApplyOutcome] = useState<ApplyOutcomeState | null>(null)
  const [canUndo, setCanUndo] = useState(false)
  const [overlayStatus, setOverlayStatus] = useState<OverlayStatus>(null)
  const [tab, setTab] = useState<'overview' | 'counter-tactic' | 'transitions' | 'drill'>('overview')
  const overlayAnalysisId = useStudioStore((state) => state.aiOverlay?.analysisId ?? null)
  const overlayShown = overlayAnalysisId === record.analysisId
  const workspace = useStudioStore(selectActiveWorkspace)
  const awayPlayersCount = workspace.away.lineup.filter((slot) => Boolean(slot.playerId)).length
  const formattedDate = (() => {
    const time = Date.parse(record.createdAt)
    return Number.isFinite(time) ? new Date(time).toLocaleString(language === 'ar' ? 'ar' : 'en') : ''
  })()
  const inPossession = IN_POSSESSION_ITEMS.map(({ key, label }) => ({ label, value: result.principles_of_play.in_possession[key] }))
  const outOfPossession = OUT_OF_POSSESSION_ITEMS.map(({ key, label }) => ({ label, value: result.principles_of_play.out_of_possession[key] }))
  const transitions = TRANSITION_ITEMS.map(({ key, label }) => ({ label, value: result.principles_of_play.transitions[key] }))
  const strengths = result.strengths.map((item) => ({ title: item.title, detail: item.detail, zone: item.exploitable_zone }))
  const gaps = result.weaknesses_and_gaps.map((item) => ({ title: item.title, detail: item.detail, zone: item.vulnerability_zone }))
  const structuralLayer: { label: string; value: string }[] = [
    { label: 'Blind spot', value: result.blind_spot ?? '' },
    { label: 'Opponent kill sequence', value: result.opponent_kill_sequence ?? '' },
    { label: 'Overload and half-space verdict', value: result.overload_and_halfspace_verdict ?? '' },
    { label: 'Tactical fix', value: result.tactical_fix ?? '' },
    { label: 'Trade-off', value: result.trade_off ?? '' },
    { label: 'Training drill', value: result.training_drill ?? '' },
  ].filter((item) => item.value.trim().length > 0)
  const applyBoardActions = () => {
    if (!canApply) { openEarlyAccess('pro_feature'); return }
    const outcome = useStudioStore.getState().applyAnalysisBoardActions(boardActions)
    setApplyOutcome({
      applied: outcome.applied,
      skipped: outcome.skipped,
      total: outcome.total,
      skipReasons: outcome.skipReasons ?? EMPTY_SKIP_REASONS,
    })
    setCanUndo(outcome.applied > 0)
  }
  const undoBoardActions = () => {
    useStudioStore.getState().undo()
    setApplyOutcome(null)
    setCanUndo(false)
  }
  const showOverlayOnBoard = () => {
    if (!suggestions.length) return
    const store = useStudioStore.getState()
    store.setAnalysisOverlay({
      analysisId: record.analysisId,
      format: store.session.activeFormat,
      suggestions: [...suggestions],
    })
    setOverlayStatus(null)
    if (onShowOnBoard) onShowOnBoard()
    else if (typeof window !== 'undefined') window.location.assign('/studio')
  }
  const clearOverlay = () => {
    useStudioStore.getState().clearAnalysisOverlay()
    setOverlayStatus({ kind: 'cleared' })
  }
  const keepOverlayAsDrawing = () => {
    if (!canApply) { openEarlyAccess('pro_feature'); return }
    if (!suggestions.length) return
    const store = useStudioStore.getState()
    store.setAnalysisOverlay({
      analysisId: record.analysisId,
      format: store.session.activeFormat,
      suggestions: [...suggestions],
    })
    const added = store.keepAnalysisOverlayAsDrawings()
    setOverlayStatus(added > 0 ? { kind: 'kept', added } : { kind: 'blocked' })
  }

  return (
    <div className="space-y-4" data-analysis-result="" data-user-content="" dir={language === 'ar' ? 'rtl' : 'ltr'}>
      <div className="inline-flex max-w-full flex-wrap gap-1 rounded-xl border border-line bg-canvas/60 p-1">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'overview'}
          onClick={() => setTab('overview')}
          className={cn(
            'inline-flex items-center gap-2 rounded-lg px-3 py-2 text-[12.5px] font-semibold transition-colors duration-200',
            tab === 'overview'
              ? 'bg-turf-400/10 text-turf-100 shadow-[inset_0_0_0_1px_rgba(63,200,132,0.28)]'
              : 'text-ink-muted hover:bg-white/[0.04] hover:text-ink',
          )}
        >
          <Sparkles className="size-3.5" strokeWidth={1.9} aria-hidden="true" />
          {t('Overview')}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'counter-tactic'}
          onClick={() => setTab('counter-tactic')}
          className={cn(
            'inline-flex items-center gap-2 rounded-lg px-3 py-2 text-[12.5px] font-semibold transition-colors duration-200',
            tab === 'counter-tactic'
              ? 'bg-turf-400/10 text-turf-100 shadow-[inset_0_0_0_1px_rgba(63,200,132,0.28)]'
              : 'text-ink-muted hover:bg-white/[0.04] hover:text-ink',
          )}
        >
          <CheckCircle2 className="size-3.5" strokeWidth={1.9} aria-hidden="true" />
          {t('Counter-Tactic')}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'transitions'}
          onClick={() => setTab('transitions')}
          className={cn(
            'inline-flex items-center gap-2 rounded-lg px-3 py-2 text-[12.5px] font-semibold transition-colors duration-200',
            tab === 'transitions'
              ? 'bg-turf-400/10 text-turf-100 shadow-[inset_0_0_0_1px_rgba(63,200,132,0.28)]'
              : 'text-ink-muted hover:bg-white/[0.04] hover:text-ink',
          )}
        >
          <Move className="size-3.5" strokeWidth={1.9} aria-hidden="true" />
          {t('Transitions')}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'drill'}
          onClick={() => setTab('drill')}
          className={cn(
            'inline-flex items-center gap-2 rounded-lg px-3 py-2 text-[12.5px] font-semibold transition-colors duration-200',
            tab === 'drill'
              ? 'bg-turf-400/10 text-turf-100 shadow-[inset_0_0_0_1px_rgba(63,200,132,0.28)]'
              : 'text-ink-muted hover:bg-white/[0.04] hover:text-ink',
          )}
        >
          <Drill className="size-3.5" strokeWidth={1.9} aria-hidden="true" />
          {t('Drill')}
        </button>
      </div>
      <Card className="p-5 sm:p-6">
        <SectionHeader
          eyebrow={t('Analysis result')}
          title={t('Executive Summary')}
          headingLevel="h2"
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <Badge size="sm" tone="turf" icon={Sparkles}>{t('AI analyst')}</Badge>
              {formattedDate ? <span className="text-[10px] text-ink-subtle">{formattedDate}</span> : null}
            </div>
          }
        />
        <p className="mt-4 whitespace-pre-line text-[13px] leading-6 text-ink"><bdi>{result.executive_summary}</bdi></p>
      </Card>

      {structuralLayer.length ? (
        <Card className="p-5 sm:p-6" data-analysis-structural-layer="">
          <SectionHeader
            eyebrow={t('Full Analysis')}
            title={t('Structural Decision Layer')}
            headingLevel="h2"
            description={t('The structural consequence, the exact fix and its trade-off grounded in the computed geometry.')}
          />
          <dl className="mt-4 grid gap-3 sm:grid-cols-2">
            {structuralLayer.map((item) => (
              <div key={item.label} className="rounded-xl border border-line/80 bg-canvas/40 p-4">
                <dt className="text-[10px] font-semibold uppercase tracking-[0.14em] text-turf-200">{t(item.label)}</dt>
                <dd className="mt-1 text-[12px] leading-5 text-ink-muted"><bdi>{item.value}</bdi></dd>
              </div>
            ))}
          </dl>
        </Card>
      ) : null}

      {/* Overview: Structural + Principles + Strengths + Player + Solutions + AI Overlay + Apply */}
      {tab === 'overview' && (
        <>
          {structuralLayer.length ? (
            <Card className="p-5 sm:p-6" data-analysis-structural-layer="">
              <SectionHeader
                eyebrow={t('Full Analysis')}
                title={t('Structural Decision Layer')}
                headingLevel="h2"
                description={t('The structural consequence, the exact fix and its trade-off grounded in the computed geometry.')}
              />
              <dl className="mt-4 grid gap-3 sm:grid-cols-2">
                {structuralLayer.map((item) => (
                  <div key={item.label} className="rounded-xl border border-line/80 bg-canvas/40 p-4">
                    <dt className="text-[10px] font-semibold uppercase tracking-[0.14em] text-turf-200">{t(item.label)}</dt>
                    <dd className="mt-1 text-[12px] leading-5 text-ink-muted"><bdi>{item.value}</bdi></dd>
                  </div>
                ))}
              </dl>
            </Card>
          ) : null}

          <Card className="p-5 sm:p-6">
            <SectionHeader eyebrow={t('Game model')} title={t('Principles of Play')} headingLevel="h2" />
            <div className="mt-4 grid gap-3 lg:grid-cols-3">
              <PrinciplesCard title="In Possession" icon={<Target className="size-4" />} items={inPossession} />
              <PrinciplesCard title="Out of Possession" icon={<Radar className="size-4" />} items={outOfPossession} />
              <PrinciplesCard title="Transitions" icon={<Move className="size-4" />} items={transitions} />
            </div>
          </Card>

          <Card className="p-5 sm:p-6">
            <SectionHeader eyebrow={t('Setup diagnosis')} title={t('Strengths and Gaps')} headingLevel="h2" />
            <div className="mt-4 grid gap-3 lg:grid-cols-2">
              <ResultListCard title="Strengths" items={strengths} tone="turf" zoneLabel="Exploitable zone" />
              <ResultListCard title="Weaknesses and Gaps" items={gaps} tone="danger" zoneLabel="Vulnerability zone" />
            </div>
          </Card>

          <Card className="p-5 sm:p-6">
            <SectionHeader eyebrow={t('Individual instructions')} title={t('Player-by-Player Movements')} headingLevel="h2" />
            {result.player_by_player_movements.length ? (
              <div className="mt-4 space-y-3">
                {result.player_by_player_movements.map((item, index) => (
                  <article key={`${item.player_label}-${index}`} className="rounded-xl border border-line/80 bg-canvas/40 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="flex items-center gap-2 text-[13px] font-semibold text-ink">
                        <Users className="size-4 text-turf-300" /><bdi>{item.player_label}</bdi>
                      </h3>
                      <span className="rounded-full border border-sky-400/25 bg-sky-400/10 px-2 py-1 text-[10px] font-medium text-sky-100"><bdi>{item.current_role}</bdi></span>
                    </div>
                    <div className="mt-3 grid gap-3 sm:grid-cols-3">
                      <div>
                        <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-subtle">{t('Off-ball movement')}</p>
                        <p className="mt-1 text-[12px] leading-5 text-ink-muted"><bdi>{item.off_ball_movement}</bdi></p>
                      </div>
                      <div>
                        <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-subtle">{t('Trigger')}</p>
                        <p className="mt-1 text-[12px] leading-5 text-ink-muted"><bdi>{item.trigger}</bdi></p>
                      </div>
                      <div className="rounded-lg border border-turf-400/25 bg-turf-400/[0.06] p-2.5">
                        <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-turf-200">{t('Exact adjustment')}</p>
                        <p className="mt-1 text-[12px] leading-5 text-ink"><bdi>{item.exact_adjustment}</bdi></p>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <p className="mt-4 text-[11px] text-ink-subtle">{t('No entries returned.')}</p>
            )}
          </Card>

          <Card className="p-5 sm:p-6">
            <SectionHeader eyebrow={t('Match plan')} title={t('Actionable Tactical Solutions')} headingLevel="h2" />
            {result.actionable_tactical_solutions.length ? (
              <div className="mt-4 space-y-3">
                {result.actionable_tactical_solutions.map((item, index) => (
                  <article key={`${item.problem}-${index}`} className="rounded-xl border border-line/80 bg-canvas/40 p-4">
                    <div className="grid gap-3 sm:grid-cols-3">
                      <div>
                        <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-red-200">{t('Problem')}</p>
                        <p className="mt-1 text-[12px] leading-5 text-ink-muted"><bdi>{item.problem}</bdi></p>
                      </div>
                      <div>
                        <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-sky-100">{t('Solution')}</p>
                        <p className="mt-1 text-[12px] leading-5 text-ink"><bdi>{item.solution}</bdi></p>
                      </div>
                      <div>
                        <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-turf-200">{t('Expected outcome')}</p>
                        <p className="mt-1 text-[12px] leading-5 text-ink-muted"><bdi>{item.expected_outcome}</bdi></p>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <p className="mt-4 text-[11px] text-ink-subtle">{t('No entries returned.')}</p>
            )}
          </Card>
        </>
      )}

      {tab === 'counter-tactic' && (
        <>
          {awayPlayersCount === 0 ? (
            <Card className="p-5 sm:p-6">
              <SectionHeader
                eyebrow={t('Pro AI upgrade')}
                title={t('Counter-Tactic')}
                headingLevel="h2"
                actions={<Badge size="sm" tone="turf">{t('Counter-Tactic')}</Badge>}
              />
              <div className="mt-4 rounded-lg border border-line bg-canvas/40 p-4 text-[11px] leading-5 text-ink-muted">
                <bdi>{t('Add opponent players on the board to unlock a specific counter-tactic.')}</bdi>
              </div>
            </Card>
          ) : (
            <Card className="p-5 sm:p-6" data-analysis-counter-tactic="">
              <SectionHeader
                eyebrow={t('Pro AI upgrade')}
                title={t('Counter-Tactic')}
                headingLevel="h2"
                actions={<Badge size="sm" tone="turf">{t('Counter-Tactic')}</Badge>}
              />
              <div className="mt-4 grid gap-3 lg:grid-cols-2">
                {result.counter_tactic?.length ? (
                  result.counter_tactic.map((item, index) => (
                    <article key={`${item.adjustment}-${index}`} className="rounded-xl border border-line/80 bg-canvas/40 p-4">
                      <h3 className="text-[12.5px] font-semibold leading-5 text-ink"><bdi>{item.adjustment}</bdi></h3>
                      <dl className="mt-3 space-y-2 text-[11.5px] leading-5">
                        <div><dt className="font-semibold text-turf-200">{t('Reason')}</dt><dd className="text-ink-muted"><bdi>{item.reason}</bdi></dd></div>
                        <div><dt className="font-semibold text-sky-100">{t('Execution')}</dt><dd className="text-ink-muted"><bdi>{item.execution}</bdi></dd></div>
                        <div><dt className="font-semibold text-gold-200">{t('Risk')}</dt><dd className="text-ink-muted"><bdi>{item.risk}</bdi></dd></div>
                        {item.pressing_trap_trigger ? <div><dt className="font-semibold text-turf-200">{t('Pressing trap trigger')}</dt><dd className="text-ink-muted"><bdi>{item.pressing_trap_trigger}</bdi></dd></div> : null}
                        {item.target_half_space ? <div><dt className="font-semibold text-sky-100">{t('Target half-space')}</dt><dd className="text-ink-muted"><bdi>{item.target_half_space}</bdi></dd></div> : null}
                        {item.opponent_kill_sequence ? <div><dt className="font-semibold text-gold-200">{t('Opponent kill sequence')}</dt><dd className="text-ink-muted"><bdi>{item.opponent_kill_sequence}</bdi></dd></div> : null}
                        {item.trade_off ? <div><dt className="font-semibold text-ink-muted">{t('Trade-off')}</dt><dd className="text-ink-muted"><bdi>{item.trade_off}</bdi></dd></div> : null}
                      </dl>
                    </article>
                  )))
                : (
                  <p className="text-[11px] text-ink-subtle">{t('No counter-tactic suggestions.')}</p>
                )}
              </div>
            </Card>
          )}
        </>
      )}

      {tab === 'transitions' && (
        <>
          {result.transition_audit?.length ? (
            <Card className="p-5 sm:p-6" data-analysis-transition-audit="">
              <SectionHeader
                eyebrow={t('Pro AI upgrade')}
                title={t('Keyframe Transition Audit')}
                headingLevel="h2"
                actions={<Badge size="sm" tone="info">{t('Transition Audit')}</Badge>}
              />
              <div className="mt-4 space-y-3">
                {result.transition_audit.map((item, index) => (
                  <article key={`${item.transition}-${index}`} className="rounded-xl border border-line/80 bg-canvas/40 p-4">
                    <h3 className="text-[12.5px] font-semibold text-ink"><bdi>{item.transition}</bdi></h3>
                    <dl className="mt-3 grid gap-3 sm:grid-cols-2">
                      <div><dt className="text-[10px] font-semibold uppercase tracking-[0.14em] text-red-200">{t('Gap')}</dt><dd className="mt-1 text-[12px] leading-5 text-ink-muted"><bdi>{item.gap}</bdi></dd></div>
                      <div><dt className="text-[10px] font-semibold uppercase tracking-[0.14em] text-gold-200">{t('Pressing risk')}</dt><dd className="mt-1 text-[12px] leading-5 text-ink-muted"><bdi>{item.pressing_risk}</bdi></dd></div>
                      <div><dt className="text-[10px] font-semibold uppercase tracking-[0.14em] text-sky-100">{t('Cover shadow')}</dt><dd className="mt-1 text-[12px] leading-5 text-ink-muted"><bdi>{item.cover_shadow}</bdi></dd></div>
                      <div className="rounded-lg border border-turf-400/25 bg-turf-400/[0.06] p-2.5"><dt className="text-[10px] font-semibold uppercase tracking-[0.14em] text-turf-200">{t('Fix')}</dt><dd className="mt-1 text-[12px] leading-5 text-ink"><bdi>{item.fix}</bdi></dd></div>
                      {item.recovery_distance_meters ? <div><dt className="text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-subtle">{t('Recovery distance (m)')}</dt><dd className="mt-1 text-[12px] leading-5 text-ink-muted"><bdi>{item.recovery_distance_meters}</bdi></dd></div> : null}
                      {item.most_exposed_channel ? <div><dt className="text-[10px] font-semibold uppercase tracking-[0.14em] text-gold-200">{t('Most exposed channel')}</dt><dd className="mt-1 text-[12px] leading-5 text-ink-muted"><bdi>{item.most_exposed_channel}</bdi></dd></div> : null}
                      {item.counter_press_rule ? <div><dt className="text-[10px] font-semibold uppercase tracking-[0.14em] text-turf-200">{t('Counter-press rule')}</dt><dd className="mt-1 text-[12px] leading-5 text-ink-muted"><bdi>{item.counter_press_rule}</bdi></dd></div> : null}
                    </dl>
                  </article>
                ))}
              </div>
            </Card>
          ) : (
            <p className="text-[11px] text-ink-subtle">{t('No transition audit entries.')}</p>
          )}
        </>
      )}

      {tab === 'drill' && (
        <>
          {result.drill ? (
        <Card className="p-5 sm:p-6" data-analysis-drill="">
          <SectionHeader
            eyebrow={t('Pro AI upgrade')}
            title={t('Drill Generator')}
            headingLevel="h2"
            actions={<Badge size="sm" tone="gold">{t('Drill Generator')}</Badge>}
          />
          <h3 className="mt-4 text-[14px] font-semibold text-ink"><bdi>{result.drill.title}</bdi></h3>
          <dl className="mt-4 grid gap-3 sm:grid-cols-2">
            <div><dt className="text-[10px] font-semibold uppercase tracking-[0.14em] text-turf-200">{t('Objective')}</dt><dd className="mt-1 text-[12px] leading-5 text-ink-muted"><bdi>{result.drill.objective}</bdi></dd></div>
            <div><dt className="text-[10px] font-semibold uppercase tracking-[0.14em] text-sky-100">{t('Setup')}</dt><dd className="mt-1 text-[12px] leading-5 text-ink-muted"><bdi>{result.drill.setup}</bdi></dd></div>
            <div><dt className="text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-subtle">{t('Dimensions')}</dt><dd className="mt-1 text-[12px] leading-5 text-ink-muted"><bdi>{result.drill.dimensions}</bdi></dd></div>
            <div><dt className="text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-subtle">{t('Duration')}</dt><dd className="mt-1 text-[12px] leading-5 text-ink-muted"><bdi>{result.drill.duration}</bdi></dd></div>
            {result.drill.pitch_dimensions_meters ? <div><dt className="text-[10px] font-semibold uppercase tracking-[0.14em] text-sky-100">{t('Pitch dimensions (m)')}</dt><dd className="mt-1 text-[12px] leading-5 text-ink-muted"><bdi>{result.drill.pitch_dimensions_meters}</bdi></dd></div> : null}
            {result.drill.player_split ? <div><dt className="text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-subtle">{t('Player split')}</dt><dd className="mt-1 text-[12px] leading-5 text-ink-muted"><bdi>{result.drill.player_split}</bdi></dd></div> : null}
            {result.drill.sets ? <div><dt className="text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-subtle">{t('Sets')}</dt><dd className="mt-1 text-[12px] leading-5 text-ink-muted"><bdi>{result.drill.sets}</bdi></dd></div> : null}
            {result.drill.ball_start_restart_trigger ? <div><dt className="text-[10px] font-semibold uppercase tracking-[0.14em] text-turf-200">{t('Ball start / restart trigger')}</dt><dd className="mt-1 text-[12px] leading-5 text-ink-muted"><bdi>{result.drill.ball_start_restart_trigger}</bdi></dd></div> : null}
            {result.drill.scoring_condition ? <div><dt className="text-[10px] font-semibold uppercase tracking-[0.14em] text-gold-200">{t('Scoring condition')}</dt><dd className="mt-1 text-[12px] leading-5 text-ink-muted"><bdi>{result.drill.scoring_condition}</bdi></dd></div> : null}
          </dl>
          <div className="mt-4 rounded-xl border border-turf-400/25 bg-turf-400/[0.05] p-4">
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-turf-200">{t('Coaching points')}</p>
            <ul className="mt-2 space-y-1.5 text-[12px] leading-5 text-ink-muted">
              {result.drill.coaching_points.map((point, index) => <li key={`${point}-${index}`}>{'\u2022'} <bdi>{point}</bdi></li>)}
            </ul>
          </div>
          <dl className="mt-4 grid gap-3 sm:grid-cols-2">
            <div><dt className="text-[10px] font-semibold uppercase tracking-[0.14em] text-turf-200">{t('Progression')}</dt><dd className="mt-1 text-[12px] leading-5 text-ink-muted"><bdi>{result.drill.progression}</bdi></dd></div>
            <div><dt className="text-[10px] font-semibold uppercase tracking-[0.14em] text-gold-200">{t('Regression')}</dt><dd className="mt-1 text-[12px] leading-5 text-ink-muted"><bdi>{result.drill.regression}</bdi></dd></div>
          </dl>
        </Card>
      ) : (
        <p className="text-[11px] text-ink-subtle">{t('No drill entries.')}</p>
      )}
        </>
      )}

      {/* Overview: AI Overlay + Apply to Board */}
      {tab === 'overview' && (
        <>
          {suggestions.length ? (
        <Card className="p-5 sm:p-6" data-analysis-ai-overlay="">
          <SectionHeader
            eyebrow={t('Non-destructive preview')}
            title={t('AI Overlay')}
            headingLevel="h2"
            actions={<Badge size="sm" tone="turf">{suggestions.length}</Badge>}
            description={t("Preview the analyst's suggested arrows, zones and highlights on the board without changing your saved setup. Only Keep as Drawing adds them to the board.")}
          />
          <ul className="mt-4 flex flex-wrap gap-2" data-ai-overlay-suggestions="">
            {suggestions.map((suggestion) => (
              <li
                key={suggestion.id}
                className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-line bg-canvas/40 px-2.5 py-1 text-[10.5px] font-medium text-ink-muted"
              >
                <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: suggestion.color }} aria-hidden="true" />
                <span className="text-ink-subtle">
                  {t(suggestion.type === 'arrow' ? 'Arrow' : suggestion.type === 'zone' ? 'Zone' : 'Highlight')}
                </span>
                <bdi className="truncate">{suggestion.label}</bdi>
              </li>
            ))}
          </ul>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Button type="button" onClick={showOverlayOnBoard} data-show-ai-overlay="">
              {t('Show on Board')}
            </Button>
            <Button type="button" variant="secondary" onClick={clearOverlay} disabled={!overlayShown} data-clear-ai-overlay="">
              {t('Clear AI Overlay')}
            </Button>
            <Button type="button" variant="secondary" onClick={keepOverlayAsDrawing} data-keep-ai-overlay="">
              {t('Keep as Drawing')}
              {!canApply ? <ProBadge /> : null}
            </Button>
          </div>
          {overlayStatus ? (
            <p role="status" className="mt-3 rounded-lg border border-line bg-canvas/40 px-3 py-2 text-[11.5px] leading-5 text-ink-muted">
              {overlayStatus.kind === 'cleared'
                ? (language === 'ar' ? 'تم مسح طبقة الذكاء الاصطناعي من اللوحة. رسوماتك المحفوظة لم تتغير.' : 'AI overlay cleared from the board. Your saved drawings are unchanged.')
                : overlayStatus.kind === 'kept'
                  ? language === 'ar'
                    ? `تمت إضافة ${overlayStatus.added} ${overlayStatus.added === 1 ? 'رسم' : 'رسومات'} إلى اللوحة. يمكنك التراجع فوراً.`
                    : `Kept ${overlayStatus.added} AI overlay drawing${overlayStatus.added === 1 ? '' : 's'} on the board. Undo restores the previous setup.`
                  : (language === 'ar' ? 'تعذّر الاحتفاظ بالطبقة كرسم — ربما وصلت اللوحة إلى الحد الأقصى للرسومات.' : 'Could not keep the overlay as drawings — the board may have reached its drawing limit.')}
            </p>
          ) : overlayShown ? (
            <p className="mt-3 text-[11px] leading-5 text-turf-200">{t('AI overlay is shown on the board.')}</p>
          ) : null}
        </Card>
      ) : null}
        </>
      )}

      {tab === 'overview' && (
        <>
          {boardActions.length ? (
            <Card className="p-5 sm:p-6" data-analysis-board-actions="">
              <SectionHeader
                eyebrow="Pro AI upgrade"
                title="Apply to Board"
                headingLevel="h2"
                actions={!canApply ? <ProBadge /> : null}
                description="Apply the validated player movements, drawings and instructions to the active Studio board. Undo restores the previous setup."
              />
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <Button type="button" onClick={applyBoardActions} data-apply-board-actions="">
                  {t('Apply to Board')} ({boardActions.length})
                </Button>
                {canUndo ? (
                  <Button type="button" variant="secondary" onClick={undoBoardActions} data-undo-board-actions="">
                    {t('Undo')}
                  </Button>
                ) : null}
              </div>
              {applyOutcome ? (
                <p role="status" className="mt-3 rounded-lg border border-line bg-canvas/40 px-3 py-2 text-[11.5px] leading-5 text-ink-muted">
                  {describeApplyOutcome(applyOutcome, language)}
                </p>
              ) : null}
            </Card>
          ) : null}
        </>
      )}
    </div>
  )
}
