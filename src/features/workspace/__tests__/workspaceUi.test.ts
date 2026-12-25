import { describe, expect, it } from 'vitest'
import workspacePage from '../WorkspacePage.tsx?raw'

describe('simplified Account & workspace UI', () => {
  it('keeps three cards and removes manual review and JSON transfer controls', () => {
    expect((workspacePage.match(/<Card\b/g) ?? [])).toHaveLength(3)
    for (const removed of [
      'Download project JSON', 'Import workspace JSON', 'Review copies', 'Refresh copy review',
      'No loaded shared copy', 'Shared copy · revision', 'Device storage', 'Sessions on this device',
    ]) expect(workspacePage).not.toContain(removed)
    expect(workspacePage).toContain('Export coaching report')
    expect(workspacePage).toContain('<details')
    expect(workspacePage).toContain("t('More')")
  })

  it('keeps bdi wrappers around account emails and workspace names', () => {
    expect(workspacePage).toContain('<bdi>{session?.user.email')
    expect(workspacePage).toContain('<bdi>{organization.name}</bdi>')
    expect(workspacePage).toContain('<bdi>{selectedOrganization.name}</bdi>')
  })

  it('uses only the three short status labels', () => {
    for (const label of ['Synced', 'Saving…', 'Offline']) expect(workspacePage).toContain(`'${label}'`)
  })
})
