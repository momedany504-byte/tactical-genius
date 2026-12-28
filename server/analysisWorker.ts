/**
 * Queue worker for `/api/worker/process-queue`.
 *
 * Protected by the shared CRON_SECRET header (Vercel Cron sends
 * `Authorization: Bearer <CRON_SECRET>`; `x-cron-secret` is also accepted).
 * Each invocation claims the next pending job (priority ASC, created_at ASC),
 * skips providers that are cooling down, fails over across configured
 * providers and persists the validated result or failure with the service-role
 * key. Provider credentials never leave the server.
 */
import { createHash, timingSafeEqual } from 'node:crypto'
import { buildTacticalAnalysisMessages } from './analysisPrompt.js'
import {
  ProviderRequestError,
  buildProviderRegistry,
  orderProvidersForAdmin,
  orderProvidersForRequest,
  orderedProviderRegistry,
  requestProviderAnalysis,
  sanitizeProviderError,
} from './analysisProviders.js'
import type {
  AnalysisMessage,
  ProviderEnvironment,
  ProviderName,
} from './analysisProviders.js'
import type { AnalysisPayload } from '../src/domain/analysis.js'
import type { TacticalAnalysisOutput } from '../src/domain/analysisQueue.js'

export interface AnalysisWorkerEnvironment extends ProviderEnvironment {
  SUPABASE_URL?: string
  SUPABASE_SERVICE_ROLE_KEY?: string
  CRON_SECRET?: string
}

export class WorkerStoreError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'WorkerStoreError'
  }
}

export interface ProcessQueueSummary {
  processed: number
  job_id?: string
  status?: 'completed' | 'failed' | 'deferred'
  provider_used?: ProviderName | null
  error?: string
}

export const PROVIDER_COOLDOWN_MS = 60_000
/** Billing/account errors (HTTP 402) will not clear on their own, so skip that provider for a day. */
export const PROVIDER_BILLING_COOLDOWN_MS = 24 * 60 * 60 * 1000
/** Finished queue rows older than this are pruned to keep the free-tier database near zero. */
export const ANALYSIS_RETENTION_HOURS = 36

const MAX_CLAIM_ATTEMPTS = 4
const JOB_ID_PATTERN = /^[A-Za-z0-9_-]{1,200}$/

export interface ProcessQueueOptions {
  /** Deterministic rotation override for tests; production uses the serverless-safe counter/time seed. */
  rotationSeed?: number
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    },
  })
}

/** Timing-safe check of the shared worker secret header. */
export function isWorkerAuthorized(request: Request, env: Pick<AnalysisWorkerEnvironment, 'CRON_SECRET'>): boolean {
  const expected = env.CRON_SECRET?.trim()
  if (!expected) return false
  const candidates: string[] = []
  const authorization = request.headers.get('authorization')
  if (authorization?.startsWith('Bearer ')) {
    const token = authorization.slice('Bearer '.length).trim()
    if (token) candidates.push(token)
  }
  const header = request.headers.get('x-cron-secret')
  if (header?.trim()) candidates.push(header.trim())
  if (!candidates.length) return false
  const expectedHash = createHash('sha256').update(expected).digest()
  return candidates.some((candidate) => timingSafeEqual(expectedHash, createHash('sha256').update(candidate).digest()))
}

function serviceHeaders(serviceKey: string, extra: Record<string, string> = {}): Record<string, string> {
  return { apikey: serviceKey, authorization: `Bearer ${serviceKey}`, ...extra }
}

async function readJsonArray(response: Response): Promise<unknown[]> {
  let body: unknown
  try {
    body = await response.json()
  } catch {
    throw new WorkerStoreError('Queue store returned invalid JSON.')
  }
  if (!Array.isArray(body)) throw new WorkerStoreError('Queue store returned an unexpected response shape.')
  return body
}

interface ClaimedJob {
  id: string
  payload: Record<string, unknown>
  /** 0 means the server verified an admin for this job (never set by the client). */
  priority: number
  userId: string | null
  /** Set only by /api/analyze after reading the service-role entitlement row. */
  quotaSource: 'pro' | 'pack' | null
}

function parseClaimedRow(value: unknown, fallbackId: string): ClaimedJob | null {
  if (!isRecord(value)) return null
  const id = typeof value.id === 'string' && JOB_ID_PATTERN.test(value.id) ? value.id : fallbackId
  if (!isRecord(value.payload)) return null
  const payload = value.payload
  if (payload.language !== 'en' && payload.language !== 'ar') return null
  const priority = typeof value.priority === 'number' && Number.isFinite(value.priority) ? value.priority : 2
  const userId = typeof value.user_id === 'string' && value.user_id.trim() ? value.user_id.trim() : null
  const quotaSource = value.quota_source === 'pro' || value.quota_source === 'pack' ? value.quota_source : null
  return { id, payload, priority, userId, quotaSource }
}

