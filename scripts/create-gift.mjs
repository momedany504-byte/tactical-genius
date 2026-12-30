/**
 * PC-only gift code generator for unlimited AI.
 *
 * Reads SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY from .env.local (never
 * committed to git), generates one or more single-use redeem codes, inserts
 * them into the public.gift_codes table via the Supabase REST API (service
 * role), and prints them to the terminal. Codes are given to users
 * out-of-band; there is no public admin UI or generation endpoint.
 *
 * Usage:
 *   node scripts/create-gift.mjs --count 1 --founder
 *   node scripts/create-gift.mjs --count 5 --tier unlimited_ai --label "Holiday comp"
 */

import { createHash, randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'

function loadEnvLocal() {
  const env = {}
  try {
    const text = readFileSync(new URL('.env.local', import.meta.url), 'utf8')
    for (const line of text.split(/\r?\n/)) {
      const trimmed = line.trim()
      if (!trimmed || trimmed.startsWith('#')) continue
      const eq = trimmed.indexOf('=')
      if (eq < 0) continue
      const key = trimmed.slice(0, eq).trim()
      let value = trimmed.slice(eq + 1).trim()
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1)
      }
      env[key] = value
    }
  } catch {
    // .env.local may not exist; rely on process.env instead.
  }
  return env
}

function generateCode() {
  return randomBytes(24).toString('base64url')
}

const args = process.argv.slice(2)
let count = 1
let tier = 'unlimited_ai'
let label = 'Gift code'

for (let i = 0; i < args.length; i += 1) {
  const arg = args[i]
  if (arg === '--count') count = Number(args[++i]) || 1
  else if (arg === '--tier') tier = args[++i] ?? 'unlimited_ai'
  else if (arg === '--label') label = args[++i] ?? 'Gift code'
  else if (arg === '--founder') { tier = 'founder'; label = 'Founder unlimited AI' }
  else if (arg === '--help' || arg === '-h') {
    console.log('Usage: node scripts/create-gift.mjs [--count N] [--tier TIER] [--label LABEL] [--founder]')
    process.exit(0)
  }
}

const env = { ...process.env, ...loadEnvLocal() }
const supabaseUrl = env.SUPABASE_URL?.trim()
const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim()

if (!supabaseUrl || !serviceRoleKey) {
  console.error('Error: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in .env.local or the environment.')
  console.error('See .env.example for the expected variable names. These values are server-only; never commit them.')
  process.exit(1)
}

const baseUrl = supabaseUrl.replace(/\/$/, '')

const codes = []
for (let i = 0; i < count; i += 1) {
  codes.push(generateCode())
}

console.log(`Generating ${count} single-use gift code(s) (tier: ${tier})…\n`)

const results = []
for (const code of codes) {
  try {
    const response = await fetch(`${baseUrl}/rest/v1/gift_codes`, {
      method: 'POST',
      headers: {
        'apikey': serviceRoleKey,
        'authorization': `Bearer ${serviceRoleKey}`,
        'content-type': 'application/json',
        'prefer': 'return=representation',
      },
      body: JSON.stringify({ code, tier, label }),
    })
    if (!response.ok) {
      const body = await response.text()
      console.error(`  ✗ ${code}: ${response.status} ${body}`)
      results.push({ code, ok: false, error: `${response.status} ${body}` })
      continue
    }
    const inserted = await response.json()
    console.log(`  ✓ ${code}`)
    results.push({ code, ok: true, inserted })
  } catch (error) {
    console.error(`  ✗ ${code}: ${error instanceof Error ? error.message : error}`)
    results.push({ code, ok: false, error: String(error) })
  }
}

const succeeded = results.filter((r) => r.ok).length
console.log(`\n${succeeded} of ${count} code(s) created.`)
console.log('\nShare these codes out-of-band (email, message, in person).')
console.log('Users redeem them in Settings → "Gift code — unlimited AI".')
console.log('Never commit .env.local or the service role key to git.')

if (succeeded < count) process.exit(1)
