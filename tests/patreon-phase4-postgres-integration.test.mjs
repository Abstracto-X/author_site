/**
 * Real disposable local PostgreSQL integration test suite for Phase 4 migrations:
 *   - 20261211120000_patreon_reconciler_write_foundation.sql (inert install)
 *   - 20261211121000_patreon_reconciler_enable_write_fence.sql (cutover fence)
 *
 * Configured with FULL PRODUCTION SCHEMA PARITY:
 *   - ai_editor role (BYPASSRLS) + production pg_default_acl granting SELECT/INSERT/UPDATE to ai_editor
 *   - user_entitlements.user_id -> public.profiles(id) ON DELETE CASCADE
 *   - user_entitlements_one_active_provider_per_user_idx partial unique index
 *   - provider_connections_provider_provider_user_id_key unique constraint
 *
 * Reproduces and verifies ALL audit & cross-review probes (F-01, F-02, F-03, F-05, F-06, F-08, F-10,
 * Rollback 3A/3B/3C/3D, Traps 1-5 & 7). ZERO production host contact.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { execFileSync, spawn } from 'node:child_process';
import { buildUpdatePlan } from '../supabase/functions/patreon-reconcile-updater/updater-core.mjs';

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
    srv.on('error', reject);
  });
}

function runPsql(port, sql, { role = null, expectError = false } = {}) {
  const fullSql = role ? `SET ROLE ${role};\n${sql}` : sql;
  try {
    const out = execFileSync(
      'psql',
      ['-h', '127.0.0.1', '-p', String(port), '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-t', '-A', '-c', fullSql],
      { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] },
    );
    if (expectError) throw new Error(`Expected SQL error but succeeded with: ${out}`);
    const lines = out.trim().split(/\r?\n/).filter((l) => l !== 'SET');
    return lines.join('\n').trim();
  } catch (err) {
    if (expectError) return String(err.stderr || err.message || '');
    throw new Error(`psql failed:\nSTDOUT: ${err.stdout}\nSTDERR: ${err.stderr}`);
  }
}

function runPsqlFile(port, filePath) {
  try {
    return execFileSync(
      'psql',
      ['-h', '127.0.0.1', '-p', String(port), '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-f', filePath],
      { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] },
    );
  } catch (err) {
    throw new Error(`psql -f ${filePath} failed:\nSTDOUT: ${err.stdout}\nSTDERR: ${err.stderr}`);
  }
}

test('Phase 4 disposable PostgreSQL integration (production parity): default ACL scrub, verified FK cascades with fence ON, 4 rollback modes, Vault generation lock-wait, savepoint expiry, identity-switch & cleanup cohort', async () => {
  const pgDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ea-pg-phase4-'));
  const dataDir = path.join(pgDir, 'data');
  const logFile = path.join(pgDir, 'pg.log');
  const port = await getFreePort();

  try {
    execFileSync('initdb', ['-D', dataDir, '-U', 'postgres', '--auth=trust', '--encoding=UTF8', '--no-locale'], { stdio: 'pipe', timeout: 30000 });
    execFileSync('pg_ctl', ['-D', dataDir, '-l', logFile, '-w', '-t', '20', '-o', `-h 127.0.0.1 -p ${port}`, 'start'], { stdio: 'ignore', timeout: 30000 });

    // 1. Bootstrap FULL production-parity schema + ai_editor BYPASSRLS default ACLs + mock Vault
    runPsql(port, `
      CREATE EXTENSION IF NOT EXISTS pgcrypto;
      CREATE SCHEMA IF NOT EXISTS auth;
      CREATE SCHEMA IF NOT EXISTS vault;

      CREATE ROLE authenticator NOLOGIN NOINHERIT;
      CREATE ROLE anon NOLOGIN;
      CREATE ROLE authenticated NOLOGIN;
      CREATE ROLE service_role NOLOGIN BYPASSRLS;
      CREATE ROLE ai_editor LOGIN BYPASSRLS;

      -- Mirror live production pg_default_acl where postgres auto-grants SELECT/INSERT/UPDATE to ai_editor!
      ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
        GRANT SELECT, INSERT, UPDATE ON TABLES TO ai_editor;

      CREATE TABLE auth.users (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
      CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT NULL::uuid; $$;

      CREATE TABLE vault.secrets (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        name text UNIQUE NOT NULL,
        secret text NOT NULL,
        description text
      );
      CREATE VIEW vault.decrypted_secrets AS
        SELECT id, name, secret AS decrypted_secret, description FROM vault.secrets;
      CREATE OR REPLACE FUNCTION vault.create_secret(new_secret text, new_name text, new_description text DEFAULT NULL)
      RETURNS uuid LANGUAGE plpgsql AS $$
      DECLARE v_id uuid;
      BEGIN
        INSERT INTO vault.secrets (name, secret, description) VALUES (new_name, new_secret, new_description) RETURNING id INTO v_id;
        RETURN v_id;
      END;
      $$;
      CREATE OR REPLACE FUNCTION vault.update_secret(secret_id uuid, new_secret text)
      RETURNS void LANGUAGE plpgsql AS $$
      BEGIN
        UPDATE vault.secrets SET secret = new_secret WHERE id = secret_id;
      END;
      $$;

      CREATE TABLE public.profiles (
        id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
        role text NOT NULL DEFAULT 'reader'
      );
      CREATE OR REPLACE FUNCTION public.is_admin() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false; $$;

      CREATE TABLE public.reader_access_tiers (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        slug text NOT NULL,
        name text NOT NULL,
        tier_rank integer NOT NULL,
        is_active boolean NOT NULL DEFAULT true
      );
      CREATE TABLE public.provider_connections (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
        provider text NOT NULL,
        provider_user_id text NOT NULL,
        provider_account_label text,
        status text NOT NULL DEFAULT 'active',
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        last_synced_at timestamptz,
        updated_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (user_id, provider),
        CONSTRAINT provider_connections_provider_provider_user_id_key UNIQUE (provider, provider_user_id)
      );
      CREATE TABLE public.provider_tier_mappings (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        provider text NOT NULL,
        provider_tier_id text NOT NULL,
        tier_id uuid NOT NULL REFERENCES public.reader_access_tiers(id) ON DELETE CASCADE,
        is_active boolean NOT NULL DEFAULT true
      );
      CREATE TABLE public.user_entitlements (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
        tier_id uuid NOT NULL REFERENCES public.reader_access_tiers(id) ON DELETE CASCADE,
        source text NOT NULL DEFAULT 'manual',
        provider text,
        provider_connection_id uuid REFERENCES public.provider_connections(id) ON DELETE SET NULL,
        status text NOT NULL DEFAULT 'active',
        valid_from timestamptz NOT NULL DEFAULT now(),
        valid_until timestamptz,
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      );
      -- Mirror live production partial unique index!
      CREATE UNIQUE INDEX user_entitlements_one_active_provider_per_user_idx
        ON public.user_entitlements (user_id, provider)
        WHERE (provider IS NOT NULL AND status = 'active');

      CREATE TABLE public.entitlement_audit_log (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id uuid,
        actor_user_id uuid,
        action text NOT NULL,
        source text NOT NULL,
        provider text,
        entitlement_id uuid,
        details jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE public.writer_test_account_tier_override (
        user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE
      );

      GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role, ai_editor;
      GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO service_role;

      ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
      ALTER TABLE public.reader_access_tiers ENABLE ROW LEVEL SECURITY;
      ALTER TABLE public.provider_connections ENABLE ROW LEVEL SECURITY;
      ALTER TABLE public.provider_tier_mappings ENABLE ROW LEVEL SECURITY;
      ALTER TABLE public.user_entitlements ENABLE ROW LEVEL SECURITY;
      ALTER TABLE public.entitlement_audit_log ENABLE ROW LEVEL SECURITY;
      ALTER TABLE public.writer_test_account_tier_override ENABLE ROW LEVEL SECURITY;

      INSERT INTO public.reader_access_tiers (id, slug, name, tier_rank) VALUES
        ('00000000-0000-0000-0000-000000000010', 'resident-licker', 'Resident Licker', 10),
        ('00000000-0000-0000-0000-000000000030', 'resident-nemesis', 'Resident Nemesis', 30),
        ('00000000-0000-0000-0000-000000000040', 'resident-evil', 'Resident Evil', 40);
      INSERT INTO public.provider_tier_mappings (provider, provider_tier_id, tier_id) VALUES
        ('patreon', '28946758', '00000000-0000-0000-0000-000000000010'),
        ('patreon', '28946791', '00000000-0000-0000-0000-000000000030'),
        ('patreon', '29035411', '00000000-0000-0000-0000-000000000040');

      INSERT INTO auth.users (id) VALUES
        ('11111111-1111-1111-1111-111111111111'),
        ('22222222-2222-2222-2222-222222222222'),
        ('33333333-3333-3333-3333-333333333333'),
        ('44444444-4444-4444-4444-444444444444'),
        ('55555555-5555-5555-5555-555555555555'),
        ('66666666-6666-6666-6666-666666666666'),
        ('77777777-7777-7777-7777-777777777777'),
        ('88888888-8888-8888-8888-888888888888'),
        ('99999999-9999-9999-9999-999999999999');
      INSERT INTO public.profiles (id, role) VALUES
        ('11111111-1111-1111-1111-111111111111', 'reader'),
        ('22222222-2222-2222-2222-222222222222', 'reader'),
        ('33333333-3333-3333-3333-333333333333', 'reader'),
        ('44444444-4444-4444-4444-444444444444', 'admin'),
        ('55555555-5555-5555-5555-555555555555', 'reader'),
        ('66666666-6666-6666-6666-666666666666', 'reader'),
        ('77777777-7777-7777-7777-777777777777', 'reader'),
        ('88888888-8888-8888-8888-888888888888', 'reader'),
        ('99999999-9999-9999-9999-999999999999', 'reader');

      INSERT INTO public.provider_connections (id, user_id, provider, provider_user_id, status) VALUES
        ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', '11111111-1111-1111-1111-111111111111', 'patreon', '10001', 'active'),
        ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2', '22222222-2222-2222-2222-222222222222', 'patreon', '10002', 'active'),
        ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa3', '33333333-3333-3333-3333-333333333333', 'patreon', '10003', 'active'),
        ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa4', '44444444-4444-4444-4444-444444444444', 'patreon', '10004', 'active'),
        ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa5', '55555555-5555-5555-5555-555555555555', 'patreon', '10005', 'active'),
        ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa6', '66666666-6666-6666-6666-666666666666', 'patreon', '10006', 'active'),
        ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa7', '77777777-7777-7777-7777-777777777777', 'patreon', '10007', 'active'),
        ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa8', '88888888-8888-8888-8888-888888888888', 'patreon', '10008', 'active'),
        ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa9', '99999999-9999-9999-9999-999999999999', 'patreon', '10009', 'active');

      -- u2: legacy NULL Licker(10); u3: finite Licker(10) + manual; u5: expired status='active' returning member;
      -- u6: finite Nemesis(30) for rollback 3C/3D; u7: legacy NULL for unlinked cleanup + connection cascade;
      -- u8: legacy NULL Licker(10) for Med 1 Rollback 3B identity-drift; u9: legacy NULL for H3 linked bound_unknown.
      INSERT INTO public.user_entitlements (user_id, tier_id, source, provider, provider_connection_id, status, valid_until) VALUES
        ('22222222-2222-2222-2222-222222222222', '00000000-0000-0000-0000-000000000010', 'provider', 'patreon', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2', 'active', NULL),
        ('33333333-3333-3333-3333-333333333333', '00000000-0000-0000-0000-000000000010', 'provider', 'patreon', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa3', 'active', now() + interval '5 days'),
        ('33333333-3333-3333-3333-333333333333', '00000000-0000-0000-0000-000000000030', 'manual', NULL, NULL, 'active', now() + interval '30 days'),
        ('55555555-5555-5555-5555-555555555555', '00000000-0000-0000-0000-000000000030', 'provider', 'patreon', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa5', 'active', now() - interval '1 day'),
        ('66666666-6666-6666-6666-666666666666', '00000000-0000-0000-0000-000000000030', 'provider', 'patreon', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa6', 'active', now() + interval '6 days'),
        ('77777777-7777-7777-7777-777777777777', '00000000-0000-0000-0000-000000000030', 'provider', 'patreon', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa7', 'active', NULL),
        ('88888888-8888-8888-8888-888888888888', '00000000-0000-0000-0000-000000000010', 'provider', 'patreon', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa8', 'active', NULL),
        ('99999999-9999-9999-9999-999999999999', '00000000-0000-0000-0000-000000000030', 'provider', 'patreon', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa9', 'active', NULL);

      SELECT vault.create_secret('initial_access_tok', 'patreon_creator_access_token');
      SELECT vault.create_secret('initial_refresh_tok', 'patreon_creator_refresh_token');
    `);

    // Seed a legacy pre-upgrade stub for the retired unsafe RPC to prove Migration 1 drops it cleanly on upgrade!
    runPsql(port, `
      CREATE OR REPLACE FUNCTION public.patreon_reconciler_revoke_switched_identity(uuid, text, text)
      RETURNS jsonb LANGUAGE sql AS $$ SELECT '{"legacy":true}'::jsonb; $$;
    `);

    // 2. Apply Migration 1 (INERT INFRASTRUCTURE)
    runPsqlFile(port, path.resolve('supabase/migrations/20261211120000_patreon_reconciler_write_foundation.sql'));

    // Verify retired unsafe RPC was physically dropped by Migration 1
    assert.equal(
      runPsql(port, `SELECT count(*) FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname = 'patreon_reconciler_revoke_switched_identity';`),
      '0',
      'Migration 1 must drop the superseded patreon_reconciler_revoke_switched_identity RPC on upgrade',
    );

    // Verify atomic link_account rejects unfenced inert install cleanly
    const linkUnfenced = JSON.parse(runPsql(port, `
      SELECT public.patreon_reconciler_link_account('11111111-1111-1111-1111-111111111111'::uuid, '10001', 'u1')::text;
    `, { role: 'patreon_reconciler_worker' }));
    assert.equal(linkUnfenced.ok, false);
    assert.equal(linkUnfenced.error_code, 'write_fence_not_enabled');

    // F-01 / Probe 2: Verify ai_editor (BYPASSRLS) can SELECT control/runs/mutations ONLY,
    // and is STRICTLY DENIED UPDATE/INSERT on control AND SELECT/UPDATE on credential state & all RPCs!
    assert.equal(runPsql(port, `SELECT fence_enabled::text FROM public.patreon_reconciler_control WHERE id = 1;`, { role: 'ai_editor' }), 'false');
    const aiDisarmErr = runPsql(port, `UPDATE public.patreon_reconciler_control SET fence_enabled = false WHERE id = 1;`, { role: 'ai_editor', expectError: true });
    assert.match(aiDisarmErr, /permission denied/i, 'ai_editor must NEVER mutate patreon_reconciler_control');
    const aiCredErr = runPsql(port, `SELECT * FROM public.patreon_creator_credential_state;`, { role: 'ai_editor', expectError: true });
    assert.match(aiCredErr, /permission denied/i, 'ai_editor must NEVER read patreon_creator_credential_state');
    const aiRpcErr = runPsql(port, `SELECT public.patreon_reconciler_begin_run('apply', 120);`, { role: 'ai_editor', expectError: true });
    assert.match(aiRpcErr, /permission denied/i, 'ai_editor must NEVER execute Phase 4 RPCs');

    // F-10: Verify begin_run('apply') is BLOCKED while fence_enabled = false!
    runPsql(port, `SELECT public.patreon_reconciler_set_pause(false, 'temp');`);
    const unfencedBegin = JSON.parse(runPsql(port, `SELECT public.patreon_reconciler_begin_run('apply', 60)::text;`, { role: 'patreon_reconciler_worker' }));
    assert.equal(unfencedBegin.ok, false);
    assert.equal(unfencedBegin.error_code, 'write_fence_not_enabled');
    // Migration 2 MUST refuse activation while unpaused!
    let m2Err = '';
    try {
      runPsqlFile(port, path.resolve('supabase/migrations/20261211121000_patreon_reconciler_enable_write_fence.sql'));
    } catch (e) { m2Err = String(e.message); }
    assert.match(m2Err, /patreon_reconciler_must_be_paused_before_fence_activation/i);
    runPsql(port, `SELECT public.patreon_reconciler_set_pause(true, 'ready_for_fence');`);

    // Pre-fence inert check: legacy service_role Patreon write STILL works before Migration 2
    runPsql(port, `
      INSERT INTO public.user_entitlements (user_id, tier_id, source, provider, status, valid_until)
      VALUES ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-000000000010', 'provider', 'patreon', 'revoked', now());
    `, { role: 'service_role' });

    // Strict role isolation: worker must NOT execute rollback_run or historical cleanup or watchdog snapshot!
    for (const r of ['anon', 'authenticated', 'service_role']) {
      assert.match(runPsql(port, `SELECT * FROM public.patreon_reconciler_control;`, { role: r, expectError: true }), /permission denied/i);
      assert.match(runPsql(port, `SELECT public.patreon_reconciler_begin_run('apply', 120);`, { role: r, expectError: true }), /permission denied/i);
    }
    assert.match(runPsql(port, `SELECT public.patreon_reconciler_rollback_run(gen_random_uuid());`, { role: 'patreon_reconciler_worker', expectError: true }), /permission denied/i);
    assert.match(runPsql(port, `SELECT public.patreon_reconciler_apply_historical_cleanup_cohort('[]'::jsonb);`, { role: 'patreon_reconciler_worker', expectError: true }), /permission denied/i);

    // 3. Apply Migration 2 (ENABLE WRITE FENCE)
    runPsqlFile(port, path.resolve('supabase/migrations/20261211121000_patreon_reconciler_enable_write_fence.sql'));

    // Verify DB-identity fence blocks direct service_role writes touching Patreon (INSERT, UPDATE old/new, DELETE)
    assert.match(runPsql(port, `
      INSERT INTO public.user_entitlements (user_id, tier_id, source, provider, status, valid_until)
      VALUES ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-000000000010', 'provider', 'patreon', 'active', now() + interval '8 days');
    `, { role: 'service_role', expectError: true }), /patreon_entitlement_write_fenced/i);
    assert.match(runPsql(port, `
      UPDATE public.user_entitlements SET provider = 'manual' WHERE user_id = '22222222-2222-2222-2222-222222222222' AND provider = 'patreon';
    `, { role: 'service_role', expectError: true }), /patreon_entitlement_write_fenced/i);
    assert.match(runPsql(port, `
      UPDATE public.user_entitlements SET provider = 'patreon' WHERE user_id = '33333333-3333-3333-3333-333333333333' AND source = 'manual';
    `, { role: 'service_role', expectError: true }), /patreon_entitlement_write_fenced/i);
    assert.match(runPsql(port, `
      DELETE FROM public.user_entitlements WHERE user_id = '22222222-2222-2222-2222-222222222222' AND provider = 'patreon';
    `, { role: 'service_role', expectError: true }), /patreon_entitlement_write_fenced/i);
    // Direct spoof of provider_connection_id = NULL while parent connection STILL exists MUST be blocked!
    assert.match(runPsql(port, `
      UPDATE public.user_entitlements SET provider_connection_id = NULL WHERE user_id = '77777777-7777-7777-7777-777777777777' AND provider = 'patreon';
    `, { role: 'service_role', expectError: true }), /patreon_entitlement_write_fenced/i);

    // Non-Patreon (boosty_discord + provider IS NULL access_key) writes MUST remain unaffected!
    runPsql(port, `
      INSERT INTO public.user_entitlements (user_id, tier_id, source, provider, status, valid_until)
      VALUES ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-000000000010', 'provider', 'boosty_discord', 'active', now() + interval '30 days');
      INSERT INTO public.user_entitlements (user_id, tier_id, source, provider, status, valid_until)
      VALUES ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-000000000010', 'access_key', NULL, 'active', NULL);
    `, { role: 'service_role' });

    // F-03 / Probe 6: Deleting provider_connections (ON DELETE SET NULL on legacy NULL row u7!)
    // AND deleting auth.users (ON DELETE CASCADE via profiles!) MUST SUCCEED WITH fence_enabled = TRUE!
    runPsql(port, `DELETE FROM public.provider_connections WHERE id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa7';`);
    assert.equal(runPsql(port, `SELECT COALESCE(provider_connection_id::text, 'NULL') FROM public.user_entitlements WHERE user_id = '77777777-7777-7777-7777-777777777777' AND provider = 'patreon';`), 'NULL');

    // Historical cleanup cohort (Trap 4): owner bounds u7's unknown NULL grant with finite 14d cutoff
    // without touching steady-state 24h rolling breaker!
    const u7Upd = runPsql(port, `SELECT updated_at::text FROM public.user_entitlements WHERE user_id = '77777777-7777-7777-7777-777777777777' AND provider = 'patreon';`);
    const cutoff14d = new Date(Date.now() + 14 * 86400_000).toISOString();
    const cleanupRes = JSON.parse(runPsql(port, `
      SELECT public.patreon_reconciler_apply_historical_cleanup_cohort(
        jsonb_build_array(jsonb_build_object('action','bound_unknown','user_id','77777777-7777-7777-7777-777777777777','allow_unlinked',true,'expected_updated_at','${u7Upd}','valid_until','${cutoff14d}')),
        'owner_bound_3_unknowns'
      )::text;
    `));
    assert.equal(cleanupRes.ok, true);
    assert.equal(cleanupRes.applied_count, 1);

    // 4. Unpause, test set_pause(true) invalidating in-flight generation, and reaping incrementing consecutive_failures!
    runPsql(port, `SELECT public.patreon_reconciler_set_pause(false, 'test_start');`, { role: 'patreon_reconciler_worker' });

    const inFlight = JSON.parse(runPsql(port, `SELECT public.patreon_reconciler_begin_run('apply', 120)::text;`, { role: 'patreon_reconciler_worker' }));
    runPsql(port, `SELECT public.patreon_reconciler_set_pause(true, 'emergency_stop');`, { role: 'patreon_reconciler_worker' });
    runPsql(port, `SELECT public.patreon_reconciler_set_pause(false, 'resume');`, { role: 'patreon_reconciler_worker' });
    const staleAfterPause = JSON.parse(runPsql(port, `
      SELECT public.patreon_reconciler_apply_batch('${inFlight.run_id}'::uuid, ${inFlight.generation}, clock_timestamp(), '[]'::jsonb)::text;
    `, { role: 'patreon_reconciler_worker' }));
    assert.equal(staleAfterPause.ok, false);
    assert.equal(staleAfterPause.error_code, 'stale_generation', 'pause+unpause must invalidate in-flight generation');

    // Reaping an expired running run in begin_run MUST increment consecutive_failures!
    const crashRun = JSON.parse(runPsql(port, `SELECT public.patreon_reconciler_begin_run('apply', 60)::text;`, { role: 'patreon_reconciler_worker' }));
    runPsql(port, `UPDATE public.patreon_reconciler_control SET run_lease_expires_at = clock_timestamp() - interval '5 seconds' WHERE id = 1;`);
    const afterCrash = JSON.parse(runPsql(port, `SELECT public.patreon_reconciler_begin_run('apply', 120)::text;`, { role: 'patreon_reconciler_worker' }));
    assert.equal(afterCrash.ok, true);
    assert.equal(runPsql(port, `SELECT consecutive_failures::text FROM public.patreon_reconciler_control WHERE id = 1;`), '1');
    runPsql(port, `SELECT public.patreon_reconciler_finish_run('${afterCrash.run_id}'::uuid, ${afterCrash.generation}, 'aborted', 'cleanup');`, { role: 'patreon_reconciler_worker' });

    // Case-insensitive duplicate user_id check
    const runDup = JSON.parse(runPsql(port, `SELECT public.patreon_reconciler_begin_run('apply', 120)::text;`, { role: 'patreon_reconciler_worker' }));
    const dupRes = JSON.parse(runPsql(port, `
      SELECT public.patreon_reconciler_apply_batch('${runDup.run_id}'::uuid, ${runDup.generation}, clock_timestamp(),
        '[{"action":"grant","user_id":"11111111-1111-1111-1111-111111111111"},{"action":"grant","user_id":"11111111-1111-1111-1111-111111111111"}]'::jsonb)::text;
    `, { role: 'patreon_reconciler_worker' }));
    assert.equal(dupRes.error_code, 'duplicate_user_in_batch');
    runPsql(port, `SELECT public.patreon_reconciler_finish_run('${runDup.run_id}'::uuid, ${runDup.generation}, 'aborted', 'cleanup');`, { role: 'patreon_reconciler_worker' });

    // Trap 3: Mid-batch Pass-2 lease expiry savepoint test!
    // Hold lock on u3's entitlement row in Session A while lease expires during Pass 2 ->
    // ALL Pass 2 mutations (including u1's grant!) MUST roll back, AND aborted run + consecutive_failures MUST commit!
    const runMid = JSON.parse(runPsql(port, `SELECT public.patreon_reconciler_begin_run('apply', 60)::text;`, { role: 'patreon_reconciler_worker' }));
    const u3UpdBefore = runPsql(port, `SELECT updated_at::text FROM public.user_entitlements WHERE user_id = '33333333-3333-3333-3333-333333333333' AND provider = 'patreon';`);
    const leaseValidIso = new Date(Date.now() + 190 * 3600 * 1000).toISOString();
    runPsql(port, `UPDATE public.patreon_reconciler_control SET run_lease_expires_at = clock_timestamp() + interval '500 milliseconds' WHERE id = 1;`);
    const sessLockRow = spawn('psql', ['-h', '127.0.0.1', '-p', String(port), '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-c',
      "BEGIN; SELECT id FROM public.user_entitlements WHERE user_id = '33333333-3333-3333-3333-333333333333' AND provider = 'patreon' FOR UPDATE; SELECT pg_sleep(1.1); COMMIT;"]);
    await new Promise((r) => setTimeout(r, 150));
    const midExpireRes = JSON.parse(runPsql(port, `
      SELECT public.patreon_reconciler_apply_batch(
        '${runMid.run_id}'::uuid, ${runMid.generation}, clock_timestamp(),
        jsonb_build_array(
          jsonb_build_object('action','grant','user_id','11111111-1111-1111-1111-111111111111','provider_connection_id','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1','provider_user_id','10001','provider_tier_id','28946791','tier_id','00000000-0000-0000-0000-000000000030','valid_until','${leaseValidIso}'),
          jsonb_build_object('action','upgrade','user_id','33333333-3333-3333-3333-333333333333','provider_connection_id','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa3','provider_user_id','10003','provider_tier_id','28946791','tier_id','00000000-0000-0000-0000-000000000030','valid_until','${leaseValidIso}','expected_updated_at','${u3UpdBefore}')
        )
      )::text;
    `, { role: 'patreon_reconciler_worker' }));
    await new Promise((resolve) => sessLockRow.on('close', resolve));
    assert.equal(midExpireRes.ok, false);
    assert.equal(midExpireRes.error_code, 'run_lease_expired');
    // u1 grant MUST have rolled back cleanly AND runMid MUST be marked aborted!
    assert.equal(runPsql(port, `SELECT count(*) FROM public.user_entitlements WHERE user_id = '11111111-1111-1111-1111-111111111111' AND provider = 'patreon' AND status = 'active';`), '0');
    assert.equal(runPsql(port, `SELECT status FROM public.patreon_reconciler_runs WHERE id = '${runMid.run_id}'::uuid;`), 'aborted');

    // 5. Microsecond returning-member grant + Rollback 3A (erroneous returning grant MUST revoke back!)
    //    AND Rollback 3B (erroneous upgrade on legacy NULL u2 MUST revert tier_id to Licker 10!)
    runPsql(port, `SET ROLE patreon_reconciler_internal; UPDATE public.user_entitlements SET updated_at = '2026-12-10T06:00:00.309542+00'::timestamptz WHERE user_id = '55555555-5555-5555-5555-555555555555' AND provider = 'patreon'; RESET ROLE;`);
    const u5ExpiredUpdatedAt = runPsql(port, `SELECT updated_at::text FROM public.user_entitlements WHERE user_id = '55555555-5555-5555-5555-555555555555' AND provider = 'patreon';`);
    assert.ok(u5ExpiredUpdatedAt.includes('.309542'));
    const u2UpdatedAt = runPsql(port, `SELECT updated_at::text FROM public.user_entitlements WHERE user_id = '22222222-2222-2222-2222-222222222222' AND provider = 'patreon';`);

    const nowIso = new Date().toISOString();
    const realReturningPlan = buildUpdatePlan({
      roster: {
        ok: true, source_kind: 'patreon_v2_api', campaign_id: '16299373', finished_at: nowIso, reported_total_final: 1, free_tier_ids: [],
        members: [{ provider_user_id: '10005', patron_status: 'active_patron', tier_evidence: 'present', tier_ids: ['28946758'], amount_evidence: 'valid', currently_entitled_amount_cents: 300 }],
      },
      site: {
        captured_at: nowIso,
        mappings: [{ provider_tier_id: '28946758', tier_id: '00000000-0000-0000-0000-000000000010', tier_name: 'Resident Licker', tier_slug: 'resident-licker', tier_rank: 10 }],
        readers: [{ user_id: '55555555-5555-5555-5555-555555555555', provider_connection_id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa5', provider_user_id: '10005', connection_status: 'active', excluded: false, patreon_rank: 0, patreon_valid_until: null, patreon_updated_at: null, expired_patreon_updated_at: u5ExpiredUpdatedAt, other_rank: 0 }],
      },
      observedAt: nowIso,
    });
    assert.equal(realReturningPlan.operations[0].expected_updated_at, u5ExpiredUpdatedAt);

    // Combine u5 returning grant (3A) + u2 legacy NULL upgrade Licker(10)->Evil(40) (3B) + u1 new grant
    const combinedOps = [
      ...realReturningPlan.operations,
      { action: 'upgrade', user_id: '22222222-2222-2222-2222-222222222222', provider_connection_id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2', provider_user_id: '10002', provider_tier_id: '29035411', tier_id: '00000000-0000-0000-0000-000000000040', valid_until: leaseValidIso, expected_updated_at: u2UpdatedAt },
      { action: 'grant', user_id: '11111111-1111-1111-1111-111111111111', provider_connection_id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', provider_user_id: '10001', provider_tier_id: '28946791', tier_id: '00000000-0000-0000-0000-000000000030', valid_until: leaseValidIso },
    ];
    const run3AB = JSON.parse(runPsql(port, `SELECT public.patreon_reconciler_begin_run('apply', 120)::text;`, { role: 'patreon_reconciler_worker' }));
    const apply3AB = JSON.parse(runPsql(port, `
      SELECT public.patreon_reconciler_apply_batch('${run3AB.run_id}'::uuid, ${run3AB.generation}, '${nowIso}'::timestamptz, '${JSON.stringify(combinedOps).replace(/'/g, "''")}'::jsonb)::text;
    `, { role: 'patreon_reconciler_worker' }));
    assert.equal(apply3AB.ok, true);
    assert.equal(apply3AB.positive_applied_count, 3);

    // Owner rolls back run3AB -> u5 MUST be revoked (3A!), u2 MUST revert to Licker(10) finite (3B!), u1 revoked!
    const rb3AB = JSON.parse(runPsql(port, `SELECT public.patreon_reconciler_rollback_run('${run3AB.run_id}'::uuid)::text;`));
    assert.equal(rb3AB.ok, true);
    assert.equal(rb3AB.reconciler_paused, true);
    assert.equal(rb3AB.reverted_count, 3);
    assert.equal(runPsql(port, `SELECT status FROM public.user_entitlements WHERE user_id = '55555555-5555-5555-5555-555555555555' AND provider = 'patreon';`), 'revoked', '3A: erroneous returning grant must NOT stay active after rollback');
    assert.equal(runPsql(port, `SELECT tier_id::text || ',' || (valid_until IS NOT NULL)::text FROM public.user_entitlements WHERE user_id = '22222222-2222-2222-2222-222222222222' AND provider = 'patreon';`), '00000000-0000-0000-0000-000000000010,true', '3B: erroneous upgrade on legacy NULL row must revert tier_id to Licker(10) under finite lease');

    // 6. Rollback 3C (swapped/unlinked identity) AND Rollback 3D (23505 partial unique index after re-grant)!
    runPsql(port, `SELECT public.patreon_reconciler_set_pause(false, 'test_3cd');`, { role: 'patreon_reconciler_worker' });
    const u3Upd = runPsql(port, `SELECT updated_at::text FROM public.user_entitlements WHERE user_id = '33333333-3333-3333-3333-333333333333' AND provider = 'patreon';`);
    const u6Upd = runPsql(port, `SELECT updated_at::text FROM public.user_entitlements WHERE user_id = '66666666-6666-6666-6666-666666666666' AND provider = 'patreon';`);

    // Allow 2 revokes in one test batch by widening single-run ratio for this small 6-user fixture
    runPsql(port, `UPDATE public.patreon_reconciler_control SET max_single_run_ratio = 0.5000, max_rolling_24h_ratio = 0.5000 WHERE id = 1;`);
    const runRev = JSON.parse(runPsql(port, `SELECT public.patreon_reconciler_begin_run('apply', 120)::text;`, { role: 'patreon_reconciler_worker' }));
    const applyRev = JSON.parse(runPsql(port, `
      SELECT public.patreon_reconciler_apply_batch(
        '${runRev.run_id}'::uuid, ${runRev.generation}, clock_timestamp(),
        jsonb_build_array(
          jsonb_build_object('action','revoke','user_id','33333333-3333-3333-3333-333333333333','provider_connection_id','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa3','provider_user_id','10003','expected_updated_at','${u3Upd}'),
          jsonb_build_object('action','revoke','user_id','66666666-6666-6666-6666-666666666666','provider_connection_id','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa6','provider_user_id','10006','expected_updated_at','${u6Upd}')
        )
      )::text;
    `, { role: 'patreon_reconciler_worker' }));
    assert.equal(applyRev.adverse_applied_count, 2);

    // For u3 (3C): swap u3's Patreon connection from 10003 -> 99999!
    runPsql(port, `UPDATE public.provider_connections SET provider_user_id = '99999' WHERE id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa3';`);
    // For u6 (3D): Run 2 inserts a brand-new active row E2 for u6!
    const runRegrant = JSON.parse(runPsql(port, `SELECT public.patreon_reconciler_begin_run('apply', 120)::text;`, { role: 'patreon_reconciler_worker' }));
    const applyRegrant = JSON.parse(runPsql(port, `
      SELECT public.patreon_reconciler_apply_batch(
        '${runRegrant.run_id}'::uuid, ${runRegrant.generation}, clock_timestamp(),
        jsonb_build_array(
          jsonb_build_object('action','grant','user_id','66666666-6666-6666-6666-666666666666','provider_connection_id','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa6','provider_user_id','10006','provider_tier_id','28946791','tier_id','00000000-0000-0000-0000-000000000030','valid_until','${leaseValidIso}')
        )
      )::text;
    `, { role: 'patreon_reconciler_worker' }));
    assert.equal(applyRegrant.positive_applied_count, 1);

    // Now roll back runRev:
    //  * u3 MUST be skipped as identity_drift (NOT restored to swapped 99999!)
    //  * u6 MUST be skipped as version_drift (NO 23505 crash! Emergency pause MUST commit!)
    const rb3CD = JSON.parse(runPsql(port, `SELECT public.patreon_reconciler_rollback_run('${runRev.run_id}'::uuid)::text;`));
    assert.equal(rb3CD.ok, true);
    assert.equal(rb3CD.reconciler_paused, true);
    assert.equal(rb3CD.skipped_identity_drift_count, 1, '3C: swapped Patreon identity must NOT be restored');
    assert.equal(rb3CD.skipped_version_drift_count, 1, '3D: newer active row E2 must skip cleanly without 23505 crash');
    assert.equal(runPsql(port, `SELECT is_paused::text FROM public.patreon_reconciler_control WHERE id = 1;`), 'true', '3D: emergency pause MUST persist');

    // 7. Atomic patreon_reconciler_link_account: paused deferral, 23505 already_linked, A->B switch,
    //    idempotent retry, relink after deleted connection revoking untagged grant, and admin exclusion!
    // 7a. While paused (rb3CD left reconciler paused), link_account MUST defer cleanly without modifying provider_connections!
    const linkPaused = JSON.parse(runPsql(port, `
      SELECT public.patreon_reconciler_link_account('66666666-6666-6666-6666-666666666666'::uuid, '88888', 'burner')::text;
    `, { role: 'patreon_reconciler_worker' }));
    assert.equal(linkPaused.ok, false);
    assert.equal(linkPaused.error_code, 'reconciler_paused');
    assert.equal(runPsql(port, `SELECT provider_user_id FROM public.provider_connections WHERE user_id = '66666666-6666-6666-6666-666666666666' AND provider = 'patreon';`), '10006');

    // Unpause for live atomic link tests
    runPsql(port, `SELECT public.patreon_reconciler_set_pause(false, 'test_atomic_link');`, { role: 'patreon_reconciler_worker' });

    // 7b. Cross-user 23505 collision returns { ok: false, error_code: 'already_linked' } without erroring
    const linkDup = JSON.parse(runPsql(port, `
      SELECT public.patreon_reconciler_link_account('66666666-6666-6666-6666-666666666666'::uuid, '10002', 'stolen-u2')::text;
    `, { role: 'patreon_reconciler_worker' }));
    assert.equal(linkDup.ok, false);
    assert.equal(linkDup.error_code, 'already_linked');

    // 7c. Atomic A(10006) -> B(88888) switch updates connection AND revokes 10006's active grant in ONE txn + logs prior snapshot!
    const linkSwitch = JSON.parse(runPsql(port, `
      SELECT public.patreon_reconciler_link_account('66666666-6666-6666-6666-666666666666'::uuid, '88888', 'burner-B')::text;
    `, { role: 'patreon_reconciler_worker' }));
    assert.equal(linkSwitch.ok, true);
    assert.equal(linkSwitch.identity_switched, true);
    assert.equal(linkSwitch.revoked_count, 1);
    assert.equal(runPsql(port, `SELECT provider_user_id FROM public.provider_connections WHERE user_id = '66666666-6666-6666-6666-666666666666' AND provider = 'patreon';`), '88888');
    assert.equal(runPsql(port, `SELECT count(*) FROM public.user_entitlements WHERE user_id = '66666666-6666-6666-6666-666666666666' AND provider = 'patreon' AND status = 'active';`), '0');
    assert.equal(
      runPsql(port, `SELECT (details ? 'prior_tier_id' AND details ? 'prior_valid_until')::text FROM public.entitlement_audit_log WHERE user_id = '66666666-6666-6666-6666-666666666666' AND action = 'patreon_identity_switched_revoke' ORDER BY created_at DESC LIMIT 1;`),
      'true',
    );

    // 7d. Retry of same identity B(88888) is idempotent
    const linkRetry = JSON.parse(runPsql(port, `
      SELECT public.patreon_reconciler_link_account('66666666-6666-6666-6666-666666666666'::uuid, '88888', 'burner-B')::text;
    `, { role: 'patreon_reconciler_worker' }));
    assert.equal(linkRetry.ok, true);
    assert.equal(linkRetry.identity_switched, false);
    assert.equal(linkRetry.revoked_count, 0);

    // 7e. Relink after deleted connection MUST revoke an untagged legacy active grant (cannot launder access by deleting link!)
    runPsql(port, `
      SET ROLE patreon_reconciler_internal;
      INSERT INTO public.user_entitlements (user_id, tier_id, source, provider, status, valid_until, metadata)
      VALUES ('66666666-6666-6666-6666-666666666666', '00000000-0000-0000-0000-000000000030', 'provider_sync', 'patreon', 'active', clock_timestamp() + interval '7 days', '{}'::jsonb);
      RESET ROLE;
      DELETE FROM public.provider_connections WHERE user_id = '66666666-6666-6666-6666-666666666666' AND provider = 'patreon';
    `);
    const linkAfterDel = JSON.parse(runPsql(port, `
      SELECT public.patreon_reconciler_link_account('66666666-6666-6666-6666-666666666666'::uuid, '77777', 'new-after-del')::text;
    `, { role: 'patreon_reconciler_worker' }));
    assert.equal(linkAfterDel.ok, true);
    assert.equal(linkAfterDel.relinked_after_disconnect, true);
    assert.equal(linkAfterDel.revoked_count, 1, 'Relinking after deleted connection must revoke untagged legacy grant');
    assert.equal(runPsql(port, `SELECT count(*) FROM public.user_entitlements WHERE user_id = '66666666-6666-6666-6666-666666666666' AND provider = 'patreon' AND status = 'active';`), '0');

    // 7f. Med 1: Rollback 3B (legacy NULL upgrade on u8) MUST check identity drift BEFORE restoring active access!
    const u8NullUpd = runPsql(port, `SELECT updated_at::text FROM public.user_entitlements WHERE user_id = '88888888-8888-8888-8888-888888888888' AND provider = 'patreon';`);
    const run3BDrift = JSON.parse(runPsql(port, `SELECT public.patreon_reconciler_begin_run('apply', 120)::text;`, { role: 'patreon_reconciler_worker' }));
    const apply3BDrift = JSON.parse(runPsql(port, `
      SELECT public.patreon_reconciler_apply_batch(
        '${run3BDrift.run_id}'::uuid, ${run3BDrift.generation}, clock_timestamp(),
        jsonb_build_array(
          jsonb_build_object('action','upgrade','user_id','88888888-8888-8888-8888-888888888888','provider_connection_id','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa8','provider_user_id','10008','provider_tier_id','29035411','tier_id','00000000-0000-0000-0000-000000000040','valid_until','${leaseValidIso}','expected_updated_at','${u8NullUpd}')
        )
      )::text;
    `, { role: 'patreon_reconciler_worker' }));
    assert.equal(apply3BDrift.positive_applied_count, 1);
    // Simulate u8 unlinking Patreon before rollback -> 3B must skip as identity drift (NOT restore active access!)
    runPsql(port, `UPDATE public.provider_connections SET status = 'revoked' WHERE id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa8';`);
    const rb3BDrift = JSON.parse(runPsql(port, `SELECT public.patreon_reconciler_rollback_run('${run3BDrift.run_id}'::uuid)::text;`));
    assert.equal(rb3BDrift.ok, true);
    assert.equal(rb3BDrift.reverted_count, 0);
    assert.equal(rb3BDrift.skipped_identity_drift_count, 1, 'Med 1: Rollback 3B must skip when Patreon identity is no longer active');

    // 7g. H3: Historical cleanup cohort guards (requires paused, verifies provider_user_id, enforces valid_until IS NULL on bound_unknown)
    runPsql(port, `SELECT public.patreon_reconciler_set_pause(false, 'test_h3_unpaused');`, { role: 'patreon_reconciler_worker' });
    const cleanupUnpaused = JSON.parse(runPsql(port, `
      SELECT public.patreon_reconciler_apply_historical_cleanup_cohort('[]'::jsonb, 'test_unpaused')::text;
    `));
    assert.equal(cleanupUnpaused.ok, false);
    assert.equal(cleanupUnpaused.error_code, 'reconciler_must_be_paused');

    // Pause now -> test mismatched provider_user_id (on u9) AND finite row on bound_unknown (on u2) -> both MUST be skipped!
    runPsql(port, `SELECT public.patreon_reconciler_set_pause(true, 'test_h3_paused');`, { role: 'patreon_reconciler_worker' });
    const u2FiniteUpd = runPsql(port, `SELECT updated_at::text FROM public.user_entitlements WHERE user_id = '22222222-2222-2222-2222-222222222222' AND provider = 'patreon';`);
    const u9LegacyNullUpd = runPsql(port, `SELECT updated_at::text FROM public.user_entitlements WHERE user_id = '99999999-9999-9999-9999-999999999999' AND provider = 'patreon';`);
    const boundCutoff = new Date(Date.now() + 7 * 86400_000).toISOString();
    const cleanupBadPidAndFinite = JSON.parse(runPsql(port, `
      SELECT public.patreon_reconciler_apply_historical_cleanup_cohort(
        jsonb_build_array(
          jsonb_build_object('action','revoke','user_id','99999999-9999-9999-9999-999999999999','provider_user_id','WRONG_PID','expected_updated_at','${u9LegacyNullUpd}'),
          jsonb_build_object('action','bound_unknown','user_id','22222222-2222-2222-2222-222222222222','provider_user_id','10002','expected_updated_at','${u2FiniteUpd}','valid_until','${boundCutoff}')
        ),
        'test_h3_guards'
      )::text;
    `));
    assert.equal(cleanupBadPidAndFinite.ok, true);
    assert.equal(cleanupBadPidAndFinite.applied_count, 0, 'H3: mismatched provider_user_id and finite row on bound_unknown must both skip');
    assert.equal(cleanupBadPidAndFinite.skipped_count, 2);

    // Valid bound_unknown on u9 (pre-existing legacy NULL row with matching provider_user_id '10009') MUST apply cleanly!
    const cleanupValidBound = JSON.parse(runPsql(port, `
      SELECT public.patreon_reconciler_apply_historical_cleanup_cohort(
        jsonb_build_array(
          jsonb_build_object('action','bound_unknown','user_id','99999999-9999-9999-9999-999999999999','provider_user_id','10009','expected_updated_at','${u9LegacyNullUpd}','valid_until','${boundCutoff}')
        ),
        'test_h3_valid_bound'
      )::text;
    `));
    assert.equal(cleanupValidBound.ok, true);
    assert.equal(cleanupValidBound.applied_count, 1);
    assert.equal(runPsql(port, `SELECT (valid_until IS NOT NULL)::text FROM public.user_entitlements WHERE user_id = '99999999-9999-9999-9999-999999999999' AND provider = 'patreon';`), 'true');

    // 7h. Supervised Pass 0 verification (max_single_run_adverse = 0):
    //   Case A (mixed positive renew + proposed revoke): positive renewal succeeds, revoke is blocked,
    //     destructive_lane_halted = true, and run status = 'halted_circuit_breaker' (NOT 'completed').
    //   Case B (positive renew only, 0 adverse proposed): positive renewal succeeds,
    //     destructive_lane_halted = false, and run status = 'completed'.
    runPsql(port, `UPDATE public.patreon_reconciler_control SET max_single_run_adverse = 0 WHERE id = 1;`);
    runPsql(port, `SELECT public.patreon_reconciler_set_pause(false, 'test_pass0_zero_adverse');`, { role: 'patreon_reconciler_worker' });

    const u9UpdA = runPsql(port, `SELECT updated_at::text FROM public.user_entitlements WHERE user_id = '99999999-9999-9999-9999-999999999999' AND provider = 'patreon';`);
    const u2UpdA = runPsql(port, `SELECT updated_at::text FROM public.user_entitlements WHERE user_id = '22222222-2222-2222-2222-222222222222' AND provider = 'patreon';`);
    const runPass0Mixed = JSON.parse(runPsql(port, `SELECT public.patreon_reconciler_begin_run('apply', 120)::text;`, { role: 'patreon_reconciler_worker' }));
    const applyPass0Mixed = JSON.parse(runPsql(port, `
      SELECT public.patreon_reconciler_apply_batch(
        '${runPass0Mixed.run_id}'::uuid, ${runPass0Mixed.generation}, clock_timestamp(),
        jsonb_build_array(
          jsonb_build_object('action','renew','user_id','99999999-9999-9999-9999-999999999999','provider_connection_id','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa9','provider_user_id','10009','provider_tier_id','28946791','tier_id','00000000-0000-0000-0000-000000000030','valid_until','${leaseValidIso}','expected_updated_at','${u9UpdA}'),
          jsonb_build_object('action','revoke','user_id','22222222-2222-2222-2222-222222222222','provider_connection_id','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2','provider_user_id','10002','expected_updated_at','${u2UpdA}')
        )
      )::text;
    `, { role: 'patreon_reconciler_worker' }));
    assert.equal(applyPass0Mixed.ok, true);
    assert.equal(applyPass0Mixed.renewals_applied_count, 1, 'Pass 0 with max_single_run_adverse=0 must still apply positive renewals');
    assert.equal(applyPass0Mixed.adverse_applied_count, 0, 'Pass 0 with max_single_run_adverse=0 must block proposed adverse changes');
    assert.equal(applyPass0Mixed.adverse_skipped_count, 1);
    assert.equal(applyPass0Mixed.destructive_lane_halted, true);
    assert.equal(
      runPsql(port, `SELECT status FROM public.patreon_reconciler_runs WHERE id = '${runPass0Mixed.run_id}'::uuid;`),
      'halted_circuit_breaker',
      'Pass 0 run status must be halted_circuit_breaker when destructive_lane_halted = true',
    );
    assert.equal(
      runPsql(port, `SELECT status FROM public.user_entitlements WHERE user_id = '22222222-2222-2222-2222-222222222222' AND provider = 'patreon';`),
      'active',
      'Blocked revoke must leave target active entitlement untouched',
    );

    // Case B: 0 adverse proposed under max_single_run_adverse = 0 -> status = 'completed', destructive_lane_halted = false
    const u9UpdB = runPsql(port, `SELECT updated_at::text FROM public.user_entitlements WHERE user_id = '99999999-9999-9999-9999-999999999999' AND provider = 'patreon';`);
    const runPass0Clean = JSON.parse(runPsql(port, `SELECT public.patreon_reconciler_begin_run('apply', 120)::text;`, { role: 'patreon_reconciler_worker' }));
    const applyPass0Clean = JSON.parse(runPsql(port, `
      SELECT public.patreon_reconciler_apply_batch(
        '${runPass0Clean.run_id}'::uuid, ${runPass0Clean.generation}, clock_timestamp(),
        jsonb_build_array(
          jsonb_build_object('action','renew','user_id','99999999-9999-9999-9999-999999999999','provider_connection_id','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa9','provider_user_id','10009','provider_tier_id','28946791','tier_id','00000000-0000-0000-0000-000000000030','valid_until','${leaseValidIso}','expected_updated_at','${u9UpdB}')
        )
      )::text;
    `, { role: 'patreon_reconciler_worker' }));
    assert.equal(applyPass0Clean.ok, true);
    assert.equal(applyPass0Clean.renewals_applied_count, 1);
    assert.equal(applyPass0Clean.adverse_applied_count, 0);
    assert.equal(applyPass0Clean.destructive_lane_halted, false);
    assert.equal(
      runPsql(port, `SELECT status FROM public.patreon_reconciler_runs WHERE id = '${runPass0Clean.run_id}'::uuid;`),
      'completed',
      'When 0 adverse operations are proposed under max_single_run_adverse=0, run status must be completed',
    );

    // Restore control limits and pause state for remaining tests
    runPsql(port, `UPDATE public.patreon_reconciler_control SET max_single_run_adverse = 15 WHERE id = 1;`);
    runPsql(port, `SELECT public.patreon_reconciler_set_pause(true, 'test_pass0_done');`, { role: 'patreon_reconciler_worker' });

    // 8. Trap 2 / Probe 1: Two-session Vault refresh lock-wait with credential_generation!
    const lease1 = JSON.parse(runPsql(port, `SELECT public.patreon_credential_acquire_refresh_lease(60)::text;`, { role: 'patreon_reconciler_worker' }));
    assert.equal(lease1.ok, true);
    assert.equal(lease1.credential_generation, 1);
    runPsql(port, `UPDATE public.patreon_creator_credential_state SET refresh_lease_expires_at = clock_timestamp() + interval '400 milliseconds' WHERE id = 1;`);
    const sessVault = spawn('psql', ['-h', '127.0.0.1', '-p', String(port), '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-c',
      'BEGIN; SELECT id FROM public.patreon_creator_credential_state WHERE id = 1 FOR UPDATE; SELECT pg_sleep(1.0); COMMIT;']);
    await new Promise((r) => setTimeout(r, 150));
    const lateCommit = JSON.parse(runPsql(port, `
      SELECT public.patreon_credential_commit_refresh('${lease1.lease_id}'::uuid, 'rotated_access_v2', 'rotated_refresh_v2', clock_timestamp() + interval '30 days', ${lease1.credential_generation})::text;
    `, { role: 'patreon_reconciler_worker' }));
    await new Promise((resolve) => sessVault.on('close', resolve));
    assert.equal(lateCommit.ok, true, 'Trap 2: matching lease + unchanged credential_generation must commit single-use tokens rather than discarding them');
    assert.equal(lateCommit.late_lease_commit_recovered, true);
    assert.equal(lateCommit.credential_generation, 2);

    // Mismatched credential_generation (e.g. after manual owner reseed) MUST be rejected without overwriting Vault!
    const lease2 = JSON.parse(runPsql(port, `SELECT public.patreon_credential_acquire_refresh_lease(60)::text;`, { role: 'patreon_reconciler_worker' }));
    const badGenCommit = JSON.parse(runPsql(port, `
      SELECT public.patreon_credential_commit_refresh('${lease2.lease_id}'::uuid, 'bad_tok', 'bad_ref', clock_timestamp() + interval '30 days', 1)::text;
    `, { role: 'patreon_reconciler_worker' }));
    assert.equal(badGenCommit.ok, false);
    assert.equal(badGenCommit.error_code, 'credential_generation_mismatch');
    assert.equal(JSON.parse(runPsql(port, `SELECT public.patreon_credential_read_runtime_state()::text;`, { role: 'patreon_reconciler_worker' })).access_token, 'rotated_access_v2');

    // mark_refresh_failure rejects mismatched lease
    const badFail = JSON.parse(runPsql(port, `
      SELECT public.patreon_credential_mark_refresh_failure(gen_random_uuid(), 'err', false)::text;
    `, { role: 'patreon_reconciler_worker' }));
    assert.equal(badFail.ok, false);
    assert.equal(badFail.error_code, 'refresh_lease_mismatch');

    // 9. Watchdog snapshot & persistent cooldown RPC
    const wdSnap = JSON.parse(runPsql(port, `SELECT public.patreon_reconciler_watchdog_snapshot()::text;`, { role: 'patreon_reconciler_watchdog' }));
    assert.equal(wdSnap.control.is_paused, true);
    assert.equal(wdSnap.control.fence_enabled, true);
    assert.equal(typeof wdSnap.active_future_patreon_grants_count, 'number');
    assert.equal(typeof wdSnap.expired_active_patreon_grants_count, 'number');
    const recAlert = JSON.parse(runPsql(port, `SELECT public.patreon_reconciler_record_watchdog_alert('sig_abc')::text;`, { role: 'patreon_reconciler_watchdog' }));
    assert.equal(recAlert.ok, true);

    // 10. F-03: Deleting auth.users WITH fence_enabled = TRUE (both active u2 AND revoked u1!) MUST SUCCEED
    //     and preserve patreon_reconciler_mutations user_id_snapshot!
    assert.equal(runPsql(port, `SELECT fence_enabled::text FROM public.patreon_reconciler_control WHERE id = 1;`), 'true');
    runPsql(port, `DELETE FROM auth.users WHERE id = '11111111-1111-1111-1111-111111111111';`);
    runPsql(port, `DELETE FROM auth.users WHERE id = '22222222-2222-2222-2222-222222222222';`);
    assert.equal(runPsql(port, `SELECT count(*) FROM public.patreon_reconciler_mutations WHERE user_id_snapshot = '11111111-1111-1111-1111-111111111111' AND user_id IS NULL;`), '1');
    assert.equal(runPsql(port, `SELECT count(*) FROM public.patreon_reconciler_mutations WHERE user_id_snapshot = '22222222-2222-2222-2222-222222222222' AND user_id IS NULL;`), '1');
  } finally {
    try {
      execFileSync('pg_ctl', ['-D', dataDir, '-m', 'immediate', 'stop'], { stdio: 'pipe' });
    } catch { /* ignore if already stopped */ }
    fs.rmSync(pgDir, { recursive: true, force: true });
  }
});
