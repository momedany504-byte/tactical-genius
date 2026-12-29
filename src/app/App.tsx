import { BrowserRouter } from 'react-router-dom'
import { ToastProvider } from '@/components/ui/toast/ToastProvider'
import { AppRoutes } from './AppRoutes'
import { ErrorBoundary } from './ErrorBoundary'
import { PersistenceBoundary } from '@/features/sessions/PersistenceBoundary'
import { LocalizedContent } from '@/services/localization'
import { AnalyticsTracker } from './AnalyticsTracker'
import { DeepLinkHandler } from './DeepLinkHandler'
import { PwaUpdatePrompt } from '@/components/pwa/PwaUpdatePrompt'
import { EarlyAccessModal } from '@/features/early-access/EarlyAccessModal'
import { AnalysisProvider } from '@/services/analysis/analysisContext'

/**
 * Application entry component.
 * Phase 1 introduces the routed shell: BrowserRouter provides client-side
 * navigation, ToastProvider backs shell notifications, and ErrorBoundary
 * guards the whole tree with a recovery screen.
 *
 * AnalysisProvider sits above the router so the in-flight analysis job,
 * its loading/error state and the watch subscription survive route changes:
 * navigating to Tactical Studio or elsewhere never cancels the request, and
 * returning to Analyst shows the live progress or completed result.
 */
export default function App() {
  return (
    <ErrorBoundary>
      <AnalysisProvider>
        <BrowserRouter>
          <ToastProvider>
            <PersistenceBoundary>
              <LocalizedContent>
                <AnalyticsTracker />
                <DeepLinkHandler />
                <AppRoutes />
                <EarlyAccessModal />
                <PwaUpdatePrompt />
              </LocalizedContent>
            </PersistenceBoundary>
          </ToastProvider>
        </BrowserRouter>
      </AnalysisProvider>
    </ErrorBoundary>
  )
}
