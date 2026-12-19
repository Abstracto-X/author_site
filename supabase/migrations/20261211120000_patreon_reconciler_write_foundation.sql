-- STAGED LOCAL MIGRATION 1 OF 2 (Phase 4 — INERT INFRASTRUCTURE INSTALL ONLY)
-- DO NOT APPLY WITHOUT EXPLICIT OWNER APPROVAL.
--
-- Safe staged cutover design:
--   - Installs control/run/mutation/credential tables (is_paused = true, fence_enabled = false).
--   - Creates dedicated non-login database roles:
--       * patreon_reconciler_internal : owns SECURITY DEFINER write RPCs (the ONLY identity allowed
--         to write provider='patreon' rows once the fence is enabled in Migration 2).
--       * patreon_reconciler_worker   : narrow execution role granted EXECUTE on routine sync,
--         identity-switch, and Vault credential RPCs (NOT rollback_run, NOT historical cleanup,
--         NOT watchdog snapshot, NOT direct table writes).
--       * patreon_reconciler_watchdog : narrow monitoring role granted EXECUTE ONLY on
--         patreon_reconciler_watchdog_snapshot() and patreon_reconciler_record_watchdog_alert().
--   - Scrubs default-ACL write grants (including production ai_editor BYPASSRLS) from all 4 tables
--     and all Phase 4 RPCs; grants ai_editor read-only SELECT on control/runs/mutations ONLY.
--   - Verified parent-row FK cascade support inside enforce_patreon_entitlement_write_fence()
--     (allows auth.users -> profiles ON DELETE CASCADE and provider_connections ON DELETE SET NULL
--     without blanket pg_trigger_depth() bypasses, while keeping direct DML fenced).
--   - Subtransaction savepoint in apply_batch for mid-batch lease expiry, deterministic user_id
--     lock ordering, fence_enabled apply interlock, single-use Vault token credential_generation
--     protection, hardened 4-mode rollback_run, identity-switch revocation, and owner-only
--     historical cleanup cohort RPC.

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Dedicated narrow database roles (idempotent)
-- ---------------------------------------------------------------------------

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'patreon_reconciler_internal') THEN
    CREATE ROLE patreon_reconciler_internal NOLOGIN NOINHERIT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'patreon_reconciler_worker') THEN
    CREATE ROLE patreon_reconciler_worker NOLOGIN NOINHERIT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'patreon_reconciler_watchdog') THEN
    CREATE ROLE patreon_reconciler_watchdog NOLOGIN NOINHERIT;
  END IF;
  -- PostgreSQL 16+ non-superuser CREATEROLE (hosted Supabase postgres) needs SET membership
  -- on patreon_reconciler_internal before ALTER FUNCTION ... OWNER TO patreon_reconciler_internal.
  EXECUTE format('GRANT patreon_reconciler_internal TO %I', current_user);
  -- Allow PostgREST's authenticator role to switch into the dedicated narrow roles via JWT role claim.
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticator') THEN
    GRANT patreon_reconciler_worker TO authenticator;
    GRANT patreon_reconciler_watchdog TO authenticator;
  END IF;
END;
$$;

-- ---------------------------------------------------------------------------
-- 2. Control, run-audit, cascade-safe rollback ledger & Vault credential tables
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.patreon_reconciler_control (
  id integer PRIMARY KEY CHECK (id = 1),
  is_paused boolean NOT NULL DEFAULT true,
  fence_enabled boolean NOT NULL DEFAULT false,
  pause_reason text,
  paused_at timestamptz DEFAULT now(),
  paused_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  current_generation bigint NOT NULL DEFAULT 0,
  active_run_id uuid,
  run_lease_expires_at timestamptz,
  last_healthy_sweep_at timestamptz,
  last_healthy_apply_at timestamptz,
  consecutive_failures integer NOT NULL DEFAULT 0,
  max_single_run_adverse integer NOT NULL DEFAULT 15 CHECK (max_single_run_adverse >= 0),
  max_single_run_ratio numeric(5,4) NOT NULL DEFAULT 0.0500 CHECK (max_single_run_ratio >= 0 AND max_single_run_ratio <= 1),
  max_rolling_24h_adverse integer NOT NULL DEFAULT 25 CHECK (max_rolling_24h_adverse >= 0),
  max_rolling_24h_ratio numeric(5,4) NOT NULL DEFAULT 0.0800 CHECK (max_rolling_24h_ratio >= 0 AND max_rolling_24h_ratio <= 1),
  last_alert_signature text,
  last_alert_sent_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.patreon_reconciler_control
  ADD COLUMN IF NOT EXISTS last_alert_signature text,
  ADD COLUMN IF NOT EXISTS last_alert_sent_at timestamptz;

INSERT INTO public.patreon_reconciler_control (id, is_paused, fence_enabled, pause_reason)
VALUES (1, true, false, 'initial_inert_install_paused')
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.patreon_reconciler_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  generation bigint NOT NULL UNIQUE,
  mode text NOT NULL CHECK (mode IN ('shadow', 'apply', 'historical_cleanup')),
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  status text NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'completed', 'halted_circuit_breaker', 'aborted', 'failed')),
  error_code text,
  positive_applied_count integer NOT NULL DEFAULT 0,
  renewals_applied_count integer NOT NULL DEFAULT 0,
  adverse_applied_count integer NOT NULL DEFAULT 0,
  adverse_skipped_count integer NOT NULL DEFAULT 0,
  version_conflict_skipped_count integer NOT NULL DEFAULT 0,
  unknown_count integer NOT NULL DEFAULT 0,
  destructive_lane_halted boolean NOT NULL DEFAULT false,
  summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  telemetry jsonb NOT NULL DEFAULT '{}'::jsonb
);

-- Ensure existing staging installs accept 'historical_cleanup' mode cleanly.
ALTER TABLE public.patreon_reconciler_runs DROP CONSTRAINT IF EXISTS patreon_reconciler_runs_mode_check;
ALTER TABLE public.patreon_reconciler_runs
  ADD CONSTRAINT patreon_reconciler_runs_mode_check CHECK (mode IN ('shadow', 'apply', 'historical_cleanup'));

CREATE INDEX IF NOT EXISTS idx_patreon_reconciler_runs_started_at
  ON public.patreon_reconciler_runs (started_at DESC);

-- Cascade-safe ledger: ON DELETE SET NULL preserves audit history without blocking account,
-- entitlement, or tier deletions.
CREATE TABLE IF NOT EXISTS public.patreon_reconciler_mutations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id uuid NOT NULL REFERENCES public.patreon_reconciler_runs(id) ON DELETE CASCADE,
  generation bigint NOT NULL,
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  user_id_snapshot text NOT NULL,
  provider_user_id text,
  mutation_source text NOT NULL DEFAULT 'patreon_reconciler',
  entitlement_id uuid REFERENCES public.user_entitlements(id) ON DELETE SET NULL,
  action text NOT NULL CHECK (action IN ('grant', 'renew', 'upgrade', 'downgrade', 'revoke', 'bound_unknown')),
  prior_existed boolean NOT NULL,
  prior_status text,
  prior_tier_id uuid REFERENCES public.reader_access_tiers(id) ON DELETE SET NULL,
  prior_valid_until timestamptz,
  prior_updated_at timestamptz,
  new_status text NOT NULL,
  new_tier_id uuid REFERENCES public.reader_access_tiers(id) ON DELETE SET NULL,
  new_valid_until timestamptz,
  new_updated_at timestamptz NOT NULL,
  rolled_back_at timestamptz,
  rolled_back_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.patreon_reconciler_mutations
  ADD COLUMN IF NOT EXISTS provider_user_id text,
  ADD COLUMN IF NOT EXISTS mutation_source text NOT NULL DEFAULT 'patreon_reconciler';

ALTER TABLE public.patreon_reconciler_mutations DROP CONSTRAINT IF EXISTS patreon_reconciler_mutations_action_check;
ALTER TABLE public.patreon_reconciler_mutations
  ADD CONSTRAINT patreon_reconciler_mutations_action_check CHECK (action IN ('grant', 'renew', 'upgrade', 'downgrade', 'revoke', 'bound_unknown'));

CREATE INDEX IF NOT EXISTS idx_patreon_reconciler_mutations_run_id
  ON public.patreon_reconciler_mutations (run_id);

CREATE INDEX IF NOT EXISTS idx_patreon_reconciler_mutations_created_at
  ON public.patreon_reconciler_mutations (created_at DESC)
  WHERE action IN ('downgrade', 'revoke') AND rolled_back_at IS NULL;

