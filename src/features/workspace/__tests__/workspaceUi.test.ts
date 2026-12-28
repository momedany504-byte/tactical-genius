import { describe, expect, it } from 'vitest'
import workspacePage from '../WorkspacePage.tsx?raw'

describe('local-first Account & workspace UI', () => {
  it('gates Cloud Sync behind the server-verified admin capability and keeps guests on a calm account view', () => {
    expect(workspacePage).toContain('useCapabilities')
    expect(workspacePage).toContain('adminOnlyMode && !capabilities.isAdmin && capabilities.pro !== true')
    expect(workspacePage).toContain('data-account-local-first')
    expect(workspacePage).toContain('data-account-checking')
    expect(workspacePage).toContain("t('Projects stay saved on this device while cross-device sync is coming soon.')")
    expect(workspacePage).toContain("allowSignUp={false}")
    expect(workspacePage).toContain("CLOUD_SYNC_MODE !== 'admin_only'")
    // The existing admin workspace UI stays available: reports and the More drawer.
    expect(workspacePage).toContain('Export coaching report')
    expect(workspacePage).toContain('<details')
    expect(workspacePage).toContain("t('More')")
  })

  it('keeps bdi wrappers around account emails and workspace names', () => {
    expect(workspacePage).toContain('<bdi>{session?.user.email')
    expect(workspacePage).toContain('<bdi>{organization.name}</bdi>')
    expect(workspacePage).toContain('<bdi>{selectedOrganization.name}</bdi>')
  })

  it('keeps the existing short admin sync status labels available', () => {
    for (const label of ['Synced', 'Saving…', 'Offline']) expect(workspacePage).toContain(`'${label}'`)
  })
})
