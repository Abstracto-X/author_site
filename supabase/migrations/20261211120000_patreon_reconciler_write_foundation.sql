-- STAGED LOCAL MIGRATION 1 OF 2 (Phase 4 — INERT INFRASTRUCTURE INSTALL ONLY)
-- DO NOT APPLY WITHOUT EXPLICIT OWNER APPROVAL.
--
-- Safe staged cutover design:
--   - Installs control/run/mutation/credential tables (is_paused = true, fence_enabled = false).
--   - Creates dedicated non-login database roles:
--       * patreon_reconciler_internal : owns SECURITY DEFINER write RPCs (the ONLY identity allowed
--         to write provider='patreon' rows once the fence is enabled in Migration 2).
--       * patreon_reconciler_worker   : narrow execution role granted EXECUTE on reconciler RPCs
--         (NOT broad service_role, anon, or authenticated).
--   - Does NOT activate legacy-writer fencing yet (Migration 20261211121000 activates the fence
--     at cutover after replacement updater & OAuth link handoff are proven).
--   - Zero caller-settable GUC flags; checks BOTH OLD.provider and NEW.provider; enforces run lease
--     expiry, run mode, observation age, commit-time re-verification, DB-derived circuit breakers
--     (with no bulk override on routine sync), safe rollback without minting fresh grants for
--     obsolete/NULL rows, cascade-safe ledger foreign keys, and Vault token read/commit lease expiry.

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
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.patreon_reconciler_control (id, is_paused, fence_enabled, pause_reason)
VALUES (1, true, false, 'initial_inert_install_paused')
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.patreon_reconciler_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  generation bigint NOT NULL UNIQUE,
  mode text NOT NULL CHECK (mode IN ('shadow', 'apply')),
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
  entitlement_id uuid REFERENCES public.user_entitlements(id) ON DELETE SET NULL,
  action text NOT NULL CHECK (action IN ('grant', 'renew', 'upgrade', 'downgrade', 'revoke')),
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

CREATE INDEX IF NOT EXISTS idx_patreon_reconciler_mutations_run_id
  ON public.patreon_reconciler_mutations (run_id);

CREATE INDEX IF NOT EXISTS idx_patreon_reconciler_mutations_created_at
  ON public.patreon_reconciler_mutations (created_at DESC)
  WHERE action IN ('downgrade', 'revoke') AND rolled_back_at IS NULL;