CREATE TABLE IF NOT EXISTS public.patreon_creator_credential_state (
  id integer PRIMARY KEY CHECK (id = 1),
  vault_access_secret_name text NOT NULL DEFAULT 'patreon_creator_access_token',
  vault_refresh_secret_name text NOT NULL DEFAULT 'patreon_creator_refresh_token',
  credential_generation bigint NOT NULL DEFAULT 1,
  refresh_lease_id uuid,
  refresh_lease_expires_at timestamptz,
  last_refreshed_at timestamptz,
  token_expires_at timestamptz,
  last_error_code text,
  needs_manual_intervention boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.patreon_creator_credential_state
  ADD COLUMN IF NOT EXISTS credential_generation bigint NOT NULL DEFAULT 1;

INSERT INTO public.patreon_creator_credential_state (id)
VALUES (1)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.patreon_reconciler_control ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.patreon_reconciler_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.patreon_reconciler_mutations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.patreon_creator_credential_state ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS patreon_reconciler_control_internal_only ON public.patreon_reconciler_control;
CREATE POLICY patreon_reconciler_control_internal_only ON public.patreon_reconciler_control
  FOR ALL TO patreon_reconciler_internal USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS patreon_reconciler_runs_internal_only ON public.patreon_reconciler_runs;
CREATE POLICY patreon_reconciler_runs_internal_only ON public.patreon_reconciler_runs
  FOR ALL TO patreon_reconciler_internal USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS patreon_reconciler_mutations_internal_only ON public.patreon_reconciler_mutations;
CREATE POLICY patreon_reconciler_mutations_internal_only ON public.patreon_reconciler_mutations
  FOR ALL TO patreon_reconciler_internal USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS patreon_creator_credential_state_internal_only ON public.patreon_creator_credential_state;
CREATE POLICY patreon_creator_credential_state_internal_only ON public.patreon_creator_credential_state
  FOR ALL TO patreon_reconciler_internal USING (true) WITH CHECK (true);

-- Scrub ALL default-ACL table grants (including production ai_editor BYPASSRLS!) from every role
-- other than the migration owner (postgres / current_user) and patreon_reconciler_internal.
DO $$
DECLARE
  v_tbl text;
  v_grantee text;
BEGIN
  FOREACH v_tbl IN ARRAY ARRAY[
    'patreon_reconciler_control',
    'patreon_reconciler_runs',
    'patreon_reconciler_mutations',
    'patreon_creator_credential_state'
  ] LOOP
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC', v_tbl);
    FOR v_grantee IN
      SELECT DISTINCT grantee
      FROM information_schema.role_table_grants
      WHERE table_schema = 'public'
        AND table_name = v_tbl
        AND grantee NOT IN (current_user, 'postgres', 'patreon_reconciler_internal')
    LOOP
      EXECUTE format('REVOKE ALL ON TABLE public.%I FROM %I', v_tbl, v_grantee);
    END LOOP;
  END LOOP;

  -- Keep ai_editor strictly read-only on non-secret operational tables so AI sessions can inspect
  -- status/history via query-ai-db.ps1 without being able to disarm the fence or touch credentials.
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ai_editor') THEN
    REVOKE ALL ON TABLE public.patreon_reconciler_control FROM ai_editor;
    REVOKE ALL ON TABLE public.patreon_reconciler_runs FROM ai_editor;
    REVOKE ALL ON TABLE public.patreon_reconciler_mutations FROM ai_editor;
    REVOKE ALL ON TABLE public.patreon_creator_credential_state FROM ai_editor;
    GRANT SELECT ON TABLE public.patreon_reconciler_control TO ai_editor;
    GRANT SELECT ON TABLE public.patreon_reconciler_runs TO ai_editor;
    GRANT SELECT ON TABLE public.patreon_reconciler_mutations TO ai_editor;
  END IF;
END;
$$;

-- Temporarily grant CREATE on public inside this transaction so non-superuser postgres
-- can transfer RPC ownership via ALTER FUNCTION ... OWNER TO patreon_reconciler_internal;
-- CREATE is revoked immediately before COMMIT below.
GRANT USAGE, CREATE ON SCHEMA public TO patreon_reconciler_internal;
GRANT USAGE ON SCHEMA public TO patreon_reconciler_worker, patreon_reconciler_watchdog;

GRANT SELECT, INSERT, UPDATE ON TABLE public.patreon_reconciler_control TO patreon_reconciler_internal;
GRANT SELECT, INSERT, UPDATE ON TABLE public.patreon_reconciler_runs TO patreon_reconciler_internal;
GRANT SELECT, INSERT, UPDATE ON TABLE public.patreon_reconciler_mutations TO patreon_reconciler_internal;
GRANT SELECT, INSERT, UPDATE ON TABLE public.patreon_creator_credential_state TO patreon_reconciler_internal;
GRANT SELECT, INSERT, UPDATE ON TABLE public.user_entitlements TO patreon_reconciler_internal;
GRANT INSERT ON TABLE public.entitlement_audit_log TO patreon_reconciler_internal;
GRANT SELECT, INSERT, UPDATE ON TABLE public.provider_connections TO patreon_reconciler_internal;
GRANT SELECT ON TABLE public.provider_tier_mappings TO patreon_reconciler_internal;
GRANT SELECT ON TABLE public.reader_access_tiers TO patreon_reconciler_internal;
GRANT SELECT ON TABLE public.profiles TO patreon_reconciler_internal;
GRANT SELECT ON TABLE public.writer_test_account_tier_override TO patreon_reconciler_internal;

-- Narrow RLS policies on existing application tables for patreon_reconciler_internal
-- (no BYPASSRLS; strictly scoped to provider = 'patreon' on links, mappings, entitlements, and audit log).
DROP POLICY IF EXISTS patreon_reconciler_internal_links_select ON public.provider_connections;
CREATE POLICY patreon_reconciler_internal_links_select ON public.provider_connections
  FOR SELECT TO patreon_reconciler_internal USING (provider = 'patreon');

DROP POLICY IF EXISTS patreon_reconciler_internal_links_insert ON public.provider_connections;
CREATE POLICY patreon_reconciler_internal_links_insert ON public.provider_connections
  FOR INSERT TO patreon_reconciler_internal WITH CHECK (provider = 'patreon');

DROP POLICY IF EXISTS patreon_reconciler_internal_links_update ON public.provider_connections;
CREATE POLICY patreon_reconciler_internal_links_update ON public.provider_connections
  FOR UPDATE TO patreon_reconciler_internal USING (provider = 'patreon') WITH CHECK (provider = 'patreon');

DROP POLICY IF EXISTS patreon_reconciler_internal_mappings_select ON public.provider_tier_mappings;
CREATE POLICY patreon_reconciler_internal_mappings_select ON public.provider_tier_mappings
  FOR SELECT TO patreon_reconciler_internal USING (provider = 'patreon');

DROP POLICY IF EXISTS patreon_reconciler_internal_tiers_select ON public.reader_access_tiers;
CREATE POLICY patreon_reconciler_internal_tiers_select ON public.reader_access_tiers
  FOR SELECT TO patreon_reconciler_internal USING (true);

DROP POLICY IF EXISTS patreon_reconciler_internal_profiles_select ON public.profiles;
CREATE POLICY patreon_reconciler_internal_profiles_select ON public.profiles
  FOR SELECT TO patreon_reconciler_internal USING (true);

DROP POLICY IF EXISTS patreon_reconciler_internal_overrides_select ON public.writer_test_account_tier_override;
CREATE POLICY patreon_reconciler_internal_overrides_select ON public.writer_test_account_tier_override
  FOR SELECT TO patreon_reconciler_internal USING (true);

DROP POLICY IF EXISTS patreon_reconciler_internal_entitlements_select ON public.user_entitlements;
CREATE POLICY patreon_reconciler_internal_entitlements_select ON public.user_entitlements
  FOR SELECT TO patreon_reconciler_internal USING (provider = 'patreon');

DROP POLICY IF EXISTS patreon_reconciler_internal_entitlements_insert ON public.user_entitlements;
CREATE POLICY patreon_reconciler_internal_entitlements_insert ON public.user_entitlements
  FOR INSERT TO patreon_reconciler_internal WITH CHECK (provider = 'patreon');

DROP POLICY IF EXISTS patreon_reconciler_internal_entitlements_update ON public.user_entitlements;
CREATE POLICY patreon_reconciler_internal_entitlements_update ON public.user_entitlements
  FOR UPDATE TO patreon_reconciler_internal USING (provider = 'patreon') WITH CHECK (provider = 'patreon');

DROP POLICY IF EXISTS patreon_reconciler_internal_audit_insert ON public.entitlement_audit_log;
CREATE POLICY patreon_reconciler_internal_audit_insert ON public.entitlement_audit_log
  FOR INSERT TO patreon_reconciler_internal
  WITH CHECK (provider = 'patreon' AND source IN ('patreon_reconciler', 'patreon_historical_cleanup'));

-- ---------------------------------------------------------------------------
-- 3. Database-enforced write fence (installed INERT: checks fence_enabled)
--    - Checks BOTH OLD.provider and NEW.provider with NULL-safe IS NOT DISTINCT FROM.
--    - Enforces execution identity (current_user = 'patreon_reconciler_internal').
--    - Permits ONLY verified parent-row FK cascades (profiles/tiers ON DELETE CASCADE
--      and provider_connections ON DELETE SET NULL with all other columns unchanged)
--      without any blanket pg_trigger_depth() bypass.
--    - Preserves manual, access_key, boosty_discord, and writer_test_account_tier_override untouched.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.is_patreon_write_fence_enabled()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE((SELECT fence_enabled FROM public.patreon_reconciler_control WHERE id = 1), false);
$$;
ALTER FUNCTION public.is_patreon_write_fence_enabled() OWNER TO patreon_reconciler_internal;
REVOKE ALL ON FUNCTION public.is_patreon_write_fence_enabled() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_patreon_write_fence_enabled() TO PUBLIC;

CREATE OR REPLACE FUNCTION public.patreon_fence_is_verified_parent_cascade(
  p_op text,
  p_old public.user_entitlements,
  p_new public.user_entitlements
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF p_op = 'DELETE' AND p_old.provider IS NOT DISTINCT FROM 'patreon' THEN
    -- Allow FK ON DELETE CASCADE only when the parent profile or access tier row is already gone.
    RETURN (
      NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_old.user_id)
      OR NOT EXISTS (SELECT 1 FROM public.reader_access_tiers WHERE id = p_old.tier_id)
    );
  END IF;

  IF p_op = 'UPDATE'
     AND p_old.provider IS NOT DISTINCT FROM 'patreon'
     AND p_new.provider IS NOT DISTINCT FROM 'patreon'
     AND p_old.provider_connection_id IS NOT NULL
     AND p_new.provider_connection_id IS NULL THEN
    -- Allow FK ON DELETE SET NULL only when the parent provider_connections row is already gone
    -- and every single other column on the entitlement row is completely unchanged.
    IF NOT EXISTS (SELECT 1 FROM public.provider_connections WHERE id = p_old.provider_connection_id) THEN
      RETURN (
        p_new.id, p_new.user_id, p_new.tier_id, p_new.source, p_new.provider,
        p_new.status, p_new.valid_from, p_new.valid_until, p_new.metadata,
        p_new.created_at, p_new.updated_at
      ) IS NOT DISTINCT FROM (
        p_old.id, p_old.user_id, p_old.tier_id, p_old.source, p_old.provider,
        p_old.status, p_old.valid_from, p_old.valid_until, p_old.metadata,
        p_old.created_at, p_old.updated_at
      );
    END IF;
  END IF;

  RETURN false;
END;
$$;
ALTER FUNCTION public.patreon_fence_is_verified_parent_cascade(text, public.user_entitlements, public.user_entitlements) OWNER TO patreon_reconciler_internal;
REVOKE ALL ON FUNCTION public.patreon_fence_is_verified_parent_cascade(text, public.user_entitlements, public.user_entitlements) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.patreon_fence_is_verified_parent_cascade(text, public.user_entitlements, public.user_entitlements) TO PUBLIC;

CREATE OR REPLACE FUNCTION public.enforce_patreon_entitlement_write_fence()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_touches_patreon boolean;
BEGIN
  v_touches_patreon :=
    (TG_OP IN ('INSERT', 'UPDATE') AND NEW.provider IS NOT DISTINCT FROM 'patreon')
    OR (TG_OP IN ('UPDATE', 'DELETE') AND OLD.provider IS NOT DISTINCT FROM 'patreon');

  IF NOT COALESCE(v_touches_patreon, false) THEN
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    END IF;
    RETURN NEW;
  END IF;

  IF NOT public.is_patreon_write_fence_enabled() THEN
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    END IF;
    RETURN NEW;
  END IF;

  IF current_user <> 'patreon_reconciler_internal' THEN
    -- Permit verified parent-row referential cascades (GoTrue auth.users -> profiles CASCADE,
    -- reader_access_tiers CASCADE, and provider_connections ON DELETE SET NULL) before rejecting.
    IF public.patreon_fence_is_verified_parent_cascade(TG_OP, OLD, NEW) THEN
      IF TG_OP = 'DELETE' THEN
        RETURN OLD;
      END IF;
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'patreon_entitlement_write_fenced: direct writes touching provider=patreon are disabled; use centralized patreon_reconciler RPCs';
  END IF;

  IF TG_OP IN ('INSERT', 'UPDATE') AND NEW.provider = 'patreon' AND NEW.status = 'active' AND NEW.valid_until IS NULL THEN
    RAISE EXCEPTION 'patreon_indefinite_grant_forbidden: active Patreon entitlements require a bounded valid_until lease';
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_patreon_entitlement_write_fence ON public.user_entitlements;
CREATE TRIGGER trg_enforce_patreon_entitlement_write_fence
  BEFORE INSERT OR UPDATE OR DELETE ON public.user_entitlements
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_patreon_entitlement_write_fence();

-- ---------------------------------------------------------------------------
-- 4. Atomic run lifecycle, generation/lease/observation fencing & DB-derived breakers
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.patreon_reconciler_caller_uid()
RETURNS uuid
LANGUAGE plpgsql
STABLE
SET search_path = ''
AS $$
DECLARE
  v_sub text;
BEGIN
  v_sub := NULLIF(current_setting('request.jwt.claim.sub', true), '');
  IF v_sub IS NULL THEN
    BEGIN
      v_sub := NULLIF(COALESCE(NULLIF(current_setting('request.jwt.claims', true), ''), '{}')::jsonb->>'sub', '');
    EXCEPTION WHEN others THEN
      v_sub := NULL;
    END;
  END IF;
  IF v_sub IS NULL THEN
    RETURN NULL;
  END IF;
  RETURN v_sub::uuid;
EXCEPTION WHEN others THEN
  RETURN NULL;
END;
$$;
ALTER FUNCTION public.patreon_reconciler_caller_uid() OWNER TO patreon_reconciler_internal;

CREATE OR REPLACE FUNCTION public.patreon_reconciler_begin_run(
  p_mode text DEFAULT 'apply',
  p_lease_seconds integer DEFAULT 120
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_ctrl public.patreon_reconciler_control%ROWTYPE;
  v_now timestamptz;
  v_run_id uuid;
  v_next_gen bigint;
  v_rolling_adverse integer;
  v_reaped_expired boolean := false;
  v_lease_secs integer := GREATEST(30, LEAST(COALESCE(p_lease_seconds, 120), 600));
BEGIN
  IF p_mode NOT IN ('shadow', 'apply') THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'invalid_mode');
  END IF;

  SELECT * INTO v_ctrl
  FROM public.patreon_reconciler_control
  WHERE id = 1
  FOR UPDATE;

  v_now := clock_timestamp();

  IF p_mode = 'apply' AND v_ctrl.is_paused THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error_code', 'reconciler_paused',
      'pause_reason', v_ctrl.pause_reason,
      'current_generation', v_ctrl.current_generation
    );
  END IF;

  -- Interlock: refuse live apply runs while the legacy Patreon write fence is disabled.
  IF p_mode = 'apply' AND NOT COALESCE(v_ctrl.fence_enabled, false) THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error_code', 'write_fence_not_enabled',
      'current_generation', v_ctrl.current_generation
    );
  END IF;

  IF v_ctrl.active_run_id IS NOT NULL
     AND v_ctrl.run_lease_expires_at IS NOT NULL
     AND v_ctrl.run_lease_expires_at > v_now THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error_code', 'concurrent_run_active',
      'active_run_id', v_ctrl.active_run_id,
      'run_lease_expires_at', v_ctrl.run_lease_expires_at
    );
  END IF;

  -- Reap any previously expired running row as aborted AND increment consecutive_failures
  -- so repeated crash loops cannot keep consecutive_failures = 0.
  IF v_ctrl.active_run_id IS NOT NULL THEN
    UPDATE public.patreon_reconciler_runs
    SET status = 'aborted',
        error_code = 'run_lease_expired',
        finished_at = v_now
    WHERE id = v_ctrl.active_run_id
      AND status = 'running';
    IF FOUND THEN
      v_reaped_expired := true;
    END IF;
  END IF;

  v_next_gen := v_ctrl.current_generation + 1;

  INSERT INTO public.patreon_reconciler_runs (generation, mode, status)
  VALUES (v_next_gen, p_mode, 'running')
  RETURNING id INTO v_run_id;

  UPDATE public.patreon_reconciler_control
  SET current_generation = v_next_gen,
      active_run_id = v_run_id,
      run_lease_expires_at = v_now + make_interval(secs => v_lease_secs),
      consecutive_failures = CASE WHEN v_reaped_expired THEN consecutive_failures + 1 ELSE consecutive_failures END,
      updated_at = v_now
  WHERE id = 1;

  -- Count steady-state rolling 24h adverse mutations strictly by actual mutation timestamp (created_at).
  SELECT count(*)::integer
  INTO v_rolling_adverse
  FROM public.patreon_reconciler_mutations
  WHERE created_at >= v_now - interval '24 hours'
    AND mutation_source = 'patreon_reconciler'
    AND action IN ('downgrade', 'revoke')
    AND rolled_back_at IS NULL;

  RETURN jsonb_build_object(
    'ok', true,
    'run_id', v_run_id,
    'generation', v_next_gen,
    'rolling_24h_adverse_count', v_rolling_adverse,
    'circuit_breaker_limits', jsonb_build_object(
      'max_single_run_adverse', v_ctrl.max_single_run_adverse,
      'max_single_run_ratio', v_ctrl.max_single_run_ratio,
      'max_rolling_24h_adverse', v_ctrl.max_rolling_24h_adverse,
      'max_rolling_24h_ratio', v_ctrl.max_rolling_24h_ratio
    )
  );
