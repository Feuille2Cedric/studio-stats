-- Create these secrets in Supabase Vault before running this file:
-- studio_sync_url = https://YOUR_PROJECT.supabase.co/functions/v1/tiktok-sync
-- studio_sync_key = the same value as STUDIO_SYNC_KEY in the Edge Function
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule('studio-tiktok-releves', '*/10 * * * *', $job$
  select net.http_post(
    url := endpoint.decrypted_secret || '/run?force=1',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || access_key.decrypted_secret
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 90000
  )
  from vault.decrypted_secrets as endpoint
  cross join vault.decrypted_secrets as access_key
  where endpoint.name = 'studio_sync_url'
    and access_key.name = 'studio_sync_key';
$job$);
