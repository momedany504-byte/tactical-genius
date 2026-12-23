/**
 * Provider registry for the asynchronous analysis worker.
 *
 * Every provider is optional and enabled only when its server-side environment
 * variables are present. The browser never sees these keys. Each request uses
 * temperature 0.2 and the shared JSON contract from `analysisPrompt.ts`.
 */
import { validateTacticalAnalysisOutput } from '../src/domain/analysisQueue.js'
import type { TacticalAnalysisOutput } from '../src/domain/analysisQueue.js'

export const PROVIDER_NAMES = ['gemini', 'groq', 'cerebras', 'mistral', 'openrouter', 'github', 'cloudflare'] as const
export type ProviderName = (typeof PROVIDER_NAMES)[number]

export interface ProviderEnvironment {
  GEMINI_API_KEY?: string
  GEMINI_MODEL?: string
  GROQ_API_KEY?: string
  GROQ_MODEL?: string
  CEREBRAS_API_KEY?: string
  CEREBRAS_MODEL?: string
  MISTRAL_API_KEY?: string
  MISTRAL_MODEL?: string
  OPENROUTER_API_KEY?: string
  OPENROUTER_MODEL?: string
  GITHUB_MODELS_TOKEN?: string
  GITHUB_MODELS_MODEL?: string
  CLOUDFLARE_ACCOUNT_ID?: string
  CLOUDFLARE_API_TOKEN?: string
  CLOUDFLARE_MODEL?: string
}

export interface AnalysisMessage {
  role: 'system' | 'user'
  content: string
}

export interface ProviderDefinition {
  name: ProviderName
  endpoint: string
  apiKey: string
  model: string
  /** OpenAI-compatible JSON-object response mode; Cloudflare Workers AI may not support it on every model. */
  supportsJsonObject: boolean
}

export const ANALYSIS_TEMPERATURE = 0.2
export const PROVIDER_TIMEOUT_MS = 30_000

export class ProviderRequestError extends Error {
  readonly provider: ProviderName
  readonly status: number | null
  readonly rateLimited: boolean

  constructor(provider: ProviderName, message: string, options: { status?: number | null; rateLimited?: boolean } = {}) {
    super(message)
    this.name = 'ProviderRequestError'
    this.provider = provider
    this.status = options.status ?? null
    this.rateLimited = options.rateLimited ?? false
  }
}

const read = (value: string | undefined): string => (typeof value === 'string' ? value.trim() : '')

/** Builds the ordered registry of providers that have complete server credentials. */
export function buildProviderRegistry(env: ProviderEnvironment): ProviderDefinition[] {
  const registry: ProviderDefinition[] = []

  const geminiKey = read(env.GEMINI_API_KEY)
  if (geminiKey) {
    registry.push({
      name: 'gemini',
      endpoint: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
      apiKey: geminiKey,
      model: read(env.GEMINI_MODEL) || 'gemini-3.5-flash-lite',
      supportsJsonObject: true,
    })
  }

  const groqKey = read(env.GROQ_API_KEY)
  if (groqKey) {
    registry.push({
      name: 'groq',
      endpoint: 'https://api.groq.com/openai/v1/chat/completions',
      apiKey: groqKey,
      model: read(env.GROQ_MODEL) || 'openai/gpt-oss-120b',
      supportsJsonObject: true,
    })
  }

  const cerebrasKey = read(env.CEREBRAS_API_KEY)
  if (cerebrasKey) {
    registry.push({
      name: 'cerebras',
      endpoint: 'https://api.cerebras.ai/v1/chat/completions',
      apiKey: cerebrasKey,
      model: read(env.CEREBRAS_MODEL) || 'llama-3.3-70b',
      supportsJsonObject: true,
    })
  }

  const mistralKey = read(env.MISTRAL_API_KEY)
  if (mistralKey) {
    registry.push({
      name: 'mistral',
      endpoint: 'https://api.mistral.ai/v1/chat/completions',
      apiKey: mistralKey,
      model: read(env.MISTRAL_MODEL) || 'mistral-small-latest',
      supportsJsonObject: true,
    })
  }

  const openrouterKey = read(env.OPENROUTER_API_KEY)
  if (openrouterKey) {
    registry.push({
      name: 'openrouter',
      endpoint: 'https://openrouter.ai/api/v1/chat/completions',
      apiKey: openrouterKey,
      model: read(env.OPENROUTER_MODEL) || 'openrouter/free',
      supportsJsonObject: true,
    })
  }

  const githubToken = read(env.GITHUB_MODELS_TOKEN)
  if (githubToken) {
    registry.push({
      name: 'github',
      endpoint: 'https://models.github.ai/inference/chat/completions',
      apiKey: githubToken,
      model: read(env.GITHUB_MODELS_MODEL) || 'openai/gpt-4o-mini',
      supportsJsonObject: true,
    })
  }

  const cloudflareAccount = read(env.CLOUDFLARE_ACCOUNT_ID)
  const cloudflareToken = read(env.CLOUDFLARE_API_TOKEN)
  if (cloudflareAccount && cloudflareToken) {
    registry.push({
      name: 'cloudflare',
      endpoint: `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(cloudflareAccount)}/ai/v1/chat/completions`,
      apiKey: cloudflareToken,
      model: read(env.CLOUDFLARE_MODEL) || '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
      supportsJsonObject: false,
    })
  }

  return registry
}

