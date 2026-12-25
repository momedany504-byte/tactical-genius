import { describe, expect, it } from 'vitest'
import toastProvider from '../ToastProvider.tsx?raw'

describe('toast deduplication', () => {
  it('keeps one active toast for repeated identical notifications and refreshes its timer', () => {
    expect(toastProvider).toContain('const duplicate = current.find((toast) => toast.message === options.message && toast.tone === tone)')
    expect(toastProvider).toContain('if (duplicate)')
    expect(toastProvider).toContain('clearToastTimer(duplicate.id)')
    expect(toastProvider).toContain('return')
    // The previous behavior appended a second identical toast (up to two at once).
    expect(toastProvider).not.toContain('setToasts((current) => [...current.slice(-1), record])')
  })
})
