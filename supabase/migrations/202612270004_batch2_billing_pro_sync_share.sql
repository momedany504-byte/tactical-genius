-- Batch 2 (UN-APPLIED, review and run manually before deploying the matching build)
--
-- Adds:
--   1. Account entitlements + Paddle webhook idempotency/transaction logs.
--   2. Atomic server-side Pack-credit / monthly-Pro analysis consumption.
--   3. RLS for workspace_snapshots/projects that lets active Pro subscribers
--      sync their OWN workspaces (in addition to the Batch 1 platform admins).
--   4. Read-only shared_boards snapshots for unauthenticated /share/:id links.
--
-- The UI cleanup and copy changes require no migration. This file is additive
-- and safe to re-run except for policy/function replacements. Back up first.
-- Set PADDLE_WEBHOOK_SECRET/PADDLE_PACK_PRICE_ID/PADDLE_PRO_PRICE_ID in Vercel;
-- never put those server-only values in Vite variables.

create extension if not exists pgcrypto;

-- 1) Billing/account state. One row per auth user; the sole source of truth
-- for paid plans, Pack credits, monthly quota and subscription period state.
create table if not exists public.account_entitlements (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text,
  plan text not null default 'free' check (plan in ('free', 'pack', 'pro')),
  pack_credits integer not null default 0 check (pack_credits >= 0),
  monthly_analysis_limit integer not null default 0 check (monthly_analysis_limit >= 0),
  monthly_analysis_used integer not null default 0 check (monthly_analysis_used >= 0),
  subscription_status text,
  subscription_id text,
  customer_id text,
  current_period_start timestamptz,
  current_period_end timestamptz,
  updated_at timestamptz not null default now()
);

create index if not exists account_entitlements_subscription_idx
  on public.account_entitlements (subscription_id)
  where subscription_id is not null;
create index if not exists account_entitlements_customer_idx
  on public.account_entitlements (customer_id)
  where customer_id is not null;

-- Billing-event ledger. `processed_events` is claimed before processing and
-- marked processed only after the entitlement mutation succeeds, so a retry
-- after a failed mutation is allowed but a duplicate delivered event is not.
create table if not exists public.processed_events (
  event_id text primary key,
  event_type text not null,
  status text not null default 'processing' check (status in ('processing', 'processed')),
  user_id uuid references auth.users(id) on delete set null,
  transaction_id text,
  created_at timestamptz not null default now(),
  processed_at timestamptz
);

create index if not exists processed_events_processed_idx
  on public.processed_events (processed_at desc);

-- A compact audit log of completed purchases/subscription transactions.
-- Webhooks remain the only writer; the UI never treats this table as access.
create table if not exists public.billing_transactions (
  transaction_id text primary key,
  user_id uuid references auth.users(id) on delete set null,
  customer_id text,
  subscription_id text,
  price_id text,
  status text,
  amount integer,
  currency text,
  created_at timestamptz,
  updated_at timestamptz not null default now()
);

-- Read-only shared boards. ids are unguessable server-generated URL tokens.
-- created_by is nullable text (anonymous device id or null) since the platform
-- is post-auth and no longer references auth.users.
create table if not exists public.shared_boards (
  id text primary key check (id ~ '^[A-Za-z0-9_-]{16,128}$'),
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  created_by text,
  created_at timestamptz not null default now(),
  expires_at timestamptz
);

create index if not exists shared_boards_created_by_idx
  on public.shared_boards (created_by, created_at desc);
create index if not exists shared_boards_expires_idx
  on public.shared_boards (expires_at)
  where expires_at is not null;

-- Queue rows remember which paid bucket they were admitted against. The worker
-- consumes the bucket atomically only after the provider output validates.
alter table public.analysis_queue add column if not exists quota_source text;
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.analysis_queue'::regclass
      and conname = 'analysis_queue_quota_source_check'
  ) then
    alter table public.analysis_queue
      add constraint analysis_queue_quota_source_check
      check (quota_source is null or quota_source in ('pro', 'pack'));
  end if;
end;
$$;
create index if not exists analysis_queue_user_active_idx
  on public.analysis_queue (user_id, status, created_at desc)
  where user_id is not null and status in ('pending', 'processing');

