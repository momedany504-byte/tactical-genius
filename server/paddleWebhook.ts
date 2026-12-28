/**
 * Verified, idempotent Paddle Billing webhook handler.
 *
 * All state changes use Supabase's service-role key and SQL RPCs. The client
 * never gets to claim Pro status or Pack credits. Paddle-Signature is checked
 * against the raw body before any payload is trusted or any DB call is made.
 */
import { PRICING } from '../src/config/pricing.js'
import { verifyPaddleSignature } from './paddleSignature.js'

export interface PaddleWebhookEnvironment {
  SUPABASE_URL?: string
  SUPABASE_SERVICE_ROLE_KEY?: string
  PADDLE_WEBHOOK_SECRET?: string
  PADDLE_PACK_PRICE_ID?: string
  PADDLE_PRO_PRICE_ID?: string
}

type JsonRecord = Record<string, unknown>

export interface PaddleWebhookOutcome {
  handled: boolean
  duplicate?: boolean
  kind:
    | 'pack_credits'
    | 'pro_subscription'
    | 'pending_pack_credits'
    | 'pending_pro_subscription'
    | 'transaction_logged'
    | 'ignored'
    | 'duplicate'
  user_id?: string | null
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const PRO_STATUSES = new Set(['active', 'trialing', 'past_due', 'canceled', 'paused'])

const isRecord = (value: unknown): value is JsonRecord =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    },
  })
}

function serviceHeaders(serviceKey: string, extra: Record<string, string> = {}): Record<string, string> {
  return { apikey: serviceKey, authorization: `Bearer ${serviceKey}`, ...extra }
}

function customData(data: JsonRecord): JsonRecord {
  return isRecord(data.custom_data) ? data.custom_data : {}
}

export function paddleEventUserId(data: JsonRecord): string | null {
  const custom = customData(data)
  const candidate = custom.user_id ?? custom.userId ?? custom.auth_user_id
  return typeof candidate === 'string' && UUID.test(candidate.trim()) ? candidate.trim() : null
}

export function paddleEventEmail(data: JsonRecord): string | null {
  const customer = isRecord(data.customer) ? data.customer : {}
  const details = isRecord(data.details) ? data.details : {}
  const billingDetails = isRecord(details.billing_details) ? details.billing_details : {}
  const directBillingDetails = isRecord(data.billing_details) ? data.billing_details : {}
  return (
    text(customer.email) ??
    text(data.customer_email) ??
    text(data.email) ??
    text(billingDetails.email) ??
    text(directBillingDetails.email) ??
    null
  )
}

/** Buyer email normalized exactly like the SQL pending-entitlement key. */
export function normalizePaddleEmail(value: unknown): string | null {
  const email = text(value)?.toLowerCase().replace(/\s+/g, '')
  return email && email.includes('@') && email.length <= 320 ? email : null
}

/** Every line-item price id in Paddle's transaction/subscription payload shapes. */
export function paddleEventPriceIds(data: JsonRecord): string[] {
  const ids: string[] = []
  const items = Array.isArray(data.items) ? data.items : []
  for (const item of items) {
    if (!isRecord(item)) continue
    const price = isRecord(item.price) ? item.price : {}
    for (const candidate of [price.id, item.price_id, item.priceId]) {
      if (typeof candidate === 'string' && candidate.trim()) ids.push(candidate.trim())
    }
  }
  for (const candidate of [data.price_id, data.priceId, isRecord(data.price) ? data.price.id : null]) {
    if (typeof candidate === 'string' && candidate.trim()) ids.push(candidate.trim())
  }
  return [...new Set(ids)]
}

function parseDate(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) return null
  const time = Date.parse(value)
  return Number.isFinite(time) ? new Date(time).toISOString() : null
}

function subscriptionPeriod(data: JsonRecord): { start: string | null; end: string | null } {
  const period = isRecord(data.current_billing_period) ? data.current_billing_period : {}
  return {
    start: parseDate(period.starts_at ?? period.start ?? data.current_period_start),
    end: parseDate(period.ends_at ?? period.end ?? data.current_period_end ?? data.next_billed_at),
  }
}

