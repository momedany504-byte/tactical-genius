import type { AnalysisWorkerEnvironment } from './analysisWorker.js'

type EnvironmentSource = Readonly<Record<string, string | undefined>>

/**
 * Reads the server-only worker/provider environment. Shared by the worker HTTP
 * endpoint and the immediate post-enqueue trigger in `/api/analyze` so both
 * paths always resolve the same provider credentials and overrides.
 */
export function readAnalysisWorkerEnvironment(source: EnvironmentSource = process.env): AnalysisWorkerEnvironment {
  return {
    CRON_SECRET: source.CRON_SECRET,
    SUPABASE_URL: source.SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: source.SUPABASE_SERVICE_ROLE_KEY,
    GEMINI_API_KEY: source.GEMINI_API_KEY,
    GEMINI_MODEL: source.GEMINI_MODEL,
    GROQ_API_KEY: source.GROQ_API_KEY,
    GROQ_MODEL: source.GROQ_MODEL,
    CEREBRAS_API_KEY: source.CEREBRAS_API_KEY,
    CEREBRAS_MODEL: source.CEREBRAS_MODEL,
    MISTRAL_API_KEY: source.MISTRAL_API_KEY,
    MISTRAL_MODEL: source.MISTRAL_MODEL,
    OPENROUTER_API_KEY: source.OPENROUTER_API_KEY,
    OPENROUTER_MODEL: source.OPENROUTER_MODEL,
    NVIDIA_API_KEY: source.NVIDIA_API_KEY,
    NVIDIA_MODEL: source.NVIDIA_MODEL,
    GITHUB_MODELS_TOKEN: source.GITHUB_MODELS_TOKEN,
    GITHUB_MODELS_MODEL: source.GITHUB_MODELS_MODEL,
    CLOUDFLARE_ACCOUNT_ID: source.CLOUDFLARE_ACCOUNT_ID,
    CLOUDFLARE_API_TOKEN: source.CLOUDFLARE_API_TOKEN,
    CLOUDFLARE_MODEL: source.CLOUDFLARE_MODEL,
    APP_ORIGIN: source.APP_ORIGIN,
  }
}
