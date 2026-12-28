/**
 * Provider registry for the asynchronous analysis worker.
 *
 * Every provider is optional and enabled only when its server-side environment
 * variables are present. The browser never sees these keys. Each request uses
 * temperature 0.2 and the shared JSON contract from `analysisPrompt.ts`.
 */
import { validateTacticalAnalysisOutput } from '../src/domain/analysisQueue.js'
import type { AnalystMode } from '../src/domain/analysis.js'
import type { TacticalAnalysisOutput } from '../src/domain/analysisQueue.js'

export const PROVIDER_NAMES = ['gemini', 'groq', 'cerebras', 'mistral', 'openrouter', 'nvidia', 'github', 'cloudflare'] as const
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
  NVIDIA_API_KEY?: string
  NVIDIA_MODEL?: string
  GITHUB_MODELS_TOKEN?: string
  GITHUB_MODELS_MODEL?: string
  CLOUDFLARE_ACCOUNT_ID?: string
  CLOUDFLARE_API_TOKEN?: string
  CLOUDFLARE_MODEL?: string
  /** Public site origin used for OpenRouter app-attribution headers. */
  APP_ORIGIN?: string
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
  /** Extra request headers (for example OpenRouter attribution). Never put secrets here. */
  extraHeaders?: Record<string, string>
}

export const ANALYSIS_TEMPERATURE = 0.2
/** Keep a slow provider from consuming the whole Vercel function budget. */
export const PROVIDER_TIMEOUT_MS = 11_000
/** Short delay before the single Gemini retry on a transient HTTP 429/503. */
export const PROVIDER_RETRY_DELAY_MS = 500
/** Cloudflare defaults max_tokens to 256, far too small for the full analysis JSON. */
export const CLOUDFLARE_MAX_TOKENS = 4096
/** The quality-consistent primary pool. Cloudflare is always reserved for the final fallback. */
export const PRIMARY_PROVIDER_ORDER = ['gemini', 'groq', 'cerebras', 'mistral', 'openrouter', 'nvidia'] as const
export const FINAL_FALLBACK_PROVIDER = 'cloudflare' as const
/** Current supported Cerebras shared-inference model (llama-3.3-70b was retired). */
export const CEREBRAS_DEFAULT_MODEL = 'gpt-oss-120b'
/** NVIDIA NIM OpenAI-compatible hosted default; override with NVIDIA_MODEL. */
export const NVIDIA_DEFAULT_MODEL = 'qwen/qwen4-35b-a3b'
export const OPENROUTER_APP_TITLE = 'Tactical Genius'
export const OPENROUTER_DEFAULT_REFERER = 'https://tacticalgenius.app'

let providerRotationCounter = 0

/**
 * Pure round-robin index used by the worker. The module-level counter keeps
 * successive requests moving while the timestamp term spreads independent
 * serverless cold starts (which all begin with counter 0) across the pool.
 * No database or network call is involved.
 */
export function providerRotationIndex(providerCount: number, sequence: number, now = Date.now()): number {
  if (!Number.isFinite(providerCount) || providerCount <= 0) return 0
  const counter = Number.isFinite(sequence) ? Math.trunc(sequence) : 0
  const timestamp = Number.isFinite(now) ? Math.trunc(now) : 0
  const mixed = counter + timestamp + Math.floor(timestamp / 1000)
  return ((mixed % providerCount) + providerCount) % providerCount
}

/** Rotating counter plus timestamp jitter; safe when a Vercel instance is reused. */
export function nextProviderRotationSeed(now = Date.now()): number {
  providerRotationCounter = (providerRotationCounter + 1) % 1_000_003
  return providerRotationCounter + now + Math.floor(now / 1000)
}

/**
 * Orders configured providers for a single request: the configured primary
 * providers are rotated by `seed`, while Cloudflare remains strictly last.
 */
export function orderProvidersForRequest<T extends { name: ProviderName }>(
  registry: readonly T[],
  seed: number,
): T[] {
  const primaryNames = new Set<ProviderName>(PRIMARY_PROVIDER_ORDER)
  const primary = registry.filter((provider) => primaryNames.has(provider.name))
  const fallback = registry.filter((provider) => provider.name === FINAL_FALLBACK_PROVIDER)
  const other = registry.filter((provider) => !primaryNames.has(provider.name) && provider.name !== FINAL_FALLBACK_PROVIDER)

  if (!primary.length) return [...other, ...fallback]
  const safeSeed = Number.isFinite(seed) ? Math.trunc(seed) : 0
  const start = ((safeSeed % primary.length) + primary.length) % primary.length
  return [...primary.slice(start), ...primary.slice(0, start), ...other, ...fallback]
}

/** Convenience wrapper used by the queue worker; advances the rotation counter once per call. */
export function orderedProviderRegistry<T extends { name: ProviderName }>(
  registry: readonly T[],
  now = Date.now(),
): T[] {
  return orderProvidersForRequest(registry, nextProviderRotationSeed(now))
}

/**
 * Admin Priority routing: try the strongest configured provider first rather
 * than rotating. The worker still skips providers that are cooling down from a
 * recent failure, so the healthiest available provider in this strength order
 * receives the request. Cloudflare remains the final fallback.
 */