/** Removes credentials and truncates provider diagnostics before storing or returning them. */
export function sanitizeProviderError(message: string, secrets: readonly string[] = []): string {
  let output = message
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [REDACTED]')
    .replace(/\s+/g, ' ')
    .trim()
  for (const secret of secrets) {
    const trimmed = secret.trim()
    if (trimmed.length >= 4) output = output.split(trimmed).join('[REDACTED]')
  }
  return output.slice(0, 400)
}

/** Finds balanced top-level `{...}` candidates in arbitrary text, ignoring braces inside JSON strings. */
function balancedObjectCandidates(text: string): string[] {
  const candidates: string[] = []
  let cursor = 0
  while (cursor < text.length) {
    const start = text.indexOf('{', cursor)
    if (start < 0) break
    let depth = 0
    let inString = false
    let escaped = false
    let end = -1
    for (let index = start; index < text.length; index += 1) {
      const char = text[index]
      if (inString) {
        if (escaped) escaped = false
        else if (char === '\\') escaped = true
        else if (char === '"') inString = false
        continue
      }
      if (char === '"') {
        inString = true
      } else if (char === '{') {
        depth += 1
      } else if (char === '}') {
        depth -= 1
        if (depth === 0) {
          end = index
          break
        }
      }
    }
    if (end < 0) {
      cursor = start + 1
      continue
    }
    candidates.push(text.slice(start, end + 1))
    cursor = end + 1
  }
  return candidates
}

/**
 * Parses the JSON object from a provider message, tolerating markdown fences
 * (including fences wrapped in prose), surrounding text, BOMs and prose braces
 * before the real outermost `{...}` object.
 */
export function extractJsonObject(text: string): unknown {
  const trimmed = text.replace(/^\uFEFF/, '').trim()
  const candidates: string[] = []
  const fence = /```[A-Za-z0-9_-]*\s*([\s\S]*?)```/g
  for (const match of trimmed.matchAll(fence)) {
    const content = match[1]?.trim()
    if (!content) continue
    candidates.push(content)
    candidates.push(...balancedObjectCandidates(content))
  }
  candidates.push(trimmed)
  candidates.push(...balancedObjectCandidates(trimmed))
  for (const candidate of candidates) {
    try {
      return JSON.parse(candidate)
    } catch {
      /* Try the next candidate representation. */
    }
  }
  throw new Error('The provider response did not contain a JSON object.')
}

