import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
import {
  Activity,
  AlertTriangle,
  BrainCircuit,
  CheckCircle2,
  Clock3,
  Crosshair,
  Gauge,
  Layers,
  LoaderCircle,
  Move,
  Radar,
  Ruler,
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
import { PageHeader } from '@/components/ui/PageHeader'
import { SectionHeader } from '@/components/ui/SectionHeader'
import { MATCH_FORMATS } from '@/domain'
import type { AnalysisQueueRow, QueuedAnalysisResult } from '@/domain'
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
import { computeLocalGeometricMetrics } from '@/services/analysis/metrics'
import type { LocalGeometricMetrics, TeamGeometricMetrics } from '@/services/analysis/metrics'
import { buildAnalysisPayload, DEFAULT_ANALYSIS_MODE, linkedTeamPrinciples } from '@/services/analysis/payload'
import { watchAnalysisJob } from '@/services/analysis/realtime'
import { guestQuotaUsed, readGuestQuotaMirror, syncGuestQuotaFromServer, writeGuestQuotaMirror } from '@/services/analysis/quota'
import { buildQueuedAnalysisResult } from '@/services/analysis/validation'
import { readSimulationRunDraft } from '@/services/simulation/draftRun'
import { getLocalScopeKey, scopeForKey, subscribeLocalScope } from '@/services/persistence/scope'
import { useLanguage } from '@/services/localization'
import { trackEvent } from '@/lib/analytics'
import { selectActiveFormat, selectActiveWorkspace, useStudioStore } from '@/store'
import { useIsAdmin } from '@/services/auth/capabilities'
import { openEarlyAccess } from '@/features/early-access/earlyAccessState'
import { GUEST_ANALYSIS_LIFETIME_LIMIT } from '@/config/features'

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
  'quota-reached': "You've used your 3 free deep analyses.",
  'in-progress': 'An analysis is already pending for your account. Please wait for it to finish.',
  'rate-limit': 'Too many requests for now. Please wait a moment and try again.',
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
  const isAdmin = useIsAdmin()
  const [quotaMirror, setQuotaMirror] = useState(() => readGuestQuotaMirror())
  const quotaUsed = guestQuotaUsed(quotaMirror)
  const [localAnalysisOpen, setLocalAnalysisOpen] = useState(false)

  const facts = useMemo(() => buildTacticalFacts(workspace, squads), [workspace, squads])
  // Instant local geometric read: pure synchronous arithmetic, no network or AI call.
  const metrics = useMemo(() => computeLocalGeometricMetrics(workspace, squads), [workspace, squads])
  const linkedPrinciples = useMemo(() => linkedTeamPrinciples(workspace, squads), [workspace, squads])
  const assignedHome = metrics.home.assigned
  const assignedAway = metrics.away.assigned
  const assigned = assignedHome + assignedAway
  const hasInput = assigned > 0
  const busy = submitting || activeJob !== null
  const simulationDraft = useMemo(() => readSimulationRunDraft(scope.key, format), [scope.key, format])

  // Refresh the mirrored lifetime allowance from the server. This never queues
  // a job or calls an AI provider; the server remains the source of truth.
  useEffect(() => {
    let active = true
    void syncGuestQuotaFromServer({ isAdmin }).then((mirror) => { if (active) setQuotaMirror(mirror) })
    return () => { active = false }
  }, [isAdmin, scopeKey])

  useEffect(() => {
    const showLocalCheck = () => {
      setLocalAnalysisOpen(true)
      if (typeof document !== 'undefined') {
        requestAnimationFrame(() => document.getElementById('local-engineering-analysis')?.scrollIntoView({ block: 'start' }))
      }
    }
    window.addEventListener('tg:local-shape-check', showLocalCheck)
    return () => window.removeEventListener('tg:local-shape-check', showLocalCheck)
  }, [])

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
    setMessage({ key: 'The deep analysis could not be completed. Your free local shape check is ready below.' })
    setLocalAnalysisOpen(true)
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
    if (!isAdmin && quotaMirror.remaining === 0) {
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
          writeGuestQuotaMirror(0)
          setQuotaMirror({ remaining: 0, limit: GUEST_ANALYSIS_LIFETIME_LIMIT })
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
          description="Instant geometric read from your current setup, then a full Principles of Play breakdown with off-ball movements and exact per-player adjustments."
          meta={<Badge tone="gold" icon={Sparkles}>{t('Principles of Play')}</Badge>}
        />
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_340px] xl:items-start">
          <div className="min-w-0 space-y-4">
            <InstantGeometricMetrics metrics={metrics} highlighted={localAnalysisOpen} />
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
                    <li>{t('Placed equipment:')} {metrics.equipment}</li>
                    <li>{t('Drawings:')} {workspace.drawings.length}</li>
                    <li>{t('Response language:')} {t(language === 'ar' ? 'Arabic' : 'English')}</li>
                  </ul>
                </div>
                <div className="rounded-lg border border-line bg-canvas/40 p-3 text-[11px] leading-5 text-ink-muted" data-analysis-mode="match-tactic">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-ink">{t('Analysis mode')}</span>
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-turf-400/30 bg-turf-400/10 px-2.5 py-0.5 text-[10px] font-semibold text-turf-100">
                      <Target className="size-3" aria-hidden="true" />
                      {t('Match Tactic')}
                    </span>
                  </div>
                  {simulationDraft ? (
                    <span className="mt-1.5 block text-[10px] text-ink-subtle">
                      {t('Simulation sequence:')} {simulationDraft.frameCount} {t('frames')} · {Math.round(simulationDraft.durationSeconds * 10) / 10} s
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
                {!isAdmin && quotaUsed !== null ? (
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
                  ) : t('Analyse my setup')}
                </Button>
                <Button
                  className="w-full"
                  variant="secondary"
                  onClick={() => {
                    setLocalAnalysisOpen(true)
                    document.getElementById('local-engineering-analysis')?.scrollIntoView({ block: 'start' })
                  }}
                  disabled={!hasInput}
                  data-run-local-shape-check=""
                >
                  <Ruler className="size-4" aria-hidden="true" />
                  {t('Run free shape check')}
                </Button>
                <p className="text-[10.5px] leading-4 text-ink-subtle">
                  {t('Local shape check runs in your browser, is always free and never uses your deep analyses.')}
                </p>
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

function MetricStat({ label, value }: { label: string; value: string }) {
  const { t } = useLanguage()
  return (
    <div className="rounded-lg border border-line/70 bg-surface/50 px-2.5 py-2">
      <p className="text-[10px] text-ink-subtle">{t(label)}</p>
      <p className="mt-0.5 font-mono text-[13px] text-ink">{value}</p>
    </div>
  )
}

function TeamMetricsBlock({ team }: { team: TeamGeometricMetrics }) {
  const { t } = useLanguage()
  const activeLines = team.lines.filter((line) => line.count > 0)
  return (
    <div className="rounded-xl border border-line/80 bg-canvas/40 p-4" data-team-metrics={team.side}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-[12px] font-semibold text-ink">
          {team.side === 'home' ? <Crosshair className="size-3.5 text-turf-300" /> : <Target className="size-3.5 text-sky-300" />}
          {t(team.side === 'home' ? 'Home' : 'Away')}
        </h3>
        <span className="rounded-full border border-line bg-white/[0.025] px-2 py-1 text-[10px] font-medium text-ink-muted">
          {t('Assigned')}: {team.assigned}
        </span>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <MetricStat label="Team width" value={`${team.widthMeters} m`} />
        <MetricStat label="Team depth" value={`${team.depthMeters} m`} />
        <MetricStat label="Line spacing" value={team.lineSpacingMeters === null ? '—' : `${team.lineSpacingMeters} m`} />
        <MetricStat label="Average depth" value={`${team.averageDepthMeters} m`} />
        <MetricStat label="Left / right balance" value={`${team.leftRightBalance.left} · ${team.leftRightBalance.right} (${team.leftRightBalance.balance > 0 ? '+' : ''}${team.leftRightBalance.balance})`} />
        <MetricStat label="Compactness" value={team.compactnessMeters === null ? '—' : `${team.compactnessMeters} m`} />
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2" data-team-thirds={team.side}>
        <MetricStat label="Defensive third" value={String(team.thirds.defensive)} />
        <MetricStat label="Middle third" value={String(team.thirds.middle)} />
        <MetricStat label="Attacking third" value={String(team.thirds.attacking)} />
      </div>
      <div className="mt-3">
        <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-subtle">{t('Formation lines')}</p>
        {activeLines.length ? (
          <ul className="mt-1.5 space-y-1">
            {activeLines.map((line) => (
              <li key={line.key} className="flex flex-wrap items-center justify-between gap-x-3 text-[11px] text-ink-muted">
                <span className="font-medium text-ink">{t(line.label)} <span className="text-ink-subtle">· {line.count}</span></span>
                <span>{t('Avg depth')} {line.averageDepthMeters} m · {t('Width')} {line.widthMeters} m</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-[11px] text-ink-subtle">{t('No assigned players yet.')}</p>
        )}
      </div>
    </div>
  )
}

function InstantGeometricMetrics({ metrics, highlighted = false }: { metrics: LocalGeometricMetrics; highlighted?: boolean }) {
  const { t } = useLanguage()
  return (
    <Card className="p-5 sm:p-6" data-local-metrics="" data-local-engineering-analysis="" data-local-engineering-active={highlighted ? 'true' : 'false'}>
      <div id="local-engineering-analysis" className="scroll-mt-24">
      <SectionHeader
        eyebrow="Free · unlimited"
        title="Local Engineering Analysis"
        headingLevel="h2"
        description="Computed instantly in your browser from the assigned players — no account and no deep analysis needed. Line spacing, left/right balance, numerical superiority per third and compactness are measured in metres."
        actions={<Badge tone="turf" icon={Gauge}>{t('Free · unlimited')}</Badge>}
      />
      <div className="mt-4 grid gap-3 lg:grid-cols-2">
        <TeamMetricsBlock team={metrics.home} />
        <TeamMetricsBlock team={metrics.away} />
      </div>
      <div className="mt-4 grid gap-2 sm:grid-cols-3" data-numerical-superiority="">
        {(['defensive', 'middle', 'attacking'] as const).map((third) => {
          const value = metrics.numericalSuperiority[third]
          return (
            <div key={third} className="rounded-lg border border-line/70 bg-surface/50 px-2.5 py-2">
              <p className="text-[10px] text-ink-subtle">{t(third === 'defensive' ? 'Defensive third' : third === 'middle' ? 'Middle third' : 'Attacking third')}</p>
              <p className="mt-0.5 font-mono text-[12px] text-ink">
                {t('Numerical superiority')}: {value > 0 ? '+' : ''}{value}
              </p>
              <p className="text-[10px] text-ink-subtle">
                {t('Home')} {metrics.home.thirds[third]} · {t('Away')} {metrics.away.thirds[third]}
              </p>
            </div>
          )
        })}
      </div>
      <div className="mt-4 flex flex-wrap gap-2 text-[11px] text-ink-muted">
        <span className="inline-flex items-center gap-1.5 rounded-lg border border-line/70 bg-canvas/40 px-2.5 py-1.5">
          <Activity className="size-3.5 text-turf-300" />{t('Centroid gap')}: <span className="font-mono text-ink">{metrics.teamCentroidGapMeters === null ? '—' : `${metrics.teamCentroidGapMeters} m`}</span>
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-lg border border-line/70 bg-canvas/40 px-2.5 py-1.5">
          <Layers className="size-3.5 text-turf-300" />{t('Drawings')}: <span className="font-mono text-ink">{metrics.drawings}</span>
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-lg border border-line/70 bg-canvas/40 px-2.5 py-1.5">
          <Ruler className="size-3.5 text-turf-300" />{t('Equipment')}: <span className="font-mono text-ink">{metrics.equipment}</span>
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-lg border border-line/70 bg-canvas/40 px-2.5 py-1.5">
          {t('Pitch')}: <span className="font-mono text-ink">{metrics.pitch.lengthMeters} × {metrics.pitch.widthMeters} m</span>
        </span>
      </div>
      </div>
    </Card>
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
  const result = record.result
  const formattedDate = (() => {
    const time = Date.parse(record.createdAt)
    return Number.isFinite(time) ? new Date(time).toLocaleString(language === 'ar' ? 'ar' : 'en') : ''
  })()
  const inPossession = IN_POSSESSION_ITEMS.map(({ key, label }) => ({ label, value: result.principles_of_play.in_possession[key] }))
  const outOfPossession = OUT_OF_POSSESSION_ITEMS.map(({ key, label }) => ({ label, value: result.principles_of_play.out_of_possession[key] }))
  const transitions = TRANSITION_ITEMS.map(({ key, label }) => ({ label, value: result.principles_of_play.transitions[key] }))
  const strengths = result.strengths.map((item) => ({ title: item.title, detail: item.detail, zone: item.exploitable_zone }))
  const gaps = result.weaknesses_and_gaps.map((item) => ({ title: item.title, detail: item.detail, zone: item.vulnerability_zone }))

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
    </div>
  )
}
