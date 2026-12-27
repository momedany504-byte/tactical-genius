/**
 * Single source of truth for plans and prices. No Academy/team tier exists.
 * Prices are intentionally represented in USD for display and in cents for
 * any future checkout integration.
 */
export type PlanId = 'pack' | 'pro'
export type PlanBilling = 'one_time' | 'monthly'

export interface PlanConfig {
  id: PlanId
  priceUsd: number
  priceCents: number
  priceLabel: string
  analyses: number
  billing: PlanBilling
  /** Billing period noun used in refund/plan copy. */
  periodLabel: string
  /** Short name used in the Early Access plan picker. */
  name: string
}

export const PRICING = {
  pack: {
    id: 'pack',
    priceUsd: 10,
    priceCents: 1000,
    priceLabel: '$10',
    analyses: 25,
    billing: 'one_time',
    periodLabel: 'one-time',
    name: 'Pay-As-You-Go',
  },
  pro: {
    id: 'pro',
    priceUsd: 12,
    priceCents: 1200,
    priceLabel: '$12',
    analyses: 50,
    billing: 'monthly',
    periodLabel: 'month',
    name: 'Pro',
  },
} as const satisfies Record<PlanId, PlanConfig>

export const PLAN_ORDER: readonly PlanId[] = ['pack', 'pro']
export const PRICING_PLANS: readonly PlanConfig[] = PLAN_ORDER.map((id) => PRICING[id])

export function planById(id: string): PlanConfig | null {
  return id === 'pack' || id === 'pro' ? PRICING[id] : null
}

/** Localized one-line plan summary shared by Early Access and Refund UI. */
export function planSummary(id: PlanId, language: 'en' | 'ar'): string {
  const plan = PRICING[id]
  if (language === 'ar') {
    return id === 'pack'
      ? `باقة رصيد — ${plan.priceLabel} (${plan.analyses} تحليل + كل مميزات Pro بدون اشتراك)`
      : `اشتراك Pro — ${plan.priceLabel}/شهر (${plan.analyses} تحليل + كل مميزات Pro)`
  }
  return id === 'pack'
    ? `${plan.name} — ${plan.priceLabel} (${plan.analyses} analyses + all Pro features, no subscription)`
    : `${plan.name} — ${plan.priceLabel}/month (${plan.analyses} analyses + all Pro features)`
}
