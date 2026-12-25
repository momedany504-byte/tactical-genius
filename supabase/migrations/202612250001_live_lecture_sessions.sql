-- Server-enforced Live Lecture sessions: 2 new sessions per host email per
-- rolling 24 hours and one concurrently active room per host.
-- Additive only: existing Realtime policies, Jitsi flows and analysis tables
-- stay unchanged. Rows are written only by the server handlers through the
-- service-role key, so no browser grants are needed.
create table if not exists public.live_lecture_sessions (
  id uuid primary key default gen_random_uuid(),
  room_id text not null unique,
  created_by uuid not null references auth.users(id) on delete cascade,
  host_email text,
  status text not null default 'active' check (status in ('active', 'ended')),
  created_at timestamptz not null default now(),
  ended_at timestamptz,
  updated_at timestamptz not null default now()
);

-- Rolling 24-hour per-email usage count for the 2 new lectures/day limit.
create index if not exists live_lecture_sessions_host_email_created_idx
  on public.live_lecture_sessions (host_email, created_at desc);

-- Fallback quota lookup when an account has no email plus fast host history.
create index if not exists live_lecture_sessions_created_by_created_idx
  on public.live_lecture_sessions (created_by, created_at desc);

-- A host can have at most one active lecture room at a time.
create unique index if not exists live_lecture_sessions_one_active_per_host_idx
  on public.live_lecture_sessions (created_by)
  where status = 'active';

alter table public.live_lecture_sessions enable row level security;

revoke all on table public.live_lecture_sessions from public, anon, authenticated;
