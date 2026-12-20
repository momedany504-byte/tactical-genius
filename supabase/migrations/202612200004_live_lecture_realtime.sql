-- Authorization is cached per topic/extension, NOT per broadcast event.
-- Broadcast is used ONLY for SDP and ICE. Board/control uses WebRTC DataChannel.
-- No application tables, database broadcasts, retention, or Storage are used.
-- A live token must not double as the coach's database/Auth credential.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'tg_live_lecture') then
    create role tg_live_lecture nologin noinherit;
  end if;
end $$;
grant tg_live_lecture to authenticator;
grant usage on schema realtime, auth to tg_live_lecture;
grant execute on function auth.jwt() to tg_live_lecture;
grant select, insert on realtime.messages to tg_live_lecture;

create policy "live lecture reads authorized presence and signaling"
on realtime.messages for select to tg_live_lecture
using (
  (select auth.jwt() ->> 'purpose') = 'live_lecture'
  and (select auth.jwt() ->> 'room_role') in ('host', 'viewer')
  and (
    (topic = 'live:' || (select auth.jwt() ->> 'room_id') || ':host' and extension in ('broadcast', 'presence'))
    or (topic = 'live:' || (select auth.jwt() ->> 'room_id') || ':members' and extension = 'presence')
    or (extension = 'broadcast' and (
      ((select auth.jwt() ->> 'room_role') = 'host' and topic like 'live:' || (select auth.jwt() ->> 'room_id') || ':peer:%')
      or topic = 'live:' || (select auth.jwt() ->> 'room_id') || ':peer:' || (select auth.jwt() ->> 'session_id')
    ))
  )
);

create policy "live lecture host publishes presence and signaling"
on realtime.messages for insert to tg_live_lecture
with check (
  (select auth.jwt() ->> 'purpose') = 'live_lecture'
  and extension in ('broadcast', 'presence')
  and topic = 'live:' || (select auth.jwt() ->> 'room_id') || ':host'
  and (select auth.jwt() ->> 'room_role') = 'host'
  and (select auth.jwt() ->> 'host_user_id') = split_part((select auth.jwt() ->> 'room_id'), '.', 1)
);

create policy "live lecture members track ephemeral status"
on realtime.messages for insert to tg_live_lecture
with check (
  (select auth.jwt() ->> 'purpose') = 'live_lecture'
  and extension = 'presence'
  and topic = 'live:' || (select auth.jwt() ->> 'room_id') || ':members'
  and (select auth.jwt() ->> 'room_role') in ('host', 'viewer')
);

create policy "live lecture viewer sends only on its issued session topic"
on realtime.messages for insert to tg_live_lecture
with check (
  (select auth.jwt() ->> 'purpose') = 'live_lecture'
  and extension = 'broadcast'
  and topic = 'live:' || (select auth.jwt() ->> 'room_id') || ':peer:' || (select auth.jwt() ->> 'session_id')
  and (select auth.jwt() ->> 'room_role') = 'viewer'
);