async function postRpc(
  env: PaddleWebhookEnvironment,
  name: string,
  body: JsonRecord,
  fetcher: typeof fetch,
): Promise<unknown> {
  const baseUrl = env.SUPABASE_URL?.trim().replace(/\/$/, '')
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  if (!baseUrl || !serviceKey) throw new Error('Billing store is not configured.')
  const response = await fetcher(`${baseUrl}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: serviceHeaders(serviceKey, { 'content-type': 'application/json', prefer: 'return=representation' }),
    body: JSON.stringify(body),
    cache: 'no-store',
  })
  if (!response.ok) throw new Error(`Billing RPC ${name} failed with HTTP ${response.status}.`)
  let parsed: unknown = null
  try { parsed = await response.json() } catch { /* Some RPCs return an empty body. */ }
  return parsed
}

async function logTransaction(
  env: PaddleWebhookEnvironment,
  fetcher: typeof fetch,
  data: JsonRecord,
  userId: string | null,
  priceId: string | null,
): Promise<void> {
  const baseUrl = env.SUPABASE_URL?.trim().replace(/\/$/, '')
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  const transactionId = text(data.id)
  if (!baseUrl || !serviceKey || !transactionId) return
  const totals = isRecord(data.details) && isRecord(data.details.totals) ? data.details.totals : {}
  const amount = typeof totals.total === 'number' && Number.isFinite(totals.total) ? Math.trunc(totals.total) : null
  const currency = text(totals.currency_code) ?? text(data.currency_code)
  const response = await fetcher(`${baseUrl}/rest/v1/billing_transactions?on_conflict=transaction_id`, {
    method: 'POST',
    headers: serviceHeaders(serviceKey, {
      'content-type': 'application/json',
      prefer: 'resolution=merge-duplicates,return=minimal',
    }),
    body: JSON.stringify({
      transaction_id: transactionId,
      user_id: userId,
      customer_id: text(data.customer_id),
      subscription_id: text(data.subscription_id),
      price_id: priceId,
      status: text(data.status) ?? 'completed',
      amount,
      currency,
      created_at: parseDate(data.created_at) ?? new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }),
    cache: 'no-store',
  })
  if (!response.ok) throw new Error(`Transaction log failed with HTTP ${response.status}.`)
}

interface NormalizedEvent {
  eventId: string
  eventType: string
  data: JsonRecord
}

function normalizeEvent(value: unknown): NormalizedEvent | null {
  if (!isRecord(value) || !isRecord(value.data)) return null
  const eventId = text(value.event_id)
  const eventType = text(value.event_type)
  if (!eventId || !eventType) return null
  return { eventId, eventType, data: value.data }
}

function subscriptionStatusFor(eventType: string, data: JsonRecord): string {
  const status = text(data.status)?.toLowerCase()
  if (status && PRO_STATUSES.has(status)) return status
  if (eventType === 'subscription.activated') return 'active'
  if (eventType === 'subscription.canceled') return 'canceled'
  if (eventType === 'subscription.past_due') return 'past_due'
  return 'active'
}

/**
 * Applies one normalized event. Mutating RPCs are idempotent by transaction id
 * where needed; `markMutated` lets the HTTP wrapper avoid releasing an event
 * claim after a side effect already succeeded.
 */
export async function processPaddleEvent(
  eventValue: unknown,
  env: PaddleWebhookEnvironment,
  fetcher: typeof fetch = fetch,
  markMutated?: () => void,
): Promise<PaddleWebhookOutcome> {
  const event = normalizeEvent(eventValue)
  if (!event) return { handled: false, kind: 'ignored' }
  const { eventType, data } = event
  const userId = paddleEventUserId(data)
  const email = normalizePaddleEmail(paddleEventEmail(data))
  const priceIds = paddleEventPriceIds(data)
  const packPrice = env.PADDLE_PACK_PRICE_ID?.trim() || ''
  const proPrice = env.PADDLE_PRO_PRICE_ID?.trim() || ''
  const matchesPack = Boolean(packPrice) && priceIds.includes(packPrice)
  const matchesPro = Boolean(proPrice) && priceIds.includes(proPrice)

  if (eventType === 'transaction.completed') {
    // A verified purchase without an auth user is normal in the pay-first flow:
    // the entitlement is keyed by the normalized email Paddle collected.
    if (!userId && !email) {
      console.warn(`[paddle-webhook] ${event.eventId} transaction.completed has no user id or customer email; cannot link entitlement.`)
      return { handled: false, kind: 'ignored' }
    }
    const priceId = matchesPack ? packPrice : matchesPro ? proPrice : priceIds[0] ?? null
    // Log first. Its primary key makes a retry harmless if a later RPC fails.
    await logTransaction(env, fetcher, data, userId, priceId)
    if (matchesPack) {
      if (userId) {
        await postRpc(env, 'tg_grant_pack_credits', {
          p_user_id: userId,
          p_credits: PRICING.pack.analyses,
          p_email: email,
        }, fetcher)
      } else {
        await postRpc(env, 'tg_grant_pending_pack_credits', {
          p_email: email,
          p_credits: PRICING.pack.analyses,
        }, fetcher)
      }
      markMutated?.()
      return {
        handled: true,
        kind: userId ? 'pack_credits' : 'pending_pack_credits',
        user_id: userId,
      }
    }
    if (matchesPro || text(data.subscription_id)) {
      // Guests have no account to attach to yet. Apply the Pro state to the
      // pending row now (the subscription.activated event that follows will
      // refresh its billing period), so even an out-of-order webhook links it.
      if (!userId && matchesPro && email) {
        const subscriptionId = text(data.subscription_id)
        if (subscriptionId) {
          await postRpc(env, 'tg_apply_pending_pro_subscription', {
            p_email: email,
            p_subscription_id: subscriptionId,
            p_customer_id: text(data.customer_id),
            p_status: subscriptionStatusFor(eventType, data),
            p_period_start: null,
            p_period_end: null,
            p_monthly_limit: PRICING.pro.analyses,
          }, fetcher)
          markMutated?.()
          return { handled: true, kind: 'pending_pro_subscription', user_id: null }
        }
      }
      return { handled: true, kind: 'transaction_logged', user_id: userId }
    }
    return { handled: true, kind: 'transaction_logged', user_id: userId }
  }

  if (eventType === 'subscription.activated' || eventType === 'subscription.updated'
    || eventType === 'subscription.canceled' || eventType === 'subscription.past_due') {
    if (!userId && !email) {
      console.warn(`[paddle-webhook] ${event.eventId} ${eventType} has no user id or customer email; cannot link entitlement.`)
      return { handled: false, kind: 'ignored' }
    }
    // If line items are present they must be the server-configured Pro price.
    // Cancellation/status events may omit line items; Paddle's signature and
    // event type still authenticate the state change.
    if (priceIds.length > 0 && proPrice && !matchesPro) return { handled: false, kind: 'ignored' }
    const subscriptionId = text(data.id) ?? text(data.subscription_id)
    if (!subscriptionId) return { handled: false, kind: 'ignored' }
    const status = subscriptionStatusFor(eventType, data)
    const period = subscriptionPeriod(data)
    const subscriptionCustomerId = text(data.customer_id)
    if (userId) {
      await postRpc(env, 'tg_apply_pro_subscription', {
        p_user_id: userId,
        p_subscription_id: subscriptionId,
        p_customer_id: subscriptionCustomerId,
        p_status: status,
        p_period_start: period.start,
        p_period_end: period.end,
        p_monthly_limit: PRICING.pro.analyses,
        p_email: email,
      }, fetcher)
    } else {
      await postRpc(env, 'tg_apply_pending_pro_subscription', {
        p_email: email,
        p_subscription_id: subscriptionId,
        p_customer_id: subscriptionCustomerId,
        p_status: status,
        p_period_start: period.start,
        p_period_end: period.end,
        p_monthly_limit: PRICING.pro.analyses,
      }, fetcher)
    }
    markMutated?.()
    return {
      handled: true,
      kind: userId ? 'pro_subscription' : 'pending_pro_subscription',
      user_id: userId,
    }
  }

  return { handled: false, kind: 'ignored' }
}

async function claimEvent(
  env: PaddleWebhookEnvironment,
  fetcher: typeof fetch,
  event: NormalizedEvent,
): Promise<'claimed' | 'duplicate'> {
  const baseUrl = env.SUPABASE_URL?.trim().replace(/\/$/, '')
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  if (!baseUrl || !serviceKey) throw new Error('Billing store is not configured.')
  const response = await fetcher(`${baseUrl}/rest/v1/processed_events?on_conflict=event_id`, {
    method: 'POST',
    headers: serviceHeaders(serviceKey, {
      'content-type': 'application/json',
      prefer: 'resolution=ignore-duplicates,return=representation',
    }),
    body: JSON.stringify({
      event_id: event.eventId,
      event_type: event.eventType,
      status: 'processing',
    }),
    cache: 'no-store',
  })
  if (!response.ok) throw new Error(`Event claim failed with HTTP ${response.status}.`)
  let body: unknown
  try { body = await response.json() } catch { throw new Error('Event claim returned invalid JSON.') }
  if (!Array.isArray(body)) throw new Error('Event claim returned an unexpected shape.')
  return body.length === 0 ? 'duplicate' : 'claimed'
}

async function finishEvent(
  env: PaddleWebhookEnvironment,
  fetcher: typeof fetch,
  event: NormalizedEvent,
  outcome: PaddleWebhookOutcome,
): Promise<void> {
  const baseUrl = env.SUPABASE_URL?.trim().replace(/\/$/, '')
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  if (!baseUrl || !serviceKey) throw new Error('Billing store is not configured.')
  const response = await fetcher(`${baseUrl}/rest/v1/processed_events?event_id=eq.${encodeURIComponent(event.eventId)}`, {
    method: 'PATCH',
    headers: serviceHeaders(serviceKey, { 'content-type': 'application/json', prefer: 'return=minimal' }),
    body: JSON.stringify({
      status: 'processed',
      processed_at: new Date().toISOString(),
      user_id: outcome.user_id ?? null,
      transaction_id: text(event.data.id) ?? null,
    }),
    cache: 'no-store',
  })
  if (!response.ok) throw new Error(`Event completion failed with HTTP ${response.status}.`)
}

async function releaseEvent(
  env: PaddleWebhookEnvironment,
  fetcher: typeof fetch,
  event: NormalizedEvent,
): Promise<void> {
  const baseUrl = env.SUPABASE_URL?.trim().replace(/\/$/, '')
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  if (!baseUrl || !serviceKey) return
  try {
    await fetcher(`${baseUrl}/rest/v1/processed_events?event_id=eq.${encodeURIComponent(event.eventId)}`, {
      method: 'DELETE',
      headers: serviceHeaders(serviceKey, { prefer: 'return=minimal' }),
      cache: 'no-store',
    })
  } catch {
    /* The retry will be de-duplicated; billing operations themselves are idempotent. */
  }
}

export async function handlePaddleWebhookRequest(
  request: Request,
  env: PaddleWebhookEnvironment,
  fetcher: typeof fetch = fetch,
): Promise<Response> {
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)
  if (!env.PADDLE_WEBHOOK_SECRET?.trim()) return json({ error: 'webhook_not_configured' }, 503)
  const rawBody = await request.text()
  if (!verifyPaddleSignature({
    rawBody,
    header: request.headers.get('paddle-signature'),
    secret: env.PADDLE_WEBHOOK_SECRET,
  })) {
    return json({ error: 'invalid_signature' }, 401)
  }
  let payload: unknown
  try { payload = JSON.parse(rawBody) } catch { return json({ error: 'invalid_json' }, 400) }
  const event = normalizeEvent(payload)
  if (!event) return json({ error: 'invalid_event' }, 400)
  if (!env.SUPABASE_URL?.trim() || !env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
    return json({ error: 'webhook_not_configured' }, 503)
  }

  let duplicate: boolean
  try {
    duplicate = (await claimEvent(env, fetcher, event)) === 'duplicate'
  } catch {
    return json({ error: 'billing_store_unavailable' }, 502)
  }
  if (duplicate) return json({ ok: true, duplicate: true })

  let mutated = false
  try {
    const outcome = await processPaddleEvent(payload, env, fetcher, () => { mutated = true })
    await finishEvent(env, fetcher, event, outcome)
    return json({ ok: true, received: true, handled: outcome.handled, kind: outcome.kind })
  } catch {
    if (!mutated) await releaseEvent(env, fetcher, event)
    return json({ error: 'webhook_processing_failed' }, 502)
  }
}