CREATE TABLE IF NOT EXISTS public.patreon_creator_credential_state (
  id integer PRIMARY KEY CHECK (id = 1),
  vault_access_secret_name text NOT NULL DEFAULT 'patreon_creator_access_token',
  vault_refresh_secret_name text NOT NULL DEFAULT 'patreon_creator_refresh_token',
  refresh_lease_id uuid,
  refresh_lease_expires_at timestamptz,
  last_refreshed_at timestamptz,
  token_expires_at timestamptz,
  last_error_code text,
  needs_manual_intervention boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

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

REVOKE ALL ON TABLE public.patreon_reconciler_control FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.patreon_reconciler_runs FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.patreon_reconciler_mutations FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.patreon_creator_credential_state FROM PUBLIC, anon, authenticated, service_role;

-- Grant narrow table access strictly to patreon_reconciler_internal (owner of SECURITY DEFINER RPCs).
-- Temporarily grant CREATE on public inside this transaction so non-superuser postgres
-- can transfer RPC ownership via ALTER FUNCTION ... OWNER TO patreon_reconciler_internal;
-- CREATE is revoked immediately before COMMIT below.
GRANT USAGE, CREATE ON SCHEMA public TO patreon_reconciler_internal;
GRANT USAGE ON SCHEMA public TO patreon_reconciler_worker, patreon_reconciler_watchdog;
DO $$
BEGIN
  GRANT USAGE ON SCHEMA auth TO patreon_reconciler_internal;
  GRANT EXECUTE ON FUNCTION auth.uid() TO patreon_reconciler_internal;
EXCEPTION
  WHEN insufficient_privilege THEN
    -- Hosted Supabase owns schema auth under supabase_auth_admin; auth.uid() is already callable via existing grants.
    NULL;
END;
$$;
GRANT SELECT, INSERT, UPDATE ON TABLE public.patreon_reconciler_control TO patreon_reconciler_internal;
GRANT SELECT, INSERT, UPDATE ON TABLE public.patreon_reconciler_runs TO patreon_reconciler_internal;
GRANT SELECT, INSERT, UPDATE ON TABLE public.patreon_reconciler_mutations TO patreon_reconciler_internal;
GRANT SELECT, INSERT, UPDATE ON TABLE public.patreon_creator_credential_state TO patreon_reconciler_internal;
GRANT SELECT, INSERT, UPDATE ON TABLE public.user_entitlements TO patreon_reconciler_internal;
GRANT INSERT ON TABLE public.entitlement_audit_log TO patreon_reconciler_internal;
GRANT SELECT ON TABLE public.provider_connections TO patreon_reconciler_internal;
GRANT SELECT ON TABLE public.provider_tier_mappings TO patreon_reconciler_internal;
GRANT SELECT ON TABLE public.reader_access_tiers TO patreon_reconciler_internal;
GRANT SELECT ON TABLE public.profiles TO patreon_reconciler_internal;
GRANT SELECT ON TABLE public.writer_test_account_tier_override TO patreon_reconciler_internal;

-- Narrow RLS policies on existing application tables for patreon_reconciler_internal
-- (no BYPASSRLS; strictly scoped to provider = 'patreon' on links, mappings, entitlements, and audit log).
DROP POLICY IF EXISTS patreon_reconciler_internal_links_select ON public.provider_connections;
CREATE POLICY patreon_reconciler_internal_links_select ON public.provider_connections
  FOR SELECT TO patreon_reconciler_internal USING (provider = 'patreon');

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
  FOR INSERT TO patreon_reconciler_internal WITH CHECK (provider = 'patreon' AND source = 'patreon_reconciler');

-- ---------------------------------------------------------------------------
-- 3. Database-enforced write fence function (installed INERT: checks fence_enabled)
--    - Checks BOTH OLD.provider and NEW.provider so updates cannot smuggle rows across providers.
--    - Enforces execution identity (current_user = 'patreon_reconciler_internal'), NEVER a caller GUC.
--    - Preserves manual, access_key, boosty_discord, and writer_test_account_tier_override untouched.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.enforce_patreon_entitlement_write_fence()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_touches_patreon boolean;
  v_fence_enabled boolean := false;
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

  SELECT fence_enabled INTO v_fence_enabled
  FROM public.patreon_reconciler_control
  WHERE id = 1;

  IF NOT COALESCE(v_fence_enabled, false) THEN
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    END IF;
    RETURN NEW;
  END IF;

  IF current_user <> 'patreon_reconciler_internal' THEN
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

-- Helper so the trigger can read fence_enabled even when invoked by a caller without direct access
-- to patreon_reconciler_control (keeps control table locked away from service_role/authenticated!).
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

-- Update trigger function to call is_patreon_write_fence_enabled() while keeping SECURITY INVOKER
-- so current_user reflects the true caller identity!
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
  v_run_id uuid;
  v_next_gen bigint;
  v_rolling_adverse integer;
  v_lease_secs integer := GREATEST(30, LEAST(COALESCE(p_lease_seconds, 120), 600));
BEGIN
  IF p_mode NOT IN ('shadow', 'apply') THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'invalid_mode');
  END IF;

  SELECT * INTO v_ctrl
  FROM public.patreon_reconciler_control
  WHERE id = 1
  FOR UPDATE;

  IF p_mode = 'apply' AND v_ctrl.is_paused THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error_code', 'reconciler_paused',
      'pause_reason', v_ctrl.pause_reason,
      'current_generation', v_ctrl.current_generation
    );
  END IF;

  IF v_ctrl.active_run_id IS NOT NULL
     AND v_ctrl.run_lease_expires_at IS NOT NULL
     AND v_ctrl.run_lease_expires_at > clock_timestamp() THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error_code', 'concurrent_run_active',
      'active_run_id', v_ctrl.active_run_id,
      'run_lease_expires_at', v_ctrl.run_lease_expires_at
    );
  END IF;

  -- Mark any previously expired running row as aborted so run history stays accurate.
  IF v_ctrl.active_run_id IS NOT NULL THEN
    UPDATE public.patreon_reconciler_runs
    SET status = 'aborted',
        error_code = 'run_lease_expired',
        finished_at = clock_timestamp()
    WHERE id = v_ctrl.active_run_id
      AND status = 'running';
  END IF;

  v_next_gen := v_ctrl.current_generation + 1;

  INSERT INTO public.patreon_reconciler_runs (generation, mode, status)
  VALUES (v_next_gen, p_mode, 'running')
  RETURNING id INTO v_run_id;

  UPDATE public.patreon_reconciler_control
  SET current_generation = v_next_gen,
      active_run_id = v_run_id,
      run_lease_expires_at = clock_timestamp() + make_interval(secs => v_lease_secs),
      updated_at = clock_timestamp()
  WHERE id = 1;

  -- Count rolling 24h adverse mutations strictly by actual mutation timestamp (created_at).
  SELECT count(*)::integer
  INTO v_rolling_adverse
  FROM public.patreon_reconciler_mutations
  WHERE created_at >= clock_timestamp() - interval '24 hours'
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
BEGIN
  IF p_status NOT IN ('completed', 'aborted', 'failed') THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'invalid_status');
  END IF;

  SELECT * INTO v_ctrl
  FROM public.patreon_reconciler_control
  WHERE id = 1
  FOR UPDATE;

  IF v_ctrl.current_generation <> p_generation OR v_ctrl.active_run_id IS DISTINCT FROM p_run_id THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'stale_generation');
  END IF;

  UPDATE public.patreon_reconciler_runs
  SET finished_at = clock_timestamp(),
      status = p_status,
      error_code = p_error_code,
      summary = COALESCE(p_summary, '{}'::jsonb),
      telemetry = COALESCE(p_telemetry, '{}'::jsonb)
  WHERE id = p_run_id;

  UPDATE public.patreon_reconciler_control
  SET active_run_id = NULL,
      run_lease_expires_at = NULL,
      last_healthy_sweep_at = CASE WHEN p_status = 'completed' THEN clock_timestamp() ELSE last_healthy_sweep_at END,
      consecutive_failures = CASE WHEN p_status = 'completed' THEN 0 ELSE consecutive_failures + 1 END,
      updated_at = clock_timestamp()
  WHERE id = 1;

  RETURN jsonb_build_object('ok', true, 'run_id', p_run_id, 'status', p_status);
