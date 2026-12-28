import { describe, expect, it } from 'vitest'
import activatePage from '../ActivateAccountPage.tsx?raw'
import adminPanel from '../AdminGiftPanel.tsx?raw'
import workspacePage from '../../workspace/WorkspacePage.tsx?raw'
import giftClient from '../../../services/gift/client.ts?raw'
import adminConfig from '../../../config/admin.ts?raw'

describe('admin-only gift UI', () => {
  it('shows the panel only for the server-verified owner inside Account/workspace', () => {
    expect(workspacePage).toContain("import { AdminGiftPanel } from '@/features/account/AdminGiftPanel'")
    expect(workspacePage).toContain("import { isGiftOwnerEmail } from '@/config/admin'")
    expect(workspacePage).toContain('signedIn && capabilities.isAdmin && isGiftOwnerEmail(session?.user.email)')
    expect(workspacePage).toContain('<AdminGiftPanel accessToken={session?.access_token ?? \'\'} />')
    expect(adminConfig).toContain("'momedany504@gmail.com'")
    expect(adminPanel).toContain('data-admin-gift-panel=""')
  })

  it('offers duration choice, email lock, TTL, single-session option, generated link and revoke actions', () => {
    expect(adminPanel).toContain("useState<'30' | '365' | 'lifetime'>('30')")
    expect(adminPanel).toContain('<option value="30">1 Month</option>')
    expect(adminPanel).toContain('<option value="365">1 Year</option>')
    expect(adminPanel).toContain('<option value="lifetime">Lifetime</option>')
    expect(adminPanel).toContain('data-gift-target-email=""')
    expect(adminPanel).toContain('data-gift-ttl=""')
    expect(adminPanel).toContain('Single active session')
    expect(adminPanel).toContain('data-gift-link=""')
    expect(adminPanel).toContain('data-gift-copy=""')
    expect(adminPanel).toContain('data-gift-revoke={invite.id}')
    expect(adminPanel).toContain("invite.usedAt ? 'Revoke Access' : 'Revoke'")
    expect(adminPanel).toContain('invite.usedByEmail')
    expect(adminPanel).toContain('invite.usedAt')
    expect(adminPanel).toContain('invite.entitlementExpiresAt')
    expect(adminPanel).toContain('STATUS_META')
    for (const label of ["active: { label: 'Active'", "used: { label: 'Used'", "expired: { label: 'Expired'", "revoked: { label: 'Revoked'"]) {
      expect(adminPanel).toContain(label)
    }
    for (const error of ['migration_required', 'forbidden', 'invalid_target_email', 'network']) {
      expect(adminPanel).toContain(error)
    }
  })

  it('keeps the client helper free of server secrets and limited to same-origin endpoints', () => {
    expect(giftClient).toContain('/api/gift?code=')
    expect(giftClient).toContain("'/api/gift'")
    expect(giftClient).toContain("'/api/gift/session'")
    expect(giftClient).toContain("'/api/admin-gift'")
    expect(giftClient).not.toContain('SUPABASE_SERVICE_ROLE_KEY')
    expect(giftClient).not.toContain('R2_SECRET_ACCESS_KEY')
    expect(giftClient).not.toContain('service_role')
  })
})

describe('gift activation page', () => {
  it('validates the code on load and again before submission, and keeps public signup on the Account page closed', () => {
    expect(activatePage).toContain('const giftMode = searchParams.has(\'gift\')')
    expect(activatePage).toContain('GIFT_CODE_PATTERN.test(giftCode)')
    expect(activatePage).toContain('validateGiftCode(giftCode)')
    // One call in the load effect and one immediately before account creation.
    expect(activatePage.match(/validateGiftCode\(giftCode\)/g)?.length).toBeGreaterThanOrEqual(2)
    expect(activatePage).toContain('claimGift(giftCode, active.access_token)')
    expect(activatePage).toContain("gift.targetEmail.toLowerCase() !== cleanEmail")
    expect(activatePage).toContain("params.set('gift', giftCode)")
    expect(activatePage).toContain('giftMode ? null : (')
    expect(activatePage).toContain('signUp(cleanEmail, password, redirectTo())')
    expect(activatePage).toContain("setMessage(copy.giftConfirmEmail)")
    expect(activatePage).toContain("gift.targetEmail ?")
  })

  it('does not open public self-service signup on the Account page', () => {
    expect(workspacePage).toContain("const allowSignUp = CLOUD_SYNC_MODE !== 'admin_only' && capabilities.isAdmin")
    expect(workspacePage).toContain('allowSignUp={allowSignUp}')
    expect(workspacePage).toContain('allowSignUp={false}')
  })
})