END;
$$;
ALTER FUNCTION public.patreon_reconciler_begin_run(text, integer) OWNER TO patreon_reconciler_internal;

CREATE OR REPLACE FUNCTION public.patreon_reconciler_finish_run(
  p_run_id uuid,
  p_generation bigint,
  p_status text,
  p_error_code text DEFAULT NULL,
  p_summary jsonb DEFAULT '{}'::jsonb,
  p_telemetry jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_ctrl public.patreon_reconciler_control%ROWTYPE;
  v_now timestamptz;
BEGIN
  IF p_status NOT IN ('completed', 'halted_circuit_breaker', 'aborted', 'failed') THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'invalid_status');
  END IF;

  SELECT * INTO v_ctrl
  FROM public.patreon_reconciler_control
  WHERE id = 1
  FOR UPDATE;

  v_now := clock_timestamp();

  IF v_ctrl.current_generation <> p_generation OR v_ctrl.active_run_id IS DISTINCT FROM p_run_id THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'stale_generation');
  END IF;

  UPDATE public.patreon_reconciler_runs
  SET finished_at = v_now,
      status = p_status,
      error_code = p_error_code,
      summary = COALESCE(p_summary, '{}'::jsonb),
      telemetry = COALESCE(p_telemetry, '{}'::jsonb)
  WHERE id = p_run_id;

  UPDATE public.patreon_reconciler_control
  SET active_run_id = NULL,
      run_lease_expires_at = NULL,
      last_healthy_sweep_at = CASE WHEN p_status = 'completed' THEN v_now ELSE last_healthy_sweep_at END,
      consecutive_failures = CASE WHEN p_status = 'completed' THEN 0 ELSE consecutive_failures + 1 END,
      updated_at = v_now
  WHERE id = 1;

  RETURN jsonb_build_object('ok', true, 'run_id', p_run_id, 'status', p_status);
END;
$$;
ALTER FUNCTION public.patreon_reconciler_finish_run(uuid, bigint, text, text, jsonb, jsonb) OWNER TO patreon_reconciler_internal;

