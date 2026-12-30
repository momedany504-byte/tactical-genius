-- Single-use gift redeem codes for unlimited AI (no email / no account).
--
-- Run this file in the Supabase SQL editor BEFORE deploying the matching app
-- build. It is additive and safe to re-run.
--
-- All gift state is service-role only. Anon/authenticated users have no
-- access to gift_codes and cannot call the redemption RPC directly.

create extension if not exists pgcrypto;

create table if not exists public.gift_codes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Za-z0-9_-]{20,128}$'),
  tier text not null default 'unlimited_ai',
  label text not null,
  used_at timestamptz,
  redeemed_token_hash text,
  created_at timestamptz not null default now()
);

create index if not exists gift_codes_code_idx on public.gift_codes (code);
create index if not exists gift_codes_used_at_idx on public.gift_codes (used_at) where used_at is not null;

alter table public.gift_codes enable row level security;
revoke all on table public.gift_codes from public, anon, authenticated;
grant select, insert, update, delete on table public.gift_codes to service_role;

-- Atomic single-use redemption. Called only by /api/redeem-gift with the
-- service-role key after validating the code is unused.
create or replace function public.tg_redeem_gift_code(
  p_code text,
  p_token_hash text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code text := btrim(coalesce(p_code, ''));
  v_row public.gift_codes%rowtype;
  v_now timestamptz := now();
begin
  if v_code = '' or p_token_hash is null then
    return jsonb_build_object('ok', false, 'reason', 'invalid_request');
  end if;

  -- The conditional UPDATE is the single-use gate: two concurrent requests
  -- cannot both mark the same code as used.
  update public.gift_codes
  set used_at = v_now,
      redeemed_token_hash = p_token_hash
  where code = v_code
    and used_at is null
  returning * into v_row;

  if not found then
    select * into v_row from public.gift_codes where code = v_code;
    if not found then
      return jsonb_build_object('ok', false, 'reason', 'gift_not_found');
    end if;
    if v_row.used_at is not null then
      return jsonb_build_object('ok', false, 'reason', 'gift_used');
    end if;
    return jsonb_build_object('ok', false, 'reason', 'gift_unavailable');
  end if;

  return jsonb_build_object(
    'ok', true, 'redeemed', true,
    'code', v_row.code,
    'tier', v_row.tier,
    'label', v_row.label,
    'used_at', v_row.used_at
  );
end;
$$;

revoke all on function public.tg_redeem_gift_code(text, text) from public, anon, authenticated;
grant execute on function public.tg_redeem_gift_code(text, text) to service_role;

notify pgrst, 'reload schema';
