-- YouTube Broadcast Mode uses one shared topic for ephemeral presence/chat.
-- Host playback updates and ending events use a readable host topic whose
-- inserts are restricted to the verified room owner.

create policy "youtube broadcast reads authorized topics"
on realtime.messages for select to tg_live_lecture
using (
  (select auth.jwt() ->> 'purpose') = 'youtube_broadcast'
  and (select auth.jwt() ->> 'room_role') in ('host', 'viewer')
  and (
    (topic = 'broadcast:' || (select auth.jwt() ->> 'room_id') and extension in ('broadcast', 'presence'))
    or (topic = 'broadcast:' || (select auth.jwt() ->> 'room_id') || ':host' and extension = 'broadcast')
  )
);

create policy "youtube broadcast members publish chat and presence"
on realtime.messages for insert to tg_live_lecture
with check (
  (select auth.jwt() ->> 'purpose') = 'youtube_broadcast'
  and (select auth.jwt() ->> 'room_role') in ('host', 'viewer')
  and topic = 'broadcast:' || (select auth.jwt() ->> 'room_id')
  and extension in ('broadcast', 'presence')
);

create policy "youtube broadcast host publishes control"
on realtime.messages for insert to tg_live_lecture
with check (
  (select auth.jwt() ->> 'purpose') = 'youtube_broadcast'
  and (select auth.jwt() ->> 'room_role') = 'host'
  and (select auth.jwt() ->> 'host_user_id') = split_part((select auth.jwt() ->> 'room_id'), '.', 1)
  and topic = 'broadcast:' || (select auth.jwt() ->> 'room_id') || ':host'
  and extension = 'broadcast'
);
