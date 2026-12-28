import { useEffect } from 'react'
import { APP_DOCUMENT_TITLE, BRAND } from '@/config/brand'
import { translate, useLanguage } from '@/services/localization'

/**
 * Keeps the browser tab title in sync with the active route AND the active
 * language. Document `<title>` text sits outside <body>, so the shared
 * LocalizedContent DOM observer cannot translate it; resolving it here makes
 * the title change immediately when the en/ar toggle is used.
 */
export function useDocumentTitle(title?: string) {
  const { language } = useLanguage()
  useEffect(() => {
    const localized = title ? translate(title, language) : ''
    document.title = localized ? `${localized} — ${BRAND.name}` : APP_DOCUMENT_TITLE
  }, [title, language])
}
