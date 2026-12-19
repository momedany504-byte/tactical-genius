import { useMemo, useState, useSyncExternalStore } from 'react'
import { AlertTriangle, BrainCircuit, CheckCircle2, Clock3, ExternalLink, ShieldCheck } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { PageHeader } from '@/components/ui/PageHeader'
import { SectionHeader } from '@/components/ui/SectionHeader'
import { MATCH_FORMATS } from '@/domain'
import type { AnalysisPayload, AnalysisResult, AnalysisSeverity, TacticalFact } from '@/domain/analysis'
import { useDocumentTitle } from '@/hooks/useDocumentTitle'
import { useStudioStore } from '@/store'
import { selectActiveFormat, selectActiveWorkspace } from '@/store'
import { buildTacticalFacts, factUnitLabel } from '@/services/analysis/facts'
import { analysisEndpoint, AnalysisClientError, requestAnalysis } from '@/services/analysis/client'
import { readAnalysisHistory, saveAnalysisHistory } from '@/services/analysis/history'
import { getLocalScopeKey, scopeForKey, subscribeLocalScope } from '@/services/persistence/scope'
import { useLanguage } from '@/services/localization'

const severityTone: Record<AnalysisSeverity, 'neutral' | 'gold' | 'turf' | 'danger'> = { info: 'neutral', low: 'turf', medium: 'gold', high: 'danger' }

export function AnalystPage() {
  const { language } = useLanguage()
  useDocumentTitle('AI Tactical Analyst')
  const scopeKey = useSyncExternalStore(subscribeLocalScope, getLocalScopeKey, getLocalScopeKey)
  // History reads and writes stay pinned to the rendered account/guest scope, even after an async response.
  const scope = useMemo(() => scopeForKey(scopeKey), [scopeKey])
  const session = useStudioStore((state) => state.session)
  const workspace = useStudioStore(selectActiveWorkspace)
  const format = useStudioStore(selectActiveFormat)
  const squads = useStudioStore((state) => state.squads)
  const [result, setResult] = useState<AnalysisResult | null>(null)
  const [history, setHistory] = useState<AnalysisResult[]>(() => readAnalysisHistory(scope))
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const facts = useMemo(() => buildTacticalFacts(workspace, squads), [workspace, squads])
  const assigned = facts.find((fact) => fact.id === 'home-players')!.value + facts.find((fact) => fact.id === 'away-players')!.value
  const hasInput = assigned > 0 && (facts.find((fact) => fact.id === 'home-players')!.value > 0 || facts.find((fact) => fact.id === 'away-players')!.value > 0)
  const payload: AnalysisPayload = useMemo(() => ({ schemaVersion: 1, sessionId: session.id, sessionName: session.name, format, workspace: structuredClone(workspace), facts }), [session.id, session.name, format, workspace, facts])

  const runAnalysis = async () => {
    setBusy(true); setMessage('')
    try {
      const next = await requestAnalysis(payload)
      setResult(next); saveAnalysisHistory(next, scope); setHistory(readAnalysisHistory(scope)); setMessage('Server analysis validated and saved locally.')
    } catch (error) {
      setMessage(error instanceof AnalysisClientError ? error.message : error instanceof Error ? error.message : 'Analysis could not be completed.')
    } finally { setBusy(false) }
  }

  return <div className="mx-auto w-full max-w-[1240px] px-5 py-6 sm:px-8 sm:py-8 lg:px-10 lg:py-10"><div className="space-y-5 sm:space-y-6">
    <PageHeader eyebrow="Phase 7 · Grounded analysis" title="AI Tactical Analyst" icon={BrainCircuit} description="Send the active workspace and locally computed spatial facts to a server-side analysis function. Findings must cite supplied entities and are validated before display." meta={<Badge tone="gold">Evidence-linked · server required</Badge>} />
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px] xl:items-start">
      <div className="space-y-4">
        <Card className="p-5 sm:p-6"><SectionHeader eyebrow="Current evidence" title="Workspace facts" headingLevel="h2" description={`${MATCH_FORMATS[format].name} · ${session.name}. These values are calculated from the active lineup, tactics and drawings.`} /><div className="mt-4 grid gap-3 sm:grid-cols-2">{facts.map((item) => <FactCard key={item.id} fact={item} />)}</div></Card>
        {result ? <AnalysisResultCard result={result} /> : <Card className="border-gold-300/20 bg-gold-300/[0.035] p-5 sm:p-6"><div className="flex items-start gap-3"><ShieldCheck className="mt-0.5 size-5 shrink-0 text-gold-200" /><div><h2 className="text-[14px] font-semibold text-ink">No server finding loaded</h2><p className="mt-1 text-[12px] leading-5 text-ink-muted">The fact cards above are local measurements. The product does not turn them into AI advice until a configured server function returns a validated, evidence-linked response.</p></div></div></Card>}
      </div>
      <div className="space-y-4">
        <Card className="p-5 sm:p-6"><SectionHeader eyebrow="Analysis request" title="Review actual setup" headingLevel="h2" description="Provider keys stay on the server. The browser sends the active workspace and locally computed facts only." /><div className="mt-4 space-y-3"><div className="rounded-lg border border-line bg-canvas/40 p-3 text-[11px] leading-5 text-ink-muted"><p>Analysis scope</p><p className="text-ink">Active workspace structure</p><p className="mt-2">Endpoint</p><code className="break-all text-[10px] text-ink-subtle">{analysisEndpoint()}</code><p className="mt-2">Assigned inputs: {assigned} real players · {workspace.drawings.length} drawings · {facts.length} grounded facts.</p></div><Button className="w-full" onClick={() => void runAnalysis()} disabled={busy || !hasInput}>{busy ? 'Requesting analysis…' : 'Run server analysis'}</Button>{!hasInput ? <p className="text-[11px] leading-4 text-gold-200">Assign at least one real player to the active workspace before requesting analysis.</p> : null}{message ? <p role="status" aria-live="polite" className="rounded-lg border border-line bg-canvas/50 p-3 text-[11px] leading-5 text-ink-muted">{message}</p> : null}</div></Card>
        <Card className="p-5 sm:p-6"><SectionHeader eyebrow="Local history" title="Validated analyses" headingLevel="h2" description="Only schema-validated server responses are retained in this browser." />{history.length ? <ul className="mt-3 divide-y divide-line/70">{history.map((item) => <li key={item.analysisId} className="flex items-center justify-between gap-2 py-2.5"><button type="button" className="min-w-0 text-left" onClick={() => setResult(item)}><span data-user-content="" className="block truncate text-[12px] font-semibold text-ink">{item.findings[0]?.title ?? 'Validated analysis'}</span><span className="text-[10px] text-ink-subtle">{new Date(item.createdAt).toLocaleString(language === 'ar' ? 'ar' : 'en')} · {item.provider.model}</span></button><Clock3 className="size-3.5 shrink-0 text-ink-subtle" /></li>)}</ul> : <p className="mt-3 text-[11px] leading-5 text-ink-subtle">No validated analyses in this browser yet.</p>}</Card>
        <Card className="p-5 sm:p-6"><div className="flex items-start gap-2.5"><AlertTriangle className="mt-0.5 size-4 shrink-0 text-gold-200" /><p className="text-[11px] leading-5 text-ink-muted">AI output is decision support. It can be incomplete and must remain tied to the supplied workspace evidence. Configure the server function before using this module with a provider.</p></div><p className="mt-3 inline-flex items-center gap-1.5 text-[11px] font-semibold text-turf-200">API contract: <code className="font-mono text-ink-subtle">docs/ANALYSIS_API.md</code> <ExternalLink className="size-3" /></p></Card>
      </div>
    </div>
  </div></div>
}

