/**
 * Single source of truth for plans, prices, limits and plan feature copy.
 * No Academy/team tier exists. Checkout price IDs are configured separately
 * through Vite environment variables and are never stored in this file.
 */
export type PlanId = 'pack' | 'pro'
export type PlanBilling = 'one_time' | 'monthly'
export type PlanDisplayId = 'free' | PlanId

export interface PlanConfig {
  id: PlanId
  priceUsd: number
  priceCents: number
  priceLabel: string
  analyses: number
  billing: PlanBilling
  /** Billing period noun used in refund/plan copy. */
  periodLabel: string
  /** Short name used in plan pickers and checkout. */
  name: string
  /** Server-enforced entitlements included with this paid plan. */
  includes: {
    cloudSync: boolean
    shareLinks: boolean
    proOutputs: boolean
    aiUpgrades: boolean
  }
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
    includes: { cloudSync: false, shareLinks: false, proOutputs: true, aiUpgrades: true },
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
    includes: { cloudSync: true, shareLinks: true, proOutputs: true, aiUpgrades: true },
  },
} as const satisfies Record<PlanId, PlanConfig>

/** The free tier is a plan in the UI, but it is never sold or sent to checkout. */
export const FREE_PLAN = {
  id: 'free',
  name: 'Free',
  priceLabel: '$0',
  priceUsd: 0,
  priceCents: 0,
  billing: 'free',
  lifetimeAnalyses: 3,
  periodLabel: 'lifetime',
} as const

export const PLAN_ORDER: readonly PlanId[] = ['pack', 'pro']
export const PLAN_DISPLAY_ORDER: readonly PlanDisplayId[] = ['free', 'pack', 'pro']
export const PRICING_PLANS: readonly PlanConfig[] = PLAN_ORDER.map((id) => PRICING[id])

export function planById(id: string): PlanConfig | null {
  return id === 'pack' || id === 'pro' ? PRICING[id] : null
}

export interface PlanFeatureLine {
  en: string
  ar: string
}

/**
 * Shared plan feature lines. Components must read these instead of repeating
 * prices, limits or entitlement claims in local copy.
 */
export const PLAN_FEATURE_LINES: Record<PlanDisplayId, readonly PlanFeatureLine[]> = {
  free: [
    { en: `${FREE_PLAN.lifetimeAnalyses} lifetime deep AI analyses`, ar: `${FREE_PLAN.lifetimeAnalyses} تحليلات ذكاء اصطناعي عميقة على مدى الاستخدام` },
    { en: 'Core tactical board and squad jersey customization', ar: 'لوحة تكتيكية أساسية وتخصيص أطقم اللاعبين' },
    { en: 'Local-first storage with JSON export/import', ar: 'تخزين محلي أولاً مع تصدير/استيراد JSON' },
  ],
  pack: [
    { en: `${PRICING.pack.analyses} AI analysis credits, one-time`, ar: `${PRICING.pack.analyses} رصيد تحليل بالذكاء الاصطناعي، دفعة واحدة` },
    { en: 'Full Pro output suite and AI analyst upgrades', ar: 'حزمة مخرجات Pro الكاملة وترقيات المحلل الذكي' },
    { en: 'Credits never expire; no recurring subscription', ar: 'الأرصدة لا تنتهي؛ ولا يوجد اشتراك متكرر' },
    { en: 'Local-first storage with JSON export/import', ar: 'تخزين محلي أولاً مع تصدير/استيراد JSON' },
  ],
  pro: [
    { en: `${PRICING.pro.analyses} AI analyses every month`, ar: `${PRICING.pro.analyses} تحليل ذكاء اصطناعي شهرياً` },
    { en: 'Cloud Sync across devices', ar: 'مزامنة سحابية عبر الأجهزة' },
    { en: 'Read-only Share Links', ar: 'روابط مشاركة للقراءة فقط' },
    { en: 'Full Pro outputs and AI analyst upgrades', ar: 'مخرجات Pro الكاملة وترقيات المحلل الذكي' },
  ],
}

export function planFeatureLines(plan: PlanDisplayId, language: 'en' | 'ar'): string[] {
  return PLAN_FEATURE_LINES[plan].map((line) => line[language])
}

/** Localized one-line plan summary shared by pricing/refund/checkout UI. */
export function planSummary(id: PlanId, language: 'en' | 'ar'): string {
  const plan = PRICING[id]
  if (language === 'ar') {
    return id === 'pack'
      ? `باقة الدفع حسب الاستخدام — ${plan.priceLabel} (${plan.analyses} رصيد تحليل + حزمة مخرجات Pro، دون اشتراك)`
      : `Pro — ${plan.priceLabel}/شهر (${plan.analyses} تحليل شهرياً + مزامنة سحابية + روابط مشاركة + جميع مزايا Pro)`
  }
  return id === 'pack'
    ? `${plan.name} — ${plan.priceLabel} (${plan.analyses} AI analysis credits + Pro output suite, no subscription)`
    : `${plan.name} — ${plan.priceLabel}/month (${plan.analyses} analyses/month + Cloud Sync + Share Links + full Pro features)`
}

/** Short label for the credit or monthly allowance attached to a paid plan. */
export function planAnalysesLabel(id: PlanId, language: 'en' | 'ar'): string {
  const plan = PRICING[id]
  if (language === 'ar') return `${plan.analyses} ${id === 'pro' ? 'تحليل شهرياً' : 'رصيد تحليل'}`
  return `${plan.analyses} ${id === 'pro' ? 'analyses / month' : 'AI analysis credits'}`
}