export function orderProvidersForAdmin<T extends { name: ProviderName }>(registry: readonly T[]): T[] {
  const primary: T[] = []
  for (const name of PRIMARY_PROVIDER_ORDER) {
    for (const provider of registry) if (provider.name === name) primary.push(provider)
  }
  const primaryNames = new Set<ProviderName>(PRIMARY_PROVIDER_ORDER)
  const fallback = registry.filter((provider) => provider.name === FINAL_FALLBACK_PROVIDER)
  const other = registry.filter((provider) => !primaryNames.has(provider.name) && provider.name !== FINAL_FALLBACK_PROVIDER)
  return [...primary, ...other, ...fallback]
}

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
      model: read(env.CEREBRAS_MODEL) || CEREBRAS_DEFAULT_MODEL,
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
      extraHeaders: {
        // OpenRouter uses these for app attribution/rate-limit accounting.
        // Both the legacy X-Title and the current X-OpenRouter-Title are sent.
        'HTTP-Referer': read(env.APP_ORIGIN) || OPENROUTER_DEFAULT_REFERER,
        'X-Title': OPENROUTER_APP_TITLE,
        'X-OpenRouter-Title': OPENROUTER_APP_TITLE,
      },
    })
  }

  const nvidiaKey = read(env.NVIDIA_API_KEY)
  if (nvidiaKey) {
    registry.push({
      name: 'nvidia',
      endpoint: 'https://integrate.api.nvidia.com/v1/chat/completions',
      apiKey: nvidiaKey,
      model: read(env.NVIDIA_MODEL) || NVIDIA_DEFAULT_MODEL,
      supportsJsonObject: true,
    })
  }

  // GitHub Models was fully retired on 30 July 2026 (playground, model catalog
  // and inference API). The old endpoint now answers with a 4-character "OK"
  // body instead of a chat completion, so GITHUB_MODELS_TOKEN is deliberately
  // ignored. The provider name stays in PROVIDER_NAMES for historical health rows.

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

