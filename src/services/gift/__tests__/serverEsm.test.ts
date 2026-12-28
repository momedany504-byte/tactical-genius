import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../')
const API_DIR = resolve(ROOT, 'api')

function walk(directory: string): string[] {
  return readdirSync(directory).flatMap((name) => {
    const path = resolve(directory, name)
    return statSync(path).isDirectory() ? walk(path) : path.endsWith('.ts') ? [path] : []
  })
}

function importsOf(file: string): string[] {
  const source = readFileSync(file, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1 ')
  const specifiers: string[] = []
  const pattern = /(?:from\s*|import\s*\(\s*|import\s+)['"]([^'"]+)['"]/g
  for (const match of source.matchAll(pattern)) {
    if (match[1]) specifiers.push(match[1])
  }
  return specifiers
}

/** Every local module reachable from an `api/*.ts` entry point. */
function reachableFromApi(): Map<string, string[]> {
  const seen = new Map<string, string[]>()
  const queue = walk(API_DIR)
  while (queue.length) {
    const file = queue.pop()!
    if (seen.has(file)) continue
    const specifiers = importsOf(file)
    seen.set(file, specifiers)
    for (const specifier of specifiers) {
      if (!specifier.startsWith('.')) continue
      const resolved = resolve(dirname(file), specifier)
      const tsCandidate = resolved.endsWith('.js') ? `${resolved.slice(0, -3)}.ts` : `${resolved}.ts`
      if (existsSync(tsCandidate) && !seen.has(tsCandidate)) queue.push(tsCandidate)
    }
  }
  return seen
}

describe('Vercel Node ESM reachability for api/*', () => {
  const reachable = reachableFromApi()
  const entries = walk(API_DIR)

  it('finds the new API entry points', () => {
    for (const name of ['admin-gift.ts', 'gift.ts', 'storage/upload.ts', 'gift/session.ts', 'early-access.ts']) {
      expect(entries.some((file) => file.endsWith(name.replaceAll('/', '\\')) || file.endsWith(name)), name).toBe(true)
    }
  })

  it('has no @/ path alias anywhere reachable from api/*', () => {
    for (const [file, specifiers] of reachable) {
      for (const specifier of specifiers) {
        expect(specifier.startsWith('@/'), `${relative(ROOT, file)} imports ${specifier}`).toBe(false)
      }
    }
  })

  it('uses explicit .js extensions on every relative import reachable from api/*', () => {
    const failures: string[] = []
    for (const [file, specifiers] of reachable) {
      for (const specifier of specifiers) {
        if (!specifier.startsWith('.')) continue
        if (!/\.(?:js|mjs|cjs)$/.test(specifier)) failures.push(`${relative(ROOT, file)} -> ${specifier}`)
      }
    }
    expect(failures).toEqual([])
  })

  it('loads every new API route through the JSON-safe Node adapter (no unhandled throws)', () => {
    for (const name of ['admin-gift.ts', 'gift.ts', 'storage/upload.ts', 'gift/session.ts', 'early-access.ts']) {
      const file = entries.find((candidate) => candidate === resolve(API_DIR, name))
      expect(file, name).toBeTruthy()
      const source = readFileSync(file!, 'utf8')
      expect(source, name).toContain("vercelRequest.js'")
      expect(source, name).toContain('await runNodeApi(')
      expect(source, name).not.toContain("from '@/")
    }
  })

  it('keeps the server handlers structured: try/catch around every entry point', () => {
    for (const name of ['adminGiftHandler.ts', 'giftHandler.ts', 'storageHandler.ts', 'earlyAccessHandler.ts']) {
      const source = readFileSync(resolve(ROOT, 'server', name), 'utf8')
      expect(source, name).toContain('catch')
      expect(source, name).toContain('server_error')
    }
  })
})
