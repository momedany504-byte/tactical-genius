import { RealtimeClient } from '@supabase/realtime-js'
import type { RealtimeChannel } from '@supabase/realtime-js'
import { isAnalysisJobStatus } from '@/domain'
import type { AnalysisJobStatus, AnalysisQueueRow } from '@/domain'
import { readCloudSession } from '@/services/cloud/client'
import { getCloudConfig } from '@/services/cloud/config'

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)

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

/** One-shot fetch used as a fallback when the Realtime socket is unavailable. */
export async function fetchAnalysisJobRow(jobId: string, signal?: AbortSignal): Promise<AnalysisQueueRow | null> {
  const config = getCloudConfig()
  const session = readCloudSession()
  if (!config || !session?.access_token) return null
  const response = await fetch(`${config.url}/rest/v1/analysis_queue?id=eq.${encodeURIComponent(jobId)}&select=*`, {
    headers: { apikey: config.anonKey, authorization: `Bearer ${session.access_token}` },
    cache: 'no-store',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    signal,
  })
  if (!response.ok) throw new Error('The analysis status could not be read.')
  const body: unknown = await response.json()
  if (!Array.isArray(body)) return null
  return parseAnalysisQueueRow(body[0])
}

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
  const client = new RealtimeClient(`${config.url.replace(/^http/, 'ws')}/realtime/v1`, {
    params: { apikey: config.anonKey },
    accessToken: async () => readCloudSession()?.access_token ?? null,
  })
  let active = true
  let channel: RealtimeChannel | null = null
  void client.setAuth(session.access_token).then(() => {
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