-- Atomic batch apply:
--   * No caller-supplied denominator or bulk override parameter.
--   * Enforces fence_enabled = true, generation, active run lease, observation age, mode = 'apply'.
--   * Deterministic user_id ordering to prevent lock-order deadlocks.
--   * Locks provider_connections FOR SHARE and requires non-null provider_user_id match.
--   * Wraps Pass 2 in a subtransaction savepoint so mid-batch lease expiry rolls back 100% of
--     entitlement/ledger/audit writes while still committing aborted telemetry & failure counter.
CREATE OR REPLACE FUNCTION public.patreon_reconciler_apply_batch(
  p_run_id uuid,
  p_generation bigint,
  p_observed_at timestamptz,
  p_operations jsonb,
  p_summary jsonb DEFAULT '{}'::jsonb,
  p_telemetry jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_now timestamptz;
  v_ctrl public.patreon_reconciler_control%ROWTYPE;
  v_run public.patreon_reconciler_runs%ROWTYPE;
  v_op jsonb;
  v_dup_count integer := 0;
  v_db_denominator integer := 0;
  v_rolling_adverse integer := 0;
  v_proposed_adverse integer := 0;
  v_single_limit integer := 0;
  v_cum_limit integer := 0;
  v_halt_destructive boolean := false;
  v_action text;
  v_user_id uuid;
  v_tier_id uuid;
  v_provider_tier_id text;
  v_conn_id uuid;
  v_provider_uid text;
  v_valid_until timestamptz;
  v_expected_updated_at timestamptz;
  v_existing RECORD;
  v_existing_found boolean;
  v_existing_effective boolean;
  v_old_rank integer;
  v_new_rank integer;
  v_is_excluded boolean;
  v_link_valid boolean;
  v_ent_id uuid;
  v_new_updated_at timestamptz;
  v_pos_applied integer := 0;
  v_ren_applied integer := 0;
  v_adv_applied integer := 0;
  v_adv_skipped integer := 0;
  v_ver_skipped integer := 0;
  v_total_ops integer := 0;
  v_healthy_apply boolean := false;
BEGIN
  IF p_operations IS NULL OR jsonb_typeof(p_operations) <> 'array' THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'invalid_operations_payload');
  END IF;

  v_total_ops := jsonb_array_length(p_operations);

  -- Reject duplicate operations for the same canonical UUID user_id (case-insensitive).
  BEGIN
    SELECT count(*)::integer INTO v_dup_count
    FROM (
      SELECT (NULLIF(elem->>'user_id', ''))::uuid AS uid
      FROM jsonb_array_elements(p_operations) elem
      GROUP BY (NULLIF(elem->>'user_id', ''))::uuid
      HAVING count(*) > 1
    ) dups;
  EXCEPTION WHEN invalid_text_representation THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'invalid_user_id_in_batch');
  END;
  IF v_dup_count > 0 THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'duplicate_user_in_batch');
  END IF;

  -- Lock control row FIRST, then capture clock_timestamp() AFTER lock acquisition.
  SELECT * INTO v_ctrl
  FROM public.patreon_reconciler_control
  WHERE id = 1
  FOR UPDATE;

  v_now := clock_timestamp();

  IF v_ctrl.is_paused THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'reconciler_paused', 'pause_reason', v_ctrl.pause_reason);
  END IF;

  IF NOT COALESCE(v_ctrl.fence_enabled, false) THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'write_fence_not_enabled');
  END IF;

  IF v_ctrl.current_generation <> p_generation OR v_ctrl.active_run_id IS DISTINCT FROM p_run_id THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'stale_generation');
  END IF;

  IF v_ctrl.run_lease_expires_at IS NULL OR v_ctrl.run_lease_expires_at <= v_now THEN
    UPDATE public.patreon_reconciler_runs
    SET status = 'aborted', error_code = 'run_lease_expired', finished_at = v_now
    WHERE id = p_run_id AND status = 'running';
    UPDATE public.patreon_reconciler_control
    SET active_run_id = NULL, run_lease_expires_at = NULL, consecutive_failures = consecutive_failures + 1, updated_at = v_now
    WHERE id = 1;
    RETURN jsonb_build_object('ok', false, 'error_code', 'run_lease_expired');
  END IF;

  -- Reject stale or future-skewed observations using the post-lock clock.
  IF p_observed_at IS NULL
     OR p_observed_at < v_now - interval '15 minutes'
     OR p_observed_at > v_now + interval '1 minute' THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'stale_observation');
  END IF;

  SELECT * INTO v_run
  FROM public.patreon_reconciler_runs
  WHERE id = p_run_id
  FOR UPDATE;

  IF NOT FOUND OR v_run.status <> 'running' OR v_run.mode <> 'apply' THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'invalid_run_state');
  END IF;

  -- Derive denominator and steady-state rolling 24h adverse count strictly from locked DB state.
  SELECT count(DISTINCT e.user_id)::integer
  INTO v_db_denominator
  FROM public.user_entitlements e
  WHERE e.provider = 'patreon'
    AND e.status = 'active'
    AND (e.valid_until IS NULL OR e.valid_until > v_now);

  SELECT count(*)::integer
  INTO v_rolling_adverse
  FROM public.patreon_reconciler_mutations
  WHERE created_at >= v_now - interval '24 hours'
    AND mutation_source = 'patreon_reconciler'
    AND action IN ('downgrade', 'revoke')
    AND rolled_back_at IS NULL;

  -- Pass 1 (deterministic user_id lock order): derive TRUE adverse count & validate exact mappings.
  FOR v_op IN
    SELECT elem
    FROM jsonb_array_elements(p_operations) elem
    ORDER BY (elem->>'user_id')::uuid ASC
  LOOP
    v_action := v_op->>'action';
    v_user_id := (v_op->>'user_id')::uuid;
    v_tier_id := NULLIF(v_op->>'tier_id', '')::uuid;
    v_provider_tier_id := NULLIF(v_op->>'provider_tier_id', '');

    SELECT e.*, t.tier_rank INTO v_existing
    FROM public.user_entitlements e
    JOIN public.reader_access_tiers t ON t.id = e.tier_id
    WHERE e.user_id = v_user_id
      AND e.provider = 'patreon'
      AND e.status = 'active'
    ORDER BY e.updated_at DESC
    LIMIT 1
    FOR UPDATE OF e;

    v_existing_effective := FOUND AND (v_existing.valid_until IS NULL OR v_existing.valid_until > v_now);

    IF v_action = 'revoke' THEN
      IF v_existing_effective THEN
        v_proposed_adverse := v_proposed_adverse + 1;
      END IF;
    ELSIF v_action IN ('grant', 'renew', 'upgrade', 'downgrade') THEN
      IF v_provider_tier_id IS NULL THEN
        RAISE EXCEPTION 'missing_provider_tier_id';
      END IF;
      SELECT t.tier_rank INTO v_new_rank
      FROM public.provider_tier_mappings m
      JOIN public.reader_access_tiers t ON t.id = m.tier_id
      WHERE m.provider = 'patreon'
        AND m.is_active
        AND t.is_active
        AND m.tier_id = v_tier_id
        AND m.provider_tier_id = v_provider_tier_id
      LIMIT 1;
      IF v_new_rank IS NULL THEN
        RAISE EXCEPTION 'unmapped_or_inactive_patreon_tier:%', v_tier_id;
      END IF;

      IF v_existing_effective THEN
        SELECT tier_rank INTO v_old_rank FROM public.reader_access_tiers WHERE id = v_existing.tier_id;
        IF v_action = 'renew' AND v_existing.tier_id IS DISTINCT FROM v_tier_id THEN
          RAISE EXCEPTION 'renew_cannot_change_tier';
        END IF;
        IF v_action = 'upgrade' AND v_new_rank <= COALESCE(v_old_rank, 0) THEN
          RAISE EXCEPTION 'upgrade_must_increase_tier_rank';
        END IF;
        IF v_new_rank < COALESCE(v_old_rank, 0) THEN
          v_proposed_adverse := v_proposed_adverse + 1;
        END IF;
      END IF;
    ELSE
      RAISE EXCEPTION 'invalid_operation_action:%', v_action;
    END IF;
  END LOOP;

  IF v_proposed_adverse > 0 THEN
    IF v_db_denominator <= 0 THEN
      v_halt_destructive := true;
    ELSE
      v_single_limit := LEAST(v_ctrl.max_single_run_adverse, GREATEST(1, FLOOR(v_db_denominator * v_ctrl.max_single_run_ratio)::integer));
      v_cum_limit := LEAST(v_ctrl.max_rolling_24h_adverse, GREATEST(1, FLOOR(v_db_denominator * v_ctrl.max_rolling_24h_ratio)::integer));
      IF v_proposed_adverse > v_single_limit OR (v_rolling_adverse + v_proposed_adverse) > v_cum_limit THEN
        v_halt_destructive := true;
      END IF;
    END IF;
  END IF;

  -- Pass 2 inside a PL/pgSQL savepoint subtransaction: if the run lease expires during row locking/DML,
  -- 100% of Pass 2 entitlement/ledger/audit writes roll back while outer aborted telemetry still commits!
  BEGIN
    FOR v_op IN
      SELECT elem
      FROM jsonb_array_elements(p_operations) elem
      ORDER BY (elem->>'user_id')::uuid ASC
    LOOP
      v_action := v_op->>'action';
      v_user_id := (v_op->>'user_id')::uuid;
      v_tier_id := NULLIF(v_op->>'tier_id', '')::uuid;
      v_conn_id := NULLIF(v_op->>'provider_connection_id', '')::uuid;
      v_provider_uid := NULLIF(trim(COALESCE(v_op->>'provider_user_id', '')), '');
      v_valid_until := NULLIF(v_op->>'valid_until', '')::timestamptz;
      v_expected_updated_at := NULLIF(v_op->>'expected_updated_at', '')::timestamptz;

      -- Recheck exclusions (admin or Writer test override) at commit time.
      SELECT EXISTS (
        SELECT 1 FROM public.profiles WHERE id = v_user_id AND role = 'admin'
      ) OR EXISTS (
        SELECT 1 FROM public.writer_test_account_tier_override WHERE user_id = v_user_id
      ) INTO v_is_excluded;
      IF v_is_excluded THEN
        v_ver_skipped := v_ver_skipped + 1;
        CONTINUE;
      END IF;

      -- Serialize per-user identity & entitlement transitions without granting UPDATE on provider_connections,
      -- and require non-null exact Patreon identity match at commit time.
      IF v_conn_id IS NULL OR v_provider_uid IS NULL THEN
        v_ver_skipped := v_ver_skipped + 1;
        CONTINUE;
      END IF;

      PERFORM pg_advisory_xact_lock(hashtext('patreon_user:' || v_user_id::text));

      PERFORM 1
      FROM public.provider_connections
      WHERE id = v_conn_id
        AND user_id = v_user_id
        AND provider = 'patreon'
        AND status = 'active'
        AND provider_user_id = v_provider_uid;
      v_link_valid := FOUND;
      IF NOT v_link_valid THEN
        v_ver_skipped := v_ver_skipped + 1;
        CONTINUE;
      END IF;

      SELECT * INTO v_existing
      FROM public.user_entitlements
      WHERE user_id = v_user_id
        AND provider = 'patreon'
        AND status = 'active'
      ORDER BY updated_at DESC
      LIMIT 1
      FOR UPDATE;

      v_existing_found := FOUND;
      v_existing_effective := v_existing_found AND (v_existing.valid_until IS NULL OR v_existing.valid_until > v_now);
      IF v_action = 'grant' THEN
        IF v_existing_found THEN
          IF v_existing_effective
             OR v_expected_updated_at IS NULL
             OR v_existing.updated_at IS DISTINCT FROM v_expected_updated_at THEN
            v_ver_skipped := v_ver_skipped + 1;
            CONTINUE;
          END IF;
        ELSIF v_expected_updated_at IS NOT NULL THEN
          v_ver_skipped := v_ver_skipped + 1;
          CONTINUE;
        END IF;
      ELSE
        IF NOT v_existing_found OR v_expected_updated_at IS NULL OR v_existing.updated_at IS DISTINCT FROM v_expected_updated_at THEN
          v_ver_skipped := v_ver_skipped + 1;
          CONTINUE;
        END IF;
      END IF;

      IF v_action = 'revoke' THEN
        IF v_halt_destructive THEN
          v_adv_skipped := v_adv_skipped + 1;
          CONTINUE;
        END IF;
        IF NOT v_existing_found THEN
          CONTINUE;
        END IF;

        UPDATE public.user_entitlements
        SET status = 'revoked',
            valid_until = v_now,
            metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object(
              'patreon_provider_user_id', v_provider_uid,
              'reconciler_run_id', p_run_id,
              'reconciler_generation', p_generation,
              'reconciler_observed_at', p_observed_at
            ),
            updated_at = v_now
        WHERE id = v_existing.id
        RETURNING id, updated_at INTO v_ent_id, v_new_updated_at;

        INSERT INTO public.patreon_reconciler_mutations (
          run_id, generation, user_id, user_id_snapshot, provider_user_id, mutation_source, entitlement_id, action,
          prior_existed, prior_status, prior_tier_id, prior_valid_until, prior_updated_at,
          new_status, new_tier_id, new_valid_until, new_updated_at
        ) VALUES (
          p_run_id, p_generation, v_user_id, v_user_id::text, v_provider_uid, 'patreon_reconciler', v_ent_id, 'revoke',
          true, v_existing.status, v_existing.tier_id, v_existing.valid_until, v_existing.updated_at,
          'revoked', v_existing.tier_id, v_now, v_new_updated_at
        );

        INSERT INTO public.entitlement_audit_log (user_id, action, source, provider, entitlement_id, details)
        VALUES (
          v_user_id, 'patreon_reconcile_revoke', 'patreon_reconciler', 'patreon', v_ent_id,
          jsonb_build_object('run_id', p_run_id, 'generation', p_generation, 'reason', COALESCE(v_op->>'reason', 'not_entitled'))
        );

        v_adv_applied := v_adv_applied + 1;
      ELSE
        IF v_tier_id IS NULL OR v_valid_until IS NULL OR v_valid_until <= v_now THEN
          RAISE EXCEPTION 'invalid_positive_operation_missing_bounded_lease';
        END IF;
        IF v_valid_until > p_observed_at + interval '192 hours' THEN
          RAISE EXCEPTION 'lease_exceeds_max_192h';
        END IF;

        SELECT tier_rank INTO v_new_rank FROM public.reader_access_tiers WHERE id = v_tier_id;
        v_old_rank := 0;
        IF v_existing_effective THEN
          SELECT tier_rank INTO v_old_rank FROM public.reader_access_tiers WHERE id = v_existing.tier_id;
        END IF;

        IF v_existing_effective AND v_new_rank < v_old_rank THEN
          IF v_halt_destructive THEN
            v_adv_skipped := v_adv_skipped + 1;
            CONTINUE;
          END IF;
          v_action := 'downgrade';
        END IF;

        IF v_existing_found THEN
          UPDATE public.user_entitlements
          SET tier_id = v_tier_id,
              provider_connection_id = COALESCE(v_conn_id, provider_connection_id),
              valid_from = CASE WHEN NOT v_existing_effective THEN v_now ELSE valid_from END,
              valid_until = v_valid_until,
              metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object(
                'patreon_provider_user_id', v_provider_uid,
                'reconciler_run_id', p_run_id,
                'reconciler_generation', p_generation,
                'reconciler_observed_at', p_observed_at
              ),
              updated_at = v_now
          WHERE id = v_existing.id
          RETURNING id, updated_at INTO v_ent_id, v_new_updated_at;

          INSERT INTO public.patreon_reconciler_mutations (
            run_id, generation, user_id, user_id_snapshot, provider_user_id, mutation_source, entitlement_id, action,
            prior_existed, prior_status, prior_tier_id, prior_valid_until, prior_updated_at,
            new_status, new_tier_id, new_valid_until, new_updated_at
          ) VALUES (
            p_run_id, p_generation, v_user_id, v_user_id::text, v_provider_uid, 'patreon_reconciler', v_ent_id, v_action,
            true, v_existing.status, v_existing.tier_id, v_existing.valid_until, v_existing.updated_at,
            'active', v_tier_id, v_valid_until, v_new_updated_at
          );
        ELSE
          INSERT INTO public.user_entitlements (
            user_id, tier_id, source, provider, provider_connection_id,
            status, valid_from, valid_until, metadata
          ) VALUES (
            v_user_id, v_tier_id, 'provider', 'patreon', v_conn_id,
            'active', v_now, v_valid_until,
            jsonb_build_object(
              'patreon_provider_user_id', v_provider_uid,
              'reconciler_run_id', p_run_id,
              'reconciler_generation', p_generation,
              'reconciler_observed_at', p_observed_at
            )
          )
          RETURNING id, updated_at INTO v_ent_id, v_new_updated_at;

          INSERT INTO public.patreon_reconciler_mutations (
            run_id, generation, user_id, user_id_snapshot, provider_user_id, mutation_source, entitlement_id, action,
            prior_existed, prior_status, prior_tier_id, prior_valid_until, prior_updated_at,
            new_status, new_tier_id, new_valid_until, new_updated_at
          ) VALUES (
            p_run_id, p_generation, v_user_id, v_user_id::text, v_provider_uid, 'patreon_reconciler', v_ent_id, v_action,
            false, NULL, NULL, NULL, NULL,
            'active', v_tier_id, v_valid_until, v_new_updated_at
          );
        END IF;

        INSERT INTO public.entitlement_audit_log (user_id, action, source, provider, entitlement_id, details)
        VALUES (
          v_user_id, 'patreon_reconcile_' || v_action, 'patreon_reconciler', 'patreon', v_ent_id,
          jsonb_build_object('run_id', p_run_id, 'generation', p_generation, 'valid_until', v_valid_until)
        );

        IF v_action = 'renew' THEN
          v_ren_applied := v_ren_applied + 1;
        ELSIF v_action = 'downgrade' THEN
          v_adv_applied := v_adv_applied + 1;
        ELSE
          v_pos_applied := v_pos_applied + 1;
        END IF;
      END IF;
    END LOOP;

    -- Final transaction-wide lease expiry check BEFORE committing Pass 2 mutations!
    IF clock_timestamp() >= v_ctrl.run_lease_expires_at THEN
      RAISE EXCEPTION 'run_lease_expired_during_apply' USING ERRCODE = 'P0001';
    END IF;
  EXCEPTION
    WHEN SQLSTATE 'P0001' THEN
      IF SQLERRM = 'run_lease_expired_during_apply' THEN
        v_now := clock_timestamp();
        UPDATE public.patreon_reconciler_runs
        SET status = 'aborted',
            error_code = 'run_lease_expired',
            finished_at = v_now
        WHERE id = p_run_id AND status = 'running';

        UPDATE public.patreon_reconciler_control
        SET active_run_id = NULL,
            run_lease_expires_at = NULL,
            consecutive_failures = consecutive_failures + 1,
            updated_at = v_now
        WHERE id = 1;

        RETURN jsonb_build_object('ok', false, 'error_code', 'run_lease_expired');
      END IF;
      RAISE;
  END;

  -- Only treat as healthy apply when destructive lane did not halt AND (batch was empty or >=1 op applied).
  v_healthy_apply := (NOT v_halt_destructive)
    AND (v_total_ops = 0 OR (v_pos_applied + v_ren_applied + v_adv_applied) > 0);

  UPDATE public.patreon_reconciler_runs
  SET finished_at = v_now,
      status = CASE WHEN v_halt_destructive THEN 'halted_circuit_breaker' ELSE 'completed' END,
      positive_applied_count = v_pos_applied,
      renewals_applied_count = v_ren_applied,
      adverse_applied_count = v_adv_applied,
      adverse_skipped_count = v_adv_skipped,
      version_conflict_skipped_count = v_ver_skipped,
      destructive_lane_halted = v_halt_destructive,
      summary = COALESCE(p_summary, '{}'::jsonb),
      telemetry = COALESCE(p_telemetry, '{}'::jsonb)
  WHERE id = p_run_id;

  UPDATE public.patreon_reconciler_control
  SET active_run_id = NULL,
      run_lease_expires_at = NULL,
      last_healthy_sweep_at = CASE WHEN NOT v_halt_destructive THEN v_now ELSE last_healthy_sweep_at END,
      last_healthy_apply_at = CASE WHEN v_healthy_apply THEN v_now ELSE last_healthy_apply_at END,
      consecutive_failures = CASE WHEN v_healthy_apply THEN 0 ELSE consecutive_failures + 1 END,
      updated_at = v_now
  WHERE id = 1;

  RETURN jsonb_build_object(
    'ok', true,
    'run_id', p_run_id,
    'generation', p_generation,
    'db_denominator', v_db_denominator,
    'destructive_lane_halted', v_halt_destructive,
    'positive_applied_count', v_pos_applied,
    'renewals_applied_count', v_ren_applied,
    'adverse_applied_count', v_adv_applied,
    'adverse_skipped_count', v_adv_skipped,
    'version_conflict_skipped_count', v_ver_skipped
  );
