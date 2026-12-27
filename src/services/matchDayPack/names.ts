import type { PackLanguage } from './copy'

export type PackExportKind = 'report' | 'comparison' | 'player-card' | 'brief'
export type PackExportExtension = 'pdf' | 'png' | 'txt'

const FALLBACK_SLUGS: Record<PackLanguage, Record<PackExportKind, string>> = {
  en: {
    report: 'match-day-report',
    comparison: 'tactical-comparison',
    'player-card': 'player-card',
    brief: 'whatsapp-brief',
  },
  ar: {
    report: 'تقرير-يوم-المباراة',
    comparison: 'مقارنة-تكتيكية',
    'player-card': 'بطاقة-لاعب',
    brief: 'ملخص-واتساب',
  },
}

/** Lowercase, filesystem-safe slug that still preserves Arabic letters and digits. */
export function sanitizePackSlug(title: string): string {
  return title
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\u0600-\u06FF]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64)
    .replace(/-+$/g, '')
}

/** Stable, collision-resistant-enough download name with a localized fallback. */
export function matchDayPackFilename(
  kind: PackExportKind,
  title: string,
  language: PackLanguage,
  extension: PackExportExtension,
  options: { timestamp?: number } = {},
): string {
  const slug = sanitizePackSlug(title) || FALLBACK_SLUGS[language][kind]
  const timestamp = options.timestamp ?? Date.now()
  return `${slug}-${timestamp}.${extension}`
}
