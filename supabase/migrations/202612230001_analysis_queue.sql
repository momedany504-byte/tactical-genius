-- Asynchronous, non-cached tactical analysis queue.
-- Browsers can only read their own queue rows; inserts and worker updates use
-- the server-side service-role key (which bypasses RLS by design).
create table if not exists public.analysis_queue (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  payload jsonb not null,
  priority integer not null default 2 check (priority in (0, 1, 2, 3)),
  status text not null default 'pending' check (status in ('pending', 'processing', 'completed', 'failed')),
  provider_used text,
  attempts integer not null default 0 check (attempts >= 0),
  error_message text,
  result jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists analysis_queue_status_priority_created_idx
  on public.analysis_queue (status, priority, created_at);
create index if not exists analysis_queue_user_created_idx
  on public.analysis_queue (user_id, created_at desc);

create table if not exists public.provider_health (
  provider_name text primary key,
  status text not null default 'active' check (status in ('active', 'cooldown')),
  cooldown_until timestamptz,
  last_error text,
  updated_at timestamptz not null default now()
);

insert into public.provider_health (provider_name)
values
  ('gemini'),
  ('groq'),
  ('cerebras'),
  ('mistral'),
  ('openrouter'),
  ('github'),
  ('cloudflare')
on conflict (provider_name) do nothing;

alter table public.analysis_queue enable row level security;
alter table public.provider_health enable row level security;

revoke all on table public.analysis_queue from public, anon, authenticated;
revoke all on table public.provider_health from public, anon, authenticated;

-- Realtime postgres_changes needs SELECT for the subscribed role; the policy
-- below narrows that privilege to the signed-in owner's rows.
grant select on table public.analysis_queue to authenticated;

create policy analysis_queue_select_own
  on public.analysis_queue
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'analysis_queue'
    ) then
    alter publication supabase_realtime add table public.analysis_queue;
  end if;
end
$$;