END;
$$;
ALTER FUNCTION public.patreon_reconciler_apply_batch(uuid, bigint, timestamptz, jsonb, jsonb, jsonb) OWNER TO patreon_reconciler_internal;

-- ---------------------------------------------------------------------------
-- 5. Atomic Patreon account linking, owner historical cleanup cohort, emergency pause & safe rollback
-- ---------------------------------------------------------------------------

-- Retire the superseded two-step identity-switch RPC cleanly (including when upgrading existing staging DBs).
DROP FUNCTION IF EXISTS public.patreon_reconciler_revoke_switched_identity(uuid, text, text);

-- Atomically saves a reader's verified Patreon link AND revokes any prior Patreon grant that does not
-- belong to the newly linked identity in ONE transaction:
--   - Refuses to mutate while fence_enabled = false or is_paused = true (cleanly defers OAuth during pause/rollback).
--   - Serializes with apply_batch via the same per-user advisory lock (after locking control FOR SHARE).
--   - Reads the existing provider_connections row inside the database (never trusts caller-supplied old ID).
--   - Detects cross-user 23505 collisions and returns { ok: false, error_code: 'already_linked' }.
--   - Handles A -> B switches, retries, and relinks after a deleted/inactive connection without ever
--     allowing a reader to inherit an old or untagged Patreon grant onto a different Patreon account.
--   - Preserves admin / writer_test_account_tier_override exclusions and logs prior grant state on revoke.
CREATE OR REPLACE FUNCTION public.patreon_reconciler_link_account(
  p_user_id uuid,
  p_provider_user_id text,
  p_account_label text DEFAULT NULL,
  p_metadata jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_now timestamptz := clock_timestamp();
  v_new_id text := NULLIF(trim(COALESCE(p_provider_user_id, '')), '');
  v_label text := COALESCE(NULLIF(trim(COALESCE(p_account_label, '')), ''), 'Patreon ' || COALESCE(v_new_id, ''));
  v_meta jsonb := CASE WHEN p_metadata IS NOT NULL AND jsonb_typeof(p_metadata) = 'object' THEN p_metadata ELSE '{}'::jsonb END;
  v_ctrl public.patreon_reconciler_control%ROWTYPE;
  v_old_conn public.provider_connections%ROWTYPE;
  v_had_old_conn boolean := false;
  v_old_pid text := NULL;
  v_old_status text := NULL;
  v_conn_id uuid;
  v_same_active_link boolean := false;
  v_identity_switched boolean := false;
  v_relinked_after_disconnect boolean := false;
  v_is_excluded boolean := false;
  v_existing public.user_entitlements%ROWTYPE;
  v_grant_pid text;
  v_should_revoke boolean;
  v_revoke_reason text;
  v_revoked_count integer := 0;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'missing_user_id');
  END IF;
  IF v_new_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'missing_patreon_user_id');
  END IF;

  -- Lock control row BEFORE per-user advisory lock (matching apply_batch lock ordering).
  SELECT * INTO v_ctrl
  FROM public.patreon_reconciler_control
  WHERE id = 1
  FOR SHARE;

  IF NOT FOUND OR NOT v_ctrl.fence_enabled THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'write_fence_not_enabled');
  END IF;
  IF v_ctrl.is_paused THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'reconciler_paused');
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('patreon_user:' || p_user_id::text));

  -- Check cross-user collision before upsert as fast-path; also guard against concurrent 23505 below.
  IF EXISTS (
    SELECT 1
    FROM public.provider_connections
    WHERE provider = 'patreon'
      AND provider_user_id = v_new_id
      AND user_id <> p_user_id
  ) THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'already_linked');
  END IF;

  SELECT * INTO v_old_conn
  FROM public.provider_connections
  WHERE user_id = p_user_id
    AND provider = 'patreon'
  FOR UPDATE;

  IF FOUND THEN
    v_had_old_conn := true;
    v_old_pid := NULLIF(trim(COALESCE(v_old_conn.provider_user_id, '')), '');
    v_old_status := LOWER(COALESCE(v_old_conn.status, ''));
  END IF;

  BEGIN
    INSERT INTO public.provider_connections (
      user_id, provider, provider_user_id, provider_account_label, status, metadata, last_synced_at, updated_at
    ) VALUES (
      p_user_id, 'patreon', v_new_id, v_label, 'active', v_meta, v_now, v_now
    )
    ON CONFLICT (user_id, provider) DO UPDATE
      SET provider_user_id = EXCLUDED.provider_user_id,
          provider_account_label = EXCLUDED.provider_account_label,
          status = 'active',
          metadata = EXCLUDED.metadata,
          last_synced_at = v_now,
          updated_at = v_now
    RETURNING id INTO v_conn_id;
  EXCEPTION WHEN unique_violation THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'already_linked');
  END;

  v_same_active_link := (v_had_old_conn AND v_old_status = 'active' AND v_old_pid IS NOT NULL AND v_old_pid = v_new_id);
  v_identity_switched := (v_old_pid IS NOT NULL AND v_old_pid <> v_new_id);
  v_relinked_after_disconnect := (NOT v_had_old_conn OR v_old_status <> 'active');

  SELECT EXISTS (
    SELECT 1 FROM public.profiles WHERE id = p_user_id AND role = 'admin'
  ) OR EXISTS (
    SELECT 1 FROM public.writer_test_account_tier_override WHERE user_id = p_user_id
  ) INTO v_is_excluded;

  IF NOT v_is_excluded THEN
    FOR v_existing IN
      SELECT *
      FROM public.user_entitlements
      WHERE user_id = p_user_id
        AND provider = 'patreon'
        AND status = 'active'
      FOR UPDATE
    LOOP
      v_grant_pid := NULLIF(trim(COALESCE(v_existing.metadata->>'patreon_provider_user_id', '')), '');
      IF v_same_active_link THEN
        -- Same active link reconnected: keep matching or legacy untagged grants, but revoke any stale
        -- grant explicitly tagged to a different Patreon user ID (handles retries cleanly).
        v_should_revoke := (v_grant_pid IS NOT NULL AND v_grant_pid <> v_new_id);
      ELSE
        -- Switched account (A -> B) OR relinked after deleted/inactive connection:
        -- revoke any active Patreon grant not explicitly proven to belong to v_new_id.
        v_should_revoke := (v_grant_pid IS DISTINCT FROM v_new_id);
      END IF;

      IF v_should_revoke THEN
        v_revoke_reason := CASE
          WHEN v_identity_switched THEN 'patreon_identity_switched'
          WHEN v_relinked_after_disconnect THEN 'patreon_relinked_after_disconnect'
          ELSE 'patreon_grant_identity_mismatch'
        END;

        UPDATE public.user_entitlements
        SET status = 'revoked',
            valid_until = v_now,
            metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object(
              'revoked_reason', v_revoke_reason,
              'prior_patreon_provider_user_id', v_old_pid,
              'new_patreon_provider_user_id', v_new_id
            ),
            updated_at = v_now
        WHERE id = v_existing.id;

        INSERT INTO public.entitlement_audit_log (user_id, action, source, provider, entitlement_id, details)
        VALUES (
          p_user_id, 'patreon_identity_switched_revoke', 'patreon_reconciler', 'patreon', v_existing.id,
          jsonb_build_object(
            'reason', v_revoke_reason,
            'old_provider_user_id', v_old_pid,
            'new_provider_user_id', v_new_id,
            'prior_tier_id', v_existing.tier_id,
            'prior_status', v_existing.status,
            'prior_valid_until', v_existing.valid_until
          )
        );
        v_revoked_count := v_revoked_count + 1;
      END IF;
    END LOOP;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'connection_id', v_conn_id,
    'previous_provider_user_id', v_old_pid,
    'identity_switched', v_identity_switched,
    'relinked_after_disconnect', v_relinked_after_disconnect,
    'revoked_count', v_revoked_count
  );
END;
$$;
ALTER FUNCTION public.patreon_reconciler_link_account(uuid, text, text, jsonb) OWNER TO patreon_reconciler_internal;

