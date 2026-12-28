import type { PlanId } from './pricing.js'

export const EARLY_ACCESS_REASONS = ['quota_reached', 'pro_feature'] as const
export type EarlyAccessReason = (typeof EARLY_ACCESS_REASONS)[number]

export const EARLY_ACCESS_PLAN_CHOICES: readonly PlanId[] = ['pack', 'pro']
export const EARLY_ACCESS_CONTACT_MAX = 200

export function normalizeEarlyAccessContact(value: unknown): string {
  return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : ''
}

/**
 * Accepts a valid email address or an international/local phone number that
 * can receive WhatsApp. This is intentionally strict enough to reject filler
 * while allowing the examples shown in the form.
 */
export function isValidEarlyAccessContact(value: unknown): boolean {
  const contact = normalizeEarlyAccessContact(value)
  if (!contact || contact.length > EARLY_ACCESS_CONTACT_MAX) return false
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact)) return true
  const phone = contact.replace(/[\s().-]/g, '')
  return /^\+?\d{7,15}$/.test(phone)
}

export type EarlyAccessErrorCode =
  | 'invalid_contact'
  | 'invalid_request'
  | 'rate_limited'
  | 'not_configured'
  | 'setup_required'
  | 'server_error'
  | 'unavailable'

export function earlyAccessErrorMessage(code: string | null | undefined, language: 'en' | 'ar'): string {
  const messages: Record<EarlyAccessErrorCode, { en: string; ar: string }> = {
    invalid_contact: {
      en: 'Enter a valid email address or WhatsApp number, then try again.',
      ar: 'أدخل بريداً إلكترونياً صحيحاً أو رقم واتساب صحيحاً ثم حاول مرة أخرى.',
    },
    invalid_request: {
      en: 'Check your details and try again.',
      ar: 'راجع بياناتك ثم حاول مرة أخرى.',
    },
    rate_limited: {
      en: 'We received several requests from this device. Please wait a little before trying again.',
      ar: 'وصلتنا عدة طلبات من هذا الجهاز. يُرجى الانتظار قليلاً قبل المحاولة مرة أخرى.',
    },
    not_configured: {
      en: 'Early Access registration is not open yet. Please try again later.',
      ar: 'التسجيل في الدخول المبكر غير متاح بعد. يُرجى المحاولة لاحقاً.',
    },
    setup_required: {
      en: 'Early Access registration is not fully set up yet. Please try again later or contact support.',
      ar: 'التسجيل في الدخول المبكر غير مُهيَّأ بالكامل بعد. يُرجى المحاولة لاحقاً أو التواصل مع الدعم.',
    },
    server_error: {
      en: 'Something went wrong on our side. Please try again in a moment.',
      ar: 'حدث خطأ من جانبنا. يُرجى المحاولة بعد لحظات.',
    },
    unavailable: {
      en: 'Your spot could not be confirmed right now. Please try again in a moment.',
      ar: 'تعذّر تأكيد مكانك الآن. يُرجى المحاولة بعد لحظات.',
    },
  }
  return messages[(code ?? 'unavailable') as EarlyAccessErrorCode]?.[language] ?? messages.unavailable[language]
}
