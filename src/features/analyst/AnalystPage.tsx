import { useMemo, useState, useSyncExternalStore } from 'react'
import { AlertTriangle, BrainCircuit, CheckCircle2, Clock3, Settings2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { PageHeader } from '@/components/ui/PageHeader'
import { SectionHeader } from '@/components/ui/SectionHeader'
import { MATCH_FORMATS } from '@/domain'
import type { AnalysisCategory, AnalysisPayload, AnalysisResult, AnalysisSeverity, TacticalFact } from '@/domain/analysis'
import { useDocumentTitle } from '@/hooks/useDocumentTitle'
import { useStudioStore } from '@/store'
import { selectActiveFormat, selectActiveWorkspace } from '@/store'
import { buildTacticalFacts, factUnitLabel } from '@/services/analysis/facts'
import { AnalysisClientError, requestAnalysis } from '@/services/analysis/client'
import { readAnalysisHistory, saveAnalysisHistory } from '@/services/analysis/history'
import { buildAnalysisPayload, linkedTeamPrinciples } from '@/services/analysis/payload'
import { getLocalScopeKey, scopeForKey, subscribeLocalScope } from '@/services/persistence/scope'
import { useLanguage } from '@/services/localization'

const severityTone: Record<AnalysisSeverity, 'neutral' | 'gold' | 'turf' | 'danger'> = { info: 'neutral', low: 'turf', medium: 'gold', high: 'danger' }
const severityLabel: Record<AnalysisSeverity, string> = { info: 'Info', low: 'Low', medium: 'Medium', high: 'High' }
const categoryLabel: Record<AnalysisCategory, string> = {
  'spatial-weakness': 'Spacing',
  positioning: 'Positioning',
  'defensive-gap': 'Defensive gap',
  'pressing-structure': 'Pressing structure',
  transition: 'Transitions',
  'set-up-suggestion': 'Setup suggestion',
}

export function AnalystPage() {
  const { language, t } = useLanguage()
  useDocumentTitle(t('Tactical Analyst'))
  const scopeKey = useSyncExternalStore(subscribeLocalScope, getLocalScopeKey, getLocalScopeKey)
  // History reads and writes stay pinned to the rendered account/guest scope, even after an async response.
  const scope = useMemo(() => scopeForKey(scopeKey), [scopeKey])
  const session = useStudioStore((state) => state.session)
  const workspace = useStudioStore(selectActiveWorkspace)
  const format = useStudioStore(selectActiveFormat)
  const squads = useStudioStore((state) => state.squads)
  const [usePrinciples, setUsePrinciples] = useState(true)
  const [result, setResult] = useState<AnalysisResult | null>(null)
  const [history, setHistory] = useState<AnalysisResult[]>(() => readAnalysisHistory(scope))
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const facts = useMemo(() => buildTacticalFacts(workspace, squads), [workspace, squads])
  const assigned = facts.find((fact) => fact.id === 'home-players')!.value + facts.find((fact) => fact.id === 'away-players')!.value
  const hasInput = assigned > 0 && (facts.find((fact) => fact.id === 'home-players')!.value > 0 || facts.find((fact) => fact.id === 'away-players')!.value > 0)
  const linkedPrinciples = useMemo(() => linkedTeamPrinciples(workspace, squads), [workspace, squads])
  const payload: AnalysisPayload = useMemo(() => buildAnalysisPayload({ sessionId: session.id, sessionName: session.name, format, workspace, facts, squads, language, includeTeamPrinciples: usePrinciples }), [session.id, session.name, format, workspace, facts, squads, language, usePrinciples])

  const runAnalysis = async () => {
    setBusy(true); setMessage('')
    try {
      const next = await requestAnalysis(payload)
      setResult(next); saveAnalysisHistory(next, scope); setHistory(readAnalysisHistory(scope)); setMessage(t('Analysis complete. Saved on this device.'))
    } catch (error) {
      if (error instanceof AnalysisClientError) {
        const messages: Record<AnalysisClientError['code'], string> = {
          'not-configured': 'Analysis is not available yet. Please check back later.',
          network: 'Analysis is not available right now. Please try again in a moment.',
          invalid: 'The analysis could not be read. Please try again.',
          'rate-limit': 'Too many requests for now. Please wait a moment and try again.',
        }
        setMessage(t(messages[error.code]))
      } else setMessage(t('Analysis could not be completed. Please try again.'))
    } finally { setBusy(false) }
  }

  return <div className="mx-auto w-full max-w-[1240px] px-5 py-6 sm:px-8 sm:py-8 lg:px-10 lg:py-10"><div className="space-y-5 sm:space-y-6">
    <PageHeader eyebrow="Intelligence · grounded analysis" title="Tactical Analyst" icon={BrainCircuit} description="Get practical suggestions for your current setup, based on the players, roles and spaces you have already mapped." meta={<Badge tone="gold">Based on your setup</Badge>} />
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px] xl:items-start">
      <div className="space-y-4">
        <Card className="p-5 sm:p-6"><SectionHeader eyebrow="Current evidence" title="Workspace facts" headingLevel="h2" description={`${MATCH_FORMATS[format].name} · ${session.name}. ${t('These values are calculated from the active lineup, tactics and drawings.')}`} /><div className="mt-4 grid gap-3 sm:grid-cols-2">{facts.map((item) => <FactCard key={item.id} fact={item} />)}</div></Card>
        {result ? <AnalysisResultCard result={result} /> : null}
      </div>
      <div className="space-y-4">
        <Card className="p-5 sm:p-6"><SectionHeader eyebrow="Analysis request" title="Review your setup" headingLevel="h2" description="We look at the players, roles, drawings and spacing in your current workspace." /><div className="mt-4 space-y-3"><div className="rounded-lg border border-line bg-canvas/40 p-3 text-[11px] leading-5 text-ink-muted"><p className="text-ink">{t('What we use')}</p><ul className="mt-1 space-y-0.5"><li>{t('Assigned players:')} {assigned}</li><li>{t('Drawings:')} {workspace.drawings.length}</li><li>{t('Measured facts:')} {facts.length}</li></ul></div><label className="flex items-start gap-2 rounded-lg border border-line bg-canvas/40 p-3 text-[11px] leading-5 text-ink-muted"><input type="checkbox" checked={usePrinciples} onChange={(event) => setUsePrinciples(event.target.checked)} className="mt-1 accent-turf-400" /><span>{t('Use linked squad team principles by default')}{linkedPrinciples.length ? ` (${linkedPrinciples.length})` : ''}</span></label><Link to="/squads" className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-turf-200 hover:text-turf-100"><Settings2 className="size-3.5" />{t('Edit team principles in squad settings')}</Link><Button className="w-full" onClick={() => void runAnalysis()} disabled={busy || !hasInput}>{busy ? t('Analysing your setup…') : t('Analyse my setup')}</Button>{!hasInput ? <p className="text-[11px] leading-4 text-gold-200">{t('Add at least one player to your lineup before asking for analysis.')}</p> : null}{message ? <p role="status" aria-live="polite" className="rounded-lg border border-line bg-canvas/50 p-3 text-[11px] leading-5 text-ink-muted">{message}</p> : null}</div></Card>
        <Card className="p-5 sm:p-6"><SectionHeader eyebrow="Your history" title="Saved analyses" headingLevel="h2" description="Your analyses are kept in this browser so you can return to them." />{history.length ? <ul className="mt-3 divide-y divide-line/70">{history.map((item) => <li key={item.analysisId} className="flex items-center justify-between gap-2 py-2.5"><button type="button" className="min-w-0 text-left" onClick={() => setResult(item)}><span data-user-content="" className="block truncate text-[12px] font-semibold text-ink">{item.findings[0]?.title ?? t('Saved analysis')}</span><span className="text-[10px] text-ink-subtle">{new Date(item.createdAt).toLocaleString(language === 'ar' ? 'ar' : 'en')}</span></button><Clock3 className="size-3.5 shrink-0 text-ink-subtle" /></li>)}</ul> : <p className="mt-3 text-[11px] leading-5 text-ink-subtle">{t('No saved analyses yet.')}</p>}</Card>
        <Card className="p-5 sm:p-6"><div className="flex items-start gap-2.5"><AlertTriangle className="mt-0.5 size-4 shrink-0 text-gold-200" /><p className="text-[11px] leading-5 text-ink-muted">{t('This review is based on your workspace setup, not on match events or results. Each finding notes what is missing or uncertain.')}</p></div></Card>
      </div>
    </div>
  </div></div>
}

