/**
 * Deployment adapter for the Phase 7 analysis endpoint.
 *
 * This file intentionally has no provider SDK or client secret. Mount
 * `handleAnalysisRequest` in the chosen serverless runtime and pass secrets
 * through that runtime's environment. The browser never imports this module.
 */
import { analysisEvidenceIds, validateAnalysisResult } from '../src/services/analysis/validation.js'
import type { AnalysisPayload } from '../src/domain/analysis.js'

interface AnalysisEnvironment {
  AI_PROVIDER_URL?: string
  AI_PROVIDER_API_KEY?: string
  AI_PROVIDER_MODEL?: string
  SUPABASE_URL?: string
  SUPABASE_ANON_KEY?: string
  APP_ORIGIN?: string
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)

async function readBodyWithinLimit(request: Request, limit: number): Promise<string | null> {
  if (!request.body) return ''
  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > limit) { await reader.cancel(); return null }
    chunks.push(value)
  }
  const bytes = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength }
  return new TextDecoder().decode(bytes)
}

export async function handleAnalysisRequest(request: Request, env: AnalysisEnvironment): Promise<Response> {
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)
  const origin = request.headers.get('origin')
  let allowedOrigin: string
  try { allowedOrigin = env.APP_ORIGIN ? new URL(env.APP_ORIGIN).origin : new URL(request.url).origin }
  catch { return json({ error: 'origin_not_allowed' }, 403) }
  if (origin && origin !== allowedOrigin) return json({ error: 'origin_not_allowed' }, 403)
  const contentLength = Number(request.headers.get('content-length') ?? 0)
  if (contentLength > 1_500_000) return json({ error: 'payload_too_large' }, 413)
  let payload: unknown
  try {
    const body = await readBodyWithinLimit(request, 1_500_000)
    if (body === null) return json({ error: 'payload_too_large' }, 413)
    payload = JSON.parse(body)
  } catch { return json({ error: 'invalid_json' }, 400) }
  // Validate request content before checking auth or deployment configuration so malformed requests always get a 400.
  if (!isRecord(payload) || payload.schemaVersion !== 1 || !Array.isArray(payload.facts) || payload.facts.length > 500) return json({ error: 'unsupported_payload' }, 400)
  if (payload.language !== 'en' && payload.language !== 'ar') return json({ error: 'unsupported_payload' }, 400)
  if (typeof payload.sessionId !== 'string' || !payload.sessionId.trim() || payload.sessionId.length > 200 || typeof payload.sessionName !== 'string' || payload.sessionName.length > 200 || !['11-a-side', '7-a-side', '5-a-side'].includes(String(payload.format)) || !isRecord(payload.workspace)) return json({ error: 'unsupported_payload' }, 400)
  if (payload.teamPrinciples !== undefined && (!Array.isArray(payload.teamPrinciples) || payload.teamPrinciples.length > 2 || !payload.teamPrinciples.every((item) => isRecord(item) && typeof item.squadName === 'string' && item.squadName.length <= 200 && typeof item.principles === 'string' && item.principles.length <= 1000))) return json({ error: 'unsupported_payload' }, 400)
  if (!payload.facts.every((fact) => isRecord(fact) && typeof fact.id === 'string' && fact.id.length > 0 && fact.id.length <= 200 && typeof fact.label === 'string' && fact.label.length > 0 && fact.label.length <= 240 && typeof fact.value === 'number' && Number.isFinite(fact.value) && ['players', 'metres', 'degrees', 'count', 'ratio'].includes(String(fact.unit)) && (fact.side === undefined || fact.side === 'home' || fact.side === 'away') && Array.isArray(fact.evidence) && fact.evidence.length <= 100 && fact.evidence.every((item) => isRecord(item) && typeof item.id === 'string' && item.id.length > 0 && item.id.length <= 200 && typeof item.label === 'string' && item.label.length <= 240 && ['player', 'slot', 'drawing', 'fact', 'workspace'].includes(String(item.kind)) && (item.side === undefined || item.side === 'home' || item.side === 'away')))) return json({ error: 'unsupported_payload' }, 400)
  const organizationId = payload.organizationId
  if (typeof organizationId !== 'string' || !/^[a-f0-9-]{36}$/i.test(organizationId)) return json({ error: 'workspace_required' }, 403)
  const authorization = request.headers.get('authorization')
  if (!authorization?.startsWith('Bearer ') || !env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) return json({ error: 'authentication_required' }, 401)
  let identity: Response
  try {
    identity = await fetch(`${env.SUPABASE_URL.replace(/\/$/, '')}/auth/v1/user`, { headers: { apikey: env.SUPABASE_ANON_KEY, authorization } })
  } catch { return json({ error: 'authentication_unavailable' }, 502) }
  if (!identity.ok) return json({ error: 'unauthorized' }, 401)
  // Only authenticated callers learn that the analysis provider is not configured yet.
  if (!env.AI_PROVIDER_URL || !env.AI_PROVIDER_API_KEY || !env.AI_PROVIDER_MODEL) return json({ error: 'analysis_not_configured' }, 503)
  let analysisAccess: Response
  try {
    analysisAccess = await fetch(`${env.SUPABASE_URL.replace(/\/$/, '')}/rest/v1/rpc/tg_can_analyze_workspace`, {
      method: 'POST', headers: { apikey: env.SUPABASE_ANON_KEY, authorization, 'content-type': 'application/json' },
      body: JSON.stringify({ target_organization: organizationId }),
    })
  } catch { return json({ error: 'authorization_unavailable' }, 502) }
  if (!analysisAccess.ok) return json({ error: 'workspace_access_denied' }, analysisAccess.status >= 500 ? 502 : 403)
  if (await analysisAccess.json() !== true) return json({ error: 'workspace_access_denied' }, 403)
  let rateLimit: Response
  try {
    rateLimit = await fetch(`${env.SUPABASE_URL.replace(/\/$/, '')}/rest/v1/rpc/tg_consume_analysis_rate_limit`, {
      method: 'POST', headers: { apikey: env.SUPABASE_ANON_KEY, authorization, 'content-type': 'application/json' },
      body: JSON.stringify({ max_requests: 5, window_seconds: 60 }),
    })
  } catch { return json({ error: 'rate_limit_unavailable' }, 502) }
  if (!rateLimit.ok) return json({ error: 'rate_limit_unavailable' }, 502)
  if (await rateLimit.json() !== true) return json({ error: 'rate_limited' }, 429)
  let response: Response
  try {
    response = await fetch(env.AI_PROVIDER_URL, {
      method: 'POST',
      headers: { authorization: `Bearer ${env.AI_PROVIDER_API_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        model: env.AI_PROVIDER_MODEL,
        temperature: 0,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: `Return one JSON object with this exact structure: {"disclaimer":"string","findings":[{"id":"string","category":"spatial-weakness|positioning|defensive-gap|pressing-structure|transition|set-up-suggestion","severity":"info|low|medium|high","title":"string","explanation":"string","recommendation":"string","evidence":[{"kind":"player|slot|drawing|fact|workspace","id":"an id from the supplied payload","label":"string"}],"assumptions":["string"]}]}. The payload language is the required response language: write every human-readable field, including disclaimer, titles, explanations, recommendations, evidence labels and assumptions, entirely in that language. For Arabic, use natural, complete Arabic. Preserve player names, position abbreviations and numeric values exactly as supplied. Analyze only the supplied workspace evidence. Rank actionable findings by tactical importance; explain the observed pattern, why it matters, likely trade-offs, and a specific adjustment or coaching action. Cite evidence IDs for every finding. Use team principles as coaching intent: assess alignment and explain conflicts, without treating principles as proof of what happened. Distinguish a configured workspace from simulation output and real-match evidence: simulation evidence describes only that simulation, and workspace structure alone is not evidence of match events or outcomes. State missing information and uncertainty in assumptions. Never invent names, metrics, events, causes, or outcomes. Return no findings when evidence cannot support a useful conclusion. Only disclaimer and findings are read from your response; the server adds the original validated numeric facts and trusted analysis metadata.` },
          { role: 'user', content: JSON.stringify(payload) },
        ],
      }),
    })
  } catch { return json({ error: 'provider_unavailable' }, 502) }
  if (response.status === 429) return json({ error: 'rate_limited' }, 429)
  if (!response.ok) {
    let providerErrorText = ''
    try { providerErrorText = await response.text() } catch { providerErrorText = '[provider error response could not be read]' }
    for (const secret of [env.AI_PROVIDER_API_KEY, env.SUPABASE_ANON_KEY, authorization]) {
      if (secret) providerErrorText = providerErrorText.replaceAll(secret, '[REDACTED]')
    }
    console.error('Analysis provider returned an error response', {
      status: response.status,
      responseText: providerErrorText.slice(0, 4000),
    })
    return json({ error: 'provider_error' }, 502)
  }
  let provider: unknown
  try { provider = await response.json() } catch { return json({ error: 'provider_invalid_json' }, 502) }
  const content = (provider as { choices?: Array<{ message?: { content?: unknown } }> }).choices?.[0]?.message?.content
  if (typeof content !== 'string') return json({ error: 'provider_missing_content' }, 502)
  try {
    const analysisPayload = payload as unknown as AnalysisPayload
    const parsedResult: unknown = JSON.parse(content)
    if (!isRecord(parsedResult)) return json({ error: 'analysis_schema_invalid' }, 502)
    // Only these two provider fields are read. Identity, timestamps, provider metadata
    // and numeric facts always come from the server and the validated request.
    const providerResult = parsedResult
    const actualModel = (provider as { model?: unknown }).model
    const disclaimer = typeof providerResult.disclaimer === 'string' ? providerResult.disclaimer.trim() : ''
    const result = validateAnalysisResult({
      schemaVersion: 1,
      analysisId: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
      provider: { model: env.AI_PROVIDER_MODEL, version: typeof actualModel === 'string' && actualModel ? actualModel : env.AI_PROVIDER_MODEL },
      disclaimer: disclaimer
        ? disclaimer
        : analysisPayload.language === 'ar'
          ? 'يستند هذا التحليل إلى أدلة مساحة العمل المقدمة فقط.'
          : 'This analysis uses only the supplied workspace evidence.',
      findings: providerResult.findings,
      facts: analysisPayload.facts,
    }, analysisEvidenceIds(analysisPayload), analysisPayload.facts)
    return json(result)
  } catch { return json({ error: 'analysis_schema_invalid' }, 502) }
}
