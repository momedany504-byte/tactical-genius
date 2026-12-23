import { describe, expect, it } from 'vitest'
import migration from '../../../../supabase/migrations/202612230001_analysis_queue.sql?raw'

/**
 * Static regression checks for the async analysis queue migration. These do NOT
 * execute PostgreSQL; apply the migration to a real Supabase project before
 * relying on the policies, publication or seed rows in production.
 */
const flat = migration.replace(/--[^\n]*/g, ' ').replace(/\s+/g, ' ').trim()

describe('analysis queue migration (static)', () => {
  it('creates the queue and provider health tables with the required defaults and checks', () => {
    expect(flat).toContain('create table if not exists public.analysis_queue (')
    expect(flat).toContain('id uuid primary key default gen_random_uuid()')
    expect(flat).toContain('user_id uuid not null references auth.users(id) on delete cascade')
    expect(flat).toContain('payload jsonb not null')
    expect(flat).toContain('priority integer not null default 2 check (priority in (0, 1, 2, 3))')
    expect(flat).toContain("status text not null default 'pending' check (status in ('pending', 'processing', 'completed', 'failed'))")
    expect(flat).toContain('provider_used text')
    expect(flat).toContain('attempts integer not null default 0 check (attempts >= 0)')
    expect(flat).toContain('error_message text')
    expect(flat).toContain('result jsonb')
    expect(flat).toContain('created_at timestamptz not null default now()')
    expect(flat).toContain('updated_at timestamptz not null default now()')

    expect(flat).toContain('create table if not exists public.provider_health (')
    expect(flat).toContain('provider_name text primary key')
    expect(flat).toContain("status text not null default 'active' check (status in ('active', 'cooldown'))")
    expect(flat).toContain('cooldown_until timestamptz')
    expect(flat).toContain('last_error text')
  })

  it('indexes the worker claim order and per-user quota lookups', () => {
    expect(flat).toContain('create index if not exists analysis_queue_status_priority_created_idx on public.analysis_queue (status, priority, created_at);')
    expect(flat).toContain('create index if not exists analysis_queue_user_created_idx on public.analysis_queue (user_id, created_at desc);')
  })

  it('seeds every supported provider idempotently', () => {
    expect(flat).toContain('insert into public.provider_health (provider_name) values (\'gemini\'), (\'groq\'), (\'cerebras\'), (\'mistral\'), (\'openrouter\'), (\'github\'), (\'cloudflare\') on conflict (provider_name) do nothing;')
  })

  it('enables RLS on both tables and exposes only own-row SELECT on the queue', () => {
    expect(flat).toContain('alter table public.analysis_queue enable row level security;')
    expect(flat).toContain('alter table public.provider_health enable row level security;')
    expect(flat).toContain('revoke all on table public.analysis_queue from public, anon, authenticated;')
    expect(flat).toContain('revoke all on table public.provider_health from public, anon, authenticated;')
    expect(flat).toContain('grant select on table public.analysis_queue to authenticated;')
    expect(flat).toContain('create policy analysis_queue_select_own on public.analysis_queue for select to authenticated using ((select auth.uid()) = user_id);')
    // No browser role may write queue rows or read provider health directly.
    expect(flat).not.toMatch(/grant\s+[^;]*\b(insert|update|delete|all)\b[^;]*\bto\s+authenticated/i)
    expect(flat).not.toMatch(/grant\s+[^;]*\bon\s+(table\s+)?public\.provider_health\b[^;]*\bto\s+authenticated/i)
    expect(flat).not.toMatch(/\bto\s+(anon|public)\b/i)
    expect(flat).not.toMatch(/\busing\s*\(\s*true\s*\)/i)
    expect(flat).not.toMatch(/\bwith\s+check\s*\(\s*true\s*\)/i)
    expect(flat).not.toContain('create policy provider_health')
    expect(flat).not.toContain('for insert')
    expect(flat).not.toContain('for update')
    expect(flat).not.toContain('for delete')
  })

  it('adds the queue to the supabase_realtime publication only when present and not already added', () => {
    expect(flat).toContain('if exists (select 1 from pg_publication where pubname = \'supabase_realtime\')')
    expect(flat).toContain("and not exists ( select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'analysis_queue' )")
    expect(flat).toContain('alter publication supabase_realtime add table public.analysis_queue;')
    const doBlocks = flat.match(/\bdo \$\$ begin/g) ?? []
    expect(doBlocks).toHaveLength(1)
  })
})