interface ProviderHealthRecord {
  status: string
  cooldownUntil: string | null
}

/**
 * Claims and processes at most one pending job. When `targetJobId` is supplied
 * it first tries to claim that exact pending row so a freshly enqueued job is
 * not stuck behind older pending work; if that row is no longer claimable it
 * falls back to the normal priority/FIFO queue order. Returns `{ processed: 0 }`
 * when no pending job can be claimed.
 */
export async function processNextAnalysisJob(
  env: AnalysisWorkerEnvironment,
  fetcher: typeof fetch = fetch,
  targetJobId?: string,
  options: ProcessQueueOptions = {},
): Promise<ProcessQueueSummary> {
  const baseUrl = env.SUPABASE_URL?.trim().replace(/\/$/, '')
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  if (!baseUrl || !serviceKey) throw new WorkerStoreError('Queue worker is not configured.')

  const headers = serviceHeaders(serviceKey)
  const queueUrl = (query: string) => `${baseUrl}/rest/v1/analysis_queue?${query}`
  const healthUrl = (query = '') => `${baseUrl}/rest/v1/provider_health${query ? `?${query}` : ''}`

  const finishGuestUsage = async (candidateId: string, status: 'completed' | 'failed'): Promise<void> => {
    try {
      await fetcher(`${baseUrl}/rest/v1/guest_analysis_usage?job_id=eq.${encodeURIComponent(candidateId)}`, {
        method: 'PATCH',
        headers: { ...headers, 'content-type': 'application/json', prefer: 'return=minimal' },
        body: JSON.stringify({ status, completed_at: new Date().toISOString() }),
        cache: 'no-store',
      })
    } catch {
      /* Usage accounting is best-effort after the job's terminal state is stored. */
    }
  }

  const failInvalidPayload = async (candidateId: string): Promise<ProcessQueueSummary> => {
    const failed = await updateQueueJob(fetcher, queueUrl, headers, candidateId, {
      status: 'failed',
      error_message: 'The queued analysis payload is invalid.',
    })
    if (!failed.ok) throw new WorkerStoreError(`Queue update failed with HTTP ${failed.status}.`)
    await finishGuestUsage(candidateId, 'failed')
    return { processed: 1, job_id: candidateId, status: 'failed', provider_used: null, error: 'The queued analysis payload is invalid.' }
  }

  const claimCandidate = async (candidateId: string, attempts: number): Promise<ClaimedJob | 'invalid' | null> => {
    const claimedAt = new Date().toISOString()
    let claimResponse: Response
    try {
      claimResponse = await fetcher(queueUrl(`id=eq.${encodeURIComponent(candidateId)}&status=eq.pending`), {
        method: 'PATCH',
        headers: { ...headers, 'content-type': 'application/json', prefer: 'return=representation' },
        body: JSON.stringify({ status: 'processing', attempts: attempts + 1, updated_at: claimedAt }),
        cache: 'no-store',
      })
    } catch {
      throw new WorkerStoreError('Queue claim failed.')
    }
    if (!claimResponse.ok) throw new WorkerStoreError(`Queue claim failed with HTTP ${claimResponse.status}.`)
    const claimedRows = await readJsonArray(claimResponse)
    const claimedRow = claimedRows[0]
    if (claimedRow === undefined) return null // Another worker claimed this job first.
    return parseClaimedRow(claimedRow, candidateId) ?? 'invalid'
  }

  // 1. Claim the freshly enqueued job by id first when the caller provides one,
  // then fall back to the normal priority/FIFO scan for older pending work.
  let job: ClaimedJob | null = null
  const targetId = typeof targetJobId === 'string' ? targetJobId.trim() : ''
  if (JOB_ID_PATTERN.test(targetId)) {
    let targetResponse: Response
    try {
      targetResponse = await fetcher(
        queueUrl(`select=*&id=eq.${encodeURIComponent(targetId)}&status=eq.pending&limit=1`),
        { headers, cache: 'no-store' },
      )
    } catch {
      throw new WorkerStoreError('Queue read failed.')
    }
    if (!targetResponse.ok) throw new WorkerStoreError(`Queue read failed with HTTP ${targetResponse.status}.`)
    const targetRows = await readJsonArray(targetResponse)
    const targetRow = targetRows[0]
    if (isRecord(targetRow) && targetRow.id === targetId) {
      const attempts = typeof targetRow.attempts === 'number' && Number.isFinite(targetRow.attempts) ? targetRow.attempts : 0
      const outcome = await claimCandidate(targetId, attempts)
      if (outcome === 'invalid') return failInvalidPayload(targetId)
      if (outcome) job = outcome
    }
  }

  // 2. Pull the next pending job in priority order and claim it atomically.
  for (let attempt = 0; attempt < MAX_CLAIM_ATTEMPTS && !job; attempt += 1) {
    let pendingResponse: Response
    try {
      pendingResponse = await fetcher(
        queueUrl('select=*&status=eq.pending&order=priority.asc,created_at.asc&limit=1'),
        { headers, cache: 'no-store' },
      )
    } catch {
      throw new WorkerStoreError('Queue read failed.')
    }
    if (!pendingResponse.ok) throw new WorkerStoreError(`Queue read failed with HTTP ${pendingResponse.status}.`)
    const pendingRows = await readJsonArray(pendingResponse)
    const candidate = pendingRows[0]
    if (!isRecord(candidate) || typeof candidate.id !== 'string' || !JOB_ID_PATTERN.test(candidate.id)) {
      return { processed: 0 }
    }
    const candidateId = candidate.id
    const attempts = typeof candidate.attempts === 'number' && Number.isFinite(candidate.attempts) ? candidate.attempts : 0
    const outcome = await claimCandidate(candidateId, attempts)
    if (outcome === null) continue
    // The row has a payload that cannot be analysed; fail it explicitly rather than looping forever.
    if (outcome === 'invalid') return failInvalidPayload(candidateId)
    job = outcome
  }
  if (!job) return { processed: 0 }

  const jobId = job.id
  const payload = job.payload as unknown as AnalysisPayload
  const messages: AnalysisMessage[] = buildTacticalAnalysisMessages(payload)

  /**
   * Consume the purchased Pack credit or one Pro monthly analysis exactly once,
   * atomically in Postgres, only after the provider returned a validated
   * structured result. Failed/timed-out providers never call this RPC.
   */
  const consumePaidQuota = async (): Promise<{ ok: boolean; error?: string }> => {
    if (!job.quotaSource) return { ok: true }
    if (!job.userId) return { ok: false, error: 'The paid analysis is missing its account reference.' }
    let response: Response
    try {
      response = await fetcher(`${baseUrl}/rest/v1/rpc/tg_consume_analysis_entitlement`, {
        method: 'POST',
        headers: { ...headers, 'content-type': 'application/json' },
        body: JSON.stringify({ target_user: job.userId }),
        cache: 'no-store',
      })
    } catch {
      return { ok: false, error: 'Analysis quota could not be recorded. Please retry.' }
    }
    if (!response.ok) return { ok: false, error: 'Analysis quota could not be recorded. Please retry.' }
    let body: unknown
    try { body = await response.json() } catch { return { ok: false, error: 'Analysis quota could not be recorded. Please retry.' } }
    if (!isRecord(body) || body.ok !== true) {
      return { ok: false, error: 'You have no remaining analysis credits. Upgrade to Pro or get a 25-analysis Pack to continue.' }
    }
    return { ok: true }
  }

  // 2. Load provider health (advisory; fail open if the table cannot be read).
  const health = new Map<string, ProviderHealthRecord>()
  try {
    const healthResponse = await fetcher(healthUrl('select=provider_name,status,cooldown_until'), { headers, cache: 'no-store' })
    if (healthResponse.ok) {
      const rows = await readJsonArray(healthResponse)
      for (const row of rows) {
        if (!isRecord(row) || typeof row.provider_name !== 'string') continue
        health.set(row.provider_name, {
          status: typeof row.status === 'string' ? row.status : 'active',
          cooldownUntil: typeof row.cooldown_until === 'string' ? row.cooldown_until : null,
        })
      }
    }
  } catch {
    /* Fail open to the configured providers when health data is unavailable. */
  }

  const recordHealth = async (provider: ProviderName, healthy: boolean, error?: string, cooldownMs = PROVIDER_COOLDOWN_MS): Promise<void> => {
    const timestamp = new Date().toISOString()
    const body = healthy
      ? { provider_name: provider, status: 'active', cooldown_until: null, last_error: null, updated_at: timestamp }
      : {
          provider_name: provider,
          status: 'cooldown',
          cooldown_until: new Date(Date.now() + cooldownMs).toISOString(),
          last_error: error ?? 'Provider failed.',
          updated_at: timestamp,
        }
    try {
      await fetcher(healthUrl('on_conflict=provider_name'), {
        method: 'POST',
        headers: {
          ...headers,
          'content-type': 'application/json',
          prefer: 'resolution=merge-duplicates,return=minimal',
        },
        body: JSON.stringify(body),
        cache: 'no-store',
      })
    } catch {
      /* Health updates are best-effort and must never fail an analysis. */
    }
  }

  const registry = buildProviderRegistry(env)
  if (!registry.length) {
    const error = 'No analysis providers are configured.'
    const updated = await updateQueueJob(fetcher, queueUrl, headers, jobId, { status: 'failed', error_message: error })
    if (!updated.ok) throw new WorkerStoreError(`Queue update failed with HTTP ${updated.status}.`)
    await finishGuestUsage(jobId, 'failed')
    return { processed: 1, job_id: jobId, status: 'failed', provider_used: null, error }
  }

  // 3. Try each eligible provider, cooling down failures for 60 seconds
  // (24 hours for HTTP 402 billing errors, which cannot resolve on retry).
  // Primary providers rotate per request; Cloudflare stays the final fallback.
  // Admin Priority jobs (priority 0, set only after server-side verification)
  // always try the strongest healthy provider first; everyone else keeps the
  // existing round-robin distribution across the primary pool.
  const orderedRegistry = job.priority === 0
    ? orderProvidersForAdmin(registry)
    : options.rotationSeed === undefined
      ? orderedProviderRegistry(registry)
      : orderProvidersForRequest(registry, options.rotationSeed)
  const failures: string[] = []
  const skipped: string[] = []
  let attempted = 0
  for (const provider of orderedRegistry) {
    const record = health.get(provider.name)
    if (record?.status === 'cooldown' && record.cooldownUntil) {
      const until = Date.parse(record.cooldownUntil)
      if (Number.isFinite(until) && until > Date.now()) {
        skipped.push(`${provider.name} (cooldown until ${record.cooldownUntil})`)
        continue
      }
    }
    attempted += 1
    let output: TacticalAnalysisOutput
    try {
      output = await requestProviderAnalysis(provider, messages, fetcher, {
        ...(payload.analystMode ? { analystMode: payload.analystMode } : {}),
      })
    } catch (error) {
      const secrets = [provider.apiKey, serviceKey, env.CRON_SECRET ?? '']
      const detail = sanitizeProviderError(error instanceof Error ? error.message : 'Provider request failed.', secrets)
      const status = error instanceof ProviderRequestError ? error.status : null
      // Never swallow provider failures silently: Vercel runtime logs must show
      // which provider failed, its HTTP status and a short sanitized reason.
      console.error(
        `[analysis-worker] job ${jobId} provider ${provider.name} failed` +
          `${status === null ? '' : ` with HTTP ${status}`}: ${detail.slice(0, 300)}`,
      )
      const cooldownMs = error instanceof ProviderRequestError && error.status === 402
        ? PROVIDER_BILLING_COOLDOWN_MS
        : PROVIDER_COOLDOWN_MS
      failures.push(`${provider.name}: ${detail}`)
      await recordHealth(provider.name, false, detail, cooldownMs)
      continue
    }
    await recordHealth(provider.name, true)
    console.info(
      `[analysis-worker] job ${jobId} succeeded with ${provider.name} after ${attempted} attempt(s). ` +
        `Skipped: ${skipped.join(', ') || 'none'}. Failed: ${failures.join(' | ') || 'none'}.`,
    )
    const consumed = await consumePaidQuota()
    if (!consumed.ok) {
      const error = consumed.error ?? 'Analysis quota is exhausted.'
      const failed = await updateQueueJob(fetcher, queueUrl, headers, jobId, { status: 'failed', error_message: error })
      if (!failed.ok) throw new WorkerStoreError(`Queue update failed with HTTP ${failed.status}.`)
      return { processed: 1, job_id: jobId, status: 'failed', provider_used: provider.name, error }
    }
    const updated = await updateQueueJob(fetcher, queueUrl, headers, jobId, {
      status: 'completed',
      result: output,
      provider_used: provider.name,
      error_message: null,
    })
    if (!updated.ok) throw new WorkerStoreError(`Queue update failed with HTTP ${updated.status}.`)
    if (!job.quotaSource) await finishGuestUsage(jobId, 'completed')
    return { processed: 1, job_id: jobId, status: 'completed', provider_used: provider.name }
  }

  if (attempted === 0) {
    console.warn(
      `[analysis-worker] job ${jobId} deferred; every provider is cooling down. Skipped: ${skipped.join(', ') || 'none'}.`,
    )
    // Every configured provider is still cooling down. Release the job back to
    // pending so a later invocation can process it once a provider recovers.
    const updated = await updateQueueJob(fetcher, queueUrl, headers, jobId, { status: 'pending', error_message: null })
    if (!updated.ok) throw new WorkerStoreError(`Queue update failed with HTTP ${updated.status}.`)
    return { processed: 1, job_id: jobId, status: 'deferred', provider_used: null }
  }

  const error = sanitizeProviderError(`All analysis providers failed. ${failures.join(' | ')}`, [serviceKey, env.CRON_SECRET ?? '']).slice(0, 1000)
  console.error(
    `[analysis-worker] job ${jobId} failed on every provider. Skipped: ${skipped.join(', ') || 'none'}. Failed: ${failures.join(' | ')}.`,
  )
  const updated = await updateQueueJob(fetcher, queueUrl, headers, jobId, { status: 'failed', error_message: error })
  if (!updated.ok) throw new WorkerStoreError(`Queue update failed with HTTP ${updated.status}.`)
  await finishGuestUsage(jobId, 'failed')
  return { processed: 1, job_id: jobId, status: 'failed', provider_used: null, error }
}

