import { PRICING, planSummary } from '@/config/pricing'
import type { EarlyAccessReason } from '@/config/earlyAccess'

export interface EarlyAccessCopy {
  titles: Record<EarlyAccessReason, string>
  body: string
  planLabels: Record<'pack' | 'pro', string>
  contactLabel: string
  placeholder: string
  primaryCta: string
  success: string
  alreadyRegistered: string
  refundLink: string
  planLegend: string
  contactHint: string
  submitting: string
  close: string
}

/**
 * Fixed, confident EN/AR copy for the Early Access modal. Prices and analysis
 * limits always come from `src/config/pricing.ts`.
 */
export function earlyAccessCopy(language: 'en' | 'ar'): EarlyAccessCopy {
  const pack = PRICING.pack
  const pro = PRICING.pro
  if (language === 'ar') {
    return {
      titles: {
        quota_reached: 'خلّصت تحليلاتك العميقة المجانية',
        pro_feature: 'ميزة Pro — قيد التجهيز النهائي',
      },
      body: 'الاستوديو وكل أدوات التصميم الأساسية متاحين مجاناً دايماً. باقة Pro حالياً في مرحلة التجهيز النهائية قبل الفتح الرسمي بتقارير PDF جاهزة للّاعبين وحزمة يوم الماتش وأدوات التحليل المتقدمة — اختر الباقة المناسبة لك لتأكيد مكانك في الدخول المبكر بسعر الأعضاء الأوائل:',
      planLabels: {
        pack: planSummary('pack', 'ar'),
        pro: planSummary('pro', 'ar'),
      },
      contactLabel: 'وسيلة التواصل',
      placeholder: 'إيميلك أو رقم واتساب (مثال: +971...)',
      primaryCta: 'احجز مكانك في Early Access',
      success: 'تم تأكيد تسجيلك في الدخول المبكر. المميزات الاحترافية في مرحلة التجهيز النهائية، وبمجرد فتحها هيوصلك رابط التفعيل مباشرة بسعر الأعضاء الأوائل.',
      alreadyRegistered: 'أنت مسجّل بالفعل في الدخول المبكر — مكانك محفوظ. لا حاجة لإعادة التسجيل.',
      refundLink: 'سياسة الاسترجاع',
      planLegend: 'اختر الباقة',
      contactHint: `${pack.analyses} تحليل عميق في باقة الرصيد، و${pro.analyses} تحليل شهرياً في Pro. لا يتم تحصيل أي مبلغ الآن.`,
      submitting: 'جاري الحجز…',
      close: 'إغلاق',
    }
  }
  return {
    titles: {
      quota_reached: "You've used your 3 free deep analyses",
      pro_feature: 'Pro Feature — In Final Release Prep',
    },
    body: 'The core board and standard exports stay free forever. Pro is currently in final preparation before release with print-ready PDF match reports, the full Match Pack, and advanced coaching tools. Choose your preferred plan to reserve founding-member early access:',
    planLabels: {
      pack: planSummary('pack', 'en'),
      pro: planSummary('pro', 'en'),
    },
    contactLabel: 'Contact',
    placeholder: 'Email or WhatsApp (e.g. +44... / +971...)',
    primaryCta: 'Join Early Access',
    success: "Your early access spot is confirmed. Pro features are in final preparation, and you'll receive your activation link directly at founding pricing as soon as access opens.",
    alreadyRegistered: "You're already registered for Early Access — your spot is saved. No need to sign up again.",
    refundLink: 'Refund Policy',
    planLegend: 'Choose a plan',
    contactHint: `${pack.analyses} deep analyses in the Pay-As-You-Go pack or ${pro.analyses} analyses a month with Pro. No payment is collected today.`,
    submitting: 'Reserving…',
    close: 'Close',
  }
}
