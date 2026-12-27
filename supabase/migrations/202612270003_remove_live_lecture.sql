-- Permanent Live Lecture / Jitsi cleanup (manual, destructive only to the
-- retired feature's own state; no other app data is touched).
--
-- The application no longer ships Live Lecture routes, UI, Jitsi integration or
-- Realtime subscriptions. Run this once in the Supabase SQL editor if the old
-- migrations (202612200004_live_lecture_realtime.sql and
-- 202612250001_live_lecture_sessions.sql) were already applied.
-- Do NOT run before taking a backup if you need to retain old lecture sessions.

drop table if exists public.live_lecture_sessions;

drop policy if exists "live lecture reads authorized presence and signaling" on realtime.messages;
drop policy if exists "live lecture host publishes presence and signaling" on realtime.messages;
drop policy if exists "live lecture members track ephemeral status" on realtime.messages;
drop policy if exists "live lecture viewer sends only on its issued session topic" on realtime.messages;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'tg_live_lecture') then
    revoke all on realtime.messages from tg_live_lecture;
    revoke all on schema realtime, auth from tg_live_lecture;
    begin
      revoke all on function auth.jwt() from tg_live_lecture;
    exception when undefined_function then
      null;
    end;
    begin
      revoke tg_live_lecture from authenticator;
    exception when undefined_object then
      null;
    end;
    drop owned by tg_live_lecture;
    drop role tg_live_lecture;
  end if;
end
$$;
