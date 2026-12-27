import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
import {
  AlertTriangle,
  BrainCircuit,
  CheckCircle2,
  Clock3,
  LoaderCircle,
  Move,
  Radar,
  Settings2,
  Sparkles,
  Target,
  Users,
  XCircle,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { ProBadge } from '@/components/ui/ProBadge'
import { PageHeader } from '@/components/ui/PageHeader'
import { SectionHeader } from '@/components/ui/SectionHeader'
import { ANALYST_MODES, MATCH_FORMATS } from '@/domain'
import type { AnalysisBoardAction, AnalysisQueueRow, AnalystMode, QueuedAnalysisResult } from '@/domain'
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
import { watchAnalysisJob } from '@/services/analysis/realtime'
import { guestQuotaUsed, readGuestQuotaMirror, syncGuestQuotaFromServer, writeGuestQuotaMirror } from '@/services/analysis/quota'
import { buildQueuedAnalysisResult } from '@/services/analysis/validation'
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

type DraftMessage = { key?: string; text?: string } | null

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

const ANALYST_MODE_COPY: Record<AnalystMode, { en: string; ar: string; descriptionEn: string; descriptionAr: string; feature: 'counter_tactic' | 'transition_audit' | 'drill_generator' | null }> = {
  standard: { en: 'Full Analysis', ar: 'تحليل شامل', descriptionEn: 'Full Principles of Play breakdown.', descriptionAr: 'تحليل كامل لمبادئ اللعب.', feature: null },
  'counter-tactic': { en: 'Counter-Tactic', ar: 'التكتيك المضاد', descriptionEn: 'Structured answers to the opponent setup.', descriptionAr: 'إجابات منظمة لتشكيل الخصم.', feature: 'counter_tactic' },
  'transition-audit': { en: 'Transition Audit', ar: 'تدقيق الانتقالات', descriptionEn: 'Attack↔defense gaps between keyframes.', descriptionAr: 'فجوات الهجوم↔الدفاع بين الإطارات المفتاحية.', feature: 'transition_audit' },
  'drill-generator': { en: 'Drill Generator', ar: 'مولّد التمارين', descriptionEn: 'A training drill derived from this board.', descriptionAr: 'تمرين تدريبي مشتق من هذه اللوحة.', feature: 'drill_generator' },
}

interface ActiveJob {
  id: string
  language: 'en' | 'ar'
  hash: string
}

interface DisplayedResult {
  record: QueuedAnalysisResult
  language: 'en' | 'ar'
}

export function AnalystPage() {
  const { language, t } = useLanguage()
  useDocumentTitle(t('Tactical Operations Room'))
  const scopeKey = useSyncExternalStore(subscribeLocalScope, getLocalScopeKey, getLocalScopeKey)
  // History reads and writes stay pinned to the rendered account/guest scope, even after an async response.
  const scope = useMemo(() => scopeForKey(scopeKey), [scopeKey])
  const session = useStudioStore((state) => state.session)
  const workspace = useStudioStore(selectActiveWorkspace)
  const format = useStudioStore(selectActiveFormat)
  const squads = useStudioStore((state) => state.squads)
  const [usePrinciples, setUsePrinciples] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [activeJob, setActiveJob] = useState<ActiveJob | null>(null)
  const [stage, setStage] = useState(1)
  const [displayed, setDisplayed] = useState<DisplayedResult | null>(null)
  const [historyState, setHistoryState] = useState<{ key: string; items: QueuedAnalysisResult[] }>(() => ({
    key: scopeKey,
    items: readQueuedAnalysisHistory(scope),
  }))
  // Derive history for the active account/guest scope without a synchronizing effect.
  const history = historyState.key === scopeKey ? historyState.items : readQueuedAnalysisHistory(scope)
  const refreshHistory = useCallback((targetKey: string, targetScope: typeof scope) => {
    setHistoryState({ key: targetKey, items: readQueuedAnalysisHistory(targetScope) })
  }, [])
  const [message, setMessage] = useState<DraftMessage>(null)
  const entitlement = useCapabilities()
  const isAdmin = entitlement.isAdmin
  const hasPaidAnalysisAccess = entitlement.isAdmin || entitlement.pro || entitlement.packCredits > 0
  const [analystMode, setAnalystMode] = useState<AnalystMode>('standard')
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
  const transitionModeNeedsKeyframes = analystMode === 'transition-audit' && keyframeCount < 2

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
      setTimeout(() => setStage((current) => Math.max(current, nextStage)), delay),
    )
    return () => timers.forEach((timer) => clearTimeout(timer))
  }, [activeJob])

  const settleCompleted = useCallback((row: AnalysisQueueRow, resultLanguage: 'en' | 'ar', hash: string) => {
    try {
      const record: QueuedAnalysisResult = buildQueuedAnalysisResult(row)
      setDisplayed({ record, language: resultLanguage })
      saveQueuedAnalysisHistory(record, scope)
      saveCachedAnalysis(scope, hash, record)
      refreshHistory(scopeKey, scope)
      setActiveJob(null)
      setSubmitting(false)
      setStage(4)
      setMessage(null)
      void checkCapabilities({ force: true })
    } catch {
      setActiveJob(null)
      setSubmitting(false)
      setStage(1)
      setDisplayed(null)
      setMessage({ key: 'The analysis response could not be read. Please try again.' })
    }
  }, [refreshHistory, scope, scopeKey])

  const settleFailed = useCallback(() => {
    setActiveJob(null)
    setSubmitting(false)
    setStage(1)
    setMessage({ key: 'The deep analysis could not be completed. Please try again when you are ready.' })
    void checkCapabilities({ force: true })
    void syncGuestQuotaFromServer({ isAdmin }).then(setQuotaMirror)
  }, [isAdmin])

  // Watch this specific job row with both Supabase Realtime and an immediate
  // 2.5 s polling fallback. The watcher clears polling and removes the channel
  // immediately when the row reaches completed/failed (and on unmount).
  useEffect(() => {
    if (!activeJob) return
    const { id: jobId, language: jobLanguage } = activeJob
    let settled = false
    const stopWatching = watchAnalysisJob(jobId, {
      onRow: (row) => {
        if (settled) return
        if (row.status === 'completed') {
          settled = true
          settleCompleted(row, jobLanguage, activeJob.hash)
        } else if (row.status === 'failed') {
          settled = true
          settleFailed()
        }
      },
    })

    return () => {
      settled = true
      stopWatching()
    }
  }, [activeJob, settleCompleted, settleFailed])

  const runAnalysis = async () => {
    if (busy || !hasInput) return
    if (transitionModeNeedsKeyframes) {
      setMessage({ text: language === 'ar'
        ? 'أضف إطارين مفتاحيين على الأقل في الاستوديو قبل تدقيق الانتقالات.'
        : 'Add at least two Studio keyframes before running the Transition Audit.' })
      return
    }
    if (!hasPaidAnalysisAccess && quotaMirror.remaining === 0) {
      openEarlyAccess('quota_reached')
      return
    }
    setSubmitting(true)
    setMessage(null)
    setDisplayed(null)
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
        analystMode: analystMode === 'standard' ? undefined : analystMode,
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
        setDisplayed({ record, language })
        saveQueuedAnalysisHistory(record, scope)
        refreshHistory(scopeKey, scope)
        saveCachedAnalysis(scope, payloadHash, record)
        setSubmitting(false)
        setStage(4)
        setMessage({ key: 'Same setup found — loaded the saved analysis without a new request.' })
        return
      }
      trackEvent('ai_analysis_requested', { language, source: 'analyst' })
      setActiveJob({ id: receipt.job_id, language, hash: payloadHash })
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
    setDisplayed({ record, language })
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
          eyebrow="Intelligence · grounded analysis"
          title="Tactical Operations Room"
          icon={BrainCircuit}
          description="Ask the analyst to read your current setup, counter the opponent, audit transitions between keyframes or build a matching training drill."
          meta={<Badge tone="gold" icon={Sparkles}>{t('Principles of Play')}</Badge>}
        />
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_340px] xl:items-start">
          <div className="min-w-0 space-y-4">
            {busy ? <OperationsProgress stage={activeJob ? stage : 1} /> : null}
            {displayed ? <ResultView key={displayed.record.analysisId} record={displayed.record} language={displayed.language} /> : null}
          </div>
          <div className="min-w-0 space-y-4">
            <Card className="p-5 sm:p-6">
              <SectionHeader
                eyebrow="Analysis request"
                title="Review your setup"
                headingLevel="h2"
                description="Your lineup, roles, opponent setup, placed equipment and geometric facts are sent securely for analysis."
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
                  <p className="font-semibold text-ink">{language === 'ar' ? 'سير عمل المحلل' : 'Analyst workflow'}</p>
                  <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
                    {ANALYST_MODES.map((mode) => {
                      const option = ANALYST_MODE_COPY[mode]
                      const unlocked = !option.feature || canUseProFeature(option.feature, entitlement)
                      return (
                        <button
                          key={mode}
                          type="button"
                          data-analyst-mode={mode}
                          aria-pressed={analystMode === mode}
                          onClick={() => {
                            if (!unlocked) { openEarlyAccess('pro_feature'); return }
                            setAnalystMode(mode)
                            setMessage(null)
                          }}
                          className={
                            analystMode === mode
                              ? 'rounded-lg border border-turf-400/40 bg-turf-400/10 p-2 text-start text-turf-100'
                              : 'rounded-lg border border-line bg-surface/40 p-2 text-start text-ink-muted hover:border-line-strong hover:text-ink'
                          }
                        >
                          <span className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                            {option[language]}
                            {option.feature && !unlocked ? <ProBadge /> : null}
                          </span>
                          <span className="mt-0.5 block text-[10px] leading-4 text-ink-subtle">
                            {language === 'ar' ? option.descriptionAr : option.descriptionEn}
                          </span>
                        </button>
                      )
                    })}
                  </div>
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
                    <span>{language === 'ar' ? 'تحليلات Pro المتبقية هذا الشهر' : 'Pro analyses remaining this month'}</span>
                    <span className="font-mono font-semibold text-ink">{entitlement.remainingAnalyses ?? 0} / {entitlement.monthlyLimit || PRICING.pro.analyses}</span>
                  </p>
                ) : entitlement.packCredits > 0 ? (
                  <p data-analysis-quota-mirror="" className="flex items-center justify-between gap-2 rounded-lg border border-line bg-canvas/40 px-3 py-2 text-[11px] text-ink-muted">
                    <span>{language === 'ar' ? 'أرصدة تحليل Pack المتبقية' : 'Pack analysis credits remaining'}</span>
                    <span className="font-mono font-semibold text-ink">{entitlement.packCredits}</span>
                  </p>
                ) : !isAdmin && quotaUsed !== null ? (
                  <p data-analysis-quota-mirror="" className="flex items-center justify-between gap-2 rounded-lg border border-line bg-canvas/40 px-3 py-2 text-[11px] text-ink-muted">
                    <span>{t('Free deep analyses used')}</span>
                    <span className="font-mono font-semibold text-ink">{quotaUsed} / {GUEST_ANALYSIS_LIFETIME_LIMIT}</span>
                  </p>
                ) : null}
                {transitionModeNeedsKeyframes ? (
                  <p className="text-[11px] leading-4 text-gold-200">
                    {language === 'ar' ? 'أضف إطارين مفتاحيين على الأقل في الاستوديو لتشغيل تدقيق الانتقالات.' : 'Add at least two Studio keyframes to run the Transition Audit.'}
                  </p>
                ) : null}
                <Button className="w-full" onClick={() => void runAnalysis()} disabled={busy || !hasInput || transitionModeNeedsKeyframes}>
                  {busy ? (
                    <span className="inline-flex items-center justify-center gap-2">
                      <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                      {t('Analysing your setup…')}
                    </span>
                  ) : t('Analyse my setup')}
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
        eyebrow="Tactical Operations Room"
        title="Analysis in progress"
        headingLevel="h2"
        description="Live updates are active; the result opens here as soon as the analyst finishes."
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
        eyebrow="Your history"
        title="Saved analyses"
        headingLevel="h2"
        description="Your analyses are kept in this browser so you can return to them."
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

