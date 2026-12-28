/**
 * Client-safe checkout configuration. Only Paddle's public client token and
 * price IDs belong here; webhook secrets and price IDs used to verify server
 * events live exclusively in server environment variables.
 */
export type PaddleEnvironment = 'sandbox' | 'production'
export type CheckoutPlanId = 'pack' | 'pro'

export interface PaddlePublicConfig {
  clientToken: string
  environment: PaddleEnvironment
  priceIds: Partial<Record<CheckoutPlanId, string>>
}

export const PADDLE_CLIENT_ENV_KEYS = {
  clientToken: 'VITE_PADDLE_CLIENT_TOKEN',
  environment: 'VITE_PADDLE_ENV',
  packPriceId: 'VITE_PADDLE_PRICE_ID_PACK_25',
  proPriceId: 'VITE_PADDLE_PRICE_ID_PRO_MONTHLY',
} as const

type EnvRecord = Record<string, string | boolean | undefined>

function readPaddleEnv(): EnvRecord {
  const viteEnv = import.meta.env as unknown as EnvRecord | undefined
  if (viteEnv) return viteEnv
  if (typeof process !== 'undefined' && process.env) return process.env as unknown as EnvRecord
  return {}
}

function clean(value: string | boolean | undefined): string {
  return typeof value === 'string' ? value.trim() : ''
}

/**
 * Pure parser used by both the Vite build and tests. Checkout is disabled when
 * any required public setting is missing; paid UI then falls back to the
 * existing Early Access reservation flow instead of pretending payment works.
 */
export function paddlePublicConfigFrom(env?: EnvRecord): PaddlePublicConfig | null {
  const values = env ?? readPaddleEnv()
  const clientToken = clean(values[PADDLE_CLIENT_ENV_KEYS.clientToken])
  const rawEnvironment = clean(values[PADDLE_CLIENT_ENV_KEYS.environment]).toLowerCase()
  const environment = rawEnvironment === 'production' ? 'production' : rawEnvironment === 'sandbox' ? 'sandbox' : null
  if (!clientToken || !environment) return null
  const pack = clean(values[PADDLE_CLIENT_ENV_KEYS.packPriceId])
  const pro = clean(values[PADDLE_CLIENT_ENV_KEYS.proPriceId])
  if (!pack && !pro) return null
  return {
    clientToken,
    environment,
    priceIds: { ...(pack ? { pack } : {}), ...(pro ? { pro } : {}) },
  }
}

export function getPaddlePublicConfig(): PaddlePublicConfig | null {
  return paddlePublicConfigFrom()
}

/** True when live overlay checkout is configured (at least one purchasable plan). */
export function isCheckoutConfigured(): boolean {
  return getPaddlePublicConfig() !== null
}

export function checkoutPriceId(config: PaddlePublicConfig | null, plan: CheckoutPlanId): string | null {
  return config?.priceIds[plan] ?? null
}

/** Public checkout URL for a plan, used by the standalone pricing page. */
export function canCheckoutPlan(plan: CheckoutPlanId): boolean {
  return checkoutPriceId(getPaddlePublicConfig(), plan) !== null
}
