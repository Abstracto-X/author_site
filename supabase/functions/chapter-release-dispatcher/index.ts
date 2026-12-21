// Chapter Release Dispatcher Deno Edge Function entrypoint.
// Handles scheduled chapter releases (run_due_chapter_schedules) and mistake-safe
// Discord Incoming Webhook delivery / retraction (claim_due_discord_announcements).
// Secrets (set via `supabase secrets set`):
//   CHAPTER_RELEASE_DISPATCHER_SECRET  (>= 32 random chars for cron worker auth)
//   DISCORD_RELEASE_WEBHOOK_URL        (Discord Incoming Webhook HTTPS URL; optional)
//   RELEASE_ENV                        ('staging' or 'production')
//   PUBLIC_SITE_URL                    (optional reader base URL for chapter links)

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { optionalEnv, requireEnv } from '../_shared/cors.ts';
import { handleChapterReleaseDispatcher } from './dispatcher-core.mjs';

Deno.serve((req) =>
  handleChapterReleaseDispatcher(req, {
    dispatcherSecret: optionalEnv('CHAPTER_RELEASE_DISPATCHER_SECRET'),
    discordWebhookUrl: optionalEnv('DISCORD_RELEASE_WEBHOOK_URL'),
    releaseEnv: optionalEnv('RELEASE_ENV', 'production'),
    publicBaseUrl: optionalEnv('PUBLIC_SITE_URL', ''),
    serviceClient: () =>
      createClient(requireEnv('SUPABASE_URL'), requireEnv('SUPABASE_SERVICE_ROLE_KEY'), {
        auth: { persistSession: false, autoRefreshToken: false },
      }),
    userClient: (jwt: string) =>
      createClient(requireEnv('SUPABASE_URL'), requireEnv('SUPABASE_ANON_KEY'), {
        auth: { persistSession: false, autoRefreshToken: false },
        global: { headers: { Authorization: `Bearer ${jwt}` } },
      }),
  }),
);