-- Owner-invoked historical cleanup cohort RPC (callable ONLY by postgres / admin, NEVER by worker).
-- Drains the verified historical ~109 expired backlog and bounds the 3 unknown NULL grants with
-- full rollback-ledger entries without poisoning steady-state 24h rolling circuit breakers.
-- Enforces: fence_enabled = true, is_paused = true, no active run, admin/override exclusions,
-- exact provider_connections.provider_user_id verification (or explicit allow_unlinked), and
-- valid_until IS NULL check on bound_unknown so renewed finite grants cannot be overwritten.
CREATE OR REPLACE FUNCTION public.patreon_reconciler_apply_historical_cleanup_cohort(
  p_operations jsonb,
  p_reason text DEFAULT 'owner_historical_cleanup'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_now timestamptz;
  v_ctrl public.patreon_reconciler_control%ROWTYPE;
  v_run_id uuid;
  v_next_gen bigint;
  v_op jsonb;
  v_action text;
  v_user_id uuid;
  v_expected_updated_at timestamptz;
  v_valid_until timestamptz;
  v_provider_uid text;
  v_allow_unlinked boolean;
  v_is_excluded boolean;
  v_identity_matches boolean;
  v_existing public.user_entitlements%ROWTYPE;
  v_new_updated_at timestamptz;
  v_applied integer := 0;
  v_skipped integer := 0;
BEGIN
  IF session_user <> 'postgres' AND COALESCE(public.is_admin(), false) IS NOT TRUE THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  IF p_operations IS NULL OR jsonb_typeof(p_operations) <> 'array' THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'invalid_operations_payload');
  END IF;

  SELECT * INTO v_ctrl
  FROM public.patreon_reconciler_control
  WHERE id = 1
  FOR UPDATE;

  IF NOT FOUND OR NOT v_ctrl.fence_enabled THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'write_fence_not_enabled');
  END IF;
  IF NOT v_ctrl.is_paused THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'reconciler_must_be_paused');
  END IF;
  IF v_ctrl.active_run_id IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'active_run_in_progress');
  END IF;

  v_now := clock_timestamp();
  v_next_gen := v_ctrl.current_generation + 1;

  INSERT INTO public.patreon_reconciler_runs (generation, mode, status, summary)
  VALUES (v_next_gen, 'historical_cleanup', 'running', jsonb_build_object('reason', LEFT(COALESCE(p_reason, 'owner_historical_cleanup'), 120)))
  RETURNING id INTO v_run_id;

  UPDATE public.patreon_reconciler_control
  SET current_generation = v_next_gen,
      updated_at = v_now
  WHERE id = 1;

  FOR v_op IN
    SELECT elem
    FROM jsonb_array_elements(p_operations) elem
    ORDER BY (elem->>'user_id')::uuid ASC
  LOOP
    v_action := v_op->>'action';
    v_user_id := (v_op->>'user_id')::uuid;
    v_expected_updated_at := NULLIF(v_op->>'expected_updated_at', '')::timestamptz;
    v_valid_until := NULLIF(v_op->>'valid_until', '')::timestamptz;
    v_provider_uid := NULLIF(trim(COALESCE(v_op->>'provider_user_id', '')), '');
    v_allow_unlinked := COALESCE((v_op->>'allow_unlinked')::boolean, false);

    IF v_action NOT IN ('revoke', 'bound_unknown') THEN
      RAISE EXCEPTION 'invalid_cleanup_action:%', v_action;
    END IF;

    PERFORM pg_advisory_xact_lock(hashtext('patreon_user:' || v_user_id::text));

    -- Skip excluded admin / writer test override accounts.
    SELECT EXISTS (
      SELECT 1 FROM public.profiles WHERE id = v_user_id AND role = 'admin'
    ) OR EXISTS (
      SELECT 1 FROM public.writer_test_account_tier_override WHERE user_id = v_user_id
    ) INTO v_is_excluded;

    IF v_is_excluded THEN
      v_skipped := v_skipped + 1;
      CONTINUE;
    END IF;

    -- Verify current Patreon connection identity matches the audited cohort target.
    IF v_allow_unlinked THEN
      SELECT NOT EXISTS (
        SELECT 1
        FROM public.provider_connections
        WHERE user_id = v_user_id
          AND provider = 'patreon'
          AND status = 'active'
      ) INTO v_identity_matches;
    ELSE
      SELECT (v_provider_uid IS NOT NULL) AND EXISTS (
        SELECT 1
        FROM public.provider_connections
        WHERE user_id = v_user_id
          AND provider = 'patreon'
          AND status = 'active'
          AND provider_user_id = v_provider_uid
      ) INTO v_identity_matches;
    END IF;

    IF NOT v_identity_matches THEN
      v_skipped := v_skipped + 1;
      CONTINUE;
    END IF;

    SELECT * INTO v_existing
    FROM public.user_entitlements
    WHERE user_id = v_user_id
      AND provider = 'patreon'
      AND status = 'active'
    ORDER BY updated_at DESC
    LIMIT 1
    FOR UPDATE;

    IF NOT FOUND OR v_expected_updated_at IS NULL OR v_existing.updated_at IS DISTINCT FROM v_expected_updated_at THEN
      v_skipped := v_skipped + 1;
      CONTINUE;
    END IF;

    IF v_action = 'revoke' THEN
      UPDATE public.user_entitlements
      SET status = 'revoked',
          valid_until = v_now,
          metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object(
            'historical_cleanup_run_id', v_run_id,
            'historical_cleanup_reason', LEFT(COALESCE(p_reason, 'owner_historical_cleanup'), 120)
          ),
          updated_at = v_now
      WHERE id = v_existing.id
      RETURNING updated_at INTO v_new_updated_at;

      INSERT INTO public.patreon_reconciler_mutations (
        run_id, generation, user_id, user_id_snapshot, provider_user_id, mutation_source, entitlement_id, action,
        prior_existed, prior_status, prior_tier_id, prior_valid_until, prior_updated_at,
        new_status, new_tier_id, new_valid_until, new_updated_at
      ) VALUES (
        v_run_id, v_next_gen, v_user_id, v_user_id::text, v_provider_uid, 'patreon_historical_cleanup', v_existing.id, 'revoke',
        true, v_existing.status, v_existing.tier_id, v_existing.valid_until, v_existing.updated_at,
        'revoked', v_existing.tier_id, v_now, v_new_updated_at
      );
    ELSE
      -- bound_unknown is strictly for legacy indefinite (valid_until IS NULL) grants.
      IF v_existing.valid_until IS NOT NULL THEN
        v_skipped := v_skipped + 1;
        CONTINUE;
      END IF;
      IF v_valid_until IS NULL OR v_valid_until <= v_now OR v_valid_until > v_now + interval '30 days' THEN
        RAISE EXCEPTION 'invalid_bound_unknown_cutoff';
      END IF;

      UPDATE public.user_entitlements
      SET valid_until = v_valid_until,
          metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object(
            'historical_cleanup_run_id', v_run_id,
            'historical_cleanup_reason', 'bounded_unknown_legacy_null'
          ),
          updated_at = v_now
      WHERE id = v_existing.id
      RETURNING updated_at INTO v_new_updated_at;

      INSERT INTO public.patreon_reconciler_mutations (
        run_id, generation, user_id, user_id_snapshot, provider_user_id, mutation_source, entitlement_id, action,
        prior_existed, prior_status, prior_tier_id, prior_valid_until, prior_updated_at,
        new_status, new_tier_id, new_valid_until, new_updated_at
      ) VALUES (
        v_run_id, v_next_gen, v_user_id, v_user_id::text, v_provider_uid, 'patreon_historical_cleanup', v_existing.id, 'bound_unknown',
        true, v_existing.status, v_existing.tier_id, v_existing.valid_until, v_existing.updated_at,
        'active', v_existing.tier_id, v_valid_until, v_new_updated_at
      );
    END IF;

    INSERT INTO public.entitlement_audit_log (user_id, actor_user_id, action, source, provider, entitlement_id, details)
    VALUES (
      v_user_id, public.patreon_reconciler_caller_uid(), 'patreon_historical_cleanup_' || v_action, 'patreon_historical_cleanup', 'patreon', v_existing.id,
      jsonb_build_object('run_id', v_run_id, 'reason', LEFT(COALESCE(p_reason, 'owner_historical_cleanup'), 120))
    );

    v_applied := v_applied + 1;
  END LOOP;

  UPDATE public.patreon_reconciler_runs
  SET finished_at = v_now,
      status = 'completed',
      adverse_applied_count = v_applied,
      version_conflict_skipped_count = v_skipped
  WHERE id = v_run_id;

  RETURN jsonb_build_object(
    'ok', true,
    'run_id', v_run_id,
    'generation', v_next_gen,
    'applied_count', v_applied,
    'skipped_count', v_skipped
  );
END;
$$;
ALTER FUNCTION public.patreon_reconciler_apply_historical_cleanup_cohort(jsonb, text) OWNER TO patreon_reconciler_internal;

