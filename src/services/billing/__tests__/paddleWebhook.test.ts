import { createHmac } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import { handlePaddleWebhookRequest } from '../../../../server/paddleWebhook'
import { verifyPaddleSignature } from '../../../../server/paddleSignature'

const SECRET = 'paddle-webhook-test-secret'
const BASE = 'https://supabase.example.test'
const USER_ID = '11111111-1111-4111-8111-111111111111'
const PACK_PRICE = 'pri_pack_test'
const PRO_PRICE = 'pri_pro_test'

function sign(rawBody: string, timestamp: number): string {
  return `ts=${timestamp};h1=${createHmac('sha256', SECRET).update(`${timestamp}:${rawBody}`).digest('hex')}`
}

function purchaseEvent(eventId = 'evt_pack_1') {
  return {
    event_id: eventId,
    event_type: 'transaction.completed',
    data: {
      id: `txn_${eventId}`,
      status: 'completed',
      customer_id: 'ctm_1',
      subscription_id: null,
      customer: { email: 'coach@example.test' },
      custom_data: { user_id: USER_ID },
      items: [{ price: { id: PACK_PRICE }, quantity: 1 }],
      details: { totals: { total: 1000, currency_code: 'USD' } },
      created_at: '2026-12-27T10:00:00.000Z',
    },
  }
}

function webhookRequest(payload: unknown, signature: string) {
  return new Request('https://app.example.test/api/paddle-webhook', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'paddle-signature': signature },
    body: JSON.stringify(payload),
  })
}

function env() {
  return {
    SUPABASE_URL: BASE,
    SUPABASE_SERVICE_ROLE_KEY: 'service-secret',
    PADDLE_WEBHOOK_SECRET: SECRET,
    PADDLE_PACK_PRICE_ID: PACK_PRICE,
    PADDLE_PRO_PRICE_ID: PRO_PRICE,
  }
}

describe('Paddle webhook signature verification', () => {
  it('verifies the exact raw body with HMAC-SHA256 and rejects a tampered body or missing secret', () => {
    const rawBody = '{"event_id":"evt_1","event_type":"transaction.completed","data":{}}'
    const timestamp = Math.floor(Date.now() / 1000)
    const header = sign(rawBody, timestamp)
    expect(verifyPaddleSignature({ rawBody, header, secret: SECRET })).toBe(true)
    expect(verifyPaddleSignature({ rawBody: rawBody.replace('evt_1', 'evt_2'), header, secret: SECRET })).toBe(false)
    expect(verifyPaddleSignature({ rawBody, header, secret: '' })).toBe(false)
    expect(verifyPaddleSignature({ rawBody, header: header.replace('h1=', 'h1=00'), secret: SECRET })).toBe(false)
    expect(verifyPaddleSignature({
      rawBody, header, secret: SECRET, toleranceSeconds: 300, now: (timestamp + 1000) * 1000,
    })).toBe(false)
  })

  it('returns 401 for an invalid signature before touching the billing store', async () => {
    const payload = purchaseEvent()
    const rawBody = JSON.stringify(payload)
    const fetchMock = vi.fn()
    const response = await handlePaddleWebhookRequest(
      webhookRequest(payload, sign(rawBody, Math.floor(Date.now() / 1000)).replace(/h1=[0-9a-f]+/, 'h1=' + '0'.repeat(64))),
      env(),
      fetchMock as unknown as typeof fetch,
    )
    expect(response.status).toBe(401)
    expect(await response.json()).toEqual({ error: 'invalid_signature' })
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('Paddle webhook idempotency and server-side updates', () => {
  it('claims a processed event, grants Pack credits once, and ignores a replayed event', async () => {
    const claimed = new Set<string>()
    const rpcBodies: unknown[] = []
    const calls: string[] = []
    const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      const method = init?.method ?? 'GET'
      calls.push(`${method} ${url}`)
      if (url.includes('/rest/v1/processed_events?on_conflict=event_id')) {
        const body = JSON.parse(String(init?.body)) as { event_id: string }
        if (claimed.has(body.event_id)) return Response.json([])
        claimed.add(body.event_id)
        return Response.json([body])
      }
      if (url.includes('/rest/v1/processed_events?event_id=eq.')) return new Response(null, { status: 204 })
      if (url.includes('/rest/v1/billing_transactions?on_conflict=transaction_id')) return new Response(null, { status: 201 })
      if (url.endsWith('/rest/v1/rpc/tg_grant_pack_credits')) {
        rpcBodies.push(JSON.parse(String(init?.body)))
        return Response.json(25)
      }
      return new Response('unexpected', { status: 500 })
    }) as unknown as typeof fetch

    const payload = purchaseEvent()
    const rawBody = JSON.stringify(payload)
    const timestamp = Math.floor(Date.now() / 1000)
    const first = await handlePaddleWebhookRequest(webhookRequest(payload, sign(rawBody, timestamp)), env(), fetcher)
    expect(first.status).toBe(200)
    expect(await first.json()).toMatchObject({ ok: true, handled: true, kind: 'pack_credits' })
    expect(rpcBodies).toEqual([{ p_user_id: USER_ID, p_credits: 25, p_email: 'coach@example.test' }])
    expect(calls.some((line) => line.startsWith('POST') && line.includes('processed_events?on_conflict=event_id'))).toBe(true)
    expect(calls.some((line) => line.includes('billing_transactions?on_conflict=transaction_id'))).toBe(true)

    const replay = await handlePaddleWebhookRequest(webhookRequest(payload, sign(rawBody, timestamp)), env(), fetcher)
    expect(replay.status).toBe(200)
    expect(await replay.json()).toEqual({ ok: true, duplicate: true })
    expect(rpcBodies).toHaveLength(1)
  })
})
