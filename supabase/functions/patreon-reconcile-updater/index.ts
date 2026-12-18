// Phase 4 deployable Deno Edge Function entrypoint for automated Patreon entitlement updates.
// STAGED LOCALLY — DO NOT DEPLOY to production until audit & owner cutover approval are granted.
// Standardized secret contract (shared with patreon-oauth-callback & Phase 4 Cron Worker):
//   - PATREON_RECONCILER_WORKER_SECRET : X-Reconciler-Worker-Token auth secret (>= 32 chars)
//   - PATREON_RECONCILER_WORKER_JWT    : narrow PostgREST JWT (role: patreon_reconciler_worker)
//   - Two-pass destructive confirmation is unconditionally enforced (cannot be disabled via env).

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { optionalEnv, requireEnv } from '../_shared/cors.ts';
import { handlePatreonReconcileUpdate } from './updater-handler.mjs';

Deno.serve((req) =>
  handlePatreonReconcileUpdate(req, {
    updaterWorkerSecret: optionalEnv('PATREON_RECONCILER_WORKER_SECRET'),
    campaignId: optionalEnv('PATREON_CAMPAIGN_ID'),
    patreonClientId: optionalEnv('PATREON_CLIENT_ID'),
    patreonClientSecret: optionalEnv('PATREON_CLIENT_SECRET'),
    requireTargetedConfirmation: true,
    workerClient: () =>
      createClient(requireEnv('SUPABASE_URL'), requireEnv('SUPABASE_ANON_KEY'), {
        global: { headers: { Authorization: `Bearer ${requireEnv('PATREON_RECONCILER_WORKER_JWT')}` } },
      }),
    readClient: () =>
      createClient(requireEnv('SUPABASE_URL'), requireEnv('SUPABASE_SERVICE_ROLE_KEY')),
  })
);