export function ResultView({ record, language }: { record: QueuedAnalysisResult; language: 'en' | 'ar' }) {
  const { t } = useLanguage()
  const entitlement = useCapabilities()
  const result = record.result
  const boardActions: readonly AnalysisBoardAction[] = result.board_actions ?? []
  const canApply = canUseProFeature('apply_to_board', entitlement)
  const [applyOutcome, setApplyOutcome] = useState<{ applied: number; skipped: number } | null>(null)
  const [canUndo, setCanUndo] = useState(false)
  const formattedDate = (() => {
    const time = Date.parse(record.createdAt)
    return Number.isFinite(time) ? new Date(time).toLocaleString(language === 'ar' ? 'ar' : 'en') : ''
  })()
  const inPossession = IN_POSSESSION_ITEMS.map(({ key, label }) => ({ label, value: result.principles_of_play.in_possession[key] }))
  const outOfPossession = OUT_OF_POSSESSION_ITEMS.map(({ key, label }) => ({ label, value: result.principles_of_play.out_of_possession[key] }))
  const transitions = TRANSITION_ITEMS.map(({ key, label }) => ({ label, value: result.principles_of_play.transitions[key] }))
  const strengths = result.strengths.map((item) => ({ title: item.title, detail: item.detail, zone: item.exploitable_zone }))
  const gaps = result.weaknesses_and_gaps.map((item) => ({ title: item.title, detail: item.detail, zone: item.vulnerability_zone }))
  const applyBoardActions = () => {
    if (!canApply) { openEarlyAccess('pro_feature'); return }
    const outcome = useStudioStore.getState().applyAnalysisBoardActions(boardActions)
    setApplyOutcome({ applied: outcome.applied, skipped: outcome.skipped })
    setCanUndo(outcome.applied > 0)
  }
  const undoBoardActions = () => {
    useStudioStore.getState().undo()
    setApplyOutcome(null)
    setCanUndo(false)
  }

  return (
    <div className="space-y-4" data-analysis-result="" data-user-content="" dir={language === 'ar' ? 'rtl' : 'ltr'}>
      <Card className="p-5 sm:p-6">
        <SectionHeader
          eyebrow="Analysis result"
          title="Executive Summary"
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

      <Card className="p-5 sm:p-6">
        <SectionHeader eyebrow="Game model" title="Principles of Play" headingLevel="h2" />
        <div className="mt-4 grid gap-3 lg:grid-cols-3">
          <PrinciplesCard title="In Possession" icon={<Target className="size-4" />} items={inPossession} />
          <PrinciplesCard title="Out of Possession" icon={<Radar className="size-4" />} items={outOfPossession} />
          <PrinciplesCard title="Transitions" icon={<Move className="size-4" />} items={transitions} />
        </div>
      </Card>

      <Card className="p-5 sm:p-6">
        <SectionHeader eyebrow="Setup diagnosis" title="Strengths and Gaps" headingLevel="h2" />
        <div className="mt-4 grid gap-3 lg:grid-cols-2">
          <ResultListCard title="Strengths" items={strengths} tone="turf" zoneLabel="Exploitable zone" />
          <ResultListCard title="Weaknesses and Gaps" items={gaps} tone="danger" zoneLabel="Vulnerability zone" />
        </div>
      </Card>

      <Card className="p-5 sm:p-6">
        <SectionHeader eyebrow="Individual instructions" title="Player-by-Player Movements" headingLevel="h2" />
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
        <SectionHeader eyebrow="Match plan" title="Actionable Tactical Solutions" headingLevel="h2" />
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

      {result.counter_tactic?.length ? (
        <Card className="p-5 sm:p-6" data-analysis-counter-tactic="">
          <SectionHeader
            eyebrow="Pro AI upgrade"
            title="Counter-Tactic"
            headingLevel="h2"
            actions={<Badge size="sm" tone="turf">{t('Counter-Tactic')}</Badge>}
          />
          <div className="mt-4 grid gap-3 lg:grid-cols-2">
            {result.counter_tactic.map((item, index) => (
              <article key={`${item.adjustment}-${index}`} className="rounded-xl border border-line/80 bg-canvas/40 p-4">
                <h3 className="text-[12.5px] font-semibold leading-5 text-ink"><bdi>{item.adjustment}</bdi></h3>
                <dl className="mt-3 space-y-2 text-[11.5px] leading-5">
                  <div><dt className="font-semibold text-turf-200">{t('Reason')}</dt><dd className="text-ink-muted"><bdi>{item.reason}</bdi></dd></div>
                  <div><dt className="font-semibold text-sky-100">{t('Execution')}</dt><dd className="text-ink-muted"><bdi>{item.execution}</bdi></dd></div>
                  <div><dt className="font-semibold text-gold-200">{t('Risk')}</dt><dd className="text-ink-muted"><bdi>{item.risk}</bdi></dd></div>
                </dl>
              </article>
            ))}
          </div>
        </Card>
      ) : null}

      {result.transition_audit?.length ? (
        <Card className="p-5 sm:p-6" data-analysis-transition-audit="">
          <SectionHeader
            eyebrow="Pro AI upgrade"
            title="Keyframe Transition Audit"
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
                </dl>
              </article>
            ))}
          </div>
        </Card>
      ) : null}

      {result.drill ? (
        <Card className="p-5 sm:p-6" data-analysis-drill="">
          <SectionHeader
            eyebrow="Pro AI upgrade"
            title="Drill Generator"
            headingLevel="h2"
            actions={<Badge size="sm" tone="gold">{t('Drill Generator')}</Badge>}
          />
          <h3 className="mt-4 text-[14px] font-semibold text-ink"><bdi>{result.drill.title}</bdi></h3>
          <dl className="mt-4 grid gap-3 sm:grid-cols-2">
            <div><dt className="text-[10px] font-semibold uppercase tracking-[0.14em] text-turf-200">{t('Objective')}</dt><dd className="mt-1 text-[12px] leading-5 text-ink-muted"><bdi>{result.drill.objective}</bdi></dd></div>
            <div><dt className="text-[10px] font-semibold uppercase tracking-[0.14em] text-sky-100">{t('Setup')}</dt><dd className="mt-1 text-[12px] leading-5 text-ink-muted"><bdi>{result.drill.setup}</bdi></dd></div>
            <div><dt className="text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-subtle">{t('Dimensions')}</dt><dd className="mt-1 text-[12px] leading-5 text-ink-muted"><bdi>{result.drill.dimensions}</bdi></dd></div>
            <div><dt className="text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-subtle">{t('Duration')}</dt><dd className="mt-1 text-[12px] leading-5 text-ink-muted"><bdi>{result.drill.duration}</bdi></dd></div>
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
      ) : null}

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
              {applyOutcome.applied > 0
                ? language === 'ar'
                  ? `تم تطبيق ${applyOutcome.applied} تعديل على اللوحة. يمكنك التراجع فوراً.`
                  : `Applied ${applyOutcome.applied} board adjustment${applyOutcome.applied === 1 ? '' : 's'}. Undo restores the previous setup.`
                : language === 'ar'
                  ? 'لم تتغير اللوحة؛ الإجراءات المقترحة لم تعد صالحة لهذه الجلسة.'
                  : 'No board changes were applied. The suggested actions no longer match this session.'}
              {applyOutcome.skipped > 0 && applyOutcome.applied > 0 ? ` ${language === 'ar' ? `تم تخطي ${applyOutcome.skipped}.` : `${applyOutcome.skipped} skipped.`}` : ''}
            </p>
          ) : null}
        </Card>
      ) : null}
    </div>
  )
}