CREATE OR REPLACE FUNCTION public.patreon_reconciler_set_pause(
  p_paused boolean,
  p_reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller_role text := COALESCE(current_setting('request.jwt.claim.role', true), '');
  v_claims_role text := '';
  v_active_role text := COALESCE(current_setting('role', true), '');
  v_ctrl public.patreon_reconciler_control%ROWTYPE;
  v_now timestamptz;
BEGIN
  BEGIN
    v_claims_role := COALESCE(COALESCE(NULLIF(current_setting('request.jwt.claims', true), ''), '{}')::jsonb->>'role', '');
  EXCEPTION WHEN others THEN
    v_claims_role := '';
  END;

  IF session_user <> 'postgres'
     AND v_caller_role <> 'patreon_reconciler_worker'
     AND v_claims_role <> 'patreon_reconciler_worker'
     AND v_active_role <> 'patreon_reconciler_worker'
     AND COALESCE(public.is_admin(), false) IS NOT TRUE THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  SELECT * INTO v_ctrl
  FROM public.patreon_reconciler_control
  WHERE id = 1
  FOR UPDATE;

  v_now := clock_timestamp();

  -- Pausing immediately invalidates any in-flight run and bumps current_generation so a paused+unpaused
  -- race can never commit a pre-pause snapshot.
  IF p_paused AND v_ctrl.active_run_id IS NOT NULL THEN
    UPDATE public.patreon_reconciler_runs
    SET status = 'aborted',
        error_code = 'invalidated_by_pause',
        finished_at = v_now
    WHERE id = v_ctrl.active_run_id
      AND status = 'running';
  END IF;

  UPDATE public.patreon_reconciler_control
  SET is_paused = p_paused,
      pause_reason = CASE WHEN p_paused THEN COALESCE(p_reason, 'manual_pause') ELSE NULL END,
      paused_at = CASE WHEN p_paused THEN v_now ELSE NULL END,
      paused_by = public.patreon_reconciler_caller_uid(),
      current_generation = CASE WHEN p_paused THEN current_generation + 1 ELSE current_generation END,
      active_run_id = CASE WHEN p_paused THEN NULL ELSE active_run_id END,
      run_lease_expires_at = CASE WHEN p_paused THEN NULL ELSE run_lease_expires_at END,
      updated_at = v_now
  WHERE id = 1;

  RETURN jsonb_build_object('ok', true, 'is_paused', p_paused, 'pause_reason', p_reason);
END;
$$;
ALTER FUNCTION public.patreon_reconciler_set_pause(boolean, text) OWNER TO patreon_reconciler_internal;

-- Hardened selective rollback (owner / admin ONLY; NEVER granted to patreon_reconciler_worker):
--   * 3A: Erroneous returning-member grant on previously expired row -> revokes back to prior expired state.
--   * 3B: Erroneous upgrade on legacy NULL row -> reverts tier_id cleanly under a finite bounded lease.
--   * 3C: Rechecks active provider_connections identity & admin/override exclusions before restoring active access.
--   * 3D: Checks for another active Patreon row before restoring status='active' so production partial unique
--         index (user_id, provider) WHERE status='active' can NEVER raise 23505 and undo emergency pause!
CREATE OR REPLACE FUNCTION public.patreon_reconciler_rollback_run(
  p_run_id uuid,
  p_user_ids uuid[] DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_now timestamptz;
  v_ctrl public.patreon_reconciler_control%ROWTYPE;
  v_m public.patreon_reconciler_mutations%ROWTYPE;
  v_cur public.user_entitlements%ROWTYPE;
  v_other_active_exists boolean;
  v_identity_still_valid boolean;
  v_is_excluded boolean;
  v_reverted integer := 0;
  v_skipped_version_drift integer := 0;
  v_skipped_identity_drift integer := 0;
  v_manual_review_required integer := 0;
BEGIN
  IF session_user <> 'postgres' AND COALESCE(public.is_admin(), false) IS NOT TRUE THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  -- 1. Lock control row, pause reconciler, and invalidate any in-flight run immediately!
  SELECT * INTO v_ctrl
  FROM public.patreon_reconciler_control
  WHERE id = 1
  FOR UPDATE;

  v_now := clock_timestamp();

  IF v_ctrl.active_run_id IS NOT NULL THEN
    UPDATE public.patreon_reconciler_runs
    SET status = 'aborted',
        error_code = 'invalidated_by_rollback',
        finished_at = v_now
    WHERE id = v_ctrl.active_run_id
      AND status = 'running';
  END IF;

  UPDATE public.patreon_reconciler_control
  SET is_paused = true,
      pause_reason = 'paused_by_rollback',
      paused_at = v_now,
      paused_by = public.patreon_reconciler_caller_uid(),
      current_generation = current_generation + 1,
      active_run_id = NULL,
      run_lease_expires_at = NULL,
      updated_at = v_now
  WHERE id = 1;

  -- 2. Iterate mutations for p_run_id with exact version checks, 23505 guard, identity check & safe prior rules.
  FOR v_m IN
    SELECT *
    FROM public.patreon_reconciler_mutations
    WHERE run_id = p_run_id
      AND rolled_back_at IS NULL
      AND (p_user_ids IS NULL OR user_id = ANY(p_user_ids))
    ORDER BY created_at DESC
  LOOP
    IF v_m.entitlement_id IS NULL THEN
      v_skipped_version_drift := v_skipped_version_drift + 1;
      CONTINUE;
    END IF;

    SELECT * INTO v_cur
    FROM public.user_entitlements
    WHERE id = v_m.entitlement_id
    FOR UPDATE;

    IF NOT FOUND OR v_cur.updated_at IS DISTINCT FROM v_m.new_updated_at THEN
      v_skipped_version_drift := v_skipped_version_drift + 1;
      CONTINUE;
    END IF;

    IF NOT v_m.prior_existed THEN
      -- Reverting a newly inserted grant cleanly revokes it.
      UPDATE public.user_entitlements
      SET status = 'revoked',
          valid_until = v_now,
          updated_at = v_now
      WHERE id = v_m.entitlement_id;
    ELSIF v_m.action = 'grant' AND v_m.prior_status = 'active' AND v_m.prior_valid_until IS NOT NULL AND v_m.prior_valid_until <= v_now THEN
      -- 3A: Erroneous returning-member grant that reactivated an already-expired row -> revoke it back!
      UPDATE public.user_entitlements
      SET status = 'revoked',
          tier_id = COALESCE(v_m.prior_tier_id, tier_id),
          valid_until = v_m.prior_valid_until,
          updated_at = v_now
      WHERE id = v_m.entitlement_id;
    ELSIF v_m.prior_status = 'active' THEN
      -- 3C: Recheck active Patreon connection identity & exclusions BEFORE any active restoration (including 3B)!
      SELECT EXISTS (
        SELECT 1 FROM public.profiles WHERE id = v_m.user_id AND role = 'admin'
      ) OR EXISTS (
        SELECT 1 FROM public.writer_test_account_tier_override WHERE user_id = v_m.user_id
      ) INTO v_is_excluded;

      SELECT EXISTS (
        SELECT 1 FROM public.provider_connections
        WHERE user_id = v_m.user_id
          AND provider = 'patreon'
          AND status = 'active'
          AND (v_m.provider_user_id IS NULL OR provider_user_id = v_m.provider_user_id)
      ) INTO v_identity_still_valid;

      IF v_is_excluded OR NOT v_identity_still_valid THEN
        v_skipped_identity_drift := v_skipped_identity_drift + 1;
        INSERT INTO public.entitlement_audit_log (user_id, actor_user_id, action, source, provider, entitlement_id, details)
        VALUES (
          v_m.user_id, public.patreon_reconciler_caller_uid(), 'patreon_reconcile_rollback_identity_drift', 'patreon_reconciler', 'patreon', v_m.entitlement_id,
          jsonb_build_object('rolled_back_run_id', p_run_id, 'mutation_id', v_m.id, 'reason', 'identity_unlinked_swapped_or_excluded')
        );
        CONTINUE;
      END IF;

      -- 3D: Guard against partial unique index (user_id, provider) WHERE status='active' collision (23505)!
      SELECT EXISTS (
        SELECT 1 FROM public.user_entitlements
        WHERE user_id = v_m.user_id
          AND provider = 'patreon'
          AND status = 'active'
          AND id <> v_m.entitlement_id
      ) INTO v_other_active_exists;

      IF v_other_active_exists THEN
        v_skipped_version_drift := v_skipped_version_drift + 1;
        INSERT INTO public.entitlement_audit_log (user_id, actor_user_id, action, source, provider, entitlement_id, details)
        VALUES (
          v_m.user_id, public.patreon_reconciler_caller_uid(), 'patreon_reconcile_rollback_active_conflict', 'patreon_reconciler', 'patreon', v_m.entitlement_id,
          jsonb_build_object('rolled_back_run_id', p_run_id, 'mutation_id', v_m.id, 'reason', 'newer_active_patreon_row_exists')
        );
        CONTINUE;
      END IF;

      IF v_m.action = 'upgrade' AND v_m.prior_valid_until IS NULL AND v_m.prior_tier_id IS NOT NULL THEN
        -- 3B: Erroneous upgrade on a legacy NULL row -> revert tier_id cleanly without minting NULL or leaving higher tier!
        UPDATE public.user_entitlements
        SET status = 'active',
            tier_id = v_m.prior_tier_id,
            valid_until = LEAST(COALESCE(v_cur.valid_until, v_now + interval '192 hours'), v_now + interval '192 hours'),
            updated_at = v_now
        WHERE id = v_m.entitlement_id;
      ELSIF v_m.prior_valid_until IS NULL OR v_m.prior_valid_until <= v_now OR v_m.prior_tier_id IS NULL THEN
        -- NEVER mint fresh 192h access for a revoked legacy NULL or already-expired prior grant!
        v_manual_review_required := v_manual_review_required + 1;
        INSERT INTO public.entitlement_audit_log (user_id, actor_user_id, action, source, provider, entitlement_id, details)
        VALUES (
          v_m.user_id, public.patreon_reconciler_caller_uid(), 'patreon_reconcile_rollback_manual_review', 'patreon_reconciler', 'patreon', v_m.entitlement_id,
          jsonb_build_object(
            'rolled_back_run_id', p_run_id,
            'mutation_id', v_m.id,
            'reason', CASE WHEN v_m.prior_valid_until IS NULL THEN 'prior_indefinite_null_requires_review' ELSE 'prior_cutoff_expired_requires_review' END
          )
        );
        CONTINUE;
      ELSE
        UPDATE public.user_entitlements
        SET status = 'active',
            tier_id = v_m.prior_tier_id,
            valid_until = v_m.prior_valid_until,
            updated_at = v_now
        WHERE id = v_m.entitlement_id;
      END IF;
    ELSE
      -- Prior status was non-active (e.g. revoked/expired).
      UPDATE public.user_entitlements
      SET status = v_m.prior_status,
          valid_until = COALESCE(v_m.prior_valid_until, v_now),
          updated_at = v_now
      WHERE id = v_m.entitlement_id;
    END IF;

    UPDATE public.patreon_reconciler_mutations
    SET rolled_back_at = v_now,
        rolled_back_by = public.patreon_reconciler_caller_uid()
    WHERE id = v_m.id;

    INSERT INTO public.entitlement_audit_log (user_id, actor_user_id, action, source, provider, entitlement_id, details)
    VALUES (
      v_m.user_id, public.patreon_reconciler_caller_uid(), 'patreon_reconcile_rollback', 'patreon_reconciler', 'patreon', v_m.entitlement_id,
      jsonb_build_object('rolled_back_run_id', p_run_id, 'mutation_id', v_m.id, 'original_action', v_m.action)
    );

    v_reverted := v_reverted + 1;
  END LOOP;

  RETURN jsonb_build_object(
    'ok', true,
    'run_id', p_run_id,
    'reconciler_paused', true,
    'reverted_count', v_reverted,
    'skipped_version_drift_count', v_skipped_version_drift,
    'skipped_identity_drift_count', v_skipped_identity_drift,
    'manual_review_required_count', v_manual_review_required
  );
END;
$$;
ALTER FUNCTION public.patreon_reconciler_rollback_run(uuid, uuid[]) OWNER TO patreon_reconciler_internal;

-- ---------------------------------------------------------------------------
-- 6. End-to-end Vault creator credential read & committed lease refresh RPCs
--    - Captures clock_timestamp() AFTER FOR UPDATE lock acquisition.
--    - Protects single-use Patreon refresh tokens with monotonic credential_generation:
--      if refresh_lease_id AND credential_generation still match (zero competing rotation
--      occurred), commits late single-use tokens safely with late_lease_commit_recovered=true
--      instead of destroying the only valid refresh token!
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.patreon_credential_read_runtime_state()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_state public.patreon_creator_credential_state%ROWTYPE;
  v_access text;
BEGIN
  SELECT * INTO v_state
  FROM public.patreon_creator_credential_state
  WHERE id = 1;

  SELECT decrypted_secret INTO v_access
  FROM vault.decrypted_secrets
  WHERE name = v_state.vault_access_secret_name
  LIMIT 1;

  RETURN jsonb_build_object(
    'ok', true,
    'access_token', v_access,
    'credential_generation', v_state.credential_generation,
    'token_expires_at', v_state.token_expires_at,
    'last_refreshed_at', v_state.last_refreshed_at,
    'needs_manual_intervention', v_state.needs_manual_intervention,
    'last_error_code', v_state.last_error_code
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.patreon_credential_acquire_refresh_lease(
  p_lease_seconds integer DEFAULT 120
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_now timestamptz;
  v_state public.patreon_creator_credential_state%ROWTYPE;
  v_lease_id uuid := gen_random_uuid();
  v_refresh text;
  v_secs integer := GREATEST(15, LEAST(COALESCE(p_lease_seconds, 120), 300));
BEGIN
  SELECT * INTO v_state
  FROM public.patreon_creator_credential_state
  WHERE id = 1
  FOR UPDATE;

  -- Capture clock_timestamp() strictly AFTER FOR UPDATE lock acquisition!
  v_now := clock_timestamp();

  IF v_state.needs_manual_intervention THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'credential_needs_manual_intervention', 'last_error_code', v_state.last_error_code);
  END IF;

  IF v_state.refresh_lease_id IS NOT NULL
     AND v_state.refresh_lease_expires_at IS NOT NULL
     AND v_state.refresh_lease_expires_at > v_now THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'refresh_lease_busy', 'refresh_lease_expires_at', v_state.refresh_lease_expires_at);
  END IF;

  IF v_state.refresh_lease_id IS NOT NULL
     AND v_state.refresh_lease_expires_at IS NOT NULL
     AND v_state.refresh_lease_expires_at <= v_now THEN
    UPDATE public.patreon_creator_credential_state
    SET needs_manual_intervention = true,
        last_error_code = 'prior_refresh_lease_uncommitted',
        updated_at = v_now
    WHERE id = 1;
    RETURN jsonb_build_object('ok', false, 'error_code', 'prior_refresh_lease_uncommitted');
  END IF;

  SELECT decrypted_secret INTO v_refresh
  FROM vault.decrypted_secrets
  WHERE name = v_state.vault_refresh_secret_name
  LIMIT 1;

  IF NULLIF(trim(v_refresh), '') IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'missing_refresh_token');
  END IF;

  UPDATE public.patreon_creator_credential_state
  SET refresh_lease_id = v_lease_id,
      refresh_lease_expires_at = v_now + make_interval(secs => v_secs),
      updated_at = v_now
  WHERE id = 1;

  RETURN jsonb_build_object(
    'ok', true,
    'lease_id', v_lease_id,
    'credential_generation', v_state.credential_generation,
    'refresh_token', v_refresh,
    'lease_expires_at', v_now + make_interval(secs => v_secs)
  );
END;
$$;

-- Drop older 4-arg overload if present on staging before creating the 5-arg signature (with DEFAULT NULL).
DROP FUNCTION IF EXISTS public.patreon_credential_commit_refresh(uuid, text, text, timestamptz);

CREATE OR REPLACE FUNCTION public.patreon_credential_commit_refresh(
  p_lease_id uuid,
  p_new_access_token text,
  p_new_refresh_token text,
  p_expires_at timestamptz,
  p_expected_generation bigint DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_now timestamptz;
  v_state public.patreon_creator_credential_state%ROWTYPE;
  v_access_id uuid;
  v_refresh_id uuid;
  v_late_recovered boolean := false;
BEGIN
  IF p_lease_id IS NULL OR NULLIF(trim(p_new_access_token), '') IS NULL OR NULLIF(trim(p_new_refresh_token), '') IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'invalid_token_payload');
  END IF;

  SELECT * INTO v_state
  FROM public.patreon_creator_credential_state
  WHERE id = 1
  FOR UPDATE;

  -- Capture clock_timestamp() strictly AFTER FOR UPDATE lock acquisition!
  v_now := clock_timestamp();

  IF v_state.refresh_lease_id IS NULL OR v_state.refresh_lease_id IS DISTINCT FROM p_lease_id THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'refresh_lease_mismatch');
  END IF;

  IF p_expected_generation IS NOT NULL AND v_state.credential_generation IS DISTINCT FROM p_expected_generation THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'credential_generation_mismatch');
  END IF;

  IF v_state.refresh_lease_expires_at IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'refresh_lease_expired');
  END IF;

  -- Single-use Patreon token protection: if lease expired during a brief DB lock wait while
  -- refresh_lease_id AND credential_generation STILL match (proving zero competing rotation or
  -- manual reseed happened), commit the live rotated single-use tokens rather than discarding them!
  IF v_state.refresh_lease_expires_at <= v_now THEN
    v_late_recovered := true;
  END IF;

  SELECT id INTO v_access_id FROM vault.secrets WHERE name = v_state.vault_access_secret_name LIMIT 1;
  IF v_access_id IS NULL THEN
    PERFORM vault.create_secret(p_new_access_token, v_state.vault_access_secret_name, 'Patreon creator access token (managed by reconciler)');
  ELSE
    PERFORM vault.update_secret(v_access_id, p_new_access_token);
  END IF;

  SELECT id INTO v_refresh_id FROM vault.secrets WHERE name = v_state.vault_refresh_secret_name LIMIT 1;
  IF v_refresh_id IS NULL THEN
    PERFORM vault.create_secret(p_new_refresh_token, v_state.vault_refresh_secret_name, 'Patreon creator refresh token (managed by reconciler)');
  ELSE
    PERFORM vault.update_secret(v_refresh_id, p_new_refresh_token);
  END IF;

  UPDATE public.patreon_creator_credential_state
  SET refresh_lease_id = NULL,
      refresh_lease_expires_at = NULL,
      credential_generation = credential_generation + 1,
      last_refreshed_at = v_now,
      token_expires_at = p_expires_at,
      last_error_code = CASE WHEN v_late_recovered THEN 'late_lease_commit_recovered' ELSE NULL END,
      needs_manual_intervention = false,
      updated_at = v_now
  WHERE id = 1;

  RETURN jsonb_build_object(
    'ok', true,
    'token_expires_at', p_expires_at,
    'credential_generation', v_state.credential_generation + 1,
    'late_lease_commit_recovered', v_late_recovered
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.patreon_credential_mark_refresh_failure(
  p_lease_id uuid,
  p_error_code text,
  p_needs_manual boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_now timestamptz;
  v_state public.patreon_creator_credential_state%ROWTYPE;
BEGIN
  IF p_lease_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'invalid_lease_id');
  END IF;

  SELECT * INTO v_state
  FROM public.patreon_creator_credential_state
  WHERE id = 1
  FOR UPDATE;

  v_now := clock_timestamp();

  IF v_state.refresh_lease_id IS NULL OR v_state.refresh_lease_id IS DISTINCT FROM p_lease_id THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'refresh_lease_mismatch');
  END IF;

  -- Never clear an already-expired lease automatically when p_needs_manual = false.
  IF NOT COALESCE(p_needs_manual, true)
     AND (v_state.refresh_lease_expires_at IS NULL OR v_state.refresh_lease_expires_at <= v_now) THEN
    UPDATE public.patreon_creator_credential_state
    SET needs_manual_intervention = true,
        last_error_code = 'refresh_lease_expired_before_failure_clear',
        updated_at = v_now
    WHERE id = 1;
    RETURN jsonb_build_object('ok', false, 'error_code', 'refresh_lease_expired');
  END IF;

  UPDATE public.patreon_creator_credential_state
  SET refresh_lease_id = CASE WHEN p_needs_manual THEN refresh_lease_id ELSE NULL END,
      refresh_lease_expires_at = CASE WHEN p_needs_manual THEN refresh_lease_expires_at ELSE NULL END,
      last_error_code = LEFT(COALESCE(p_error_code, 'refresh_failed'), 80),
      needs_manual_intervention = p_needs_manual,
      updated_at = v_now
  WHERE id = 1;

  RETURN jsonb_build_object('ok', true, 'needs_manual_intervention', p_needs_manual);