END;
$$;
ALTER FUNCTION public.patreon_reconciler_finish_run(uuid, bigint, text, text, jsonb, jsonb) OWNER TO patreon_reconciler_internal;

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
  v_now timestamptz := clock_timestamp();
  v_ctrl public.patreon_reconciler_control%ROWTYPE;
  v_run public.patreon_reconciler_runs%ROWTYPE;
  v_db_denominator integer := 0;
  v_rolling_adverse integer := 0;
  v_proposed_adverse integer := 0;
  v_single_limit integer := 0;
  v_cum_limit integer := 0;
  v_halt_destructive boolean := false;
  v_dup_count integer := 0;
  v_op jsonb;
  v_action text;
  v_user_id uuid;
  v_tier_id uuid;
  v_provider_tier_id text;
  v_conn_id uuid;
  v_provider_uid text;
  v_valid_until timestamptz;
  v_expected_updated_at timestamptz;
  v_existing public.user_entitlements%ROWTYPE;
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
BEGIN
  IF p_operations IS NULL OR jsonb_typeof(p_operations) <> 'array' THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'invalid_operations_payload');
  END IF;

  -- Reject duplicate operations for the same user_id inside one batch.
  SELECT count(*)::integer INTO v_dup_count
  FROM (
    SELECT elem->>'user_id' AS uid
    FROM jsonb_array_elements(p_operations) elem
    GROUP BY elem->>'user_id'
    HAVING count(*) > 1
  ) dups;
  IF v_dup_count > 0 THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'duplicate_user_in_batch');
  END IF;

  -- Lock control row FIRST, then capture clock_timestamp() AFTER lock acquisition so a lock wait
  -- cannot silently consume the lease without failing expiry/staleness checks.
  SELECT * INTO v_ctrl
  FROM public.patreon_reconciler_control
  WHERE id = 1
  FOR UPDATE;

  v_now := clock_timestamp();

  IF v_ctrl.is_paused THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'reconciler_paused', 'pause_reason', v_ctrl.pause_reason);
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

  -- Derive denominator and rolling 24h adverse count strictly from locked DB state.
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
    AND action IN ('downgrade', 'revoke')
    AND rolled_back_at IS NULL;

  -- First pass: derive TRUE adverse count from locked DB rows & revalidate exact (provider_tier_id, tier_id) mapping.
  FOR v_op IN SELECT * FROM jsonb_array_elements(p_operations) LOOP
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
        -- Enforce action-label honesty: renew MUST keep exact same tier_id!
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

  -- Second pass: apply operations with commit-time re-verification of link, exclusions, and version.
  FOR v_op IN SELECT * FROM jsonb_array_elements(p_operations) LOOP
    v_action := v_op->>'action';
    v_user_id := (v_op->>'user_id')::uuid;
    v_tier_id := NULLIF(v_op->>'tier_id', '')::uuid;
    v_conn_id := NULLIF(v_op->>'provider_connection_id', '')::uuid;
    v_provider_uid := NULLIF(v_op->>'provider_user_id', '');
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

    -- Recheck exact active Patreon link & identity at commit time.
    SELECT EXISTS (
      SELECT 1 FROM public.provider_connections
      WHERE id = v_conn_id
        AND user_id = v_user_id
        AND provider = 'patreon'
        AND status = 'active'
        AND (v_provider_uid IS NULL OR provider_user_id = v_provider_uid)
    ) INTO v_link_valid;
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

    -- Mandatory expected grant state / optimistic version check at commit time:
    --  * 'grant' allows EITHER:
    --      (a) NO existing active Patreon row (expected_updated_at IS NULL), OR
    --      (b) Reactivating an exact STILL-EXPIRED status='active' row (valid_until <= v_now)
    --          matching expected_updated_at (returning-member recovery!).
    --    A currently effective active row always conflicts on 'grant'.
    --  * 'renew'/'upgrade'/'downgrade'/'revoke' require an existing active grant matching expected_updated_at.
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
      IF NOT FOUND THEN
        CONTINUE;
      END IF;

      UPDATE public.user_entitlements
      SET status = 'revoked',
          valid_until = v_now,
          metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object(
            'reconciler_run_id', p_run_id,
            'reconciler_generation', p_generation,
            'reconciler_observed_at', p_observed_at
          ),
          updated_at = v_now
      WHERE id = v_existing.id
      RETURNING id, updated_at INTO v_ent_id, v_new_updated_at;

      INSERT INTO public.patreon_reconciler_mutations (
        run_id, generation, user_id, user_id_snapshot, entitlement_id, action,
        prior_existed, prior_status, prior_tier_id, prior_valid_until, prior_updated_at,
        new_status, new_tier_id, new_valid_until, new_updated_at
      ) VALUES (
        p_run_id, p_generation, v_user_id, v_user_id::text, v_ent_id, 'revoke',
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
      -- Enforce finite observation-based upper bound (<= 192 hours from p_observed_at).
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
              'reconciler_run_id', p_run_id,
              'reconciler_generation', p_generation,
              'reconciler_observed_at', p_observed_at
            ),
            updated_at = v_now
        WHERE id = v_existing.id
        RETURNING id, updated_at INTO v_ent_id, v_new_updated_at;

        INSERT INTO public.patreon_reconciler_mutations (
          run_id, generation, user_id, user_id_snapshot, entitlement_id, action,
          prior_existed, prior_status, prior_tier_id, prior_valid_until, prior_updated_at,
          new_status, new_tier_id, new_valid_until, new_updated_at
        ) VALUES (
          p_run_id, p_generation, v_user_id, v_user_id::text, v_ent_id, v_action,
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
            'reconciler_run_id', p_run_id,
            'reconciler_generation', p_generation,
            'reconciler_observed_at', p_observed_at
          )
        )
        RETURNING id, updated_at INTO v_ent_id, v_new_updated_at;

        INSERT INTO public.patreon_reconciler_mutations (
          run_id, generation, user_id, user_id_snapshot, entitlement_id, action,
          prior_existed, prior_status, prior_tier_id, prior_valid_until, prior_updated_at,
          new_status, new_tier_id, new_valid_until, new_updated_at
        ) VALUES (
          p_run_id, p_generation, v_user_id, v_user_id::text, v_ent_id, v_action,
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
      last_healthy_sweep_at = v_now,
      last_healthy_apply_at = v_now,
      consecutive_failures = 0,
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
-- 5. Emergency pause & safe selective version-checked rollback
--    - Pauses & invalidates any in-flight run before reverting rows.
--    - NEVER restores obsolete/expired/NULL prior grants (routes them to manual review).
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
  v_active_role text := COALESCE(current_setting('role', true), '');
BEGIN
  IF v_caller_role <> 'patreon_reconciler_worker'
     AND v_active_role <> 'patreon_reconciler_worker'
     AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  UPDATE public.patreon_reconciler_control
  SET is_paused = p_paused,
      pause_reason = CASE WHEN p_paused THEN COALESCE(p_reason, 'manual_pause') ELSE NULL END,
      paused_at = CASE WHEN p_paused THEN clock_timestamp() ELSE NULL END,
      paused_by = public.patreon_reconciler_caller_uid(),
      updated_at = clock_timestamp()
  WHERE id = 1;

  RETURN jsonb_build_object('ok', true, 'is_paused', p_paused, 'pause_reason', p_reason);
END;
$$;
ALTER FUNCTION public.patreon_reconciler_set_pause(boolean, text) OWNER TO patreon_reconciler_internal;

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
  v_now timestamptz := clock_timestamp();
  v_ctrl public.patreon_reconciler_control%ROWTYPE;
  v_m public.patreon_reconciler_mutations%ROWTYPE;
  v_current_updated_at timestamptz;
  v_reverted integer := 0;
  v_skipped_version_drift integer := 0;
  v_manual_review_required integer := 0;
BEGIN
  -- 1. Lock control row, pause reconciler, and invalidate any in-flight run immediately!
  SELECT * INTO v_ctrl
  FROM public.patreon_reconciler_control
  WHERE id = 1
  FOR UPDATE;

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

  -- 2. Iterate mutations for p_run_id with exact version checks & safe finite-prior guard.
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

    SELECT updated_at INTO v_current_updated_at
    FROM public.user_entitlements
    WHERE id = v_m.entitlement_id
    FOR UPDATE;

    IF NOT FOUND OR v_current_updated_at IS DISTINCT FROM v_m.new_updated_at THEN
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
    ELSIF v_m.prior_status = 'active' THEN
      -- NEVER mint fresh 192h access for a legacy NULL or already-expired prior grant!
      IF v_m.prior_valid_until IS NULL OR v_m.prior_valid_until <= v_now OR v_m.prior_tier_id IS NULL THEN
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
      END IF;

      UPDATE public.user_entitlements
      SET status = 'active',
          tier_id = v_m.prior_tier_id,
          valid_until = v_m.prior_valid_until,
          updated_at = v_now
      WHERE id = v_m.entitlement_id;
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
    'manual_review_required_count', v_manual_review_required
  );
