-- Pay First, Create Account After.
--
-- Paddle Checkout deliberately allows a guest buyer. The verified webhook then
-- stores the entitlement against the normalized customer email in this
-- service-role-only staging table. Once the buyer creates/signs into the auth
-- account with that same email, tg_claim_pending_entitlement() atomically
-- attaches it to auth.users.id and deletes the pending row.

create table if not exists public.pending_entitlements (
  email text primary key check (email = lower(btrim(email)) and length(email) >= 3 and email like '%@%'),
  plan text not null default 'free' check (plan in ('free', 'pack', 'pro')),
  pack_credits integer not null default 0 check (pack_credits >= 0),
  monthly_analysis_limit integer not null default 0 check (monthly_analysis_limit >= 0),
  monthly_analysis_used integer not null default 0 check (monthly_analysis_used >= 0),
  subscription_status text,
  subscription_id text,
  customer_id text,
  current_period_start timestamptz,
  current_period_end timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists pending_entitlements_subscription_idx
  on public.pending_entitlements (subscription_id)
  where subscription_id is not null;

alter table public.pending_entitlements enable row level security;
revoke all on table public.pending_entitlements from public, anon, authenticated;

-- Webhook-only mutation: add one purchased Pack to an email-keyed pending row.
create or replace function public.tg_grant_pending_pack_credits(
  p_email text,
  p_credits integer
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  remaining integer;
begin
  if v_email = '' or position('@' in v_email) = 0 then
    raise exception 'invalid pending entitlement email' using errcode = '22023';
  end if;
  if p_credits is null or p_credits <= 0 or p_credits > 10000 then
    raise exception 'invalid pack credit grant' using errcode = '22023';
  end if;
  insert into public.pending_entitlements (email, plan, pack_credits, updated_at)
  values (v_email, 'pack', p_credits, now())
  on conflict (email) do update
    set pack_credits = public.pending_entitlements.pack_credits + excluded.pack_credits,
        plan = case when public.pending_entitlements.plan = 'pro' then 'pro' else 'pack' end,
        updated_at = now()
  returning pack_credits into remaining;
  return remaining;
end;
$$;

-- Webhook-only mutation: stage Pro subscription state for a guest buyer.
create or replace function public.tg_apply_pending_pro_subscription(
  p_email text,
  p_subscription_id text,
  p_customer_id text,
  p_status text,
  p_period_start timestamptz,
  p_period_end timestamptz,
  p_monthly_limit integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
begin
  if v_email = '' or position('@' in v_email) = 0 then
    raise exception 'invalid pending entitlement email' using errcode = '22023';
  end if;
  if p_subscription_id is null or btrim(p_subscription_id) = '' then
    raise exception 'invalid subscription update' using errcode = '22023';
  end if;
  insert into public.pending_entitlements (
    email, plan, monthly_analysis_limit, monthly_analysis_used,
    subscription_status, subscription_id, customer_id,
    current_period_start, current_period_end, updated_at
  ) values (
    v_email, 'pro', greatest(coalesce(p_monthly_limit, 50), 1), 0,
    p_status, p_subscription_id, p_customer_id,
    p_period_start, p_period_end, now()
  )
  on conflict (email) do update
    set plan = 'pro',
        monthly_analysis_limit = greatest(
          coalesce(p_monthly_limit, public.pending_entitlements.monthly_analysis_limit, 50),
          1
        ),
        subscription_status = p_status,
        subscription_id = p_subscription_id,
        customer_id = coalesce(p_customer_id, public.pending_entitlements.customer_id),
        current_period_start = coalesce(p_period_start, public.pending_entitlements.current_period_start),
        current_period_end = coalesce(p_period_end, public.pending_entitlements.current_period_end),
        updated_at = now();
  return jsonb_build_object('ok', true, 'pending', true, 'plan', 'pro');
end;
$$;

-- Authenticated buyer claim. The email is read from auth.users for auth.uid();
-- the client cannot choose an email or a user id, so a buyer can only claim the
-- pending row that matches their own verified Supabase account email.
create or replace function public.tg_claim_pending_entitlement()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_email text;
  pending public.pending_entitlements%rowtype;
  existing public.account_entitlements%rowtype;
  next_pack integer;
  was_claimed boolean := false;
begin
  if v_user is null then
    raise exception 'authentication required' using errcode = '28000';
  end if;
  select lower(btrim(email)) into v_email
  from auth.users
  where id = v_user;
  if v_email is null or v_email = '' then
    return jsonb_build_object('ok', true, 'claimed', false, 'reason', 'no_email');
  end if;

  select * into pending
  from public.pending_entitlements
  where email = v_email
  for update;
  if not found then
    return jsonb_build_object('ok', true, 'claimed', false, 'reason', 'no_pending');
  end if;

  select * into existing
  from public.account_entitlements
  where user_id = v_user
  for update;

  if not found then
    insert into public.account_entitlements (
      user_id, email, plan, pack_credits, monthly_analysis_limit,
      monthly_analysis_used, subscription_status, subscription_id,
      customer_id, current_period_start, current_period_end, updated_at
    ) values (
      v_user, v_email, pending.plan, pending.pack_credits,
      pending.monthly_analysis_limit, pending.monthly_analysis_used,
      pending.subscription_status, pending.subscription_id,
      pending.customer_id, pending.current_period_start,
      pending.current_period_end, now()
    );
  else
    next_pack := existing.pack_credits + pending.pack_credits;
    update public.account_entitlements
    set email = v_email,
        pack_credits = next_pack,
        plan = case
          when existing.plan = 'pro' or pending.plan = 'pro' then 'pro'
          when next_pack > 0 then 'pack'
          else existing.plan
        end,
        monthly_analysis_limit = greatest(
          existing.monthly_analysis_limit,
          pending.monthly_analysis_limit
        ),
        monthly_analysis_used = case
          when pending.plan = 'pro' and pending.subscription_id is not null then 0
          else existing.monthly_analysis_used
        end,
        subscription_status = coalesce(pending.subscription_status, existing.subscription_status),
        subscription_id = coalesce(pending.subscription_id, existing.subscription_id),
        customer_id = coalesce(pending.customer_id, existing.customer_id),
        current_period_start = coalesce(pending.current_period_start, existing.current_period_start),
        current_period_end = coalesce(pending.current_period_end, existing.current_period_end),
        updated_at = now()
    where user_id = v_user;
  end if;

  delete from public.pending_entitlements where email = v_email;
  was_claimed := true;
  return jsonb_build_object(
    'ok', true,
    'claimed', was_claimed,
    'plan', pending.plan,
    'pack_credits', pending.pack_credits
  );
end;
$$;

revoke all on function public.tg_grant_pending_pack_credits(text, integer) from public, anon, authenticated;
revoke all on function public.tg_apply_pending_pro_subscription(text, text, text, text, timestamptz, timestamptz, integer) from public, anon, authenticated;
revoke all on function public.tg_claim_pending_entitlement() from public, anon, authenticated;
grant execute on function public.tg_grant_pending_pack_credits(text, integer) to service_role;
grant execute on function public.tg_apply_pending_pro_subscription(text, text, text, text, timestamptz, timestamptz, integer) to service_role;
grant execute on function public.tg_claim_pending_entitlement() to authenticated;