END;
$$;
ALTER FUNCTION public.patreon_credential_mark_refresh_failure(uuid, text, boolean) OWNER TO patreon_reconciler_internal;

-- Read-only watchdog health snapshot RPC (zero secrets exposed!).
-- Filters latest_run to completed/halted/aborted/failed (never masked by an in-flight 'running' row)
-- and exposes expired-active grant counts so total lockout cannot clear the cushion alert.
CREATE OR REPLACE FUNCTION public.patreon_reconciler_watchdog_snapshot()
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    'control', (
      SELECT jsonb_build_object(
        'is_paused', is_paused,
        'fence_enabled', fence_enabled,
        'pause_reason', pause_reason,
        'current_generation', current_generation,
        'active_run_id', active_run_id,
        'last_healthy_sweep_at', last_healthy_sweep_at,
        'last_healthy_apply_at', last_healthy_apply_at,
        'consecutive_failures', consecutive_failures,
        'last_alert_signature', last_alert_signature,
        'last_alert_sent_at', last_alert_sent_at
      )
      FROM public.patreon_reconciler_control WHERE id = 1
    ),
    'credential', (
      SELECT jsonb_build_object(
        'credential_generation', credential_generation,
        'token_expires_at', token_expires_at,
        'last_refreshed_at', last_refreshed_at,
        'needs_manual_intervention', needs_manual_intervention,
        'last_error_code', last_error_code
      )
      FROM public.patreon_creator_credential_state WHERE id = 1
    ),
    'latest_run', (
      SELECT jsonb_build_object(
        'id', id,
        'generation', generation,
        'mode', mode,
        'status', status,
        'destructive_lane_halted', destructive_lane_halted,
        'adverse_skipped_count', adverse_skipped_count,
        'version_conflict_skipped_count', version_conflict_skipped_count,
        'finished_at', finished_at
      )
      FROM public.patreon_reconciler_runs
      WHERE status <> 'running'
        AND mode <> 'historical_cleanup'
      ORDER BY started_at DESC
      LIMIT 1
    ),
    'soonest_active_patreon_expiry', (
      SELECT min(valid_until)
      FROM public.user_entitlements
      WHERE provider = 'patreon'
        AND status = 'active'
        AND valid_until IS NOT NULL
        AND valid_until > clock_timestamp()
    ),
    'active_future_patreon_grants_count', (
      SELECT count(*)::integer
      FROM public.user_entitlements
      WHERE provider = 'patreon'
        AND status = 'active'
        AND (valid_until IS NULL OR valid_until > clock_timestamp())
    ),
    'expired_active_patreon_grants_count', (
      SELECT count(*)::integer
      FROM public.user_entitlements
      WHERE provider = 'patreon'
        AND status = 'active'
        AND valid_until IS NOT NULL
        AND valid_until <= clock_timestamp()
    )
  );
$$;
ALTER FUNCTION public.patreon_reconciler_watchdog_snapshot() OWNER TO patreon_reconciler_internal;

-- Narrow cooldown persistence RPC callable ONLY by patreon_reconciler_watchdog so repeated identical
-- alerts throttle cleanly across Edge Function cold starts without burning Resend's daily quota.
CREATE OR REPLACE FUNCTION public.patreon_reconciler_record_watchdog_alert(
  p_signature text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_now timestamptz := clock_timestamp();
BEGIN
  UPDATE public.patreon_reconciler_control
  SET last_alert_signature = LEFT(COALESCE(p_signature, ''), 200),
      last_alert_sent_at = CASE WHEN NULLIF(trim(COALESCE(p_signature, '')), '') IS NULL THEN NULL ELSE v_now END,
      updated_at = v_now
  WHERE id = 1;
  RETURN jsonb_build_object('ok', true, 'recorded_at', v_now);
END;
$$;
ALTER FUNCTION public.patreon_reconciler_record_watchdog_alert(text) OWNER TO patreon_reconciler_internal;

-- Revoke temporary CREATE privilege now that all RPC ownership transfers are complete.
REVOKE CREATE ON SCHEMA public FROM patreon_reconciler_internal;

-- ---------------------------------------------------------------------------
-- 7. Strict EXECUTE privileges (scrubbed dynamically against default ACLs)
-- ---------------------------------------------------------------------------

DO $$
DECLARE
  v_fn text;
BEGIN
  FOREACH v_fn IN ARRAY ARRAY[
    'public.patreon_reconciler_caller_uid()',
    'public.patreon_reconciler_begin_run(text, integer)',
    'public.patreon_reconciler_finish_run(uuid, bigint, text, text, jsonb, jsonb)',
    'public.patreon_reconciler_apply_batch(uuid, bigint, timestamptz, jsonb, jsonb, jsonb)',
    'public.patreon_reconciler_link_account(uuid, text, text, jsonb)',
    'public.patreon_reconciler_apply_historical_cleanup_cohort(jsonb, text)',
    'public.patreon_reconciler_rollback_run(uuid, uuid[])',
    'public.patreon_reconciler_set_pause(boolean, text)',
    'public.patreon_credential_read_runtime_state()',
    'public.patreon_credential_acquire_refresh_lease(integer)',
    'public.patreon_credential_commit_refresh(uuid, text, text, timestamptz, bigint)',
    'public.patreon_credential_mark_refresh_failure(uuid, text, boolean)',
    'public.patreon_reconciler_watchdog_snapshot()',
    'public.patreon_reconciler_record_watchdog_alert(text)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated, service_role, patreon_reconciler_worker, patreon_reconciler_watchdog', v_fn);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ai_editor') THEN
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM ai_editor', v_fn);
    END IF;
  END LOOP;
END;
$$;

-- Routine sync worker: ONLY run lifecycle, apply, atomic account link, pause, and Vault refresh.
-- Explicitly NO rollback_run, NO historical_cleanup_cohort, NO watchdog RPCs!
GRANT EXECUTE ON FUNCTION public.patreon_reconciler_begin_run(text, integer) TO patreon_reconciler_worker;
GRANT EXECUTE ON FUNCTION public.patreon_reconciler_finish_run(uuid, bigint, text, text, jsonb, jsonb) TO patreon_reconciler_worker;
GRANT EXECUTE ON FUNCTION public.patreon_reconciler_apply_batch(uuid, bigint, timestamptz, jsonb, jsonb, jsonb) TO patreon_reconciler_worker;
GRANT EXECUTE ON FUNCTION public.patreon_reconciler_link_account(uuid, text, text, jsonb) TO patreon_reconciler_worker;
GRANT EXECUTE ON FUNCTION public.patreon_reconciler_set_pause(boolean, text) TO authenticated, patreon_reconciler_worker;
GRANT EXECUTE ON FUNCTION public.patreon_credential_read_runtime_state() TO patreon_reconciler_worker;
GRANT EXECUTE ON FUNCTION public.patreon_credential_acquire_refresh_lease(integer) TO patreon_reconciler_worker;
GRANT EXECUTE ON FUNCTION public.patreon_credential_commit_refresh(uuid, text, text, timestamptz, bigint) TO patreon_reconciler_worker;
GRANT EXECUTE ON FUNCTION public.patreon_credential_mark_refresh_failure(uuid, text, boolean) TO patreon_reconciler_worker;

-- Owner / explicit admin-only RPCs (authenticated allowed solely so verified is_admin() JWTs can invoke;
-- body strictly rejects anyone except session_user='postgres' OR COALESCE(public.is_admin(), false) IS TRUE).
GRANT EXECUTE ON FUNCTION public.patreon_reconciler_rollback_run(uuid, uuid[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.patreon_reconciler_apply_historical_cleanup_cohort(jsonb, text) TO authenticated;

-- Watchdog: ONLY read-only snapshot + cooldown timestamp marker.
GRANT EXECUTE ON FUNCTION public.patreon_reconciler_watchdog_snapshot() TO patreon_reconciler_watchdog;
GRANT EXECUTE ON FUNCTION public.patreon_reconciler_record_watchdog_alert(text) TO patreon_reconciler_watchdog;

NOTIFY pgrst, 'reload schema';

COMMIT;