function isRecordValue(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

/**
 * Groq's on-demand `gpt-oss-120b` tier rejects oversized requests with HTTP
 * 413. Keep the serialized user payload comfortably below that ceiling; the
 * system prompt and the provider's completion budget are accounted for
 * separately by the model's token-per-minute limit.
 */
export const GROQ_MAX_PAYLOAD_CHARS = 24_000
/** Raw keyframes are huge and duplicate the compact `simulationSummary`. Sample them for Groq. */
export const GROQ_MAX_SIMULATION_FRAMES = 8

function serializedLength(value: unknown): number {
  try {
    return JSON.stringify(value)?.length ?? 0
  } catch {
    return 0
  }
}

function simulationContainers(payload: Record<string, unknown>): Record<string, unknown>[] {
  const containers: Record<string, unknown>[] = []
  if (isRecordValue(payload.workspace) && isRecordValue(payload.workspace.simulation)) {
    containers.push(payload.workspace.simulation)
  }
  if (isRecordValue(payload.simulation)) containers.push(payload.simulation)
  return containers
}

function maxSimulationFrameCount(payload: Record<string, unknown>): number {
  let count = 0
  for (const container of simulationContainers(payload)) {
    if (Array.isArray(container.frames)) count = Math.max(count, container.frames.length)
  }
  return count
}

function evenlySpacedFrames(frames: readonly unknown[], maxFrames: number): unknown[] {
  if (maxFrames <= 1) return [frames[0]]
  const sampled: unknown[] = []
  for (let index = 0; index < maxFrames; index += 1) {
    const sourceIndex = Math.round((index * (frames.length - 1)) / (maxFrames - 1))
    sampled.push(frames[sourceIndex])
  }
  return sampled
}

/** Downsamples every simulation timeline in place and records the reduction for the model. */
function downsampleSimulation(
  payload: Record<string, unknown>,
  maxFrames: number,
): { before: number; after: number } {
  let before = 0
  let after = 0
  for (const container of simulationContainers(payload)) {
    if (!Array.isArray(container.frames) || container.frames.length <= maxFrames) continue
    const original = container.frames.length
    const sampled = evenlySpacedFrames(container.frames, maxFrames)
    container.frames = sampled
    container.downsampledFromFrameCount = original
    before = Math.max(before, original)
    after = Math.max(after, sampled.length)
  }
  return { before, after }
}

/** Drops raw keyframes when even a one-frame sample would not fit. */
function removeSimulationFrames(payload: Record<string, unknown>): boolean {
  let removed = false
  const removeFrom = (owner: Record<string, unknown>): void => {
    if (!isRecordValue(owner.simulation)) return
    if ('frames' in owner.simulation) {
      delete owner.simulation.frames
      removed = true
    }
    if (!Object.keys(owner.simulation).length) delete owner.simulation
  }
  if (isRecordValue(payload.workspace)) removeFrom(payload.workspace)
  removeFrom(payload)
  return removed
}

/** Removes duplicated evidence objects from facts; the fact id, label and metric stay intact. */
function stripFactEvidence(payload: Record<string, unknown>): boolean {
  if (!Array.isArray(payload.facts)) return false
  let changed = false
  payload.facts = payload.facts.map((item) => {
    if (!isRecordValue(item) || !('evidence' in item)) return item
    const { evidence: _evidence, ...fact } = item
    changed = true
    return fact
  })
  return changed
}

/** Keeps only the tactical geometry and labels of drawings, dropping presentational metadata. */
function simplifyWorkspaceDrawings(payload: Record<string, unknown>): boolean {
  if (!isRecordValue(payload.workspace) || !Array.isArray(payload.workspace.drawings)) return false
  let changed = false
  payload.workspace.drawings = payload.workspace.drawings.map((item) => {
    if (!isRecordValue(item)) return item
    const simplified: Record<string, unknown> = {}
    for (const key of ['id', 'kind', 'points', 'label', 'team']) {
      if (item[key] !== undefined) simplified[key] = item[key]
    }
    if (Object.keys(simplified).length !== Object.keys(item).length) changed = true
    return simplified
  })
  return changed
}

function clipLongStrings(value: unknown, maxLength: number): boolean {
  let changed = false
  const visit = (node: unknown): void => {
    if (Array.isArray(node)) {
      for (let index = 0; index < node.length; index += 1) {
        const item: unknown = node[index]
        if (typeof item === 'string' && item.length > maxLength) {
          node[index] = `${item.slice(0, maxLength)}…`
          changed = true
        } else if (item && typeof item === 'object') {
          visit(item)
        }
      }
      return
    }
    if (!isRecordValue(node)) return
    for (const [key, item] of Object.entries(node)) {
      if (typeof item === 'string' && item.length > maxLength) {
        node[key] = `${item.slice(0, maxLength)}…`
        changed = true
      } else if (item && typeof item === 'object') {
        visit(item)
      }
    }
  }
  visit(value)
  return changed
}

/**
 * Groq's on-demand gpt-oss-120b tier has a tight tokens-per-minute ceiling.
 * The analysis payload repeats the same coaching facts several times: the
 * full team setups in `workspace` duplicate the derived `teams` block, and
 * `workspace.equipment` duplicates `equipment`. Remove only that redundancy
 * and presentational metadata; every player, formation, instruction, team
 * tactic, drawing and fact stays in the message. When the serialized payload
 * is still over Groq's request-size limit, raw simulation keyframes are
 * evenly downsampled (and, as a last resort, further optional data is
 * reduced) until the message fits.
 */
export function compactAnalysisPayload(value: unknown): unknown {
  if (!isRecordValue(value)) return value
  const hasWorkspace = isRecordValue(value.workspace)
  const hasTeams = isRecordValue(value.teams)
  if (!hasWorkspace && !hasTeams) return value
  const compact = structuredClone(value)
  const notes: string[] = []
  delete compact.sessionId
  delete compact.organizationId
  delete compact.liveBroadcast
  delete compact.vip

  if (hasWorkspace && hasTeams) {
    const workspace = compact.workspace as Record<string, unknown>
    const teams = compact.teams as Record<string, unknown>
    delete workspace.display
    delete workspace.ball
    delete workspace.equipment // duplicated by the top-level equipment list
    if (isRecordValue(workspace.pitch)) {
      const pitch = workspace.pitch
      delete pitch.markings // the prompt asks for dimensions, which remain
      delete pitch.standard
    }
    for (const side of ['home', 'away'] as const) {
      const team = workspace[side]
      if (isRecordValue(team) && isRecordValue(teams[side])) {
        const summary = teams[side] as Record<string, unknown>
        // `teams` already carries every assigned player with their exact
        // coordinates, role, duty and instructions. Keep the team-level tactics
        // and captain/bench facts alongside it before dropping the duplicate
        // workspace team object (which also repeats the whole lineup).
        if (summary.tactics === undefined && team.tactics !== undefined) summary.tactics = team.tactics
        if (summary.captainId === undefined && team.captainId !== undefined) summary.captainId = team.captainId
        if (summary.benchPlayerIds === undefined && team.benchPlayerIds !== undefined) summary.benchPlayerIds = team.benchPlayerIds
      }
      delete workspace[side]
    }
    notes.push('Team lineups, formations and tactics are in teams.home and teams.away (including tactics, captainId and benchPlayerIds). workspace keeps the format, pitch dimensions and drawings.')
  }

  // Raw keyframes duplicate the smaller simulationSummary. Always cap them for
  // Groq, then keep reducing only while the serialized message is over budget.
  const originalFrames = maxSimulationFrameCount(compact)
  if (originalFrames > GROQ_MAX_SIMULATION_FRAMES) {
    const sampled = downsampleSimulation(compact, GROQ_MAX_SIMULATION_FRAMES)
    notes.push(`Simulation keyframes were downsampled from ${sampled.before} to ${sampled.after} evenly spaced frames.`)
  }

  if (serializedLength(compact) > GROQ_MAX_PAYLOAD_CHARS && stripFactEvidence(compact)) {
    notes.push('Fact evidence arrays were omitted to reduce size; every fact id, label and value is retained.')
  }

  while (serializedLength(compact) > GROQ_MAX_PAYLOAD_CHARS) {
    const currentFrames = maxSimulationFrameCount(compact)
    if (currentFrames <= 1) break
    const nextFrames = Math.max(1, Math.floor(currentFrames / 2))
    const sampled = downsampleSimulation(compact, nextFrames)
    notes.push(`Simulation keyframes were further downsampled from ${sampled.before} to ${sampled.after} frames to fit Groq's request-size limit.`)
  }
  if (serializedLength(compact) > GROQ_MAX_PAYLOAD_CHARS && removeSimulationFrames(compact)) {
    notes.push('Raw simulation keyframes were omitted to fit Groq\'s request-size limit; simulationSummary is retained.')
  }
  if (serializedLength(compact) > GROQ_MAX_PAYLOAD_CHARS && simplifyWorkspaceDrawings(compact)) {
    notes.push('Drawing colour/creation metadata was omitted to reduce size; drawing geometry and labels are retained.')
  }
  if (serializedLength(compact) > GROQ_MAX_PAYLOAD_CHARS && clipLongStrings(compact, 600)) {
    notes.push('Very long text fields were clipped at 600 characters to fit Groq\'s request-size limit.')
  }
  if (serializedLength(compact) > GROQ_MAX_PAYLOAD_CHARS && Array.isArray(compact.facts)) {
    const facts = compact.facts
    let trimmed = 0
    while (serializedLength(compact) > GROQ_MAX_PAYLOAD_CHARS && facts.length > 0) {
      facts.pop()
      trimmed += 1
    }
    if (trimmed > 0) notes.push(`${trimmed} lower-priority facts were omitted to fit Groq's request-size limit; core team and player facts are retained.`)
  }

  if (notes.length) {
    compact.compactPayloadNote = notes.join(' ')
    // The explanatory note is itself part of the message: if it pushed the
    // payload over budget, trim lower-priority facts once more or omit it.
    if (serializedLength(compact) > GROQ_MAX_PAYLOAD_CHARS && Array.isArray(compact.facts)) {
      const facts = compact.facts
      while (serializedLength(compact) > GROQ_MAX_PAYLOAD_CHARS && facts.length > 0) facts.pop()
    }
    if (serializedLength(compact) > GROQ_MAX_PAYLOAD_CHARS) delete compact.compactPayloadNote
  }
  return compact
}

/** Applies the Groq payload compaction to the JSON user message, leaving other roles untouched. */
export function compactAnalysisMessages(messages: readonly AnalysisMessage[]): AnalysisMessage[] {
  return messages.map((message) => {
    if (message.role !== 'user') return message
    let parsed: unknown
    try { parsed = JSON.parse(message.content) } catch { return message }
    const compact = compactAnalysisPayload(parsed)
    return compact === parsed ? message : { ...message, content: JSON.stringify(compact) }
  })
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
 * Removes model reasoning before JSON extraction. Closed ` thinking...</think>`
 * blocks are always removed. When a model forgets the closing tag, the
 * remainder is returned separately so JSON that follows the reasoning can still
 * be recovered without letting prose braces win over the real payload.
 */
function stripReasoningBlocks(text: string): { cleaned: string; unclosedReasoning: string | null } {
  const withoutClosed = text
    .replace(/<think(?:ing)?\b[^>]*>[\s\S]*?<\/think(?:ing)?>/gi, '\n')
    .replace(/<\/think(?:ing)?>/gi, '\n')
  const unclosed = /<think(?:ing)?\b[^>]*>([\s\S]*)$/i.exec(withoutClosed)
  if (!unclosed) return { cleaned: withoutClosed, unclosedReasoning: null }
  return {
    cleaned: withoutClosed.slice(0, unclosed.index),
    unclosedReasoning: unclosed[1] ?? '',
  }
}

/** Removes commas that immediately precede `}` or `]` outside JSON strings. */
function stripTrailingCommas(text: string): string {
  let output = ''
  let inString = false
  let escaped = false
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]!
    if (inString) {
      output += char
      if (escaped) escaped = false
      else if (char === '\\') escaped = true
      else if (char === '"') inString = false
      continue
    }
    if (char === '"') {
      inString = true
      output += char
      continue
    }
    if (char === ',') {
      let next = index + 1
      while (next < text.length && /\s/.test(text[next]!)) next += 1
      if (text[next] === '}' || text[next] === ']') continue
    }
    output += char
  }
  return output
}

