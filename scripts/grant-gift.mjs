#!/usr/bin/env node
/**
 * grant-gift.mjs — local, PC-only Gift / VIP grant script.
 *
 * Grants a gift (founder) entitlement to a single user by writing directly to
 * the Supabase `account_entitlements` table with the service-role key. There is
 * NO public admin page and NO frontend secret: this runs only on your machine
 * and reads credentials from your local `.env` / `.env.local`.
 *
 * Usage (PowerShell):
 *   node scripts/grant-gift.mjs <user-id> [options]
 *
 * Options:
 *   --email <email>     Recipient email stored on the entitlement row (optional)
 *   --days <n>          Grant duration in days (30 or 365). Omit for lifetime.
 *   --lifetime          Explicitly grant a lifetime (no expiry) gift. Default.
 *   --founder           Mark the grant as a founder badge (source = 'gift').
 *
 * Examples (PowerShell):
 *   node scripts/grant-gift.mjs 11111111-1111-4111-8111-111111111111 --lifetime --founder
 *   node scripts/grant-gift.mjs 11111111-1111-4111-8111-111111111111 --email coach@example.com --days 365
 *
 * The script reads SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY from .env.local
 * first, then .env, then the process environment. It never prints the key.
 */
import { readFileSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'

const ROOT = resolve(import.meta.dirname, '..')

/** Minimal .env parser: KEY=VALUE lines, # comments, optional quotes. */
function parseEnvFile(path) {
  const out = {}
  if (!existsSync(path)) return out
  for (const raw of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const eq = line.indexOf('=')
    if (eq === -1) continue
    const key = line.slice(0, eq).trim()
    let value = line.slice(eq + 1).trim()
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1)
    }
    if (key) out[key] = value
  }
  return out
}

function loadConfig() {
  const files = { ...parseEnvFile(resolve(ROOT, '.env')), ...parseEnvFile(resolve(ROOT, '.env.local')) }
  const pick = (key) => (process.env[key]?.trim() || files[key]?.trim() || '')
  return {
    url: pick('SUPABASE_URL').replace(/\/$/, ''),
    serviceKey: pick('SUPABASE_SERVICE_ROLE_KEY'),
  }
}

function parseArgs(argv) {
  const args = { userId: '', email: '', days: null, founder: false }
  const rest = []
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--email') args.email = (argv[++i] ?? '').trim()
    else if (arg === '--days') args.days = Number(argv[++i])
    else if (arg === '--lifetime') args.days = null
    else if (arg === '--founder') args.founder = true
    else if (arg === '--help' || arg === '-h') args.help = true
    else rest.push(arg)
  }
  args.userId = rest[0] ?? ''
  return args
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

async function main() {
  const args = parseArgs(process.argv.slice(2))
  if (args.help || !args.userId) {
    console.log('Usage: node scripts/grant-gift.mjs <user-id> [--email <email>] [--days <30|365>|--lifetime] [--founder]')
    process.exit(args.userId ? 0 : 1)
  }
  if (!UUID.test(args.userId)) {
    console.error(`✖ Invalid user id "${args.userId}". Expected a Supabase auth.users UUID.`)
    process.exit(1)
  }
  if (args.days !== null && (![30, 365].includes(args.days))) {
    console.error('✖ --days must be 30 or 365. Omit it (or use --lifetime) for a lifetime grant.')
    process.exit(1)
  }

  const { url, serviceKey } = loadConfig()
  if (!url || !serviceKey) {
    console.error('✖ Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local / .env / environment.')
    process.exit(1)
  }

  const now = new Date()
  const expiresAt = args.days === null ? null : new Date(now.getTime() + args.days * 86_400_000).toISOString()
  const row = {
    user_id: args.userId,
    ...(args.email ? { email: args.email.toLowerCase() } : {}),
    plan: 'pro',
    pack_credits: 0,
    monthly_analysis_limit: 50,
    monthly_analysis_used: 0,
    subscription_status: 'gift',
    source: 'gift',
    expires_at: expiresAt,
    single_session: false,
    updated_at: now.toISOString(),
  }

  const endpoint = `${url}/rest/v1/account_entitlements?on_conflict=user_id`
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      apikey: serviceKey,
      authorization: `Bearer ${serviceKey}`,
      'content-type': 'application/json',
      prefer: 'resolution=merge-duplicates,return=representation',
    },
    body: JSON.stringify(row),
  })

  if (!response.ok) {
    const text = await response.text().catch(() => '')
    console.error(`✖ Supabase upsert failed (${response.status}). ${text}`)
    console.error('  Hint: run supabase/migrations/202612280003_gift_pro_access.sql in the SQL editor first.')
    process.exit(1)
  }

  const label = args.founder ? 'Founder gift' : 'Gift'
  const duration = expiresAt ? `expires ${expiresAt.slice(0, 10)}` : 'lifetime'
  console.log(`✔ ${label} Pro granted to ${args.userId} (${duration}).`)
  if (args.email) console.log(`  email: ${args.email}`)
}

main().catch((error) => {
  console.error('✖ Unexpected error:', error instanceof Error ? error.message : error)
  process.exit(1)
})