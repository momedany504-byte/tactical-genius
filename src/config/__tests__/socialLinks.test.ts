import { describe, expect, it } from 'vitest'
import {
  CONTACT_INFO,
  SOCIAL_LINKS,
  SOCIAL_PLATFORMS,
  getActiveSocialLinks,
  getContactLinks,
  getPrimaryContactLink,
  normalizeExternalUrl,
} from '../socialLinks'
import type { SocialLinkConfig } from '../socialLinks'

const ARABIC = /[\u0600-\u06FF]/

describe('social links configuration', () => {
  it('declares the nine brand platforms with localised labels and never LinkedIn', () => {
    expect(SOCIAL_PLATFORMS).toEqual([
      'youtube', 'whatsapp', 'instagram', 'facebook', 'tiktok', 'x', 'discord', 'telegram', 'reddit',
    ])
    expect(SOCIAL_LINKS.map((link) => link.platform)).toEqual([...SOCIAL_PLATFORMS])
    expect(SOCIAL_LINKS.at(-1)?.platform).toBe('reddit')
    expect(SOCIAL_LINKS.some((link) => /linkedin/i.test(`${link.platform} ${link.name} ${link.url}`))).toBe(false)
    for (const link of SOCIAL_LINKS) {
      expect(link.ariaLabel.en.trim().length, `${link.platform} EN aria label`).toBeGreaterThan(0)
      expect(link.ariaLabel.ar, `${link.platform} AR aria label`).toMatch(ARABIC)
      expect(link.ariaLabel.ar).not.toBe(link.ariaLabel.en)
    }
  })

  it('keeps every previously shipped URL unchanged and appends Reddit last', () => {
    expect(SOCIAL_LINKS.map((link) => [link.platform, link.url])).toEqual([
      ['youtube', 'https://www.youtube.com/channel/UCAsn7cHQDLgEL7Mvi99TkYw'],
      ['whatsapp', 'https://wa.me/201091796005'],
      ['instagram', ''],
      ['facebook', 'https://www.facebook.com/profile.php?id=61598027134517'],
      ['tiktok', 'https://www.tiktok.com/@tactical__genius'],
      ['x', 'https://x.com/TacticallGenius'],
      ['discord', 'https://discord.gg/VPF33ZDBtP'],
      ['telegram', ''],
      ['reddit', 'https://www.reddit.com/user/Tactical_Genius_/'],
    ])
  })

  it('ships the Reddit profile with localised labels and serves it as an active link', () => {
    const reddit = SOCIAL_LINKS.find((link) => link.platform === 'reddit')
    expect(reddit).toMatchObject({
      platform: 'reddit',
      name: 'Reddit',
      url: 'https://www.reddit.com/user/Tactical_Genius_/',
      ariaLabel: { en: 'Tactical Genius on Reddit', ar: 'Tactical Genius على ريديت' },
    })

    const active = getActiveSocialLinks()
    expect(active.map((link) => link.platform)).toEqual([
      'youtube', 'whatsapp', 'facebook', 'tiktok', 'x', 'discord', 'reddit',
    ])
    const activeReddit = active.find((link) => link.platform === 'reddit')
    expect(activeReddit?.href).toBe('https://www.reddit.com/user/Tactical_Genius_/')
    expect(activeReddit?.name).toBe('Reddit')
    expect(activeReddit?.ariaLabel.en).toBe('Tactical Genius on Reddit')
    expect(activeReddit?.ariaLabel.ar).toBe('Tactical Genius على ريديت')
    // Empty Instagram and Telegram slots stay hidden until configured.
    expect(active.some((link) => link.platform === 'instagram' || link.platform === 'telegram')).toBe(false)
  })

  it('hides empty, whitespace-only and unsafe URLs instead of rendering dead links', () => {
    const fixture: SocialLinkConfig[] = [
      { ...SOCIAL_LINKS[0]!, url: '' },
      { ...SOCIAL_LINKS[1]!, url: '   ' },
      { ...SOCIAL_LINKS[2]!, url: 'https://www.instagram.com/tacticalgenius' },
      { ...SOCIAL_LINKS[3]!, url: 'javascript:alert(1)' },
      { ...SOCIAL_LINKS[4]!, url: 'data:text/html,<script>alert(1)</script>' },
      { ...SOCIAL_LINKS[5]!, url: 'x.com/tacticalgenius' },
    ]

    const active = getActiveSocialLinks(fixture)
    expect(active.map((link) => link.platform)).toEqual(['instagram', 'x'])
    expect(active[0]?.href).toBe('https://www.instagram.com/tacticalgenius')
    expect(active[1]?.href).toBe('https://x.com/tacticalgenius')
    for (const link of active) {
      expect(link.url.trim().length).toBeGreaterThan(0)
      expect(link.href).not.toBe('#')
      expect(link.href).toMatch(/^https:\/\//)
    }
  })

  it('returns only valid configured links from the shipped config', () => {
    // The owner may fill any of the empty slots later — whatever is active must be safe.
    for (const link of getActiveSocialLinks()) {
      expect(normalizeExternalUrl(link.url)).not.toBeNull()
      expect(link.href.startsWith('http')).toBe(true)
    }
    expect(new Set(SOCIAL_LINKS.map((link) => link.platform)).size).toBe(SOCIAL_LINKS.length)
  })

  it('de-duplicates a platform if the same profile is pasted twice', () => {
    const duplicated = [SOCIAL_LINKS[0]!, { ...SOCIAL_LINKS[0]!, url: 'https://youtube.com/@tacticalgenius' }]
    expect(getActiveSocialLinks(duplicated)).toHaveLength(1)
  })

  it('normalises bare domains and rejects non-web protocols', () => {
    expect(normalizeExternalUrl('youtube.com/@tacticalgenius')).toBe('https://youtube.com/@tacticalgenius')
    expect(normalizeExternalUrl('  https://t.me/tacticalgenius  ')).toBe('https://t.me/tacticalgenius')
    expect(normalizeExternalUrl('javascript:alert(1)')).toBeNull()
    expect(normalizeExternalUrl('mailto:coach@example.com')).toBeNull()
    expect(normalizeExternalUrl('')).toBeNull()
  })
})

describe('contact links derived from the config', () => {
  it('builds mailto and WhatsApp links only for configured values', () => {
    expect(getContactLinks({ email: '', whatsapp: '' })).toEqual([])
    expect(getContactLinks({ email: 'coach@tacticalgenius.app', whatsapp: '' })).toEqual([
      { kind: 'email', href: 'mailto:coach@tacticalgenius.app', label: 'Email' },
    ])
    expect(getContactLinks({ email: '', whatsapp: '+20 (123) 456-7890' })).toEqual([
      { kind: 'whatsapp', href: 'https://wa.me/201234567890', label: 'WhatsApp' },
    ])
    expect(getContactLinks({ email: '', whatsapp: 'https://wa.me/201234567890' })[0]?.href).toBe(
      'https://wa.me/201234567890',
    )
    expect(getContactLinks({ email: 'not-an-email', whatsapp: '123' })).toEqual([])
  })

  it('prefers WhatsApp for the footer contact link and falls back to email', () => {
    expect(getPrimaryContactLink({ email: 'coach@tacticalgenius.app', whatsapp: '201234567890' })?.kind).toBe('whatsapp')
    expect(getPrimaryContactLink({ email: 'coach@tacticalgenius.app', whatsapp: '' })?.kind).toBe('email')
    expect(getPrimaryContactLink({ email: '', whatsapp: '' })).toBeNull()
  })

  it('ships contact slots that are safe to leave empty', () => {
    expect(typeof CONTACT_INFO.email).toBe('string')
    expect(typeof CONTACT_INFO.whatsapp).toBe('string')
    expect(getContactLinks(CONTACT_INFO).every((link) => link.href.startsWith('mailto:') || link.href.startsWith('https://'))).toBe(true)
  })

  it('publishes the official support email for refund and contact requests', () => {
    expect(CONTACT_INFO.email).toBe('momedany504@gmail.com')
    expect(getContactLinks(CONTACT_INFO)).toContainEqual({
      kind: 'email',
      href: 'mailto:momedany504@gmail.com',
      label: 'Email',
    })
  })
})
