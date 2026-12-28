import { describe, expect, it } from 'vitest'
import { FREE_PLAN, PRICING } from '../pricing'
import { canUseProFeature } from '../entitlements'
import { deriveEntitlementSnapshot, isGiftGrantActive, isProPeriodActive } from '../../../server/accountEntitlements'

const NOW = Date.parse('2026-12-27T12:00:00.000Z')

function row(overrides: Record<string, unknown> = {}) {
  return {
    user_id: 'user-1',
    plan: 'pro',
    subscription_status: 'active',
    current_period_end: '2027-01-27T12:00:00.000Z',
    monthly_analysis_limit: 50,
    monthly_analysis_used: 12,
    pack_credits: 0,
    ...overrides,
  }
}

describe('plan configuration and server-derived entitlements', () => {
  it('keeps the free lifetime allowance and the exact Pack and Pro prices and allowances', () => {
    expect(FREE_PLAN.lifetimeAnalyses).toBe(3)
    expect(PRICING.pack).toMatchObject({ priceUsd: 10, analyses: 25, billing: 'one_time' })
    expect(PRICING.pro).toMatchObject({ priceUsd: 12, analyses: 50, billing: 'monthly' })
  })

  it('gives active Pro every feature and gives Pack holders only Pro outputs and AI upgrades', () => {
    const pro = { plan: 'pro' as const, pro: true, packCredits: 0 }
    for (const feature of [
      'match_pack_pdf', 'before_after_card', 'player_card_916', 'whatsapp_brief',
      'counter_tactic', 'transition_audit', 'apply_to_board', 'drill_generator', 'cloud_sync', 'share_link',
    ] as const) expect(canUseProFeature(feature, pro)).toBe(true)

    const pack = { plan: 'pack' as const, pro: false, packCredits: 25 }
    for (const feature of [
      'brand_kit', 'match_pack_pdf', 'before_after_card', 'player_card_916', 'whatsapp_brief',
      'counter_tactic', 'transition_audit', 'apply_to_board', 'drill_generator',
    ] as const) expect(canUseProFeature(feature, pack)).toBe(true)
    expect(canUseProFeature('cloud_sync', pack)).toBe(false)
    expect(canUseProFeature('share_link', pack)).toBe(false)
    expect(canUseProFeature('match_pack_pdf', { plan: 'pack', pro: false, packCredits: 0 })).toBe(false)
  })

  it('keeps priority admins on full access and fails closed without verified context', () => {
    for (const feature of ['cloud_sync', 'share_link', 'match_pack_pdf', 'apply_to_board'] as const) {
      expect(canUseProFeature(feature, { isAdmin: true })).toBe(true)
      expect(canUseProFeature(feature, null)).toBe(false)
      expect(canUseProFeature(feature, {})).toBe(false)
    }
  })

  it('derives Pro only from a paid period, including cancellation through period end', () => {
    expect(isProPeriodActive(row(), NOW)).toBe(true)
    expect(isProPeriodActive(row({ subscription_status: 'canceled' }), NOW)).toBe(true)
    expect(isProPeriodActive(row({ subscription_status: 'past_due' }), NOW)).toBe(true)
    expect(isProPeriodActive(row({ current_period_end: '2026-12-01T00:00:00.000Z' }), NOW)).toBe(false)
    expect(isProPeriodActive(row({ subscription_status: 'paused' }), NOW)).toBe(false)
    const expired = deriveEntitlementSnapshot(row({ current_period_end: '2026-12-01T00:00:00.000Z' }), { now: NOW })
    expect(expired).toMatchObject({ plan: 'free', pro: false, cloudSyncAllowed: false, shareLinksAllowed: false, analysesRemaining: 0 })
  })

  it('derives Pack credits, Pro monthly remaining and admin full access from server rows', () => {
    expect(deriveEntitlementSnapshot(row(), { now: NOW })).toMatchObject({
      plan: 'pro', pro: true, monthlyRemaining: 38, analysesRemaining: 38,
      cloudSyncAllowed: true, shareLinksAllowed: true,
    })
    expect(deriveEntitlementSnapshot(row({
      plan: 'pack', subscription_status: null, current_period_end: null, monthly_analysis_limit: 0,
      pack_credits: 25,
    }), { now: NOW })).toMatchObject({
      plan: 'pack', pro: false, packCredits: 25, analysesRemaining: 25,
      cloudSyncAllowed: false, shareLinksAllowed: false,
    })
    expect(deriveEntitlementSnapshot(null, { userId: 'admin-1', isAdmin: true, now: NOW })).toMatchObject({
      plan: 'pro', pro: true, isAdmin: true, analysesRemaining: null,
      cloudSyncAllowed: true, shareLinksAllowed: true,
    })
  })

  it('derives gift Pro from expires_at (null = lifetime) without disturbing Paddle rows', () => {
    const gift = row({
      source: 'gift', subscription_status: 'gift', current_period_end: null,
      gift_invite_id: 'invite-1', expires_at: '2027-01-26T12:00:00.000Z',
      single_session: false, active_session_id: null,
    })
    expect(deriveEntitlementSnapshot(gift, { now: NOW })).toMatchObject({
      plan: 'pro', pro: true, cloudSyncAllowed: true, shareLinksAllowed: true,
      currentPeriodEnd: '2027-01-26T12:00:00.000Z', giftSessionSuperseded: false,
    })
    expect(isGiftGrantActive(gift, NOW)).toBe(true)

    const expired = { ...gift, expires_at: '2026-12-01T00:00:00.000Z' }
    expect(isGiftGrantActive(expired, NOW)).toBe(false)
    expect(deriveEntitlementSnapshot(expired, { now: NOW })).toMatchObject({
      plan: 'free', pro: false, cloudSyncAllowed: false, shareLinksAllowed: false,
    })

    const lifetime = { ...gift, expires_at: null }
    expect(isGiftGrantActive(lifetime, NOW)).toBe(true)
    expect(deriveEntitlementSnapshot(lifetime, { now: NOW })).toMatchObject({ plan: 'pro', pro: true, currentPeriodEnd: null })

    // Migrated Paddle rows have expires_at NULL but no gift invite: the new
    // column must never turn a lapsed Paddle subscriber into lifetime Pro.
    const paddle = row({ source: 'paddle', current_period_end: '2026-12-01T00:00:00.000Z', expires_at: null, gift_invite_id: null })
    expect(isGiftGrantActive(paddle, NOW)).toBe(false)
    expect(deriveEntitlementSnapshot(paddle, { now: NOW })).toMatchObject({ plan: 'free', pro: false })
    expect(deriveEntitlementSnapshot(row({ source: 'paddle', expires_at: null, gift_invite_id: null }), { now: NOW }))
      .toMatchObject({ plan: 'pro', pro: true })
  })

  it('withholds an active gift from every session except the registered one', () => {
    const gift = row({
      source: 'gift', subscription_status: 'gift', current_period_end: null,
      gift_invite_id: 'invite-1', expires_at: '2027-01-26T12:00:00.000Z',
      single_session: true, active_session_id: 'session-new',
    })
    expect(deriveEntitlementSnapshot(gift, { now: NOW, sessionId: 'session-new' }))
      .toMatchObject({ plan: 'pro', pro: true, giftSessionSuperseded: false })
    expect(deriveEntitlementSnapshot(gift, { now: NOW, sessionId: 'session-old' }))
      .toMatchObject({ plan: 'free', pro: false, giftSessionSuperseded: true, cloudSyncAllowed: false })
    // No session claim on the request fails closed once a session is pinned.
    expect(deriveEntitlementSnapshot(gift, { now: NOW })).toMatchObject({ pro: false, giftSessionSuperseded: true })
    // Disabling the single-session option lets both sessions use the gift.
    const shared = { ...gift, single_session: false }
    expect(deriveEntitlementSnapshot(shared, { now: NOW, sessionId: 'session-old' }))
      .toMatchObject({ plan: 'pro', pro: true, giftSessionSuperseded: false })
    // An expired gift is not flagged as superseded (it is simply inactive).
    const expired = { ...gift, expires_at: '2026-12-01T00:00:00.000Z' }
    expect(deriveEntitlementSnapshot(expired, { now: NOW, sessionId: 'session-old' }))
      .toMatchObject({ pro: false, giftSessionSuperseded: false })
  })
})