function messageContent(payload: unknown): string {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('The provider returned an unexpected response shape.')
  }
  const record = payload as Record<string, unknown>
  const choices = Array.isArray(record.choices) ? record.choices : null
  const first = choices?.[0]
  if (first && typeof first === 'object' && !Array.isArray(first)) {
    const choice = first as Record<string, unknown>
    const message = choice.message
    if (message && typeof message === 'object' && !Array.isArray(message)) {
      const content = (message as Record<string, unknown>).content
      if (typeof content === 'string') return content
      if (content && typeof content === 'object' && !Array.isArray(content)) return JSON.stringify(content)
      if (Array.isArray(content)) {
        const joined = content
          .map((part) => (part && typeof part === 'object' && typeof (part as { text?: unknown }).text === 'string' ? (part as { text: string }).text : ''))
          .join('')
        if (joined.trim()) return joined
      }
    }
    if (typeof choice.text === 'string') return choice.text
  }
  const result = record.result
  if (result && typeof result === 'object') {
    const response = (result as Record<string, unknown>).response
    if (typeof response === 'string') return response
    if (response && typeof response === 'object') return JSON.stringify(response)
  }
  if (typeof record.response === 'string') return record.response
  throw new Error('The provider response did not include any message content.')
}

function coerceArrayFields(value: unknown): unknown {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value
  const fields = ['strengths', 'weaknesses_and_gaps', 'player_by_player_movements', 'actionable_tactical_solutions']
  const out = { ...(value as Record<string, unknown>) }
  for (const f of fields) {
    const v = out[f]
    if (v === undefined || Array.isArray(v)) continue
    if (v && typeof v === 'object') out[f] = [v]
    else if (typeof v === 'string' && v.trim()) out[f] = f === 'actionable_tactical_solutions' ? [{ problem: v.trim(), solution: '', expected_outcome: '' }] : [v.trim()]
    else if (v === null || v === '') out[f] = []
  }
  return out
}

/** Calls one provider and validates the structured tactical analysis it returns. */
export async function requestProviderAnalysis(
  provider: ProviderDefinition,
  messages: readonly AnalysisMessage[],
  fetcher: typeof fetch = fetch,
): Promise<TacticalAnalysisOutput> {
  const body = {
    model: provider.model,
    messages,
    temperature: ANALYSIS_TEMPERATURE,
    stream: false,
    ...(provider.supportsJsonObject ? { response_format: { type: 'json_object' } } : {}),
  }

  let response: Response
  try {
    response = await fetcher(provider.endpoint, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${provider.apiKey}`,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
    })
  } catch (error) {
    const name = error instanceof Error ? error.name : ''
    const message = name === 'TimeoutError' || name === 'AbortError'
      ? 'Provider request timed out.'
      : 'Provider request failed before a response was received.'
    throw new ProviderRequestError(provider.name, message)
  }

  if (!response.ok) {
    let detail = ''
    try {
      detail = (await response.text()).slice(0, 300)
    } catch {
      /* The status code alone is enough to report the failure. */
    }
    const suffix = detail.trim() ? `: ${detail.trim()}` : ''
    throw new ProviderRequestError(provider.name, `HTTP ${response.status}${suffix}`, {
      status: response.status,
      rateLimited: response.status === 429,
    })
  }

  let rawBody: string
  try {
    rawBody = await response.text()
  } catch {
    throw new ProviderRequestError(provider.name, 'Provider returned a non-JSON response.')
  }
  let payload: unknown
  try {
    payload = JSON.parse(rawBody)
  } catch {
    try {
      payload = extractJsonObject(rawBody)
    } catch {
      throw new ProviderRequestError(provider.name, 'Provider returned a non-JSON response.')
    }
  }

  let content: string
  try {
    content = messageContent(payload)
  } catch (error) {
    throw new ProviderRequestError(provider.name, error instanceof Error ? error.message : 'Provider returned an unexpected response shape.')
  }

  try {
    return validateTacticalAnalysisOutput(coerceArrayFields(extractJsonObject(content)))
  } catch (error) {
    throw new ProviderRequestError(provider.name, `Invalid analysis output: ${error instanceof Error ? error.message : 'unknown validation error'}`)
  }
}
