-- STAGED LOCAL MIGRATION 2 OF 2 (Phase 4 — CUTOVER FENCE ACTIVATION ONLY)
-- DO NOT APPLY until:
--   1. Migration 1 (20261211120000_patreon_reconciler_write_foundation.sql) is installed.
--   2. Production Vault creator credentials are seeded and verified.
--   3. All legacy Patreon entitlement writers (sync-provider-entitlements, admin_patreon_recheck,
--      provider-webhook, admin.html direct revoke) are retired and patreon-oauth-callback is in
--      PATREON_OAUTH_HANDOFF_MODE=reconciler.
--   4. Owner explicitly authorizes cutover.

BEGIN;

DO $$
DECLARE
  v_rows integer := 0;
  v_paused boolean;
BEGIN
  SELECT is_paused INTO v_paused
  FROM public.patreon_reconciler_control
  WHERE id = 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'patreon_reconciler_control_missing: install Migration 1 before activating write fence';
  END IF;

  IF v_paused IS NOT TRUE THEN
    RAISE EXCEPTION 'patreon_reconciler_must_be_paused_before_fence_activation';
  END IF;

  UPDATE public.patreon_reconciler_control
  SET fence_enabled = true,
      updated_at = clock_timestamp()
  WHERE id = 1;

  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 1 THEN
    RAISE EXCEPTION 'patreon_reconciler_fence_activation_failed';
  END IF;
END;
$$;

NOTIFY pgrst, 'reload schema';

COMMIT;
