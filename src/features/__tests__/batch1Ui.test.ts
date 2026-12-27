import { describe, expect, it } from 'vitest'
import analystPage from '../analyst/AnalystPage.tsx?raw'
import earlyAccessModal from '../early-access/EarlyAccessModal.tsx?raw'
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

  it('keeps a calm low-key Sign In / Account entry and hides Create Account while admin-only', () => {
    expect(topbar).toContain('data-account-link=""')
    expect(topbar).toContain("'/workspace?mode=sign-in'")
    expect(topbar).toContain("t(session ? 'Account' : 'Sign in')")
    expect(topbar).not.toContain('Create account')
    expect(sidebarContent).toContain("CLOUD_SYNC_MODE !== 'admin_only'")
    expect(sidebarContent).toContain("t('Sign in')")
    expect(sidebarContent).toContain("t('Create account')")
    expect(workspacePage).toContain('adminOnlyMode && !capabilities.isAdmin')
    expect(workspacePage).toContain("t('Projects stay saved on this device while cross-device sync is coming soon.')")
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
    expect(sessionLibraryCard).toContain('data-board-filter={item.id}')
    expect(sessionLibraryCard).toContain("label: 'Set Pieces'")
  })

  it('unlocks Pro previews for verified admins and opens Early Access (pro_feature) for locked controls instead of hiding them', () => {
    expect(brandKitCard).toContain("canUseProFeature('brand_kit', { isAdmin })")
    expect(brandKitCard).toContain("openEarlyAccess('pro_feature')")
    expect(brandKitCard).toContain('downscaleBrandLogoFile')
    expect(newBoardDialog).toContain("canUseProFeature('set_pieces_pro', { isAdmin })")
    expect(newBoardDialog).toContain("openEarlyAccess('pro_feature')")
    expect(newBoardDialog).toContain('data-set-piece-template={template.id}')
    expect(newBoardDialog).toContain('data-template-tier={template.tier}')
    expect(editorToolbar).toContain("canUseProFeature('pressing_tools', { isAdmin })")
    expect(editorToolbar).toContain("openEarlyAccess('pro_feature')")
    expect(editorToolbar).toContain('<ProBadge')
    expect(editorToolbar).toContain('data-tactical-layers-toggle=""')
    expect(editorTools).toContain("id: 'press-zone', label: 'Press Zone'")
    expect(editorTools).toContain("id: 'cover-shadow', label: 'Cover Shadow'")
    expect(editorTools).toContain('pro: true')
  })

  it('opens the fixed Early Access modal at quota exhaustion without queueing providers and offers the free local shape check', () => {
    expect(analystPage).toContain('data-run-local-shape-check=""')
    expect(analystPage).toContain('data-analysis-quota-mirror=""')
    expect(analystPage).toContain("tg:local-shape-check")
    expect(analystPage).toContain("openEarlyAccess('quota_reached')")
    expect(analystPage).toContain('computeLocalGeometricMetrics')
    expect(analystPage).toContain('setLocalAnalysisOpen(true)')
    expect(analystPage).not.toContain('Sign in to request an analysis.')
    // The client-side "mirror says exhausted" guard runs before any enqueue fetch.
    const guard = analystPage.indexOf('quotaMirror.remaining === 0')
    const enqueue = analystPage.indexOf('await enqueueAnalysis(payload)')
    expect(guard).toBeGreaterThan(-1)
    expect(enqueue).toBeGreaterThan(guard)
    expect(earlyAccessModal).toContain('/api/early-access')
    expect(earlyAccessModal).toContain("reason === 'quota_reached'")
    expect(earlyAccessModal).toContain('data-early-access-local=""')
    expect(earlyAccessModal).toContain('to="/refund"')
    expect(app).toContain('<EarlyAccessModal />')
  })
})
