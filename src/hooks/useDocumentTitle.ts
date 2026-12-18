import { useEffect } from 'react'
import { APP_DOCUMENT_TITLE, BRAND } from '@/config/brand'

/** Keeps the browser tab title in sync with the active route. */
export function useDocumentTitle(title?: string) {
  useEffect(() => {
    document.title = title ? `${title} — ${BRAND.name}` : APP_DOCUMENT_TITLE
  }, [title])
}
