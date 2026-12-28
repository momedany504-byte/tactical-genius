/**
 * Paddle.js overlay checkout loader (client only). Public checkout settings
 * come from VITE_PADDLE_* variables; entitlement is never granted here. The
 * server webhook is the only component allowed to write credits/Pro status.
 */
import { checkoutPriceId, getPaddlePublicConfig } from '@/config/billing'
import type { CheckoutPlanId, PaddlePublicConfig } from '@/config/billing'

export const PADDLE_SCRIPT_URL = 'https://cdn.paddle.com/paddle/v2/paddle.js'

export interface PaddleEvent {
  name?: string
  type?: string
  data?: unknown
}

interface PaddleCheckoutOptions {
  items: Array<{ priceId: string; quantity: number }>
  customer?: { email?: string }
  customData?: Record<string, unknown>
  settings?: {
    displayMode?: 'overlay' | 'inline'
    theme?: 'light' | 'dark'
    locale?: string
    successUrl?: string
  }
}

export interface PaddleClient {
  Initialize(options: {
    token: string
    environment?: 'sandbox'
    eventCallback?: (event: PaddleEvent) => void
  }): void
  Checkout: {
    open(options: PaddleCheckoutOptions): void
    close?(): void
  }
}

declare global {
  interface Window {
    Paddle?: PaddleClient
  }
}

export class PaddleCheckoutError extends Error {
  readonly code: 'not_configured' | 'price_not_configured' | 'load_failed' | 'open_failed'
  constructor(code: PaddleCheckoutError['code'], message: string) {
    super(message)
    this.name = 'PaddleCheckoutError'
    this.code = code
  }
}

let scriptPromise: Promise<PaddleClient> | null = null
let initializedToken: string | null = null
const eventListeners = new Set<(event: PaddleEvent) => void>()

function notify(event: PaddleEvent): void {
  for (const listener of [...eventListeners]) listener(event)
}

/** Lazily injects Paddle.js (only after an explicit checkout action). */
export function loadPaddleClient(scriptUrl = PADDLE_SCRIPT_URL): Promise<PaddleClient> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new PaddleCheckoutError('load_failed', 'Checkout is not available in this environment.'))
  }
  if (window.Paddle) return Promise.resolve(window.Paddle)
  if (scriptPromise) return scriptPromise
  scriptPromise = new Promise<PaddleClient>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${scriptUrl}"]`)
    const script = existing ?? document.createElement('script')
    let settled = false
    const finish = (ok: boolean) => {
      if (settled) return
      settled = true
      window.clearTimeout(timeout)
      if (ok && window.Paddle) resolve(window.Paddle)
      else {
        scriptPromise = null
        reject(new PaddleCheckoutError('load_failed', 'Checkout could not be loaded. Check your connection and try again.'))
      }
    }
    const timeout = window.setTimeout(() => finish(false), 12_000)
    if (existing) {
      if (window.Paddle) finish(true)
      else existing.addEventListener('load', () => finish(true), { once: true })
      existing.addEventListener('error', () => finish(false), { once: true })
      return
    }
    script.src = scriptUrl
    script.async = true
    script.dataset.tgPaddle = 'true'
    script.addEventListener('load', () => finish(true), { once: true })
    script.addEventListener('error', () => finish(false), { once: true })
    document.head.appendChild(script)
  })
  return scriptPromise
}

function initializePaddle(paddle: PaddleClient, config: PaddlePublicConfig): void {
  if (initializedToken === config.clientToken) return
  paddle.Initialize({
    token: config.clientToken,
    ...(config.environment === 'sandbox' ? { environment: 'sandbox' as const } : {}),
    eventCallback: notify,
  })
  initializedToken = config.clientToken
}

/** Test-only: reset loader/init state between unit tests. */
export function resetPaddleClientForTests(): void {
  scriptPromise = null
  initializedToken = null
  eventListeners.clear()
}

export interface OpenPaddleCheckoutInput {
  plan: CheckoutPlanId
  /** Present for signed-in buyers; omitted for the pay-first guest flow. */
  userId?: string
  email?: string | null
  language: 'en' | 'ar'
  onEvent?: (event: PaddleEvent) => void
}

/**
 * Opens Paddle's overlay checkout for one server-configured price. The auth
 * user id and email are passed so webhooks can match the exact Supabase
 * account even when the checkout is opened in a different browser session.
 */
export async function openPaddleCheckout(input: OpenPaddleCheckoutInput): Promise<{ close: () => void }> {
  const config = getPaddlePublicConfig()
  if (!config) throw new PaddleCheckoutError('not_configured', 'Checkout is not configured on this deployment.')
  const priceId = checkoutPriceId(config, input.plan)
  if (!priceId) throw new PaddleCheckoutError('price_not_configured', 'This plan is not available at checkout yet.')
  const userId = input.userId?.trim() ?? ''
  let paddle: PaddleClient
  try {
    paddle = await loadPaddleClient()
    initializePaddle(paddle, config)
  } catch (error) {
    if (error instanceof PaddleCheckoutError) throw error
    throw new PaddleCheckoutError('load_failed', 'Checkout could not be loaded. Check your connection and try again.')
  }
  const listener = (event: PaddleEvent) => { input.onEvent?.(event) }
  eventListeners.add(listener)
  const cleanup = () => { eventListeners.delete(listener) }
  try {
    const origin = typeof window !== 'undefined' ? window.location.origin : ''
    const successPath = userId
      ? `/workspace?checkout=success&plan=${input.plan}`
      : `/activate-account?plan=${input.plan}`
    paddle.Checkout.open({
      items: [{ priceId, quantity: 1 }],
      customData: {
        ...(userId ? { user_id: userId } : {}),
        ...(input.email ? { email: input.email } : {}),
      },
      ...(input.email ? { customer: { email: input.email } } : {}),
      settings: {
        displayMode: 'overlay',
        theme: 'dark',
        locale: input.language === 'ar' ? 'ar' : 'en',
        ...(origin ? { successUrl: `${origin}${successPath}` } : {}),
      },
    })
  } catch {
    cleanup()
    throw new PaddleCheckoutError('open_failed', 'Checkout could not be opened. Please try again in a moment.')
  }
  return {
    close: () => {
      cleanup()
      try { paddle.Checkout.close?.() } catch { /* The overlay may already be closed. */ }
    },
  }
}

/** Normalized event names for both Paddle.js event spelling variants. */
export function paddleEventName(event: PaddleEvent | null | undefined): string {
  const raw = typeof event?.name === 'string' ? event.name : typeof event?.type === 'string' ? event.type : ''
  return raw.toLowerCase().replace(/_/g, '.').replace(/-/g, '.')
}

export function isPaddleCompletionEvent(event: PaddleEvent | null | undefined): boolean {
  const name = paddleEventName(event)
  return name.includes('completed') || name.includes('payment.success')
}

export function isPaddleClosedEvent(event: PaddleEvent | null | undefined): boolean {
  const name = paddleEventName(event)
  return name.includes('closed') || name.includes('cancelled') || name.includes('canceled')
}
