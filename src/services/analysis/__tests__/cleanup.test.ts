import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  ANALYSIS_RETENTION_HOURS,
  cleanupFinishedAnalysisJobs,
  handleProcessQueueRequest,
} from '../../../../server/analysisWorker'

const BASE = 'https://supabase.example.test'

describe('analysis_queue retention cleanup', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

  it('deletes completed and failed rows older than the configurable 24–48h retention window', async () => {
    expect(ANALYSIS_RETENTION_HOURS).toBeGreaterThanOrEqual(24)
    expect(ANALYSIS_RETENTION_HOURS).toBeLessThanOrEqual(48)
    const now = Date.UTC(2026, 11, 23, 12, 0, 0)
    const fetcher = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response(null, { status: 204 }))
    const ok = await cleanupFinishedAnalysisJobs({ SUPABASE_URL: BASE, SUPABASE_SERVICE_ROLE_KEY: 'service-secret' }, fetcher as unknown as typeof fetch, now)
    expect(ok).toBe(true)
    expect(fetcher).toHaveBeenCalledTimes(1)
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit]
    expect(init.method).toBe('DELETE')
    expect(url).toContain(`${BASE}/rest/v1/analysis_queue?status=in.(completed,failed)&updated_at=lt.`)
    const cutoff = decodeURIComponent(url.split('updated_at=lt.')[1] ?? '')
    expect(cutoff).toBe(new Date(now - ANALYSIS_RETENTION_HOURS * 60 * 60 * 1000).toISOString())
    const headers = new Headers(init.headers)
    expect(headers.get('apikey')).toBe('service-secret')
    expect(headers.get('authorization')).toBe('Bearer service-secret')
  })

  it('logs cleanup failures with secrets redacted and never throws', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const failing = vi.fn(async () => { throw new Error('cleanup failed with service-secret in the text') })
    await expect(cleanupFinishedAnalysisJobs({ SUPABASE_URL: BASE, SUPABASE_SERVICE_ROLE_KEY: 'service-secret' }, failing as unknown as typeof fetch, Date.now())).resolves.toBe(false)
    await expect(cleanupFinishedAnalysisJobs({ SUPABASE_URL: BASE, SUPABASE_SERVICE_ROLE_KEY: 'service-secret' }, vi.fn(async () => new Response('{}', { status: 500 })) as unknown as typeof fetch, Date.now())).resolves.toBe(false)
    expect(log).toHaveBeenCalled()
    expect(JSON.stringify(log.mock.calls)).not.toContain('service-secret')
  })

  it('still processes the queue when the cleanup request fails at the HTTP worker endpoint', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const calls: Array<{ url: string; method: string }> = []
    const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      const method = (init?.method ?? 'GET').toUpperCase()
      calls.push({ url, method })
      if (method === 'DELETE') throw new Error('storage hiccup')
      if (url.includes('/rest/v1/analysis_queue') && method === 'GET') return Response.json([])
      return new Response('unexpected', { status: 500 })
    })
    const response = await handleProcessQueueRequest(
      new Request('https://app.example.test/api/worker/process-queue', { method: 'POST', headers: { authorization: 'Bearer cron-secret' } }),
      { CRON_SECRET: 'cron-secret', SUPABASE_URL: BASE, SUPABASE_SERVICE_ROLE_KEY: 'service-secret' },
      fetcher as unknown as typeof fetch,
    )
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ processed: 0 })
    expect(calls.some((call) => call.method === 'DELETE')).toBe(true)
    expect(calls.some((call) => call.method === 'GET' && call.url.includes('status=eq.pending'))).toBe(true)
  })
})
