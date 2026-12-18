import { Component } from 'react'
import type { ErrorInfo, ReactNode } from 'react'
import { RefreshCw, TriangleAlert } from 'lucide-react'

interface SceneErrorBoundaryProps {
  children: ReactNode
  onRetry: () => void
}

interface SceneErrorBoundaryState {
  error: Error | null
}

/**
 * Catches render or WebGL initialisation failures inside the 3D canvas so a
 * scene error never takes down the studio shell. The parent remounts the
 * canvas via `onRetry`.
 */
export class SceneErrorBoundary extends Component<SceneErrorBoundaryProps, SceneErrorBoundaryState> {
  state: SceneErrorBoundaryState = { error: null }

  static getDerivedStateFromError(error: unknown): SceneErrorBoundaryState {
    return { error: error instanceof Error ? error : new Error(String(error)) }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Tactical Studio 3D scene failed:', error, info.componentStack)
  }

  render(): ReactNode {
    const { error } = this.state
    if (!error) return this.props.children

    return (
      <div
        role="alert"
        data-scene-error=""
        className="flex h-full w-full items-center justify-center bg-[#07100c] p-5"
      >
        <div className="max-w-md rounded-2xl border border-line-strong bg-surface/90 p-5 text-center">
          <span className="mx-auto flex size-11 items-center justify-center rounded-xl border border-gold-300/25 bg-gold-300/10 text-gold-200">
            <TriangleAlert className="size-5" strokeWidth={1.8} aria-hidden="true" />
          </span>
          <h2 className="mt-3 text-[15px] font-semibold text-ink">The 3D scene could not be rendered</h2>
          <p className="mt-1.5 text-[12.5px] leading-5 text-ink-muted">
            {error.message || 'An unexpected error occurred while building the pitch.'}
          </p>
          <button
            type="button"
            onClick={this.props.onRetry}
            className="mt-4 inline-flex h-9 items-center gap-2 rounded-xl bg-turf-400 px-3.5 text-xs font-semibold text-canvas transition-colors hover:bg-turf-300"
          >
            <RefreshCw className="size-3.5" strokeWidth={2} aria-hidden="true" />
            Reload 3D view
          </button>
        </div>
      </div>
    )
  }
}
