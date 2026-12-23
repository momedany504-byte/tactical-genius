import type { IncomingMessage, ServerResponse } from 'node:http'
import { handleProcessQueueRequest } from '../../server/analysisWorker.js'

export const config = { api: { bodyParser: false } }

/**
 * Vercel Node function adapter for the queue worker. Invoke it with
 * `Authorization: Bearer <CRON_SECRET>` (or `x-cron-secret: <CRON_SECRET>`).
 */
export default async function processQueue(request: IncomingMessage, response: ServerResponse): Promise<void> {
  const headers = new Headers()
  const authorization = request.headers.authorization
  const cronSecret = request.headers['x-cron-secret']
  if (typeof authorization === 'string') headers.set('authorization', authorization)
  if (typeof cronSecret === 'string') headers.set('x-cron-secret', cronSecret)

  const method = request.method ?? 'GET'
  const webRequest = new Request('https://vercel.invalid/api/worker/process-queue', { method, headers })

  const result = await handleProcessQueueRequest(
    webRequest,
    {
      CRON_SECRET: process.env.CRON_SECRET,
      SUPABASE_URL: process.env.SUPABASE_URL,
      SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
      GEMINI_API_KEY: process.env.GEMINI_API_KEY,
      GEMINI_MODEL: process.env.GEMINI_MODEL,
      GROQ_API_KEY: process.env.GROQ_API_KEY,
      GROQ_MODEL: process.env.GROQ_MODEL,
      CEREBRAS_API_KEY: process.env.CEREBRAS_API_KEY,
      CEREBRAS_MODEL: process.env.CEREBRAS_MODEL,
      MISTRAL_API_KEY: process.env.MISTRAL_API_KEY,
      MISTRAL_MODEL: process.env.MISTRAL_MODEL,
      OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY,
      OPENROUTER_MODEL: process.env.OPENROUTER_MODEL,
      GITHUB_MODELS_TOKEN: process.env.GITHUB_MODELS_TOKEN,
      GITHUB_MODELS_MODEL: process.env.GITHUB_MODELS_MODEL,
      CLOUDFLARE_ACCOUNT_ID: process.env.CLOUDFLARE_ACCOUNT_ID,
      CLOUDFLARE_API_TOKEN: process.env.CLOUDFLARE_API_TOKEN,
      CLOUDFLARE_MODEL: process.env.CLOUDFLARE_MODEL,
    },
    fetch,
  )

  response.statusCode = result.status
  result.headers.forEach((value, name) => response.setHeader(name, value))
  response.end(Buffer.from(await result.arrayBuffer()))
}