async function updateQueueJob(
  fetcher: typeof fetch,
  queueUrl: (query: string) => string,
  headers: Record<string, string>,
  jobId: string,
  patch: Record<string, unknown>,
): Promise<Response> {
  return fetcher(queueUrl(`id=eq.${encodeURIComponent(jobId)}`), {
    method: 'PATCH',
    headers: { ...headers, 'content-type': 'application/json', prefer: 'return=minimal' },
    body: JSON.stringify({ ...patch, updated_at: new Date().toISOString() }),
    cache: 'no-store',
  })
}

/** HTTP entry point used by the Vercel function adapter and tests. */
export async function cleanupFinishedAnalysisJobs(
  env: Pick<AnalysisWorkerEnvironment, 'SUPABASE_URL' | 'SUPABASE_SERVICE_ROLE_KEY' | 'CRON_SECRET'>,
  fetcher: typeof fetch = fetch,
  now = Date.now(),
): Promise<boolean> {
  const baseUrl = env.SUPABASE_URL?.trim().replace(/\/$/, '')
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  if (!baseUrl || !serviceKey) return false
  const cutoff = new Date(now - ANALYSIS_RETENTION_HOURS * 60 * 60 * 1000).toISOString()
  try {
    const response = await fetcher(
      `${baseUrl}/rest/v1/analysis_queue?status=in.(completed,failed)&updated_at=lt.${encodeURIComponent(cutoff)}`,
      { method: 'DELETE', headers: serviceHeaders(serviceKey, { prefer: 'return=minimal' }), cache: 'no-store' },
    )
    if (!response.ok) {
      console.error('[worker] analysis_queue cleanup skipped an unavailable store response', { status: response.status })
      return false
    }
    return true
  } catch (error) {
    console.error('[worker] analysis_queue cleanup failed safely', sanitizeProviderError(error instanceof Error ? error.message : String(error), [serviceKey, env.CRON_SECRET ?? '']))
    return false
  }
}

export async function handleProcessQueueRequest(
  request: Request,
  env: AnalysisWorkerEnvironment,
  fetcher: typeof fetch = fetch,
  options: ProcessQueueOptions = {},
): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'POST') return jsonResponse({ error: 'method_not_allowed' }, 405)
  if (!env.CRON_SECRET?.trim()) return jsonResponse({ error: 'worker_not_configured' }, 503)
  if (!isWorkerAuthorized(request, env)) return jsonResponse({ error: 'unauthorized' }, 401)
  if (!env.SUPABASE_URL?.trim() || !env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
    return jsonResponse({ error: 'worker_not_configured' }, 503)
  }
  try {
    // Lightweight, best-effort retention cleanup: a failure here must never stop job processing.
    await cleanupFinishedAnalysisJobs(env, fetcher).catch(() => undefined)
    const summary = await processNextAnalysisJob(env, fetcher, undefined, options)
    return jsonResponse(summary, 200)
  } catch (error) {
    const message = error instanceof WorkerStoreError ? error.message : 'Queue worker failed unexpectedly.'
    return jsonResponse({ error: 'worker_failed', message }, 502)
  }
}
