// Independent Phase 4 watchdog Deno entrypoint (STAGED LOCALLY — NOT DEPLOYED).
// Uses dedicated PATREON_WATCHDOG_DB_JWT (role: patreon_reconciler_watchdog) which has
// EXECUTE ONLY on patreon_reconciler_watchdog_snapshot() — zero access to mutation,
// rollback, pause, or credential RPCs.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { optionalEnv, requireEnv } from '../_shared/cors.ts';
import { handlePatreonWatchdog } from './watchdog-handler.mjs';

Deno.serve((req) =>
  handlePatreonWatchdog(req, {
    watchdogWorkerSecret: optionalEnv('PATREON_WATCHDOG_WORKER_SECRET'),
    resendApiKey: optionalEnv('RESEND_API_KEY'),
    alertEmailTo: optionalEnv('PATREON_WATCHDOG_ALERT_EMAIL_TO'),
    alertEmailFrom: optionalEnv('PATREON_WATCHDOG_EMAIL_FROM') || optionalEnv('READER_EMAIL_FROM'),
    alertWebhookUrl: optionalEnv('PATREON_WATCHDOG_ALERT_WEBHOOK_URL'),
    workerClient: () =>
      createClient(requireEnv('SUPABASE_URL'), requireEnv('SUPABASE_ANON_KEY'), {
        global: { headers: { Authorization: `Bearer ${requireEnv('PATREON_WATCHDOG_DB_JWT')}` } },
      }),
  })
);
