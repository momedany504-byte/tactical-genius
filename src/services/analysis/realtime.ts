import { RealtimeClient } from '@supabase/realtime-js'
import type { RealtimeChannel } from '@supabase/realtime-js'
import { isAnalysisJobStatus } from '@/domain'
import type { AnalysisJobStatus, AnalysisQueueRow } from '@/domain'
import { activeSession, readCloudSession } from '@/services/cloud/client'
import { getCloudConfig } from '@/services/cloud/config'
import { analysisEndpoint } from './client'

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)

/** Thrown when a job-status poll fails with a permanent (4xx) HTTP status. */
export class AnalysisPollError extends Error {
  readonly status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
    this.name = 'AnalysisPollError'
  }
}

/** Validates the transport shape only; the completed result is schema-validated separately. */
export function parseAnalysisQueueRow(value: unknown): AnalysisQueueRow | null {
  if (!isRecord(value)) return null
  if (typeof value.id !== 'string' || !value.id) return null
  if (!isAnalysisJobStatus(value.status)) return null
  const status: AnalysisJobStatus = value.status
  return {
    id: value.id,
    user_id: typeof value.user_id === 'string' ? value.user_id : '',
    ...(isRecord(value.payload) ? { payload: value.payload } : {}),
    priority: typeof value.priority === 'number' && Number.isFinite(value.priority) ? value.priority : 0,
    status,
    provider_used: typeof value.provider_used === 'string' ? value.provider_used : null,
    attempts: typeof value.attempts === 'number' && Number.isFinite(value.attempts) ? value.attempts : 0,
    error_message: typeof value.error_message === 'string' ? value.error_message : null,
    result: value.result && typeof value.result === 'object' && !Array.isArray(value.result) ? value.result as AnalysisQueueRow['result'] : null,
    created_at: typeof value.created_at === 'string' ? value.created_at : '',
    updated_at: typeof value.updated_at === 'string' ? value.updated_at : '',
  }
}

export function canUseAnalysisRealtime(): boolean {
  return Boolean(getCloudConfig() && readCloudSession()?.access_token)
}

/**
 * Reads one queue row for the signed-in caller. The caller's access token is
 * refreshed first when it is near expiry so a long-running job cannot strand
 * polling on an expired bearer token.
 */
export async function fetchAnalysisJob(jobId: string, signal?: AbortSignal): Promise<AnalysisQueueRow | null> {
  const config = getCloudConfig()
  if (!readCloudSession()?.access_token) {
    // Guests poll the same server endpoint that issued their signed device
    // cookie. No account, no Realtime channel and no provider call is involved.
    let response: Response
    try {
      response = await fetch(`${analysisEndpoint()}?job_id=${encodeURIComponent(jobId)}`, {
        headers: { accept: 'application/json' },
        cache: 'no-store',
        credentials: 'include',
        referrerPolicy: 'no-referrer',
        signal,
      })
    } catch {
      throw new Error('The analysis status could not be read.')
    }
    if (response.status === 404) throw new AnalysisPollError('Analysis job not found.', 404)
    if (!response.ok) throw new AnalysisPollError('The analysis status could not be read.', response.status)
    let body: unknown
    try { body = await response.json() } catch { return null }
    return isRecord(body) ? parseAnalysisQueueRow(body.row) : null
  }
  if (!config) return null
  try {
    await activeSession()
  } catch {
    /* Fall through to the stored token; a rejected request surfaces below. */
  }
  const session = readCloudSession()
  if (!session?.access_token) throw new Error('The analysis status could not be read.')
  const response = await fetch(`${config.url}/rest/v1/analysis_queue?id=eq.${encodeURIComponent(jobId)}&select=*`, {
    headers: { apikey: config.anonKey, authorization: `Bearer ${session.access_token}` },
    cache: 'no-store',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    signal,
  })
  if (!response.ok) throw new AnalysisPollError('The analysis status could not be read.', response.status)
  const body: unknown = await response.json()
  if (!Array.isArray(body)) return null
  return parseAnalysisQueueRow(body[0])
}

/** Backwards-compatible alias for the polling read. */
export const fetchAnalysisJobRow = fetchAnalysisJob

export interface AnalysisJobSubscriptionHandlers {
  onRow: (row: AnalysisQueueRow) => void
  onError?: (message: string) => void
  onSubscribed?: () => void
}

/**
 * Subscribes to UPDATE events for exactly one analysis_queue row. RLS lets the
 * signed-in user read only their own job rows. Returns a cleanup function.
 */