END;
$$;
ALTER FUNCTION public.patreon_reconciler_rollback_run(uuid, uuid[]) OWNER TO patreon_reconciler_internal;

-- ---------------------------------------------------------------------------
-- 6. End-to-end Vault creator credential read & committed lease refresh RPCs
--    (Zero secrets in logs/errors; commit enforces non-null, matching, UNEXPIRED lease.)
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
    'token_expires_at', v_state.token_expires_at,
    'last_refreshed_at', v_state.last_refreshed_at,
    'needs_manual_intervention', v_state.needs_manual_intervention,
    'last_error_code', v_state.last_error_code
  );
END;
$$;
-- Owned by migration runner (postgres) so Supabase Vault + pgsodium decryption/encryption works
-- without granting internal vault._crypto_* functions to patreon_reconciler_internal.
-- EXECUTE remains strictly restricted to patreon_reconciler_worker below.

CREATE OR REPLACE FUNCTION public.patreon_credential_acquire_refresh_lease(
  p_lease_seconds integer DEFAULT 60
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_now timestamptz := clock_timestamp();
  v_state public.patreon_creator_credential_state%ROWTYPE;
  v_lease_id uuid := gen_random_uuid();
  v_refresh text;
  v_secs integer := GREATEST(15, LEAST(COALESCE(p_lease_seconds, 60), 300));
BEGIN
  SELECT * INTO v_state
  FROM public.patreon_creator_credential_state
  WHERE id = 1
  FOR UPDATE;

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
    'refresh_token', v_refresh,
    'lease_expires_at', v_now + make_interval(secs => v_secs)
  );
