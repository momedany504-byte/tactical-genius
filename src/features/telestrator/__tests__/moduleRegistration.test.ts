import { describe, expect, it } from 'vitest'
import { getModuleByPath, getModuleLabel, MODULES, NAV_SECTIONS } from '@/config/modules'
import { TELESTRATOR_COPY } from '../telestratorCopy'
import { MEDIA_ACCEPT } from '../mediaFile'
import pageSource from '../VideoTelestratorPage.tsx?raw'

function collectEmptyStrings(value: unknown, path: string, empties: string[]): void {
  if (typeof value === 'string') {
    if (value.trim().length === 0) empties.push(path)
    return
  }
  if (Array.isArray(value)) {
    value.forEach((entry, index) => collectEmptyStrings(entry, `${path}[${index}]`, empties))
    return
  }
  if (value !== null && typeof value === 'object') {
    for (const [key, entry] of Object.entries(value)) {
      collectEmptyStrings(entry, `${path}.${key}`, empties)
    }
  }
}

describe('Video Telestrator module registration', () => {
  it('registers a live, client-only module in the Intelligence sidebar section', () => {
    const module = getModuleByPath('/telestrator')
    expect(module).toBeDefined()
    if (!module) return
    expect(module.id).toBe('telestrator')
    expect(module.label).toBe('Video Telestrator')
    expect(module.path).toBe('/telestrator')
    expect(module.group).toBe('intelligence')
    expect(module.status).toBe('live')
    expect(typeof module.icon).toBe('object')
    expect(module.summary.length).toBeGreaterThan(0)
    expect(NAV_SECTIONS.find((section) => section.id === 'intelligence')?.items).toContainEqual(module)
    expect(MODULES.filter((entry) => entry.id === 'telestrator')).toHaveLength(1)
  })

  it('provides an Arabic navigation name without changing shared localization files', () => {
    const module = getModuleByPath('/telestrator')
    expect(module).toBeDefined()
    if (!module) return
    expect(module.labelAr).toBe('الشرح المرئي التكتيكي')
    expect(module.labelAr).not.toBe(module.label)
    expect(getModuleLabel(module, 'en')).toBe('Video Telestrator')
    expect(getModuleLabel(module, 'ar')).toBe('الشرح المرئي التكتيكي')
    // Modules without a built-in Arabic label still defer to the shared catalog.
    expect(getModuleLabel({ label: 'Tactical Studio' }, 'ar')).toBe('Tactical Studio')
  })

  it('has display copy in both English and Arabic with no empty labels', () => {
    expect(Object.keys(TELESTRATOR_COPY.ar).sort()).toEqual(Object.keys(TELESTRATOR_COPY.en).sort())
    for (const language of ['en', 'ar'] as const) {
      const copy = TELESTRATOR_COPY[language]
      const empties: string[] = []
      collectEmptyStrings(copy, language, empties)
      expect(empties).toEqual([])
      expect(copy.annotationCount(1).length).toBeGreaterThan(0)
      expect(copy.annotationCount(3).length).toBeGreaterThan(0)
      expect(copy.snapshotDownloaded('frame.png')).toContain('frame.png')
      expect(copy.steps.length).toBe(4)
      expect(Object.keys(copy.tools).sort()).toEqual([
        'arrow', 'circle', 'curved-arrow', 'pass', 'pen', 'spotlight', 'text', 'zone',
      ])
    }
    expect(TELESTRATOR_COPY.en.title).toBe('Video Telestrator')
    expect(TELESTRATOR_COPY.ar.title).toBe('الشرح المرئي التكتيكي')
    expect(TELESTRATOR_COPY.en.tools).not.toEqual(TELESTRATOR_COPY.ar.tools)
  })

  it('uses the required accept list and never calls the network for media', () => {
    expect(pageSource).toContain('accept={MEDIA_ACCEPT}')
    expect(MEDIA_ACCEPT).toBe('video/mp4,video/webm,image/png,image/jpeg,image/webp')
    expect(pageSource).toContain('URL.createObjectURL')
    expect(pageSource).toContain('URL.revokeObjectURL')
    expect(pageSource).toContain('<canvas')
    expect(pageSource).toContain('onPointerDown')
    expect(pageSource).toContain('onPointerMove')
    expect(pageSource).toContain('onPointerUp')
    expect(pageSource).toContain('TELESTRATOR_COPY[language]')
    expect(pageSource).toContain("dir={language === 'ar' ? 'rtl' : 'ltr'}")
    expect(pageSource).not.toMatch(/\bfetch\s*\(|XMLHttpRequest|sendBeacon|navigator\.sendBeacon/)
    expect(pageSource).not.toMatch(/from ['"]axios['"]/)
  })
})
