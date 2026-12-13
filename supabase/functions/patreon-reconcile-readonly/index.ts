// Isolated Supabase Edge Function entrypoint for read-only Patreon creator reconciliation.
// Deployed strictly for Phase 2 read-only verification (verify_jwt = true in supabase/config.toml).
// Performs ZERO database writes, ZERO credential rotations, and ZERO live reader changes.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { corsHeaders, optionalEnv, requireEnv } from '../_shared/cors.ts';
import { handlePatreonReconcileReadOnly } from './handler.mjs';

Deno.serve((req) =>
  handlePatreonReconcileReadOnly(req, {
    corsHeaders,
    campaignId: optionalEnv('PATREON_CAMPAIGN_ID'),
    creatorAccessToken: optionalEnv('PATREON_CREATOR_ACCESS_TOKEN'),
    callerClient: (authorization: string) =>
      createClient(requireEnv('SUPABASE_URL'), requireEnv('SUPABASE_ANON_KEY'), {
        global: { headers: { Authorization: authorization } },
      }),
    serviceClient: () =>
      createClient(requireEnv('SUPABASE_URL'), requireEnv('SUPABASE_SERVICE_ROLE_KEY')),
  })
);