END;
$$;
-- Owned by migration runner (postgres) for hosted Supabase Vault + pgsodium access; EXECUTE restricted to patreon_reconciler_worker.

CREATE OR REPLACE FUNCTION public.patreon_credential_commit_refresh(
  p_lease_id uuid,
  p_new_access_token text,
  p_new_refresh_token text,
  p_expires_at timestamptz
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_now timestamptz := clock_timestamp();
  v_state public.patreon_creator_credential_state%ROWTYPE;
  v_access_id uuid;
  v_refresh_id uuid;
BEGIN
  IF p_lease_id IS NULL OR NULLIF(trim(p_new_access_token), '') IS NULL OR NULLIF(trim(p_new_refresh_token), '') IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'invalid_token_payload');
  END IF;

  SELECT * INTO v_state
  FROM public.patreon_creator_credential_state
  WHERE id = 1
  FOR UPDATE;

  IF v_state.refresh_lease_id IS NULL OR v_state.refresh_lease_id IS DISTINCT FROM p_lease_id THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'refresh_lease_mismatch');
  END IF;

  IF v_state.refresh_lease_expires_at IS NULL OR v_state.refresh_lease_expires_at <= v_now THEN
    UPDATE public.patreon_creator_credential_state
    SET needs_manual_intervention = true,
        last_error_code = 'refresh_lease_expired_before_commit',
        updated_at = v_now
    WHERE id = 1;
    RETURN jsonb_build_object('ok', false, 'error_code', 'refresh_lease_expired');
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
      last_refreshed_at = v_now,
      token_expires_at = p_expires_at,
      last_error_code = NULL,
      needs_manual_intervention = false,
      updated_at = v_now
  WHERE id = 1;

  RETURN jsonb_build_object('ok', true, 'token_expires_at', p_expires_at);
