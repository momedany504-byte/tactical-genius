-- Deterministic analysis cache and per-email rolling daily quota.
-- Additive only: existing queue rows, RLS policies and realtime publication stay unchanged.

alter table public.analysis_queue
  add column if not exists payload_hash text;
alter table public.analysis_queue
  add column if not exists user_email text;

-- Backfill the email for existing jobs so the per-email rolling 24h count includes them.
update public.analysis_queue q
set user_email = lower(u.email)
from auth.users u
where q.user_id = u.id
  and q.user_email is null
  and u.email is not null;

-- Completed-result lookups by SHA-256 fingerprint (cache hits never enqueue a job).
create index if not exists analysis_queue_payload_hash_idx
  on public.analysis_queue (payload_hash)
  where payload_hash is not null and status = 'completed';

-- Rolling 24-hour per-email usage count for the 5 AI analyses/day limit.
create index if not exists analysis_queue_user_email_created_idx
  on public.analysis_queue (user_email, created_at desc);
