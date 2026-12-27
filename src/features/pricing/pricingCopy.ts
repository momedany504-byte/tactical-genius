/**
 * Bilingual copy for the standalone /pricing page.
 *
 * Prices, analysis allowances and plan feature lines are read from
 * `src/config/pricing.ts`, never typed into JSX, so the page cannot drift
 * from the single source of truth used by checkout and entitlements.
 * Payment-processor names never appear in user-facing strings.
 */
import { FREE_PLAN, PLAN_DISPLAY_ORDER, PRICING, planFeatureLines } from '@/config/pricing'
import type { PlanDisplayId } from '@/config/pricing'

export type PricingLanguage = 'en' | 'ar'

export interface PricingPlanCopy {
  id: PlanDisplayId
  name: string
  badge: string
  priceLabel: string
  cadence: string
  blurb: string
  features: readonly string[]
  /** Capabilities this plan does not include; empty for Pro. */
  notIncluded: readonly string[]
  notIncludedLabel: string
  cta: string
  /** Highlighted card treatment for the subscription that includes everything. */
  featured: boolean
}

export interface PricingPageCopy {
  eyebrow: string
  title: string
  subtitle: string
  plansAriaLabel: string
  plans: readonly PricingPlanCopy[]
  cloudNote: string
  footnote: string
  refundTitle: string
  refundNote: string
  backToAppLabel: string
}

export function pricingCopy(language: PricingLanguage): PricingPageCopy {
  const isArabic = language === 'ar'

  const notIncluded = isArabic
    ? ['المزامنة السحابية عبر الأجهزة', 'روابط مشاركة للقراءة فقط']
    : ['Cloud Sync across devices', 'Read-only Share Links']
  const notIncludedLabel = isArabic ? 'غير مشمول' : 'Not included'
  const notIncludedForOutputPlans: readonly string[] = notIncluded

  const plans: Record<PlanDisplayId, PricingPlanCopy> = {
    free: {
      id: 'free',
      name: isArabic ? 'مجاني / ضيف' : `${FREE_PLAN.name} / Guest`,
      badge: isArabic ? 'محلي أولاً' : 'Local-first',
      priceLabel: FREE_PLAN.priceLabel,
      cadence: isArabic ? 'دون اشتراك' : 'no subscription',
      blurb: isArabic
        ? 'مساحة العمل التدريبية المحلية أولاً على هذا الجهاز، وكل ما تحتاجه للبدء.'
        : 'The local-first coaching workspace on this device, with everything you need to start.',
      features: planFeatureLines('free', language),
      notIncluded: notIncludedForOutputPlans,
      notIncludedLabel,
      cta: isArabic ? 'ابدأ مجاناً' : 'Start free',
      featured: false,
    },
    pack: {
      id: 'pack',
      name: isArabic ? 'الدفع حسب الاستخدام' : PRICING.pack.name,
      badge: isArabic ? 'دفعة واحدة' : 'One-time',
      priceLabel: PRICING.pack.priceLabel,
      cadence: isArabic ? 'دفعة واحدة' : PRICING.pack.periodLabel,
      blurb: isArabic
        ? 'باقة رصيد لمرة واحدة للحصول على أدوات مخرجات Pro، دون اشتراك.'
        : 'A one-time credit pack for Pro output tools, without a subscription.',
      features: planFeatureLines('pack', language),
      notIncluded: notIncludedForOutputPlans,
      notIncludedLabel,
      cta: isArabic ? 'اختر الباقة' : 'Choose Pack',
      featured: false,
    },
    pro: {
      id: 'pro',
      name: PRICING.pro.name,
      badge: isArabic ? 'الأكثر شمولاً' : 'Most complete',
      priceLabel: PRICING.pro.priceLabel,
      cadence: isArabic ? 'شهرياً' : `per ${PRICING.pro.periodLabel}`,
      blurb: isArabic
        ? 'تحليلات ذكاء اصطناعي مستمرة ومساحات عمل متزامنة ومشاركة للقراءة فقط.'
        : 'Ongoing AI analyses, synced workspaces and read-only sharing.',
      features: planFeatureLines('pro', language),
      notIncluded: [],
      notIncludedLabel,
      cta: isArabic ? 'اختر Pro' : 'Choose Pro',
      featured: true,
    },
  }

  if (isArabic) {
    return {
      eyebrow: 'الأسعار',
      title: 'الباقات والأسعار',
      subtitle:
        'ابدأ محلياً أولاً مجاناً. اختر باقة رصيد لمرة واحدة للحصول على مخرجات Pro، أو اشترك في Pro للحصول على تحليلات ذكاء اصطناعي شهرية والمزامنة السحابية عبر الأجهزة وروابط المشاركة للقراءة فقط.',
      plansAriaLabel: 'باقات التدريب',
      plans: PLAN_DISPLAY_ORDER.map((id) => plans[id]),
      cloudNote:
        'المزامنة السحابية وروابط المشاركة للقراءة فقط مشمولة فقط في Pro (ولأصحاب صلاحية المالك/المسؤول). وتبقى مساحات العمل المجانية وللضيف وباقة الدفع حسب الاستخدام محلية أولاً، مع تصدير/استيراد JSON للنسخ الاحتياطية.',
      footnote:
        'الأسعار بالدولار الأمريكي. الدفع للباقات المدفوعة متاح: تُحصّل قيمة الباقات المدفوعة عند الدفع، ويتجدد Pro شهرياً حتى تلغيه. ويُبقي الإلغاء وصولك حتى نهاية الفترة المدفوعة الحالية.',
      refundTitle: 'الاسترداد والإلغاء',
      refundNote: 'تخضع الباقات المدفوعة لسياسة الاسترجاع والإلغاء.',
      backToAppLabel: 'العودة إلى التطبيق',
    }
  }

  return {
    eyebrow: 'Pricing',
    title: 'Plans and pricing',
    subtitle:
      'Start local-first for free. Choose a one-time credit pack for Pro outputs, or subscribe to Pro for monthly AI analyses, Cloud Sync and read-only Share Links.',
    plansAriaLabel: 'Coaching plans',
    plans: PLAN_DISPLAY_ORDER.map((id) => plans[id]),
    cloudNote:
      'Cloud Sync and read-only Share Links are included only with Pro (and owner/admin access). Free, Guest and Pack workspaces stay local-first, with JSON export/import for backups.',
    footnote:
      'Prices are in USD. Paid checkout is available: paid plans are billed at checkout, and Pro renews monthly until you cancel. Cancelling keeps access until the end of the current paid period.',
    refundTitle: 'Refunds and cancellations',
    refundNote: 'Paid plans are covered by our Refund & Cancellation Policy.',
    backToAppLabel: 'Back to the app',
  }
}