/** Escapes literal newlines/tabs/control characters inside JSON string literals. */
function escapeRawControlCharacters(text: string): string {
  let output = ''
  let inString = false
  let escaped = false
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]!
    const code = char.charCodeAt(0)
    if (!inString) {
      if (char === '"') inString = true
      output += char
      continue
    }
    if (escaped) {
      output += char
      escaped = false
      continue
    }
    if (char === '\\') {
      output += char
      escaped = true
      continue
    }
    if (char === '"') {
      inString = false
      output += char
      continue
    }
    if (code < 0x20) {
      if (char === '\n') output += '\\n'
      else if (char === '\r') output += '\\r'
      else if (char === '\t') output += '\\t'
      else output += `\\u${code.toString(16).padStart(4, '0')}`
      continue
    }
    output += char
  }
  return output
}

/** Removes JavaScript-style comments that some model outputs add to JSON. */
function stripJsonComments(text: string): string {
  let output = ''
  let inString = false
  let escaped = false
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]!
    if (inString) {
      output += char
      if (escaped) escaped = false
      else if (char === '\\') escaped = true
      else if (char === '"') inString = false
      continue
    }
    if (char === '"') {
      inString = true
      output += char
      continue
    }
    if (char === '/' && text[index + 1] === '/') {
      index += 2
      while (index < text.length && text[index] !== '\n' && text[index] !== '\r') index += 1
      if (index < text.length) output += text[index]
      continue
    }
    if (char === '/' && text[index + 1] === '*') {
      index += 2
      while (index < text.length && !(text[index] === '*' && text[index + 1] === '/')) index += 1
      index += 1
      output += ' '
      continue
    }
    output += char
  }
  return output
}

