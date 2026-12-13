// Phase 4 deployable Deno Edge Function entrypoint for automated Patreon entitlement updates.
// STAGED LOCALLY — DO NOT DEPLOY until Phase 4 review & owner cutover approval are granted.
// Authenticates narrow Worker token (X-Reconciler-Worker-Token) and connects to PostgREST using
// a dedicated narrow-role JWT (role: patreon_reconciler_worker) rather than broad service_role.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { optionalEnv, requireEnv } from '../_shared/cors.ts';
import { handlePatreonReconcileUpdate } from './updater-handler.mjs';

Deno.serve((req) =>
  handlePatreonReconcileUpdate(req, {
    updaterWorkerSecret: optionalEnv('PATREON_UPDATER_WORKER_SECRET'),
    campaignId: optionalEnv('PATREON_CAMPAIGN_ID'),
    patreonClientId: optionalEnv('PATREON_CLIENT_ID'),
    patreonClientSecret: optionalEnv('PATREON_CLIENT_SECRET'),
    requireTargetedConfirmation: optionalEnv('PATREON_UPDATER_REQUIRE_CONFIRMATION') !== 'false',
    workerClient: () =>
      createClient(requireEnv('SUPABASE_URL'), requireEnv('SUPABASE_ANON_KEY'), {
        global: { headers: { Authorization: `Bearer ${requireEnv('PATREON_RECONCILER_WORKER_JWT')}` } },
      }),
    readClient: () =>
      createClient(requireEnv('SUPABASE_URL'), requireEnv('SUPABASE_SERVICE_ROLE_KEY')),
  })
);
