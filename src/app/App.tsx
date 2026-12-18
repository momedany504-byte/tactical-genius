import { BrowserRouter } from 'react-router-dom'
import { ToastProvider } from '@/components/ui/toast/ToastProvider'
import { AppRoutes } from './AppRoutes'
import { ErrorBoundary } from './ErrorBoundary'
import { PersistenceBoundary } from '@/features/sessions/PersistenceBoundary'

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
          <PersistenceBoundary><AppRoutes /></PersistenceBoundary>
        </ToastProvider>
      </BrowserRouter>
    </ErrorBoundary>
  )
}
