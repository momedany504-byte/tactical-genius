import { Component } from 'react'
import type { ErrorInfo, ReactNode } from 'react'
import { ArrowLeft, RotateCcw, TriangleAlert } from 'lucide-react'
import { BrandMark } from '@/components/brand/BrandMark'
import { BRAND } from '@/config/brand'
import { getButtonClassName } from '@/components/ui/buttonStyles'

interface ErrorBoundaryProps {
  children: ReactNode
}

interface ErrorBoundaryState {
  hasError: boolean
  reference: string | null
}

/**
 * Last line of defence for unexpected render errors. Shows a calm, branded
 * recovery screen with working actions instead of a blank page.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, reference: null }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return {
      hasError: true,
      reference: `TG-${Date.now().toString(36).toUpperCase()}`,
    }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Tactical Genius recovered from an unexpected render error.', error, info)
  }

  private handleRetry = () => {
    this.setState({ hasError: false, reference: null })
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children
    }

    return (
      <div className="flex min-h-dvh items-center justify-center bg-canvas px-5 py-12 text-ink">
        <div className="tg-rise w-full max-w-lg rounded-3xl border border-line bg-surface/80 p-6 shadow-panel sm:p-8">
          <div className="flex items-center gap-2.5">
            <BrandMark className="h-9 w-9" />
            <span className="text-[12px] font-bold tracking-[0.2em] text-ink">
              TACTICAL <span className="text-turf-300">GENIUS</span>
            </span>
          </div>

          <span className="mt-7 flex size-11 items-center justify-center rounded-xl border border-red-400/30 bg-red-400/10 text-red-200">
            <TriangleAlert className="size-5" strokeWidth={1.8} aria-hidden="true" />
          </span>
          <p className="mt-4 font-mono text-[10.5px] font-semibold uppercase tracking-[0.2em] text-red-200">
            Unexpected error
          </p>
          <h1 className="mt-2 text-[1.6rem] font-semibold leading-tight tracking-[-0.03em] text-ink">
            This view hit an unexpected problem.
          </h1>
          <p className="mt-3 text-[13.5px] leading-6 text-ink-muted">
            Nothing you entered was sent anywhere — this build stores no data. Try rendering the view
            again, or return to the dashboard. If the problem repeats, include the reference below
            when reporting it.
          </p>

          {this.state.reference ? (
            <p className="mt-4 rounded-lg border border-line bg-canvas/60 px-3 py-2 font-mono text-[11px] text-ink-subtle">
              Reference: <span className="text-ink-muted">{this.state.reference}</span>
            </p>
          ) : null}

          <div className="mt-6 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={this.handleRetry}
              className={getButtonClassName({ variant: 'primary', size: 'md' })}
            >
              <RotateCcw className="size-4" strokeWidth={2} aria-hidden="true" />
              Try again
            </button>
            <a href="/" className={getButtonClassName({ variant: 'secondary', size: 'md' })}>
              <ArrowLeft className="size-4" strokeWidth={1.9} aria-hidden="true" />
              Back to dashboard
            </a>
          </div>

          <p className="mt-6 border-t border-line/70 pt-4 font-mono text-[10px] uppercase tracking-[0.12em] text-ink-subtle">
            {BRAND.name} v{BRAND.version} · {BRAND.phase}
          </p>
        </div>
      </div>
    )
  }
}