function FactCard({ fact }: { fact: TacticalFact }) { return <div className="rounded-xl border border-line/80 bg-canvas/40 p-3"><div className="flex items-start justify-between gap-2"><p className="text-[11px] text-ink-muted">{fact.label}</p><Badge size="sm" tone="neutral">{fact.side ?? 'workspace'}</Badge></div><p className="mt-1 font-mono text-[16px] text-ink">{fact.value} <span className="text-[10px] text-ink-subtle">{factUnitLabel(fact.unit) || fact.unit}</span></p><p className="mt-1 text-[10px] text-ink-subtle">{fact.evidence.length} evidence link{fact.evidence.length === 1 ? '' : 's'}</p></div> }

function AnalysisResultCard({ result }: { result: AnalysisResult }) { return <Card className="p-5 sm:p-6" data-analysis-result=""><div className="flex flex-wrap items-start justify-between gap-3"><SectionHeader eyebrow="Validated server response" title="Tactical findings" headingLevel="h2" description={result.disclaimer} /><Badge tone="turf">{result.provider.model}</Badge></div><div className="mt-4 space-y-3">{result.findings.length ? result.findings.map((finding) => <article key={finding.id} className="rounded-xl border border-line/80 bg-canvas/40 p-3"><div className="flex flex-wrap items-center gap-2"><Badge size="sm" tone={severityTone[finding.severity]}>{finding.severity}</Badge><Badge size="sm" tone="neutral">{finding.category}</Badge><h3 className="text-[12px] font-semibold text-ink">{finding.title}</h3></div><p className="mt-2 text-[12px] leading-5 text-ink-muted">{finding.explanation}</p><p className="mt-2 text-[11px] leading-5 text-turf-200">Suggested adjustment: {finding.recommendation}</p><p className="mt-2 text-[10px] text-ink-subtle">Evidence: {finding.evidence.map((item) => item.label).join(' · ')}</p></article>) : <div className="flex items-center gap-2 rounded-lg border border-turf-400/20 bg-turf-400/[0.04] p-3 text-[11px] text-ink-muted"><CheckCircle2 className="size-4 text-turf-300" />No findings were returned for the supplied evidence.</div>}</div></Card> }
