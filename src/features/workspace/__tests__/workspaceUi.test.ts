import { describe, expect, it } from 'vitest'
import workspacePage from '../WorkspacePage.tsx?raw'

describe('local-first Account & workspace UI', () => {
  it('shows device ID and local save status with no auth capabilities', () => {
    expect(workspacePage).not.toContain('useCapabilities')
    expect(workspacePage).not.toContain('signIn')
    expect(workspacePage).not.toContain('signUp')
    expect(workspacePage).not.toContain('signOut')
    expect(workspacePage).not.toContain('adminOnlyMode')
    expect(workspacePage).not.toContain('CLOUD_SYNC_MODE')
    expect(workspacePage).not.toContain('session?.user.email')
    expect(workspacePage).not.toContain('data-account-link')
    expect(workspacePage).toContain('Device ID')
    expect(workspacePage).toContain('tg:device:id')
    expect(workspacePage).toContain('Saved locally')
    expect(workspacePage).toContain('Offline')
    expect(workspacePage).toContain('Save now')
    expect(workspacePage).toContain('Download backup')
    expect(workspacePage).toContain('Export coaching report')
  })

  it('has no bdi-wrapped account emails (no accounts exist)', () => {
    expect(workspacePage).not.toContain('<bdi>{session?.user.email')
    expect(workspacePage).not.toContain('<bdi>{organization.name}</bdi>')
    expect(workspacePage).not.toContain('<bdi>{selectedOrganization.name}</bdi>')
  })

  it('keeps local-first status labels available', () => {
    for (const label of ['Saved locally', 'Saving…', 'Offline']) expect(workspacePage).toContain(`'${label}'`)
  })
})