function FactCard({ fact }: { fact: TacticalFact }) {
  const { t } = useLanguage()
  return <div className="rounded-xl border border-line/80 bg-canvas/40 p-3"><div className="flex items-start justify-between gap-2"><p className="text-[11px] text-ink-muted">{t(fact.label)}</p><Badge size="sm" tone="neutral">{t(fact.side ?? 'workspace')}</Badge></div><p className="mt-1 font-mono text-[16px] text-ink">{fact.value} <span className="text-[10px] text-ink-subtle">{t(factUnitLabel(fact.unit) || fact.unit)}</span></p><p className="mt-1 text-[10px] text-ink-subtle">{fact.evidence.length} {t(fact.evidence.length === 1 ? 'evidence link' : 'evidence links')}</p></div>
}

function AnalysisResultCard({ result }: { result: AnalysisResult }) {
  const { language, t } = useLanguage()
  return <Card className="p-5 sm:p-6" data-analysis-result="" dir={language === 'ar' ? 'rtl' : 'ltr'}><div className="flex flex-wrap items-start justify-between gap-3"><SectionHeader eyebrow={t('Analysis result')} title={t('Tactical findings')} headingLevel="h2" description={result.disclaimer} /></div><div className="mt-4 space-y-3">{result.findings.length ? result.findings.map((finding) => <article key={finding.id} className="rounded-xl border border-line/80 bg-canvas/40 p-3"><div className="flex flex-wrap items-center gap-2"><Badge size="sm" tone={severityTone[finding.severity]}>{t(severityLabel[finding.severity])}</Badge><Badge size="sm" tone="neutral">{t(categoryLabel[finding.category])}</Badge><h3 className="text-[12px] font-semibold text-ink">{finding.title}</h3></div><p className="mt-2 text-[12px] leading-5 text-ink-muted">{finding.explanation}</p><p className="mt-2 text-[11px] leading-5 text-turf-200">{t('Suggested adjustment:')} {finding.recommendation}</p><p className="mt-2 text-[10px] text-ink-subtle">{t('Evidence:')} {finding.evidence.map((item) => item.label).join(' · ')}</p>{finding.assumptions.length ? <div className="mt-2 text-[10px] leading-4 text-ink-subtle"><p className="font-semibold">{t('What is uncertain')}</p><ul className="mt-1 list-inside list-disc">{finding.assumptions.map((assumption, index) => <li key={`${finding.id}-assumption-${index}`}>{assumption}</li>)}</ul></div> : null}</article>) : <div className="flex items-center gap-2 rounded-lg border border-turf-400/20 bg-turf-400/[0.04] p-3 text-[11px] text-ink-muted"><CheckCircle2 className="size-4 text-turf-300" />{t('No findings were returned for the supplied evidence.')}</div>}</div></Card>
}
