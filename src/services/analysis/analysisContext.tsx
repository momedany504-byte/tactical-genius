import { createContext, useCallback, useContext, useRef, useState } from 'react'
import type { QueuedAnalysisResult } from '@/domain'
import type { AnalysisQueueRow } from '@/domain'
import { watchAnalysisJob } from './realtime'

interface ActiveJob {
  id: string
  language: 'en' | 'ar'
  hash: string
}

interface DisplayedResult {
  record: QueuedAnalysisResult
  language: 'en' | 'ar'
}

type DraftMessage = { key?: string; text?: string } | null

interface AnalysisContextValue {
  activeJob: ActiveJob | null
  stage: number
  displayed: DisplayedResult | null
  message: DraftMessage
  submitting: boolean
  /** Registers a new in-flight job and starts watching it (persists across route changes). */
  startJob: (id: string, language: 'en' | 'ar', hash: string, onCompleted: (row: AnalysisQueueRow, language: 'en' | 'ar', hash: string) => void, onFailed: () => void) => void
  setDisplayed: (record: QueuedAnalysisResult | null, language: 'en' | 'ar') => void
  setMessage: (message: DraftMessage) => void
  setStage: (stage: number) => void
  setSubmitting: (submitting: boolean) => void
  clearJob: () => void
}

const AnalysisContext = createContext<AnalysisContextValue | null>(null)

export function useAnalysisContext(): AnalysisContextValue {
  const ctx = useContext(AnalysisContext)
  if (!ctx) throw new Error('useAnalysisContext must be used within an AnalysisProvider')
  return ctx
}

interface AnalysisProviderProps {
  children: import('react').ReactNode
}

export function AnalysisProvider({ children }: AnalysisProviderProps) {
  const [activeJob, setActiveJob] = useState<ActiveJob | null>(null)
  const [stage, setStage] = useState(1)
  const [displayed, setDisplayed] = useState<DisplayedResult | null>(null)
  const [message, setMessage] = useState<DraftMessage>(null)
  const [submitting, setSubmitting] = useState(false)

  // Holds the active watch stop function so it persists across route changes.
  // Only stopped when the job reaches a terminal state or clearJob is called.
  const stopWatchRef = useRef<(() => void) | null>(null)

  const startJob = useCallback((id: string, language: 'en' | 'ar', hash: string, onCompleted: (row: AnalysisQueueRow, language: 'en' | 'ar', hash: string) => void, onFailed: () => void) => {
    // Stop any previous watch before starting a new one.
    stopWatchRef.current?.()
    setActiveJob({ id, language, hash })
    setSubmitting(false)
    setStage(1)
    setMessage(null)

    let settled = false
    const stop = watchAnalysisJob(id, {
      onRow: (row) => {
        if (settled) return
        if (row.status === 'completed') {
          settled = true
          stopWatchRef.current = null
          onCompleted(row, language, hash)
        } else if (row.status === 'failed') {
          settled = true
          stopWatchRef.current = null
          onFailed()
        }
      },
      // A permanent poll error (4xx, e.g. invalid_request) stops the watch and
      // surfaces the failure instead of spinning forever on "in progress".
      onError: () => {
        if (settled) return
        settled = true
        stopWatchRef.current = null
        clearJob()
        onFailed()
      },
    })
    stopWatchRef.current = stop
  }, [])

  const clearJob = useCallback(() => {
    stopWatchRef.current?.()
    stopWatchRef.current = null
    setActiveJob(null)
    setStage(1)
    setSubmitting(false)
    setMessage(null)
  }, [])

  const value: AnalysisContextValue = {
    activeJob,
    stage,
    displayed,
    message,
    submitting,
    startJob,
    setDisplayed: (record, language) => setDisplayed(record ? { record, language } : null),
    setMessage,
    setStage,
    setSubmitting,
    clearJob,
  }

  return <AnalysisContext.Provider value={value}>{children}</AnalysisContext.Provider>
}
