import { BrowserRouter } from 'react-router-dom'
import { ToastProvider } from '@/components/ui/toast/ToastProvider'
import { AppRoutes } from './AppRoutes'
import { ErrorBoundary } from './ErrorBoundary'
import { PersistenceBoundary } from '@/features/sessions/PersistenceBoundary'
import { LocalizedContent } from '@/services/localization'

/**
 * Application entry component.
 * Phase 1 introduces the routed shell: BrowserRouter provides client-side
 * navigation, ToastProvider backs shell notifications, and ErrorBoundary
 * guards the whole tree with a recovery screen.
 */
export default function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <ToastProvider>
          <PersistenceBoundary><LocalizedContent><AppRoutes /></LocalizedContent></PersistenceBoundary>
        </ToastProvider>
      </BrowserRouter>
    </ErrorBoundary>
  )
}