function parseJsonObjectCandidate(candidate: string): Record<string, unknown> | undefined {
  const trimmed = candidate.trim()
  if (!trimmed) return undefined
  const withoutComments = stripJsonComments(trimmed)
  const bases = withoutComments === trimmed ? [trimmed] : [trimmed, withoutComments]
  const variants = new Set<string>()
  for (const base of bases) {
    const withoutTrailingCommas = stripTrailingCommas(base)
    for (const form of [base, withoutTrailingCommas]) {
      variants.add(form)
      variants.add(escapeRawControlCharacters(form))
    }
  }
  for (const variant of variants) {
    try {
      let parsed: unknown = JSON.parse(variant)
      if (typeof parsed === 'string') {
        try { parsed = JSON.parse(parsed) } catch { /* Not a double-encoded object. */ }
      }
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>
      }
    } catch {
      /* Try the next candidate representation. */
    }
  }
  return undefined
}

function jsonObjectCandidates(text: string): string[] {
  const candidates = new Set<string>()
  const add = (raw: string) => {
    const trimmed = raw.trim()
    if (!trimmed) return
    candidates.add(trimmed)
    for (const object of balancedObjectCandidates(trimmed)) candidates.add(object)
  }

  const fence = /```[A-Za-z0-9_-]*[ \t]*\r?\n?([\s\S]*?)```/g
  for (const match of text.matchAll(fence)) add(match[1] ?? '')

  // Also walk fences line-by-line so a final unclosed ```json fence is usable.
  let fenced: string[] = []
  let inFence = false
  for (const line of text.split(/\r?\n/)) {
    if (/^\s*```/.test(line)) {
      if (inFence) {
        add(fenced.join('\n'))
        fenced = []
        inFence = false
      } else {
        inFence = true
        fenced = []
      }
    } else if (inFence) {
      fenced.push(line)
    }
  }
  if (inFence) add(fenced.join('\n'))

  add(text)
  return [...candidates]
}

function parseJsonObjectsFromText(text: string): Record<string, unknown>[] {
  const objects: Record<string, unknown>[] = []
  const seen = new Set<string>()
  for (const candidate of jsonObjectCandidates(text)) {
    const parsed = parseJsonObjectCandidate(candidate)
    if (!parsed) continue
    const key = JSON.stringify(parsed)
    if (seen.has(key)) continue
    seen.add(key)
    objects.push(parsed)
  }
  return objects
}

/**
 * Parses the JSON object from a provider message, tolerating reasoning blocks
 * (including an unclosed ` thinking`), markdown fences (closed or unclosed),
 * surrounding prose, BOMs, trailing commas, JavaScript comments, literal
 * control characters in strings and prose braces before the real outermost
 * `{...}` object.
 */
export function extractJsonObjects(text: string): unknown[] {
  const stripped = text.replace(/^\uFEFF/, '')
  const { cleaned, unclosedReasoning } = stripReasoningBlocks(stripped)
  const objects = parseJsonObjectsFromText(cleaned)
  const seen = new Set(objects.map((object) => JSON.stringify(object)))
  if (unclosedReasoning !== null) {
    for (const recovered of parseJsonObjectsFromText(unclosedReasoning)) {
      const key = JSON.stringify(recovered)
      if (seen.has(key)) continue
      seen.add(key)
      objects.push(recovered)
    }
  }
  if (objects.length) return objects
  throw new Error('The provider response did not contain a JSON object.')
}

/** Returns the first JSON object found in a provider message. */
export function extractJsonObject(text: string): unknown {
  return extractJsonObjects(text)[0]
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

const ARRAY_FIELD_SPECS: Record<string, readonly (readonly string[])[]> = {
  strengths: [
    ['title', 'name', 'heading', 'label'],
    ['detail', 'description', 'explanation', 'summary', 'text'],
    ['exploitable_zone', 'exploitable zone', 'zone', 'target zone'],
  ],
  weaknesses_and_gaps: [
    ['title', 'name', 'heading', 'label'],
    ['detail', 'description', 'explanation', 'summary', 'text'],
    ['vulnerability_zone', 'vulnerability zone', 'zone', 'target zone'],
  ],
  player_by_player_movements: [
    ['player_label', 'player label', 'player', 'name', 'label'],
    ['current_role', 'current role', 'role'],
    ['off_ball_movement', 'off ball movement', 'off-ball movement', 'movement', 'off_ball'],
    ['trigger', 'trigger condition', 'trigger text'],
    ['exact_adjustment', 'exact adjustment', 'adjustment'],
  ],
  actionable_tactical_solutions: [
    ['problem', 'issue', 'challenge'],
    ['solution', 'action', 'recommendation'],
    ['expected_outcome', 'expected outcome', 'expected result', 'outcome', 'result'],
  ],
}

const MAX_COERCED_FIELD_LENGTH = 2000

const normalizeLabel = (value: string): string =>
  value.toLowerCase().replace(/[_-]+/g, ' ').replace(/[^a-z0-9\s]/g, '').replace(/\s+/g, ' ').trim()

function clipCoercedText(value: string): string {
  const trimmed = value.trim()
  return trimmed.length > MAX_COERCED_FIELD_LENGTH ? trimmed.slice(0, MAX_COERCED_FIELD_LENGTH) : trimmed
}

function parseJsonValue(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

/** Splits "1. first 2. second" or newline/bullet lists into individual text items. */
function splitListText(input: string): string[] {
  const lines = input.replace(/\*\*/g, '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
  if (!lines.length) return []
  const marker = /(?:^|\s)(?:\d{1,2}[.)]|[-*•–—])\s+/g
  const items: string[] = []
  let listStarted = false
  for (const line of lines) {
    const matches = [...line.matchAll(marker)]
    const startsWithMarker = /^\s*(?:\d{1,2}[.)]|[-*•–—])\s+/.test(line)
    const numbered = matches.filter((match) => /^\s*\d/.test(match[0])).length
    if (matches.length && (startsWithMarker || numbered >= 2)) {
      if (!listStarted) {
        listStarted = true
        // Drop a lead-in line such as "Here are the strengths:".
        items.length = 0
      }
      for (let index = 0; index < matches.length; index += 1) {
        const match = matches[index]!
        const contentStart = match.index + match[0].length
        const nextStart = matches[index + 1]?.index ?? line.length
        const segment = line.slice(contentStart, nextStart).replace(/[;,\s]+$/, '').trim()
        if (segment) items.push(segment)
      }
    } else if (listStarted && items.length) {
      items[items.length - 1] = `${items[items.length - 1]} ${line}`.trim()
    } else {
      items.push(line)
    }
  }
  if (!listStarted) return lines
  // Intro text such as "Here are the strengths:" precedes the first marker.
  return items.filter((item) => item.trim().length > 0)
}

function rawArrayItems(field: string, value: unknown, depth = 0): unknown[] {
  if (depth > 5 || value === undefined || value === null) return []
  if (Array.isArray(value)) {
    return value.flatMap((item) => Array.isArray(item) ? rawArrayItems(field, item, depth + 1) : [item])
  }
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (!trimmed) return []
    if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
      const parsed = parseJsonValue(trimmed)
      if (parsed !== undefined && parsed !== null && typeof parsed === 'object') {
        return rawArrayItems(field, parsed, depth + 1)
      }
    }
    return splitListText(trimmed)
  }
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>
    const spec = ARRAY_FIELD_SPECS[field] ?? []
    const keys = new Set(Object.keys(record).map(normalizeLabel))
    const looksLikeItem = spec.some((aliases) => aliases.some((alias) => keys.has(normalizeLabel(alias))))
    if (looksLikeItem) return [record]

    for (const wrapperKey of [field, 'items', 'data', 'results', 'entries', 'list', 'values', 'analysis']) {
      if (record[wrapperKey] !== undefined) return rawArrayItems(field, record[wrapperKey], depth + 1)
    }
    const arrayValues = Object.values(record).filter((entry) => Array.isArray(entry))
    if (arrayValues.length === 1) return rawArrayItems(field, arrayValues[0], depth + 1)
    if (!Object.keys(record).length) return []
    return [record]
  }
  return [value]
}

function labeledFields(spec: readonly (readonly string[])[], text: string): Record<string, string> {
  const labels = new Map<string, string>()
  for (const aliases of spec) {
    const canonical = aliases[0]!
    for (const alias of aliases) labels.set(normalizeLabel(alias), canonical)
  }
  const alternatives = [...labels.keys()]
    .filter(Boolean)
    .sort((left, right) => right.length - left.length)
    .map((label) => label.split(' ').map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[\\s_-]+'))
  if (!alternatives.length) return {}
  const pattern = new RegExp(`(?:^|[\\s;,.])(${alternatives.join('|')})\\s*[:\\-–—]\\s*`, 'gi')
  const matches = [...text.matchAll(pattern)]
  const fields: Record<string, string> = {}
  for (let index = 0; index < matches.length; index += 1) {
    const match = matches[index]!
    const key = labels.get(normalizeLabel(match[1] ?? ''))
    if (!key || fields[key]) continue
    const valueStart = match.index + match[0].length
    const valueEnd = matches[index + 1]?.index ?? text.length
    const value = text.slice(valueStart, valueEnd).replace(/[;,\s]+$/, '').trim()
    if (value) fields[key] = clipCoercedText(value)
  }
  return fields
}

function textFromUnknown(value: unknown): string {
  if (typeof value === 'string') return clipCoercedText(value)
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  if (Array.isArray(value)) return clipCoercedText(value.map(textFromUnknown).filter(Boolean).join('; '))
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>
    if (typeof record.text === 'string') return clipCoercedText(record.text)
    try { return clipCoercedText(JSON.stringify(value) ?? '') } catch { return '' }
  }
  return ''
}

function itemFromRecord(spec: readonly (readonly string[])[], record: Record<string, unknown>): Record<string, string> {
  const entries = new Map<string, unknown>()
  for (const [key, value] of Object.entries(record)) entries.set(normalizeLabel(key), value)
  const fields: Record<string, string> = {}
  for (const aliases of spec) {
    const canonical = aliases[0]!
    let raw: unknown
    for (const alias of aliases) {
      const match = entries.get(normalizeLabel(alias))
      if (match !== undefined && match !== null && match !== '') {
        raw = match
        break
      }
    }
    fields[canonical] = textFromUnknown(raw)
  }
  const fallback = Object.values(fields).find(Boolean)
    ?? textFromUnknown(record)
    ?? 'Not specified.'
  for (const aliases of spec) {
    const canonical = aliases[0]!
    if (!fields[canonical]) fields[canonical] = fallback || 'Not specified.'
  }
  return fields
}

function itemFromText(spec: readonly (readonly string[])[], text: string): Record<string, string> {
  const fields = labeledFields(spec, text.replace(/\*\*/g, ''))
  const fallback = clipCoercedText(text) || 'Not specified.'
  const result: Record<string, string> = {}
  for (const aliases of spec) {
    const canonical = aliases[0]!
    result[canonical] = fields[canonical] ?? fallback
  }
  return result
}

function coerceArrayItem(
  spec: readonly (readonly string[])[],
  item: unknown,
): Record<string, string> | null {
  if (typeof item === 'string') {
    const trimmed = item.trim()
    if (!trimmed) return null
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      const parsed = parseJsonValue(trimmed)
      if (parsed && typeof parsed === 'object') {
        if (Array.isArray(parsed)) {
          const flattened = rawArrayItems('items', parsed)
          return flattened.length === 1 ? coerceArrayItem(spec, flattened[0]) : null
        }
        return itemFromRecord(spec, parsed as Record<string, unknown>)
      }
    }
    return itemFromText(spec, trimmed)
  }
  if (typeof item === 'number' || typeof item === 'boolean') return itemFromText(spec, String(item))
  if (item && typeof item === 'object' && !Array.isArray(item)) {
    const wrapperKeys = ['items', 'data', 'results', 'entries', 'list', 'values']
    const record = item as Record<string, unknown>
    const wrappers = wrapperKeys.map((key) => record[key]).filter((entry) => entry !== undefined)
    if (wrappers.length === 1) {
      const nested = rawArrayItems('items', wrappers[0])
      if (nested.length === 1) return coerceArrayItem(spec, nested[0])
    }
    return itemFromRecord(spec, record)
  }
  return null
}

/**
 * Normalises every required list field to an array of objects with non-empty
 * strings. Providers sometimes answer with one object, a single string, a
 * markdown/numbered list or an `{ items: [...] }` wrapper; all of those are
 * repaired here instead of rejecting an otherwise usable analysis.
 */
export function coerceArrayFields(value: unknown): unknown {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value
  const out = { ...(value as Record<string, unknown>) }
  for (const [field, spec] of Object.entries(ARRAY_FIELD_SPECS)) {
    const raw = out[field]
    if (raw === undefined) continue
    const coerced: Record<string, string>[] = []
    for (const item of rawArrayItems(field, raw)) {
      const normalized = coerceArrayItem(spec, item)
      if (normalized) coerced.push(normalized)
    }
    out[field] = coerced
  }
  return out
}

function outputPreview(text: string, secrets: readonly string[]): string {
  const sanitized = sanitizeProviderError(text, secrets).slice(0, 200)
  return `${text.length} chars, preview ${JSON.stringify(sanitized)}`
}

/** Short, sanitized diagnostics for invalid provider output; never logs credentials or full prompts. */
function logInvalidProviderOutput(provider: ProviderDefinition, stage: string, text: string, error?: unknown): void {
  const secrets = [provider.apiKey]
  const detail = error === undefined || error === null
    ? ''
    : sanitizeProviderError(
      error instanceof Error ? (error.message || error.name) : typeof error === 'string' ? error : JSON.stringify(error),
      secrets,
    )
  console.error(
    `[analysis-providers] ${provider.name} returned invalid ${stage} output (${outputPreview(text, secrets)})` +
      (detail ? `: ${detail}` : ''),
  )
}

/**
 * Structured provider failure log. Never includes credentials and truncates
 * upstream error bodies so a 5xx HTML page or verbose JSON error cannot spam
 * Vercel runtime logs. Status is logged separately from the detail.
 */
function logProviderFailure(provider: ProviderDefinition, status: number | null, detail: unknown): void {
  const raw = errorDetail(detail)
  const message = sanitizeProviderError(raw, [provider.apiKey]).slice(0, 300)
  const statusPart = status === null ? '' : ` with HTTP ${status}`
  console.error(`[analysis-providers] ${provider.name} failed${statusPart}: ${message || 'no error detail'}`)
}

function errorDetail(error: unknown): string {
  if (typeof error === 'string') return error
  if (error instanceof Error) return error.message || error.name
  try { return JSON.stringify(error) ?? String(error) } catch { return String(error) }
}

/** True for the standard AbortController signal and legacy timeout signal names. */
function isTimeoutError(error: unknown): boolean {
  if (!(error instanceof Error)) return false
  return error.name === 'TimeoutError' || error.name === 'AbortError'
}

/** Reason the model stopped, e.g. `length` when output was cut off at max_tokens. */
function finishReason(payload: unknown): string {
  if (!isRecordValue(payload) || !Array.isArray(payload.choices)) return ''
  const first = payload.choices[0]
  return isRecordValue(first) && typeof first.finish_reason === 'string' ? first.finish_reason : ''
}

/**
 * Tries every JSON object recovered from a model message, not just the first
 * brace pair: surrounding prose can contain its own valid (but irrelevant)
 * object before the real analysis payload.
 */
function validatedAnalysisFromContent(content: string, options: { analystMode?: AnalystMode } = {}): TacticalAnalysisOutput {
  let lastError: unknown
  for (const candidate of extractJsonObjects(content)) {
    try {
      return validateTacticalAnalysisOutput(coerceArrayFields(candidate), options)
    } catch (error) {
      lastError = error
    }
  }
  throw lastError ?? new Error('The provider response did not contain a JSON object.')
}

/** Honour a short Retry-After, but never stall a retry for more than two seconds. */
function geminiRetryDelayMs(headers: Headers): number {
  const raw = headers.get('retry-after')
  if (raw) {
    const seconds = Number(raw)
    if (Number.isFinite(seconds) && seconds >= 0) return Math.min(seconds * 1000, 2000)
    const date = Date.parse(raw)
    if (Number.isFinite(date)) return Math.min(Math.max(0, date - Date.now()), 2000)
  }
  return PROVIDER_RETRY_DELAY_MS
}

/** Calls one provider and validates the structured tactical analysis it returns. */
export async function requestProviderAnalysis(
  provider: ProviderDefinition,
  messages: readonly AnalysisMessage[],
  fetcher: typeof fetch = fetch,
  options: { analystMode?: AnalystMode } = {},
): Promise<TacticalAnalysisOutput> {
  if (provider.name === 'github') {
    // The retired endpoint answers 200 with a plain "OK" body, which used to
    // surface as "invalid JSON output (4 chars)". Fail with the real reason
    // instead; the registry no longer offers this provider at all.
    throw new ProviderRequestError(
      provider.name,
      'GitHub Models was retired on 30 July 2026 and its inference endpoint no longer returns chat completions. Remove GITHUB_MODELS_TOKEN and configure another analysis provider.',
    )
  }
  const body = {
    model: provider.model,
    messages: provider.name === 'groq' ? compactAnalysisMessages(messages) : messages,
    temperature: ANALYSIS_TEMPERATURE,
    stream: false,
    ...(provider.supportsJsonObject ? { response_format: { type: 'json_object' } } : {}),
    ...(provider.name === 'cloudflare' ? { max_tokens: CLOUDFLARE_MAX_TOKENS } : {}),
  }

  // Gemini is the first-choice provider: retry once on a transient 429/503
  // before the worker cools it down and falls back to the next provider.
  const totalAttempts = provider.name === 'gemini' ? 2 : 1
  let response: Response | undefined
  for (let attempt = 1; ; attempt += 1) {
    // A per-provider AbortController bounds this attempt so one hung gateway
    // cannot consume the whole Vercel function budget. Cleared in `finally`.
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), PROVIDER_TIMEOUT_MS)
    try {
      response = await fetcher(provider.endpoint, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${provider.apiKey}`,
          ...(provider.extraHeaders ?? {}),
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      })
    } catch (error) {
      const message = isTimeoutError(error) || controller.signal.aborted
        ? 'Provider request timed out.'
        : 'Provider request failed before a response was received.'
      logProviderFailure(provider, null, message)
      throw new ProviderRequestError(provider.name, message)
    } finally {
      clearTimeout(timeout)
    }
    if (response.ok) break
    if (attempt < totalAttempts && (response.status === 429 || response.status === 503)) {
      const waitMs = geminiRetryDelayMs(response.headers)
      try { await response.text() } catch { /* The error body is not needed for the retry. */ }
      await new Promise((resolve) => setTimeout(resolve, waitMs))
      continue
    }
    let detail = ''
    try {
      detail = (await response.text()).slice(0, 300)
    } catch {
      /* The status code alone is enough to report the failure. */
    }
    const sanitizedDetail = sanitizeProviderError(detail, [provider.apiKey])
    const sanitizedSuffix = sanitizedDetail.trim() ? `: ${sanitizedDetail.trim()}` : ''
    logProviderFailure(provider, response.status, sanitizedDetail)
    throw new ProviderRequestError(provider.name, `HTTP ${response.status}${sanitizedSuffix}`, {
      status: response.status,
      rateLimited: response.status === 429,
    })
  }
  if (!response) throw new ProviderRequestError(provider.name, 'Provider request failed before a response was received.')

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
      logInvalidProviderOutput(provider, 'JSON', rawBody)
      throw new ProviderRequestError(provider.name, 'Provider returned a non-JSON response.')
    }
  }
  if (typeof payload === 'string') {
    try {
      payload = extractJsonObject(payload)
    } catch {
      logInvalidProviderOutput(provider, 'JSON', rawBody)
      throw new ProviderRequestError(provider.name, 'Provider returned a non-JSON response.')
    }
  }
  const stopReason = finishReason(payload)

  let content: string
  try {
    content = messageContent(payload)
  } catch (error) {
    // Some OpenAI-compatible gateways occasionally return the analysis object
    // directly (possibly fenced) instead of wrapping it in `choices`. Treat a
    // payload that already looks like the analysis as its own message content.
    if (
      isRecordValue(payload) &&
      ('executive_summary' in payload || 'principles_of_play' in payload || 'strengths' in payload)
    ) {
      content = rawBody
    } else {
      logInvalidProviderOutput(provider, 'message', rawBody, error)
      throw new ProviderRequestError(provider.name, error instanceof Error ? error.message : 'Provider returned an unexpected response shape.')
    }
  }

  try {
    return validatedAnalysisFromContent(content, options)
  } catch (error) {
    if (stopReason === 'length') {
      logInvalidProviderOutput(provider, 'truncated', content, error)
      throw new ProviderRequestError(
        provider.name,
        `The provider response was truncated at its output-token limit (finish_reason: length) before the JSON was complete. ${error instanceof Error ? error.message : ''}`.trim(),
      )
    }
    logInvalidProviderOutput(provider, 'structured', content, error)
    throw new ProviderRequestError(provider.name, `Invalid analysis output: ${error instanceof Error ? error.message : 'unknown validation error'}`)
  }
}
