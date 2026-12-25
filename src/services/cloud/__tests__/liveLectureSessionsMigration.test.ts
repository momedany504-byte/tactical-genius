import { describe, expect, it } from 'vitest'
import migration from '../../../../supabase/migrations/202612250001_live_lecture_sessions.sql?raw'

/**
 * Static regression checks for the Live Lecture sessions migration. These do
 * NOT execute PostgreSQL; apply the migration to a real Supabase project before
 * relying on the table, indexes or service-role-only access in production.
 */
const flat = migration.replace(/--[^\n]*/g, ' ').replace(/\s+/g, ' ').trim()

describe('live lecture sessions migration (static)', () => {
  it('creates the session table with host, room, status and timestamp columns', () => {
    expect(flat).toContain('create table if not exists public.live_lecture_sessions (')
    expect(flat).toContain('id uuid primary key default gen_random_uuid()')
    expect(flat).toContain('room_id text not null unique')
    expect(flat).toContain('created_by uuid not null references auth.users(id) on delete cascade')
    expect(flat).toContain('host_email text')
    expect(flat).toContain("status text not null default 'active' check (status in ('active', 'ended'))")
    expect(flat).toContain('created_at timestamptz not null default now()')
    expect(flat).toContain('ended_at timestamptz')
    expect(flat).toContain('updated_at timestamptz not null default now()')
  })

  it('indexes the rolling 24h quota lookup and limits each host to one active room', () => {
    expect(flat).toContain('create index if not exists live_lecture_sessions_host_email_created_idx on public.live_lecture_sessions (host_email, created_at desc);')
    expect(flat).toContain('create index if not exists live_lecture_sessions_created_by_created_idx on public.live_lecture_sessions (created_by, created_at desc);')
    expect(flat).toContain("create unique index if not exists live_lecture_sessions_one_active_per_host_idx on public.live_lecture_sessions (created_by) where status = 'active';")
  })

  it('enables RLS and keeps all session rows server-side behind the service-role key', () => {
    expect(flat).toContain('alter table public.live_lecture_sessions enable row level security;')
    expect(flat).toContain('revoke all on table public.live_lecture_sessions from public, anon, authenticated;')
    expect(flat).not.toMatch(/\bgrant\b/i)
    expect(flat).not.toMatch(/\bcreate policy\b/i)
    expect(flat).not.toMatch(/\bto\s+(anon|authenticated|public)\b/i)
    expect(flat).not.toMatch(/\busing\s*\(\s*true\s*\)/i)
    expect(flat).not.toMatch(/\bwith\s+check\s*\(\s*true\s*\)/i)
  })
})