export function subscribeToAnalysisJob(jobId: string, handlers: AnalysisJobSubscriptionHandlers): () => void {
  const config = getCloudConfig()
  const session = readCloudSession()
  if (!config || !session?.access_token) {
    handlers.onError?.('Live analysis updates are unavailable; checking for the completed result instead.')
    return () => undefined
  }
  let client: RealtimeClient
  try {
    client = new RealtimeClient(`${config.url.replace(/^http/, 'ws')}/realtime/v1`, {
      params: { apikey: config.anonKey },
      accessToken: async () => readCloudSession()?.access_token ?? null,
    })
  } catch {
    handlers.onError?.('Live analysis updates are unavailable; checking for the completed result instead.')
    return () => undefined
  }
  let active = true
  let channel: RealtimeChannel | null = null
  let auth: Promise<void>
  try {
    auth = client.setAuth(session.access_token)
  } catch {
    handlers.onError?.('Live analysis updates are unavailable; checking for the completed result instead.')
    void client.disconnect().catch(() => undefined)
    return () => undefined
  }
  void auth.then(() => {
    if (!active) return
    const next = client.channel(`analysis-job:${jobId}`, { config: { private: false } })
    channel = next
    next.on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'analysis_queue', filter: `id=eq.${jobId}` },
      (payload) => {
        if (!active) return
        const candidate = isRecord(payload) ? (payload as { new?: unknown }).new : null
        const row = parseAnalysisQueueRow(candidate)
        if (row) handlers.onRow(row)
      },
    )
    next.subscribe((status) => {
      if (!active) return
      if (status === 'SUBSCRIBED') handlers.onSubscribed?.()
      else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        handlers.onError?.('Live analysis updates were interrupted; checking for the completed result instead.')
      }
    })
  }).catch(() => {
    if (active) handlers.onError?.('Live analysis updates are unavailable; checking for the completed result instead.')
  })
  return () => {
    active = false
    const current = channel
    channel = null
    void (current ? client.removeChannel(current) : Promise.resolve('ok')).catch(() => undefined).finally(() => { void client.disconnect().catch(() => undefined) })
  }
}

/** Polling cadence while a job is pending or processing. */
export const ANALYSIS_JOB_POLL_INTERVAL_MS = 2500

export interface AnalysisJobWatchHandlers extends AnalysisJobSubscriptionHandlers {
  /** Reports a transient polling failure; the watch keeps polling. */
  onPollError?: () => void
}

/**
 * Tracks one analysis job until it reaches a terminal status or the caller
 * unsubscribes. Realtime is used for low-latency updates, while a polling
 * fallback starts immediately and repeats every 2.5 seconds even when the
 * Realtime channel subscribes successfully. On `completed` or `failed` the
 * polling timer is cleared and the Realtime channel is removed before the
 * terminal row is delivered, so callers never need to tear the watch down.
 */
export function watchAnalysisJob(jobId: string, handlers: AnalysisJobWatchHandlers): () => void {
  let disposed = false
  let pollTimer: ReturnType<typeof setTimeout> | null = null
  let inFlight: AbortController | null = null
  let unsubscribeRealtime: (() => void) | null = null

  const clearTimer = () => {
    if (pollTimer !== null) {
      clearTimeout(pollTimer)
      pollTimer = null
    }
  }
  const stop = () => {
    if (disposed) return
    disposed = true
    clearTimer()
    inFlight?.abort()
    inFlight = null
    const unsubscribe = unsubscribeRealtime
    unsubscribeRealtime = null
    unsubscribe?.()
  }
  const handleRow = (row: AnalysisQueueRow | null) => {
    if (disposed || !row) return
    if (row.status === 'completed' || row.status === 'failed') {
      stop()
      handlers.onRow(row)
      return
    }
    handlers.onRow(row)
  }
  const scheduleNextPoll = () => {
    if (disposed) return
    clearTimer()
    pollTimer = setTimeout(() => {
      pollTimer = null
      void poll()
    }, ANALYSIS_JOB_POLL_INTERVAL_MS)
  }
  const poll = async () => {
    if (disposed || inFlight) return
    const controller = new AbortController()
    inFlight = controller
    let permanent = false
    try {
      const row = await fetchAnalysisJob(jobId, controller.signal)
      if (!disposed && inFlight === controller) handleRow(row)
    } catch (error) {
      if (!disposed && !controller.signal.aborted) {
        // A 4xx (e.g. invalid_request from a stripped/malformed query) is
        // permanent: stop polling and surface it instead of spinning forever.
        if (error instanceof AnalysisPollError) {
          permanent = error.status >= 400 && error.status < 500
          if (permanent) handlers.onError?.(error.message)
          else handlers.onPollError?.()
        } else {
          handlers.onPollError?.()
        }
      }
    } finally {
      if (inFlight === controller) inFlight = null
      if (!permanent) scheduleNextPoll()
    }
    if (permanent) stop()
  }

  if (readCloudSession()?.access_token) {
    try {
      unsubscribeRealtime = subscribeToAnalysisJob(jobId, {
        onRow: handleRow,
        onError: handlers.onError,
        onSubscribed: () => {
          if (disposed) return
          handlers.onSubscribed?.()
          // Catch anything that finished between enqueue and the socket opening.
          void poll()
        },
      })
    } catch {
      // A Realtime setup failure must never block the polling fallback.
      unsubscribeRealtime = null
      handlers.onError?.('Live analysis updates were unavailable; checking for the completed result instead.')
    }
  }
  if (disposed) {
    const unsubscribe = unsubscribeRealtime
    unsubscribeRealtime = null
    unsubscribe?.()
    return stop
  }
  // Start immediately, regardless of whether Realtime is available or subscribed.
  void poll()
  return stop
}
