import type { IncomingMessage, ServerResponse } from 'node:http'
import { Readable } from 'node:stream'
import { handleWorkspaceInvitationRequest } from '../server/workspaceInvitationsHandler.js'

export const config = { api: { bodyParser: false } }

export default async function workspaceInvitations(request: IncomingMessage, response: ServerResponse): Promise<void> {
  const headers = new Headers()
  const authorization = request.headers.authorization
  if (typeof authorization === 'string') headers.set('authorization', authorization)
  const method = request.method ?? 'GET'
  const stream = method !== 'GET' && method !== 'HEAD' ? Readable.toWeb(request) as ReadableStream<Uint8Array> : undefined
  const webRequest = new Request(`https://${request.headers.host ?? 'vercel.invalid'}/api/workspace-invitations`, {
    method, headers, ...(stream ? { body: stream, duplex: 'half' as const } : {}),
  })
  const result = await handleWorkspaceInvitationRequest(webRequest, process.env)
  response.statusCode = result.status
  result.headers.forEach((value, key) => response.setHeader(key, value))
  response.end(await result.text())
}
