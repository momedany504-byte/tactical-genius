import { describe, expect, it } from 'vitest'
import { translate } from '../localization'

const ARABIC = /[\u0600-\u06FF]/

function expectArabic(key: string): void {
  const value = translate(key, 'ar')
  expect(value, `missing Arabic for "${key}"`).not.toBe(key)
  expect(value, `"${key}" has no Arabic script`).toMatch(ARABIC)
  expect(translate(key, 'en'), `English must stay unchanged for "${key}"`).toBe(key)
}

const LANDING_AND_LEGAL_KEYS = [
  'Features',
  'How it works',
  'Install App',
  'Installed',
  'Share App',
  'Link copied',
  'Could not copy the link.',
  'Privacy Policy',
  'Terms of Service',
  'Contact Us',
  'Tactical Genius home',
  'Tactical Genius mark',
  'Footer',
  'Legal',
  'Tactical Genius on social media',
  'Football Intelligence Platform',
  'The coaching workspace',
  'Everything you need to coach the idea.',
  '3D Tactical Studio',
  'Keyframe Simulation & Video Export',
  'Live Lectures',
  'Tactical board preview',
  'Quick Start',
  'Choose your pitch',
  'Build your idea',
  'Present it',
  'Last updated',
  'Quick Jump',
  'Back to Tactical Genius',
  'Also available',
  'Table of contents',
  'Link to section',
  'Email us',
  'Message us on WhatsApp',
  'Contact details are not published yet.',
  'WhatsApp',
  'Update Available',
  'A new version is ready to load.',
  'Refresh',
  'Dismiss',
]

const LANDING_COPY_KEYS = [
  'Turn your tactical idea into a living 3D plan. Build it, rehearse it frame by frame, and present it live — all from one coaching workspace.',
  'Local-first. Your work stays on your device until you choose to sync.',
  'Four connected tools take a plan from the drawing board to the dressing room — without leaving the browser.',
  'Build 11v11, 7v7 and futsal plans on a live, format-accurate 3D pitch — drag players, draw movements and save every detail.',
  'Rehearse every movement frame by frame and export a 30-second clip to share with your squad.',
  'Teach the game live with a synced tactical board, voice and screen sharing.',
  'Get evidence-linked coaching insights from your real setup — never fabricated match data.',
  'From blank pitch to dressing-room clarity in three steps.',
  '11v11, 7v7 or 5v5 Futsal — every format with its own true dimensions.',
  'Set the lineup, draw movements, or run an AI analysis on your setup.',
  'Go live with a Live Lecture or export a 30-second video of the simulation.',
  'Open your browser menu and choose “Install app” or “Add to Home Screen”.',
  'Tactical Genius is already installed on this device.',
  'A new version is ready to load.',
]

describe('identity landing, legal and PWA localization', () => {
  it('localizes every new landing, footer, legal and install/update label in Arabic', () => {
    for (const key of new Set([...LANDING_AND_LEGAL_KEYS, ...LANDING_COPY_KEYS])) expectArabic(key)
  })

  it('keeps the bilingual hero alternate line out of the catalog so it is never duplicated', () => {
    // The landing page renders its Arabic + English headlines from a bilingual pair.
    // If these strings were translated, the secondary line would repeat in Arabic mode.
    for (const key of ['See the game before it happens.', 'شاهد اللعبة قبل أن تحدث.', 'ابدأ الآن']) {
      expect(translate(key, 'ar'), `"${key}" must not be in the catalog`).toBe(key)
    }
  })

  it('keeps the existing English/Arabic labels for shared actions untouched', () => {
    expect(translate('Sign in', 'ar')).toMatch(ARABIC)
    expect(translate('Open Studio', 'ar')).toMatch(ARABIC)
    expect(translate('AI Tactical Analyst', 'ar')).toBe('المحلل التكتيكي بالذكاء الاصطناعي')
  })
})
