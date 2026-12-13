// Isolated Supabase Edge Function entrypoint for Phase 3 automated read-only shadow verification.
// STAGED LOCALLY — awaiting Agent A independent authorization review before deployment.
// Authenticated strictly by dedicated PATREON_SHADOW_WORKER_SECRET (X-Shadow-Worker-Token)
// and hard-bounded by explicit PATREON_SHADOW_STARTED_AT + PATREON_SHADOW_EXPIRES_AT (<= 12 hours).
// Performs ZERO DB writes or credential changes.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { optionalEnv, requireEnv } from '../_shared/cors.ts';
import { handlePatreonReconcileShadow } from './shadow-handler.mjs';

Deno.serve((req) =>
  handlePatreonReconcileShadow(req, {
    shadowWorkerSecret: optionalEnv('PATREON_SHADOW_WORKER_SECRET'),
    shadowWindowStartedAt: optionalEnv('PATREON_SHADOW_STARTED_AT'),
    shadowWindowExpiresAt: optionalEnv('PATREON_SHADOW_EXPIRES_AT'),
    allowFaultTest: optionalEnv('PATREON_SHADOW_ALLOW_FAULT_TEST') === 'true',
    campaignId: optionalEnv('PATREON_CAMPAIGN_ID'),
    creatorAccessToken: optionalEnv('PATREON_CREATOR_ACCESS_TOKEN'),
    serviceClient: () =>
      createClient(requireEnv('SUPABASE_URL'), requireEnv('SUPABASE_SERVICE_ROLE_KEY')),
  })
);
