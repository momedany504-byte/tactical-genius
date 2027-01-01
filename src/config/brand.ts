/** Product identity and build metadata used across the app shell and documents. */
export const BRAND = {
  name: 'Tactical Genius',
  wordmarkTop: 'TACTICAL',
  wordmarkBottom: 'GENIUS',
  tagline: 'AI-Powered Football Intelligence',
  platformLabel: 'Football Intelligence Platform',
  version: '1.0.11',
} as const

export const APP_DOCUMENT_TITLE = `${BRAND.name} — ${BRAND.platformLabel}`
