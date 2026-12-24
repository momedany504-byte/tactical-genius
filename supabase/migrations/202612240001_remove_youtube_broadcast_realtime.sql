-- Retire the YouTube Broadcast Mode Realtime policies. The Live Lecture
-- continues to use its own server-signed private Jitsi Realtime rooms.

drop policy if exists "youtube broadcast reads authorized topics" on realtime.messages;
drop policy if exists "youtube broadcast members publish chat and presence" on realtime.messages;
drop policy if exists "youtube broadcast host publishes control" on realtime.messages;
