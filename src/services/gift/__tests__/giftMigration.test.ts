import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const MIGRATION = '202612280003_gift_pro_access.sql'
const sql = readFileSync(
  fileURLToPath(new URL(`../../../../supabase/migrations/${MIGRATION}`, import.meta.url)),
  'utf8',
)
const flattened = sql.replace(/--[^\n]*/g, ' ').replace(/\s+/g, ' ')

function column(table: string, definition: string): RegExp {
  return new RegExp(`create table if not exists public\\.${table} \\([^;]*\\b${definition.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`)
}

describe('gift Pro migration', () => {
  it('creates gift_invites with every required column, a random-safe code check and a 24-hour default', () => {
    for (const definition of [
      'id uuid primary key default gen_random_uuid()',
      "code text not null unique check (code ~ '^[A-Za-z0-9_-]{20,128}$')",
      "plan text not null default 'pro' check (plan = 'pro')",
      'duration_days integer check (duration_days is null or duration_days in (30, 365))',
      "link_expires_at timestamptz not null default (now() + interval '24 hours')",
      'target_email text',
      'created_by_email text not null',
      'used_by_user_id uuid references auth.users(id) on delete set null',
      'used_by_email text',
      'used_at timestamptz',
      'revoked_at timestamptz',
      'created_at timestamptz not null default now()',
    ]) {
      expect(sql, definition).toContain(definition)
    }
    expect(column('gift_invites', 'id uuid primary key')).toBeTruthy()
    expect(sql).toMatch(/create table if not exists public\.gift_invites/i)
  })

  it('enables RLS and denies all direct anon/authenticated access to invites', () => {
    expect(flattened).toContain('alter table public.gift_invites enable row level security;')
    expect(flattened).toContain('revoke all on table public.gift_invites from public, anon, authenticated;')
    expect(sql).not.toMatch(/create policy[^;]*on public\.gift_invites/i)
    expect(sql).not.toMatch(/grant (?:select|insert|update|delete|all)[^;]*on (?:table )?public\.gift_invites to (?:anon|authenticated)/i)
  })

  it('adds nullable expires_at and paddle/gift source to the existing entitlement table', () => {
    expect(sql).toContain('alter table public.account_entitlements add column if not exists source text;')
    expect(sql).toContain('update public.account_entitlements set source = \'paddle\' where source is null;')
    expect(flattened).toContain("check (source in ('paddle', 'gift'))")
    expect(sql).toContain('alter table public.account_entitlements add column if not exists expires_at timestamptz;')
    expect(sql).toContain('alter table public.account_entitlements add column if not exists gift_invite_id uuid;')
    expect(sql).toContain('alter table public.account_entitlements add column if not exists single_session boolean not null default false;')
    expect(sql).toContain('alter table public.account_entitlements add column if not exists active_session_id text;')
  })

  it('redemption is an atomic conditional UPDATE guarded by expiry, revocation and the optional email lock', () => {
    const redeem = sql.slice(sql.indexOf('create or replace function public.tg_redeem_gift_invite'), sql.indexOf('create or replace function public.tg_register_gift_session'))
    expect(redeem).toContain('update public.gift_invites')
    expect(redeem).toContain('where code = v_code')
    expect(redeem).toContain('and used_at is null')
    expect(redeem).toContain('and revoked_at is null')
    expect(redeem).toContain('and link_expires_at > v_now')
    expect(redeem).toContain('and (target_email is null or target_email = v_email)')
    expect(redeem).toContain('returning * into v_invite;')
    expect(redeem).toContain("'email_not_confirmed'")
    expect(redeem).toContain('email_confirmed_at')
    expect(redeem).toContain("make_interval(days => v_invite.duration_days)")
    expect(redeem).toContain("'expires_at', v_expires")
    expect(redeem).toContain("'gift_used'")
    expect(redeem).toContain("insert into public.account_entitlements")
  })

  it('restricts gift RPCs to the service role and exposes the single-session hook only server-side', () => {
    expect(sql).toContain('create or replace function public.tg_register_gift_session')
    expect(sql).toContain('revoke all on function public.tg_redeem_gift_invite(text, uuid, text) from public, anon, authenticated;')
    expect(sql).toContain('grant execute on function public.tg_redeem_gift_invite(text, uuid, text) to service_role;')
    expect(sql).toContain('revoke all on function public.tg_register_gift_session(uuid, text) from public, anon, authenticated;')
    expect(sql).toContain('grant execute on function public.tg_register_gift_session(uuid, text) to service_role;')
    expect(sql).not.toContain('grant execute on function public.tg_redeem_gift_invite(text, uuid, text) to authenticated')
    expect(sql).not.toContain('grant execute on function public.tg_register_gift_session(uuid, text) to authenticated')
  })

  it('keeps gift Pro in the RLS helper, monthly quota function and session check', () => {
    const hasPro = sql.slice(sql.indexOf('create or replace function public.tg_has_active_pro'), sql.indexOf('create or replace function public.tg_consume_analysis_entitlement'))
    expect(hasPro).toContain('e.gift_invite_id is not null')
    expect(hasPro).toContain('e.expires_at is null or e.expires_at > now()')
    expect(hasPro).toContain('e.active_session_id')
    expect(hasPro).toContain("auth.jwt()) ->> 'session_id'")
    expect(hasPro).toContain("e.subscription_status in ('active', 'trialing', 'past_due', 'canceled')")
    const consume = sql.slice(sql.indexOf('create or replace function public.tg_consume_analysis_entitlement'))
    expect(consume).toContain('account.gift_invite_id is not null')
    expect(consume).toContain('account.expires_at is null or account.expires_at > now()')
    expect(consume).toContain('grant execute on function public.tg_consume_analysis_entitlement(uuid) to service_role;')
  })
})