END;
$$;
-- Owned by migration runner (postgres) for hosted Supabase Vault + pgsodium access; EXECUTE restricted to patreon_reconciler_worker.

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
BEGIN
  IF p_lease_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'invalid_lease_id');
  END IF;

  UPDATE public.patreon_creator_credential_state
  SET refresh_lease_id = CASE WHEN p_needs_manual THEN refresh_lease_id ELSE NULL END,
      refresh_lease_expires_at = CASE WHEN p_needs_manual THEN refresh_lease_expires_at ELSE NULL END,
      last_error_code = LEFT(COALESCE(p_error_code, 'refresh_failed'), 80),
      needs_manual_intervention = p_needs_manual,
      updated_at = clock_timestamp()
  WHERE id = 1
    AND refresh_lease_id = p_lease_id;

  RETURN jsonb_build_object('ok', true, 'needs_manual_intervention', p_needs_manual);
END;
$$;
ALTER FUNCTION public.patreon_credential_mark_refresh_failure(uuid, text, boolean) OWNER TO patreon_reconciler_internal;

-- Read-only watchdog health snapshot RPC (zero secrets exposed!).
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
        'last_healthy_sweep_at', last_healthy_sweep_at,
        'last_healthy_apply_at', last_healthy_apply_at,
        'consecutive_failures', consecutive_failures
      )
      FROM public.patreon_reconciler_control WHERE id = 1
    ),
    'credential', (
      SELECT jsonb_build_object(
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
        'status', status,
        'destructive_lane_halted', destructive_lane_halted,
        'adverse_skipped_count', adverse_skipped_count,
        'finished_at', finished_at
      )
      FROM public.patreon_reconciler_runs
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
    )
  );