-- 2) Atomic entitlement mutations (service role only).
create or replace function public.tg_grant_pack_credits(
  p_user_id uuid,
  p_credits integer,
  p_email text default null
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  remaining integer;
begin
  if p_user_id is null or p_credits is null or p_credits <= 0 or p_credits > 10000 then
    raise exception 'invalid pack credit grant' using errcode = '22023';
  end if;
  insert into public.account_entitlements (user_id, email, plan, pack_credits, updated_at)
  values (p_user_id, nullif(lower(btrim(p_email)), ''), 'pack', p_credits, now())
  on conflict (user_id) do update
    set pack_credits = public.account_entitlements.pack_credits + excluded.pack_credits,
        plan = case when public.account_entitlements.plan = 'pro' then 'pro' else 'pack' end,
        email = coalesce(excluded.email, public.account_entitlements.email),
        updated_at = now()
  returning pack_credits into remaining;
  return remaining;
end;
$$;

create or replace function public.tg_apply_pro_subscription(
  p_user_id uuid,
  p_subscription_id text,
  p_customer_id text,
  p_status text,
  p_period_start timestamptz,
  p_period_end timestamptz,
  p_monthly_limit integer,
  p_email text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  existing public.account_entitlements%rowtype;
  next_start timestamptz;
  next_end timestamptz;
  next_used integer;
  reset_period boolean := false;
begin
  if p_user_id is null or p_subscription_id is null or btrim(p_subscription_id) = '' then
    raise exception 'invalid subscription update' using errcode = '22023';
  end if;
  select * into existing
  from public.account_entitlements
  where user_id = p_user_id
  for update;
  if not found then
    insert into public.account_entitlements (
      user_id, email, plan, monthly_analysis_limit, monthly_analysis_used,
      subscription_status, subscription_id, customer_id, current_period_start,
      current_period_end, updated_at
    ) values (
      p_user_id, nullif(lower(btrim(p_email)), ''), 'pro', greatest(coalesce(p_monthly_limit, 50), 1), 0,
      p_status, p_subscription_id, p_customer_id, p_period_start, p_period_end, now()
    );
    return jsonb_build_object('ok', true, 'monthly_analysis_used', 0, 'current_period_end', p_period_end);
  end if;
  next_start := coalesce(p_period_start, existing.current_period_start);
  next_end := coalesce(p_period_end, existing.current_period_end);
  -- Renewal (a forward period end for the same/next period) refreshes the
  -- monthly allowance. Routine status updates in the same period do not.
  if p_period_start is not null and p_period_end is not null and existing.current_period_end is not null
     and p_period_end > existing.current_period_end and p_period_start >= coalesce(existing.current_period_start, '-infinity'::timestamptz) then
    reset_period := true;
  elsif p_period_start is not null and existing.current_period_start is not null and p_period_start > existing.current_period_start then
    reset_period := true;
  end if;
  next_used := case when reset_period then 0 else existing.monthly_analysis_used end;
  update public.account_entitlements
  set email = coalesce(nullif(lower(btrim(p_email)), ''), email),
      plan = 'pro',
      monthly_analysis_limit = greatest(coalesce(p_monthly_limit, 50), 1),
      monthly_analysis_used = next_used,
      subscription_status = p_status,
      subscription_id = p_subscription_id,
      customer_id = coalesce(p_customer_id, customer_id),
      current_period_start = next_start,
      current_period_end = next_end,
      updated_at = now()
  where user_id = p_user_id;
  return jsonb_build_object('ok', true, 'monthly_analysis_used', next_used, 'current_period_end', next_end);
end;
$$;

create or replace function public.tg_consume_analysis_entitlement(target_user uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  account public.account_entitlements%rowtype;
  next_used integer;
  next_limit integer;
  remaining_credits integer;
begin
  select * into account
  from public.account_entitlements
  where user_id = target_user
  for update;
  if not found then
    return jsonb_build_object('ok', false, 'source', null, 'remaining', 0, 'reason', 'no_entitlement');
  end if;

  -- Active Pro: keep access through the paid period, including canceled and
  -- past_due rows whose period has not ended. Expired periods fail closed.
  if account.plan = 'pro'
     and account.subscription_status in ('active', 'trialing', 'past_due', 'canceled')
     and (
       (account.current_period_end is not null and account.current_period_end > now())
       or (account.current_period_end is null and account.subscription_status in ('active', 'trialing'))
     )
     and account.monthly_analysis_used < greatest(account.monthly_analysis_limit, 50)
  then
    next_limit := greatest(account.monthly_analysis_limit, 50);
    update public.account_entitlements
    set monthly_analysis_used = monthly_analysis_used + 1,
        monthly_analysis_limit = next_limit,
        updated_at = now()
    where user_id = target_user
    returning monthly_analysis_used, monthly_analysis_limit into next_used, next_limit;
    return jsonb_build_object(
      'ok', true, 'source', 'pro', 'remaining', greatest(0, next_limit - next_used),
      'limit', next_limit, 'used', next_used
    );
  end if;

  -- Purchased Pack credits are spent only after a valid analysis completes.
  if account.pack_credits > 0 then
    update public.account_entitlements
    set pack_credits = pack_credits - 1, updated_at = now()
    where user_id = target_user
      and pack_credits > 0
    returning pack_credits into remaining_credits;
    if found then
      return jsonb_build_object('ok', true, 'source', 'pack', 'remaining', remaining_credits);
    end if;
  end if;

  return jsonb_build_object('ok', false, 'source', null, 'remaining', 0, 'reason', 'quota_exhausted');
end;
$$;

revoke all on function public.tg_grant_pack_credits(uuid, integer, text) from public, anon, authenticated;
revoke all on function public.tg_apply_pro_subscription(uuid, text, text, text, timestamptz, timestamptz, integer, text) from public, anon, authenticated;
revoke all on function public.tg_consume_analysis_entitlement(uuid) from public, anon, authenticated;
grant execute on function public.tg_grant_pack_credits(uuid, integer, text) to service_role;
grant execute on function public.tg_apply_pro_subscription(uuid, text, text, text, timestamptz, timestamptz, integer, text) to service_role;
grant execute on function public.tg_consume_analysis_entitlement(uuid) to service_role;

-- 3) RLS helpers for Pro sync/share authorization.
create or replace function public.tg_has_active_pro()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    coalesce((select public.tg_is_platform_admin()), false)
    or exists (
      select 1
      from public.account_entitlements e
      where e.user_id = (select auth.uid())
        and e.plan = 'pro'
        and e.subscription_status in ('active', 'trialing', 'past_due', 'canceled')
        and (
          (e.current_period_end is not null and e.current_period_end > now())
          or (e.current_period_end is null and e.subscription_status in ('active', 'trialing'))
        )
    );
$$;

revoke all on function public.tg_has_active_pro() from public, anon;
grant execute on function public.tg_has_active_pro() to authenticated;

-- Replace the Batch 1 admin-only policies. Auth/RLS is the final enforcement
-- boundary: even a direct PostgREST call cannot sync after Pro expires or
-- from an account that is neither an admin nor an active subscriber.
drop policy if exists workspace_snapshot_select_admin on public.workspace_snapshots;
drop policy if exists workspace_snapshot_insert_admin on public.workspace_snapshots;
drop policy if exists workspace_snapshot_update_admin on public.workspace_snapshots;
drop policy if exists workspace_snapshot_select_pro on public.workspace_snapshots;
drop policy if exists workspace_snapshot_insert_pro on public.workspace_snapshots;
drop policy if exists workspace_snapshot_update_pro on public.workspace_snapshots;
create policy workspace_snapshot_select_pro on public.workspace_snapshots
  for select to authenticated
  using (public.tg_has_active_pro() and public.tg_is_org_member(organization_id));
create policy workspace_snapshot_insert_pro on public.workspace_snapshots
  for insert to authenticated
  with check (
    public.tg_has_active_pro()
    and owner_id = (select auth.uid())
    and public.tg_can_edit_workspace(organization_id)
  );
create policy workspace_snapshot_update_pro on public.workspace_snapshots
  for update to authenticated
  using (public.tg_has_active_pro() and public.tg_can_edit_workspace(organization_id))
  with check (public.tg_has_active_pro() and public.tg_can_edit_workspace(organization_id));

drop policy if exists project_select_admin on public.projects;
drop policy if exists project_insert_admin_owner on public.projects;
drop policy if exists project_update_admin on public.projects;
drop policy if exists project_delete_admin on public.projects;
drop policy if exists project_select_pro on public.projects;
drop policy if exists project_insert_pro_owner on public.projects;
drop policy if exists project_update_pro on public.projects;
drop policy if exists project_delete_pro on public.projects;
create policy project_select_pro on public.projects
  for select to authenticated
  using (public.tg_has_active_pro() and public.tg_is_org_member(organization_id));
create policy project_insert_pro_owner on public.projects
  for insert to authenticated
  with check (
    public.tg_has_active_pro()
    and owner_id = (select auth.uid())
    and public.tg_is_org_member(organization_id)
  );
create policy project_update_pro on public.projects
  for update to authenticated
  using (
    public.tg_has_active_pro()
    and (owner_id = (select auth.uid()) or public.tg_can_manage_org(organization_id))
  )
  with check (
    public.tg_has_active_pro()
    and (owner_id = (select auth.uid()) or public.tg_can_manage_org(organization_id))
  );
create policy project_delete_pro on public.projects
  for delete to authenticated
  using (
    public.tg_has_active_pro()
    and (owner_id = (select auth.uid()) or public.tg_can_manage_org(organization_id))
  );

-- All billing/credit tables are service-role only.
alter table public.account_entitlements enable row level security;
alter table public.processed_events enable row level security;
alter table public.billing_transactions enable row level security;
alter table public.shared_boards enable row level security;
revoke all on table public.account_entitlements from public, anon, authenticated;
revoke all on table public.processed_events from public, anon, authenticated;
revoke all on table public.billing_transactions from public, anon, authenticated;
revoke all on table public.shared_boards from public, anon, authenticated;

-- Share links are deliberately public by unguessable id, read-only and filtered
-- by expiry in RLS. Inserts/deletes are done only by the server endpoint using
-- the service-role key; no auth session or Pro entitlement is required.
create policy shared_board_select_public on public.shared_boards
  for select to anon, authenticated
  using (expires_at is null or expires_at > now());
grant select on table public.shared_boards to anon, authenticated;

notify pgrst, 'reload schema';
