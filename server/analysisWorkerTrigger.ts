/**
 * Immediate post-enqueue worker trigger for `/api/analyze`.
 *
 * On Vercel the single claim+process pass runs inside `waitUntil` from
 * `@vercel/functions`, so the enqueue response returns immediately while the
 * function stays alive until the job reaches `completed` or `failed`. Runtimes
 * without a Vercel request context await the same pass inline so a freshly
 * enqueued job is never left pending while waiting for an external cron.
 *
 * The internal trigger calls the worker processing function directly. The
 * protected HTTP worker endpoint remains available for cron/manual invocations
 * and continues to require `CRON_SECRET`.
 */
import { waitUntil } from '@vercel/functions'
import { sanitizeProviderError } from './analysisProviders.js'
import { processNextAnalysisJob } from './analysisWorker.js'
import type { AnalysisWorkerEnvironment, ProcessQueueSummary } from './analysisWorker.js'

const REQUEST_CONTEXT_SYMBOL = Symbol.for('@vercel/request-context')

interface RequestContext {
  waitUntil?: (task: Promise<unknown>) => void
}

interface RequestContextStore {
  get?: () => unknown
}

export interface ImmediateWorkerLogger {
  error: (message: string) => void
  warn: (message: string) => void
}

export interface ImmediateQueueProcessingOptions {
  fetcher?: typeof fetch
  logger?: ImmediateWorkerLogger
  /** Newly enqueued job id to claim before falling back to the pending queue. */
  jobId?: string
  /** Schedules background work; returns false when no post-response runtime is available. */
  schedule?: (task: Promise<unknown>) => boolean
}

function workerSecrets(env: AnalysisWorkerEnvironment): string[] {
  return [
    env.SUPABASE_SERVICE_ROLE_KEY,
    env.CRON_SECRET,
    env.GEMINI_API_KEY,
    env.GROQ_API_KEY,
    env.CEREBRAS_API_KEY,
    env.MISTRAL_API_KEY,
    env.OPENROUTER_API_KEY,
    env.NVIDIA_API_KEY,
    env.GITHUB_MODELS_TOKEN,
    env.CLOUDFLARE_API_TOKEN,
  ].filter((value): value is string => typeof value === 'string' && value.trim().length >= 4)
}

function scheduleWithVercelWaitUntil(task: Promise<unknown>, logger: ImmediateWorkerLogger): boolean {
  const store = (globalThis as Record<symbol, unknown>)[REQUEST_CONTEXT_SYMBOL] as RequestContextStore | undefined
  const context = store?.get?.() as RequestContext | undefined
  if (typeof context?.waitUntil !== 'function') return false
  try {
    waitUntil(task)
    return true
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    logger.error(`[analyze] waitUntil could not schedule immediate queue processing: ${sanitizeProviderError(message)}`)
    return false
  }
}

/**
 * Runs one immediate worker pass after a job is enqueued. Worker failures and
 * thrown errors are logged clearly with credentials redacted and never reject.
 */
export async function triggerImmediateQueueProcessing(
  env: AnalysisWorkerEnvironment,
  options: ImmediateQueueProcessingOptions = {},
): Promise<ProcessQueueSummary | null> {
  const logger = options.logger ?? console
  const fetcher = options.fetcher ?? fetch
  const secrets = workerSecrets(env)
  const workerTask: Promise<ProcessQueueSummary | null> = processNextAnalysisJob(env, fetcher, options.jobId)
    .then((summary) => {
      if (summary.processed === 1 && summary.status === 'failed') {
        logger.error(
          `[analyze] Immediate queue processing failed for job ${summary.job_id ?? 'unknown'}: ${sanitizeProviderError(summary.error ?? 'Unknown worker failure.', secrets)}`,
        )
      } else if (summary.processed === 1 && summary.status === 'deferred') {
        logger.warn(`[analyze] Immediate queue processing deferred job ${summary.job_id ?? 'unknown'} because every configured provider is cooling down.`)
      }
      return summary
    })
    .catch((error: unknown) => {
      const message = sanitizeProviderError(error instanceof Error ? error.message : String(error), secrets)
      logger.error(`[analyze] Immediate queue processing threw an error: ${message}`)
      return null
    })

  const schedule = options.schedule ?? ((task: Promise<unknown>) => scheduleWithVercelWaitUntil(task, logger))
  let scheduled = false
  try {
    scheduled = schedule(workerTask)
  } catch (error) {
    const message = sanitizeProviderError(error instanceof Error ? error.message : String(error), secrets)
    logger.error(`[analyze] Immediate queue processing scheduler failed: ${message}`)
    scheduled = false
  }
  if (scheduled) return null
  return workerTask
}
