-- STAGED LOCAL MIGRATION 2 OF 2 (Phase 4 — CUTOVER FENCE ACTIVATION ONLY)
-- DO NOT APPLY UNTIL:
--   1. Migration 20261211120000_patreon_reconciler_write_foundation.sql is installed and verified.
--   2. patreon-reconcile-updater and Vault creator credentials are proven live.
--   3. All legacy Patreon writers (OAuth callback entitlement handoff, reader/service sync,
--      Admin recheck, and generic webhook) are cut over together.
--   4. Explicit owner approval is granted for cutover.

BEGIN;

UPDATE public.patreon_reconciler_control
SET fence_enabled = true,
    updated_at = clock_timestamp()
WHERE id = 1;

NOTIFY pgrst, 'reload schema';

COMMIT;
