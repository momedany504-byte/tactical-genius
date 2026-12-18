import { Route, Routes } from 'react-router-dom'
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

/**
 * Route table. The dashboard, Tactical Studio, Squads & Players and Formations
 * routes are live where implemented; remaining planned destinations render an
 * honest planned-module page inside the same application shell, and unknown
 * paths fall through to a designed 404.
 */
export function AppRoutes() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<DashboardPage />} />
        <Route path="studio" element={<StudioPage />} />
        <Route path="squads" element={<SquadsPage />} />
        <Route path="formations" element={<FormationsPage />} />
        <Route path="sessions" element={<SessionsPage />} />
        <Route path="library" element={<LibraryPage />} />
        <Route path="simulator" element={<SimulatorPage />} />
        <Route path="analyst" element={<AnalystPage />} />
        <Route path="workspace" element={<WorkspacePage />} />
        {PLANNED_MODULES.map((module) => (
          <Route
            key={module.id}
            path={module.path.replace(/^\//, '')}
            element={<PlannedModulePage moduleId={module.id} />}
          />
        ))}
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  )
}
