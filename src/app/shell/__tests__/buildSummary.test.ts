import { describe, expect, it } from 'vitest'
import { BRAND } from '@/config/brand'
import { MODULES } from '@/config/modules'
import { buildBuildSummary } from '../buildSummary'

describe('build summary', () => {
  const summary = buildBuildSummary()

  it('starts with clean brand name and version info only', () => {
    expect(summary.split('\n')[0]).toBe(`${BRAND.name} v${BRAND.version}`)
    expect(summary).not.toMatch(/phase/i)
  })

  it('lists the live modules', () => {
    const liveLine = summary.split('\n')[1]
    expect(liveLine).toBe(
      `Live modules: ${MODULES.filter((module) => module.status === 'live').map((module) => module.label).join(', ')}.`,
    )
  })
})
