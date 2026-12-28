import { describe, expect, it } from 'vitest'
import { brandKitLogoSource, emptyBrandKit, isBrandLogoDataUrl, isBrandLogoUrl, isValidBrandKit } from '@/domain'
import { brandLogoTargetSize, validateBrandLogoFile } from '../logo'

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII='

describe('Club Brand Kit logo safety', () => {
  it('accepts PNG/JPG/WebP metadata and explicitly rejects raw SVG uploads', () => {
    expect(validateBrandLogoFile({ name: 'crest.png', type: 'image/png', size: 1024 })).toBeNull()
    expect(validateBrandLogoFile({ name: 'crest.jpg', type: 'image/jpeg', size: 1024 })).toBeNull()
    expect(validateBrandLogoFile({ name: 'crest.webp', type: 'image/webp', size: 1024 })).toBeNull()
    expect(validateBrandLogoFile({ name: 'crest.svg', type: 'image/svg+xml', size: 1024 })).toBe('svg-not-allowed')
    // A misleading MIME type cannot smuggle SVG through by extension either.
    expect(validateBrandLogoFile({ name: 'crest.svg', type: 'image/png', size: 1024 })).toBe('svg-not-allowed')
    expect(validateBrandLogoFile({ name: 'crest.gif', type: 'image/gif', size: 1024 })).toBe('unsupported-type')
    expect(validateBrandLogoFile({ name: 'empty.png', type: 'image/png', size: 0 })).toBe('empty')
    expect(validateBrandLogoFile({ name: 'huge.png', type: 'image/png', size: 11 * 1024 * 1024 })).toBe('too-large')
  })

  it('downscale targets preserve aspect ratio and cap the longest edge at 256px', () => {
    expect(brandLogoTargetSize(1024, 512)).toEqual({ width: 256, height: 128 })
    expect(brandLogoTargetSize(300, 600)).toEqual({ width: 128, height: 256 })
    expect(brandLogoTargetSize(120, 80)).toEqual({ width: 120, height: 80 })
    expect(brandLogoTargetSize(1, 2048)).toEqual({ width: 1, height: 256 })
    expect(brandLogoTargetSize(0, 100)).toEqual({ width: 0, height: 0 })
  })

  it('persists only compact PNG Data URLs and validates the whole Brand Kit shape', () => {
    expect(isBrandLogoDataUrl(PNG)).toBe(true)
    expect(isBrandLogoDataUrl('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=')).toBe(false)
    expect(isBrandLogoDataUrl('https://example.test/logo.png')).toBe(false)
    expect(isBrandLogoDataUrl('javascript:alert(1)')).toBe(false)

    const kit = { ...emptyBrandKit('2026-12-27T00:00:00.000Z'), teamName: 'Club', coachName: 'Coach', logoDataUrl: PNG }
    expect(isValidBrandKit(kit)).toBe(true)
    expect(isValidBrandKit({ ...kit, teamName: '' })).toBe(false)
    expect(isValidBrandKit({ ...kit, teamName: 'x'.repeat(121) })).toBe(false)
    expect(isValidBrandKit({ ...kit, primaryColor: 'red' })).toBe(false)
    expect(isValidBrandKit({ ...kit, secondaryColor: '#FFF' })).toBe(false)
    expect(isValidBrandKit({ ...kit, logoDataUrl: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=' })).toBe(false)
    expect(isValidBrandKit({ ...kit, logoDataUrl: 'https://example.test/logo.png' })).toBe(false)
    expect(isValidBrandKit({ ...kit, logoDataUrl: null })).toBe(true)
    expect(isValidBrandKit({ ...kit, coachName: undefined })).toBe(true)
    expect(isValidBrandKit({ ...kit, coachName: 4 })).toBe(false)
    expect(isValidBrandKit({ ...kit, updatedAt: 'not-a-date' })).toBe(false)
  })

  it('accepts an absolute uploaded logo URL as the cloud-safe alternative to inline Base64', () => {
    const cloudUrl = 'https://media.example.test/brand-kit-logo/user-1/logo.png'
    expect(isBrandLogoUrl(cloudUrl)).toBe(true)
    expect(isBrandLogoUrl('javascript:alert(1)')).toBe(false)
    expect(isBrandLogoUrl('data:image/png;base64,AAAA')).toBe(false)
    expect(isBrandLogoUrl('https://user:pass@media.example.test/logo.png')).toBe(false)
    expect(isBrandLogoUrl('https://media.example.test/logo with spaces.png')).toBe(false)
    expect(isBrandLogoUrl(`https://media.example.test/${'a'.repeat(2100)}`)).toBe(false)

    const kit = { ...emptyBrandKit('2026-12-27T00:00:00.000Z'), teamName: 'Club' }
    expect(isValidBrandKit({ ...kit, logoUrl: cloudUrl, logoDataUrl: null })).toBe(true)
    expect(isValidBrandKit({ ...kit, logoUrl: 'https://media.example.test/logo.png', logoDataUrl: PNG })).toBe(true)
    expect(isValidBrandKit({ ...kit, logoUrl: 'javascript:alert(1)' })).toBe(false)
    // The cloud URL wins over any legacy inline value when both exist.
    expect(brandKitLogoSource({ ...kit, logoUrl: cloudUrl, logoDataUrl: PNG })).toBe(cloudUrl)
    expect(brandKitLogoSource({ ...kit, logoUrl: null, logoDataUrl: PNG })).toBe(PNG)
    expect(brandKitLogoSource({ ...kit, logoUrl: null, logoDataUrl: null })).toBeNull()
  })
})
