import { describe, expect, it } from 'vitest'
import analystPage from '../analyst/AnalystPage.tsx?raw'
import studioExportMenu from '../studio/StudioExportMenu.tsx?raw'
import editorToolbar from '../studio/editor/EditorToolbar.tsx?raw'
import editorTools from '../studio/editor/editorTools.ts?raw'
import brandKitCard from '../settings/BrandKitCard.tsx?raw'
import newBoardDialog from '../dashboard/NewBoardDialog.tsx?raw'
import sessionLibraryCard from '../dashboard/SessionLibraryCard.tsx?raw'
import topbar from '../../app/shell/Topbar.tsx?raw'
import sidebarContent from '../../app/shell/SidebarContent.tsx?raw'
import appRoutes from '../../app/AppRoutes.tsx?raw'
import rootGate from '../../app/RootGate.tsx?raw'
import app from '../../app/App.tsx?raw'
import appShell from '../../app/shell/AppShell.tsx?raw'
import studioHeader from '../studio/StudioHeader.tsx?raw'
import dashboardPage from '../dashboard/DashboardPage.tsx?raw'
import localSaveStatus from '../project-files/LocalSaveStatus.tsx?raw'
import workspacePage from '../workspace/WorkspacePage.tsx?raw'

describe('Batch 1 local-first UI boundaries', () => {
  it('opens Dashboard directly at / without a landing gate, login redirect, auth modal or onboarding', () => {
    expect(rootGate).not.toContain('LandingPage')
    expect(rootGate).not.toContain('shouldShowLandingPage')
    expect(appRoutes).toContain('<Route path="welcome" element={<LandingPage />} />')
    expect(appRoutes).toContain('<Route index element={<DashboardPage />} />')
    expect(appRoutes).not.toContain('live-lecture/LiveLecturePage')
  })

  it('has no sign-in / sign-up entry anywhere in the shell (local-first only)', () => {
    expect(topbar).not.toContain('data-account-link=""')
    expect(topbar).not.toContain("'/workspace?mode=sign-in'")
    expect(topbar).not.toContain("t(session ? 'Account' : 'Sign in')")
    expect(topbar).not.toContain('Sign in')
    expect(sidebarContent).not.toContain("CLOUD_SYNC_MODE !== 'admin_only'")
    expect(sidebarContent).not.toContain("t('Sign in')")
    expect(sidebarContent).not.toContain("t('Create account')")
    expect(workspacePage).not.toContain('useCapabilities')
    expect(workspacePage).not.toContain('signIn')
    expect(workspacePage).not.toContain('signUp')
    expect(workspacePage).not.toContain('adminOnlyMode')
    // Device ID is shown instead of an account email.
    expect(workspacePage).toContain('Device ID')
    expect(workspacePage).toContain('tg:device:id')
  })

  it('shows the calm Saved-on-this-device badge in Studio and Dashboard headers and an export .json save-failure warning', () => {
    expect(localSaveStatus).toContain('data-local-save-badge')
    expect(localSaveStatus).toContain("t('Saved on this device')")
    expect(localSaveStatus).toContain("t('Save needs attention')")
    expect(localSaveStatus).toContain('data-local-save-warning=""')
    expect(localSaveStatus).toContain('Local saving is unavailable on this device. Export your projects as .json')
    expect(localSaveStatus).toContain("t('Export projects as .json')")
    expect(localSaveStatus).toContain('transfer.exportProject')
    expect(studioHeader).toContain('<LocalSaveBadge />')
    expect(dashboardPage).toContain('<LocalSaveBadge />')
    expect(appShell).toContain('<LocalSaveWarning />')
  })

  it('keeps the Studio and Dashboard project-file actions with a strict mobile-friendly JSON input', () => {
    expect(studioExportMenu).toContain('useProjectFileTransfer')
    expect(studioExportMenu).toContain('data-export-project-json=""')
    expect(studioExportMenu).toContain('data-import-project-json=""')
    expect(studioExportMenu).toContain("t('Export Project (.json)')")
    expect(studioExportMenu).toContain("t('Import Project (.json)')")
    expect(studioExportMenu).toContain("t('Project File')")
    // Existing exports stay intact; video export stays out of Studio and image export out of Performance.
    expect(studioExportMenu).toContain("t('Export Image (PNG)')")
    expect(studioExportMenu).toContain('data-export-drill-card=""')
    expect(studioExportMenu).not.toContain('recordSimulationVideo')
    expect(sessionLibraryCard).toContain('data-export-all-json=""')
    expect(sessionLibraryCard).toContain('data-export-board-json={session.id}')
    expect(sessionLibraryCard).toContain('data-import-project-json=""')
    expect(sessionLibraryCard).toContain('data-new-board=""')
    expect(sessionLibraryCard).not.toContain('data-board-filter')
    expect(sessionLibraryCard).not.toContain('Set Pieces')
    expect(newBoardDialog).toContain('Open Play')
    expect(newBoardDialog).not.toContain('set-piece-template')
  })

  it('keeps every tool free: no Pro gates, badges or Early Access modals anywhere in the UI', () => {
    // The platform is 100% free — no feature may be locked behind a paywall.
    expect(brandKitCard).toContain('downscaleBrandLogoFile')
    expect(brandKitCard).not.toContain('canUseProFeature')
    expect(brandKitCard).not.toContain('openEarlyAccess')
    expect(editorToolbar).not.toContain('canUseProFeature')
    expect(editorToolbar).not.toContain('openEarlyAccess')
    expect(editorToolbar).not.toContain('<ProBadge')
    expect(editorToolbar).toContain('data-tactical-layers-toggle=""')
    expect(editorTools).toContain("id: 'press-zone', label: 'Press Zone'")
    expect(editorTools).toContain("id: 'cover-shadow', label: 'Cover Shadow'")
    expect(studioExportMenu).not.toContain('canUseProFeature')
    expect(studioExportMenu).not.toContain('openEarlyAccess')
    expect(studioExportMenu).toContain('<MatchDayPackDialog')
    expect(app).not.toContain('EarlyAccessModal')
  })

  it('runs analysis without a quota gate and keeps local engineering off the primary Analyst view', () => {
    expect(analystPage).not.toContain('data-run-local-shape-check=""')
    expect(analystPage).not.toContain('data-analysis-quota-mirror=""')
    expect(analystPage).not.toContain('tg:local-shape-check')
    expect(analystPage).not.toContain('openEarlyAccess')
    expect(analystPage).not.toContain('computeLocalGeometricMetrics')
    expect(analystPage).not.toContain('Local Engineering Analysis')
    expect(analystPage).not.toContain('Run free shape check')
    expect(analystPage).not.toContain('Sign in to request an analysis.')
    // Analysis is enqueued directly; no client-side quota guard blocks it.
    expect(analystPage).not.toContain('quotaMirror.remaining === 0')
    expect(analystPage).toContain('await enqueueAnalysis(payload)')
  })
})
