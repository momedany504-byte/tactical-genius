import type { IncomingMessage, ServerResponse } from 'node:http'
import { handleProcessQueueRequest } from '../../server/analysisWorker.js'
import { readAnalysisWorkerEnvironment } from '../../server/analysisWorkerEnvironment.js'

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

  // handleProcessQueueRequest prunes finished jobs older than the retention window before processing.
  const result = await handleProcessQueueRequest(
    webRequest,
    readAnalysisWorkerEnvironment(process.env),
    fetch,
  )

  response.statusCode = result.status
  result.headers.forEach((value, name) => response.setHeader(name, value))
  response.end(Buffer.from(await result.arrayBuffer()))
}
