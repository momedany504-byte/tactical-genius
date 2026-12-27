-- Batch 1: local-first launch, guest lifetime analysis quota, Early Access.
-- Run manually in the Supabase SQL editor (or via the CLI) before deploying the
-- matching app build. Additive and re-runnable except for the intentional
-- `drop not null` on analysis_queue.user_id (guest jobs have no account).

-- 1) Guests have no auth.users row. Queue rows for guests carry hashed device
--    and IP identifiers; authenticated users keep their existing user_id.
alter table public.analysis_queue alter column user_id drop not null;
alter table public.analysis_queue add column if not exists guest_device_hash text;
alter table public.analysis_queue add column if not exists guest_ip_hash text;

create index if not exists analysis_queue_guest_device_idx
  on public.analysis_queue (guest_device_hash, status);

-- 2) Persistent lifetime allowance. Rows deliberately have NO foreign key to
--    analysis_queue: the worker prunes old queue rows after 36 hours, while the
--    3-total lifetime count must survive forever. Only status='completed' counts.
create table if not exists public.guest_analysis_usage (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null unique,
  device_hash text not null,
  ip_hash text not null,
  status text not null default 'pending' check (status in ('pending', 'completed', 'failed')),
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

create index if not exists guest_analysis_usage_device_status_idx
  on public.guest_analysis_usage (device_hash, status);
create index if not exists guest_analysis_usage_ip_completed_idx
  on public.guest_analysis_usage (ip_hash, status, completed_at desc);
create index if not exists guest_analysis_usage_ip_created_idx
  on public.guest_analysis_usage (ip_hash, created_at desc);

alter table public.guest_analysis_usage enable row level security;
revoke all on table public.guest_analysis_usage from public, anon, authenticated;

-- 3) Early Access reservations (no payment is collected). Only the server's
--    service-role key writes/reads this table. Hashes are used for rate limits.
create table if not exists public.early_access_requests (
  id uuid primary key default gen_random_uuid(),
  plan_choice text not null check (plan_choice in ('pack', 'pro')),
  contact text not null,
  contact_hash text not null,
  ip_hash text not null,
  locale text not null check (locale in ('en', 'ar')),
  pitch_format text not null check (pitch_format in ('11-a-side', '7-a-side', '5-a-side')),
  trigger_reason text not null check (trigger_reason in ('quota_reached', 'pro_feature')),
  client_created_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists early_access_requests_ip_created_idx
  on public.early_access_requests (ip_hash, created_at desc);
create index if not exists early_access_requests_contact_created_idx
  on public.early_access_requests (contact_hash, created_at desc);

alter table public.early_access_requests enable row level security;
revoke all on table public.early_access_requests from public, anon, authenticated;
