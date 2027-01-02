import { Navigate, Route, Routes } from 'react-router-dom'
import { PLANNED_MODULES } from '@/config/modules'
import { DashboardPage } from '@/features/dashboard/DashboardPage'
import { FormationsPage } from '@/features/formations/FormationsPage'
import { PlannedModulePage } from '@/features/planned/PlannedModulePage'
import { SquadsPage } from '@/features/squads/SquadsPage'
import { StudioPage } from '@/features/studio/StudioPage'
import { NotFoundPage } from './pages/NotFoundPage'
import { AppShell } from './shell/AppShell'
import { SessionsPage } from '@/features/sessions/SessionsPage'
import { LibraryPage } from '@/features/library/LibraryPage'
import { SimulatorPage } from '@/features/simulator/SimulatorPage'
import { AnalystPage } from '@/features/analyst/AnalystPage'
import { WorkspacePage } from '@/features/workspace/WorkspacePage'
import { PerformancePage } from '@/features/performance/PerformancePage'
import { LegalPage } from '@/features/legal/LegalPage'
import { LandingPage } from '@/features/landing/LandingPage'
import { RootGate } from './RootGate'
import { SettingsPage } from '@/features/settings/SettingsPage'
import { VideoTelestratorPage } from '@/features/telestrator/VideoTelestratorPage'
import { SharedBoardPage } from '@/features/share/SharedBoardPage'
import { MatchweekHubPage } from '@/features/matchweek/MatchweekHubPage'
import { AdminGiftPage } from '@/features/admin/AdminGiftPage'

/**
 * Implemented product modules render inside the shared application shell;
 * remaining planned destinations show their honest status, and unknown paths
 * fall through to a designed 404.
 *
 * `/` passes through RootGate first: anonymous visitors at a clean URL see the
 * identity landing page, while signed-in users, installed apps and deep links
 * fall straight through into AppShell. The legal pages sit outside both layers
 * so they are never blocked for anyone.
 */
export function AppRoutes() {
  return (
    <Routes>
      {/* Standalone legal pages: reachable logged out, outside the workspace shell and the landing gate. */}
      <Route path="privacy" element={<LegalPage document="privacy" />} />
      <Route path="terms" element={<LegalPage document="terms" />} />
      {/* Admin gift-code management: protected by ADMIN_GIFT_SECRET, outside the workspace shell. */}
      <Route path="/admin/gift" element={<AdminGiftPage />} />
      {/* The platform is free: the retired pricing page and email-gift activation flow
          no longer exist. Old links redirect home instead of crashing. */}
      <Route path="pricing" element={<Navigate to="/" replace />} />
      <Route path="activate-account" element={<Navigate to="/" replace />} />
      <Route path="share/:id" element={<SharedBoardPage />} />
      <Route path="brief/:shareId" element={<SharedBoardPage />} />
      <Route path="welcome" element={<LandingPage />} />

      <Route element={<RootGate />}>
        <Route element={<AppShell />}>
          <Route index element={<DashboardPage />} />
          <Route path="studio" element={<StudioPage />} />
          <Route path="matchweek" element={<MatchweekHubPage />} />
          <Route path="settings" element={<SettingsPage />} />
          {/* Retired address: clean redirect to the Dashboard; no live room can mount. */}
          <Route path="live-lecture" element={<Navigate to="/" replace />} />
          <Route path="squads" element={<SquadsPage />} />
          <Route path="formations" element={<FormationsPage />} />
          <Route path="sessions" element={<SessionsPage />} />
          <Route path="library" element={<LibraryPage />} />
          <Route path="simulator" element={<SimulatorPage />} />
          <Route path="analyst" element={<AnalystPage />} />
          <Route path="workspace" element={<WorkspacePage />} />
          <Route path="performance" element={<PerformancePage />} />
          <Route path="performance-analysis" element={<PerformancePage />} />
          <Route path="telestrator" element={<VideoTelestratorPage />} />
          {PLANNED_MODULES.map((module) => (
            <Route
              key={module.id}
              path={module.path.replace(/^\//, '')}
              element={<PlannedModulePage moduleId={module.id} />}
            />
          ))}
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Route>
    </Routes>
  )
}
