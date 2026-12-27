import { describe, expect, it } from 'vitest'
import {
  CLOUD_SYNC_MODE, GUEST_ANALYSIS_LIFETIME_LIMIT, GUEST_IP_BURST_LIMIT, GUEST_IP_WINDOW_LIMIT, cloudSyncEnabledFor,
} from '../features'
import { PLAN_ORDER, PRICING, PRICING_PLANS, planById, planSummary } from '../pricing'
import { PRO_FEATURE_IDS, canUseProFeature } from '../entitlements'

describe('centralized launch configuration', () => {
  it('keeps Cloud Sync in admin-only mode and exposes only the individual-coach plans', () => {
    expect(CLOUD_SYNC_MODE).toBe('admin_only')
    expect(cloudSyncEnabledFor({ isAdmin: true })).toBe(true)
    expect(cloudSyncEnabledFor({ isAdmin: false })).toBe(false)
    expect(cloudSyncEnabledFor(null)).toBe(false)
    expect(JSON.stringify(PRICING)).not.toMatch(/academy|team/i)
    expect(PRICING_PLANS).toHaveLength(2)
    expect(PLAN_ORDER).toEqual(['pack', 'pro'])
    expect(planById('pack')?.priceUsd).toBe(10)
    expect(planById('pro')?.priceUsd).toBe(12)
    expect(planById('academy')).toBeNull()
  })

  it('is the single source of truth for $10 / 25 and $12 per month / 50', () => {
    expect(PRICING.pack).toMatchObject({ priceUsd: 10, priceLabel: '$10', analyses: 25, billing: 'one_time' })
    expect(PRICING.pro).toMatchObject({ priceUsd: 12, priceLabel: '$12', analyses: 50, billing: 'monthly' })
    expect(planSummary('pack', 'en')).toBe('Pay-As-You-Go — $10 (25 AI analysis credits + Pro output suite, no subscription)')
    expect(planSummary('pro', 'en')).toBe('Pro — $12/month (50 analyses/month + Cloud Sync + Share Links + full Pro features)')
    expect(planSummary('pack', 'ar')).toContain('$10')
    expect(planSummary('pack', 'ar')).toContain('25')
    expect(planSummary('pro', 'ar')).toContain('$12')
    expect(planSummary('pro', 'ar')).toContain('50')
  })

  it('defines the live Pro feature IDs and fails closed without a server-verified plan', () => {
    expect([...PRO_FEATURE_IDS]).toEqual([
      'brand_kit', 'pressing_tools', 'match_pack_pdf', 'before_after_card', 'player_card_916', 'whatsapp_brief',
      'counter_tactic', 'transition_audit', 'apply_to_board', 'drill_generator', 'cloud_sync', 'share_link', 'video_telestrator',
    ])
    for (const feature of PRO_FEATURE_IDS) {
      expect(canUseProFeature(feature, null)).toBe(false)
      expect(canUseProFeature(feature, {})).toBe(false)
      expect(canUseProFeature(feature, { isAdmin: false })).toBe(false)
      expect(canUseProFeature(feature, { isAdmin: false, plan: 'pro' })).toBe(false)
      expect(canUseProFeature(feature, { isAdmin: true })).toBe(true)
    }
    for (const feature of ['match_pack_pdf', 'before_after_card', 'player_card_916', 'whatsapp_brief', 'counter_tactic', 'transition_audit', 'apply_to_board', 'drill_generator'] as const) {
      expect(canUseProFeature(feature, { isAdmin: false, plan: 'pack', packCredits: 1 })).toBe(true)
    }
    expect(canUseProFeature('cloud_sync', { isAdmin: false, plan: 'pack', packCredits: 1 })).toBe(false)
    expect(canUseProFeature('share_link', { isAdmin: false, plan: 'pack', packCredits: 1 })).toBe(false)
    for (const feature of PRO_FEATURE_IDS) {
      expect(canUseProFeature(feature, { isAdmin: false, plan: 'pro', pro: true })).toBe(true)
    }
    // @ts-expect-error -- unknown feature IDs must fail closed at runtime
    expect(canUseProFeature('unknown_feature', { isAdmin: true })).toBe(false)
  })

  it('locks the lifetime guest limit at 3 with the burst/30-day IP guard constants', () => {
    expect(GUEST_ANALYSIS_LIFETIME_LIMIT).toBe(3)
    expect(GUEST_IP_BURST_LIMIT).toBe(5)
    expect(GUEST_IP_WINDOW_LIMIT).toBe(9)
  })
})