$$;
ALTER FUNCTION public.patreon_reconciler_watchdog_snapshot() OWNER TO patreon_reconciler_internal;

-- Revoke temporary CREATE privilege now that all RPC ownership transfers are complete.
REVOKE CREATE ON SCHEMA public FROM patreon_reconciler_internal;

-- ---------------------------------------------------------------------------
-- 7. Strict EXECUTE privileges: narrow patreon_reconciler_worker ONLY
--    (NOT PUBLIC, anon, authenticated, or broad service_role!)
-- ---------------------------------------------------------------------------

REVOKE ALL ON FUNCTION public.patreon_reconciler_begin_run(text, integer) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.patreon_reconciler_finish_run(uuid, bigint, text, text, jsonb, jsonb) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.patreon_reconciler_apply_batch(uuid, bigint, timestamptz, jsonb, jsonb, jsonb) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.patreon_reconciler_rollback_run(uuid, uuid[]) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.patreon_credential_read_runtime_state() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.patreon_credential_acquire_refresh_lease(integer) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.patreon_credential_commit_refresh(uuid, text, text, timestamptz) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.patreon_credential_mark_refresh_failure(uuid, text, boolean) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.patreon_reconciler_watchdog_snapshot() FROM PUBLIC, anon, authenticated, service_role, patreon_reconciler_worker;

GRANT EXECUTE ON FUNCTION public.patreon_reconciler_begin_run(text, integer) TO patreon_reconciler_worker;
GRANT EXECUTE ON FUNCTION public.patreon_reconciler_finish_run(uuid, bigint, text, text, jsonb, jsonb) TO patreon_reconciler_worker;
GRANT EXECUTE ON FUNCTION public.patreon_reconciler_apply_batch(uuid, bigint, timestamptz, jsonb, jsonb, jsonb) TO patreon_reconciler_worker;
GRANT EXECUTE ON FUNCTION public.patreon_reconciler_rollback_run(uuid, uuid[]) TO patreon_reconciler_worker;
GRANT EXECUTE ON FUNCTION public.patreon_credential_read_runtime_state() TO patreon_reconciler_worker;
GRANT EXECUTE ON FUNCTION public.patreon_credential_acquire_refresh_lease(integer) TO patreon_reconciler_worker;
GRANT EXECUTE ON FUNCTION public.patreon_credential_commit_refresh(uuid, text, text, timestamptz) TO patreon_reconciler_worker;
GRANT EXECUTE ON FUNCTION public.patreon_credential_mark_refresh_failure(uuid, text, boolean) TO patreon_reconciler_worker;
GRANT EXECUTE ON FUNCTION public.patreon_reconciler_watchdog_snapshot() TO patreon_reconciler_watchdog;

REVOKE ALL ON FUNCTION public.patreon_reconciler_set_pause(boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.patreon_reconciler_set_pause(boolean, text) TO authenticated, patreon_reconciler_worker;

NOTIFY pgrst, 'reload schema';

COMMIT;
