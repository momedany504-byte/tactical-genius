import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { QrCode } from '../QrCode'

describe('offline role-card QR matrix', () => {
  it('generates a non-empty accessible SVG QR without browser or network APIs', () => {
    const html = renderToStaticMarkup(createElement(QrCode, {
      value: 'https://example.test/share/abcdefghijklmnop#player-nte_1',
      label: 'Role card QR code',
    }))
    expect(html).toContain('role="img"')
    expect(html).toContain('aria-label="Role card QR code"')
    expect(html).toContain('data-qr-code=""')
    expect(html).toMatch(/<path d="M\d+ \d+h1v1h-1z/)
    expect(html).toContain('fill="#07100c"')
  })
})
