import { describe, expect, it } from 'vitest'
import analystPage from '../AnalystPage.tsx?raw'
import workspacePage from '../../workspace/WorkspacePage.tsx?raw'
import aboutBuildDialog from '../../../app/shell/AboutBuildDialog.tsx?raw'
import roadmap from '../../../config/roadmap.ts?raw'
import cloudClient from '../../../services/cloud/client.ts?raw'
import persistenceProject from '../../../services/persistence/project.ts?raw'
import localization from '../../../services/localization.ts?raw'
import studioCanvas from '../../studio/scene/StudioCanvas.tsx?raw'
import studio3dSupport from '../../studio/scene/webgl.ts?raw'
import earlyAccessCopy from '../../early-access/earlyAccessCopy.ts?raw'
import earlyAccessModal from '../../early-access/EarlyAccessModal.tsx?raw'
import brandKitCard from '../../settings/BrandKitCard.tsx?raw'
import settingsPage from '../../settings/SettingsPage.tsx?raw'
import sessionLibraryCard from '../../dashboard/SessionLibraryCard.tsx?raw'
import newBoardDialog from '../../dashboard/NewBoardDialog.tsx?raw'
import studioExportMenu from '../../studio/StudioExportMenu.tsx?raw'
import editorToolbar from '../../studio/editor/EditorToolbar.tsx?raw'
import legalContent from '../../legal/legalContent.ts?raw'
import legalPage from '../../legal/LegalPage.tsx?raw'
import pricing from '../../../config/pricing.ts?raw'
import landingPage from '../../landing/LandingPage.tsx?raw'

describe('user-facing copy avoids internal vendor and backend names', () => {
  it('shows friendly product labels instead of internal service names in rendered UI copy', () => {
    expect(workspacePage).toContain("'Connect Cloud Sync to sync workspaces across your devices.'")
    expect(workspacePage).not.toContain('Connect Supabase')

    expect(analystPage).toContain('sent securely for analysis.')
    expect(analystPage).toContain('measured in metres.')
    expect(analystPage).not.toContain('analysis queue')
    expect(analystPage).not.toContain('server round-trip')

    expect(aboutBuildDialog).toContain('Responsive navigation with a desktop sidebar and mobile menu')
    expect(aboutBuildDialog).not.toContain('Routed application shell')

    expect(roadmap).toContain('Sign-in and cloud sync, team collaboration, sharing and launch.')
    expect(roadmap).toContain('Grounded, evidence-linked analysis delivered securely.')
    expect(roadmap).not.toMatch(/Supabase auth|server-side API function|\bRLS\b/)
  })

  it('keeps cloud sync and local-save errors free of deployment, HTTP and storage-engine details', () => {
    for (const leaked of [
      'SUPABASE_URL', 'SUPABASE_ANON_KEY', 'APP_ORIGIN', 'VERCEL_URL', 'docs/DEPLOYMENT.md',
      'returned HTTP', 'server configuration', 'server invitation endpoint',
    ]) {
      expect(cloudClient, leaked).not.toContain(leaked)
    }
    expect(cloudClient).toContain("'Invite links are not configured yet. Please try again later.'")
    expect(cloudClient).toContain("'Cloud Sync is temporarily unavailable. Please try again.'")
    expect(cloudClient).toContain("'Invitations are not available right now. Please try again later.'")

    expect(persistenceProject).not.toContain('Browser storage is full')
    expect(persistenceProject).not.toContain('IndexedDB')
    expect(persistenceProject).toContain("'Storage is full on this device. Free up some space or download a backup, then try saving again.'")
  })

  it('keeps the shared EN/AR copy catalog and 3D fallback text free of vendor and stack names', () => {
    for (const leaked of [
      'Supabase', 'Vercel', 'GitHub', 'Jitsi', 'Gemini', 'DeepSeek', 'OpenAI', 'Groq',
      'OpenRouter', 'Cerebras', 'Mistral', 'Cloudflare', 'Postgres', 'Realtime',
      'Google Analytics', 'GA4', 'server-side', 'server endpoint', 'zero-server',
    ]) {
      expect(localization, leaked).not.toContain(leaked)
    }
    expect(localization).not.toContain("'Endpoint'")
    expect(localization).not.toContain('JSON backup')
    expect(studioCanvas).not.toContain('WebGL is unavailable or disabled')
    expect(studioCanvas).not.toContain('Graphics context lost')
    expect(studio3dSupport).not.toContain("reason: error instanceof Error ? error.message")
  })

  it('keeps Batch 1 Pro, Early Access, Brand Kit, set-piece and project-file copy free of vendor, storage and payment-processor names', () => {
    const newCopy = [
      earlyAccessCopy, earlyAccessModal, brandKitCard, settingsPage, sessionLibraryCard, newBoardDialog,
      studioExportMenu, editorToolbar, legalContent, legalPage, pricing, landingPage,
    ].join('\n')
    for (const leaked of [
      'Supabase', 'Vercel', 'Jitsi', 'meet.jit.si', 'Stripe', 'Paddle', 'Lemon Squeezy', 'Polar', 'Gumroad',
      'Gemini', 'Groq', 'OpenRouter', 'Cerebras', 'Mistral', 'DeepSeek', 'Postgres', 'IndexedDB', 'localStorage',
      'local storage', 'Realtime',
    ]) {
      expect(newCopy.toLowerCase(), `new user-facing copy leaks ${leaked}`).not.toContain(leaked.toLowerCase())
    }
    expect(earlyAccessCopy).toContain('Early Access')
    expect(earlyAccessCopy).toContain('final preparation')
    expect(earlyAccessCopy).not.toContain('Academy')
  })

  it('removes every Live Lecture / Jitsi mention from the landing page, its features, steps and CTAs', () => {
    for (const leaked of ['Live Lecture', 'Live Lectures', 'live lecture', 'live session', 'live-broadcast', 'Jitsi', 'meet.jit.si', 'Go live with']) {
      expect(landingPage, `landing page still mentions ${leaked}`).not.toContain(leaked)
    }
    expect(landingPage).not.toContain('Teach the game live')
    expect(landingPage).not.toContain('voice and screen sharing')
  })
})
