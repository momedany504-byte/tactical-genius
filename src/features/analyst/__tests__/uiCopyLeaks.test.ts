import { describe, expect, it } from 'vitest'
import analystPage from '../AnalystPage.tsx?raw'
import workspacePage from '../../workspace/WorkspacePage.tsx?raw'
import liveLecturePage from '../../live-lecture/LiveLecturePage.tsx?raw'
import jitsi from '../../live-lecture/jitsi.ts?raw'
import roomSession from '../../live-lecture/RoomSession.ts?raw'
import peerSession from '../../live-lecture/PeerSession.ts?raw'
import aboutBuildDialog from '../../../app/shell/AboutBuildDialog.tsx?raw'
import roadmap from '../../../config/roadmap.ts?raw'
import cloudClient from '../../../services/cloud/client.ts?raw'
import persistenceProject from '../../../services/persistence/project.ts?raw'
import localization from '../../../services/localization.ts?raw'
import studioCanvas from '../../studio/scene/StudioCanvas.tsx?raw'
import studio3dSupport from '../../studio/scene/webgl.ts?raw'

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

  it('keeps Live Lecture errors friendly and free of provider, transport and deployment terms', () => {
    for (const leaked of [
      'Jitsi is not configured', 'Could not authorize the Jitsi meeting', 'Jitsi returned invalid meeting configuration',
      'Jitsi API script failed to load. Check the configured provider', 'Public Jitsi rooms', 'Jitsi API did not initialize',
      'Jitsi API script timed out', 'Jitsi device permission failed', 'Jitsi meeting could not be started',
      'Live Lecture needs Supabase', 'Live service is not configured', 'Check Realtime authorization',
      'P2P unavailable', 'configure TURN',
    ]) {
      for (const source of [liveLecturePage, jitsi, roomSession, peerSession]) {
        expect(source, leaked).not.toContain(leaked)
      }
    }
    expect(liveLecturePage).toContain("'Live video rooms are not configured yet.'")
    expect(liveLecturePage).toContain("'Public video rooms are open to anyone with the invite link.'")
    expect(liveLecturePage).toContain("'The video room could not load. Please check your connection and try again.'")
    expect(jitsi).toContain("'Camera or microphone permission was denied.'")
    expect(jitsi).toContain("'The video room could not be started. Please try again.'")
    expect(roomSession).toContain("'Live Lecture needs Cloud Sync to be configured.'")
    expect(roomSession).toContain("'Private room connection failed. Please try again.'")
    expect(roomSession).toContain("'Direct video connection unavailable. Check your network and try again.'")
    expect(peerSession).toContain("'Direct video connection unavailable. Check your network and try again.'")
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
})
