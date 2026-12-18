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
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })
}

export async function handleAnalysisRequest(request: Request, env: AnalysisEnvironment): Promise<Response> {
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)
  const authorization = request.headers.get('authorization')
  if (!authorization?.startsWith('Bearer ') || !env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) return json({ error: 'authentication_required' }, 401)
  if (!env.AI_PROVIDER_URL || !env.AI_PROVIDER_API_KEY || !env.AI_PROVIDER_MODEL) return json({ error: 'analysis_not_configured' }, 501)
  let identity: Response
  try {
    identity = await fetch(`${env.SUPABASE_URL.replace(/\/$/, '')}/auth/v1/user`, { headers: { apikey: env.SUPABASE_ANON_KEY, authorization } })
  } catch { return json({ error: 'authentication_unavailable' }, 502) }
  if (!identity.ok) return json({ error: 'unauthorized' }, 401)
  const contentLength = Number(request.headers.get('content-length') ?? 0)
  if (contentLength > 1_500_000) return json({ error: 'payload_too_large' }, 413)
  let payload: unknown
  try {
    const body = await request.text()
    if (body.length > 1_500_000) return json({ error: 'payload_too_large' }, 413)
    payload = JSON.parse(body)
  } catch { return json({ error: 'invalid_json' }, 400) }
  if (!payload || typeof payload !== 'object' || (payload as { schemaVersion?: unknown }).schemaVersion !== 1 || !Array.isArray((payload as { facts?: unknown }).facts)) return json({ error: 'unsupported_payload' }, 400)
  const response = await fetch(env.AI_PROVIDER_URL, {
    method: 'POST',
    headers: { authorization: `Bearer ${env.AI_PROVIDER_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      model: env.AI_PROVIDER_MODEL,
      temperature: 0,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: 'Return only JSON matching the supplied analysis schema. Use only entities and numeric facts in the payload. Do not invent player names, figures or events. Cite evidence IDs, state uncertainty and return an empty findings array when evidence is insufficient.' },
        { role: 'user', content: JSON.stringify(payload) },
      ],
    }),
  })
  if (response.status === 429) return json({ error: 'rate_limited' }, 429)
  if (!response.ok) return json({ error: 'provider_error' }, 502)
  let provider: unknown
  try { provider = await response.json() } catch { return json({ error: 'provider_invalid_json' }, 502) }
  const content = (provider as { choices?: Array<{ message?: { content?: unknown } }> }).choices?.[0]?.message?.content
  if (typeof content !== 'string') return json({ error: 'provider_missing_content' }, 502)
  try {
    const analysisPayload = payload as AnalysisPayload
    const providerResult = JSON.parse(content) as Record<string, unknown>
    const result = validateAnalysisResult({ ...providerResult, facts: analysisPayload.facts }, analysisEvidenceIds(analysisPayload), analysisPayload.facts)
    return json(result)
  } catch { return json({ error: 'analysis_schema_invalid' }, 502) }
}
