-- Add the NVIDIA NIM provider to the provider health registry.
-- The worker records health with an upsert, so the seed row is optional but
-- keeps observability queries complete for every configured provider.
insert into public.provider_health (provider_name)
values ('nvidia')
on conflict (provider_name) do nothing;
