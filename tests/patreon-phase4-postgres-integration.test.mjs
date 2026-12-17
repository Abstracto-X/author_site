/**
 * Real disposable local PostgreSQL integration test suite for Phase 4 migrations:
 *   - 20261211120000_patreon_reconciler_write_foundation.sql (inert install)
 *   - 20261211121000_patreon_reconciler_enable_write_fence.sql (cutover fence)
 *
 * Spins up an ephemeral local PostgreSQL cluster in os.tmpdir() on a random loopback port,
 * runs real SQL transactional, privilege, fence, expiry, rollback, Vault, and cascade tests,
 * and tears down + deletes the temp cluster on exit. ZERO production host contact.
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

test('Phase 4 disposable PostgreSQL integration: inert install, role isolation, DB-identity fence, lease expiry, DB-derived breaker, safe rollback, Vault, and cascades', async () => {
  const pgDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ea-pg-phase4-'));
  const dataDir = path.join(pgDir, 'data');
  const logFile = path.join(pgDir, 'pg.log');
  const port = await getFreePort();

  try {
    execFileSync('initdb', ['-D', dataDir, '-U', 'postgres', '--auth=trust', '--encoding=UTF8', '--no-locale'], { stdio: 'pipe', timeout: 30000 });
    execFileSync('pg_ctl', ['-D', dataDir, '-l', logFile, '-w', '-t', '20', '-o', `-h 127.0.0.1 -p ${port}`, 'start'], { stdio: 'ignore', timeout: 30000 });

    // 1. Bootstrap minimal realistic Supabase + Evil Archive schema + mock vault
    runPsql(port, `
      CREATE EXTENSION IF NOT EXISTS pgcrypto;
      CREATE SCHEMA IF NOT EXISTS auth;
      CREATE SCHEMA IF NOT EXISTS vault;

      CREATE ROLE authenticator NOLOGIN NOINHERIT;
      CREATE ROLE anon NOLOGIN;
      CREATE ROLE authenticated NOLOGIN;
      CREATE ROLE service_role NOLOGIN BYPASSRLS;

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
        status text NOT NULL DEFAULT 'active'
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
        user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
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

      GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
      GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO service_role;

      -- Enable REAL application RLS on ALL 7 existing tables (zero BYPASSRLS on patreon_reconciler_internal)!
      ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
      ALTER TABLE public.reader_access_tiers ENABLE ROW LEVEL SECURITY;
      ALTER TABLE public.provider_connections ENABLE ROW LEVEL SECURITY;
      ALTER TABLE public.provider_tier_mappings ENABLE ROW LEVEL SECURITY;
      ALTER TABLE public.user_entitlements ENABLE ROW LEVEL SECURITY;
      ALTER TABLE public.entitlement_audit_log ENABLE ROW LEVEL SECURITY;
      ALTER TABLE public.writer_test_account_tier_override ENABLE ROW LEVEL SECURITY;

      -- Seed 2 tiers, 4 users (u1 normal, u2 legacy NULL, u3 finite valid, u4 admin, u5 boosty/manual)
      INSERT INTO public.reader_access_tiers (id, slug, name, tier_rank) VALUES
        ('00000000-0000-0000-0000-000000000010', 'resident-licker', 'Resident Licker', 10),
        ('00000000-0000-0000-0000-000000000030', 'resident-nemesis', 'Resident Nemesis', 30);
      INSERT INTO public.provider_tier_mappings (provider, provider_tier_id, tier_id) VALUES
        ('patreon', '28946758', '00000000-0000-0000-0000-000000000010'),
        ('patreon', '28946791', '00000000-0000-0000-0000-000000000030');

      INSERT INTO auth.users (id) VALUES
        ('11111111-1111-1111-1111-111111111111'),
        ('22222222-2222-2222-2222-222222222222'),
        ('33333333-3333-3333-3333-333333333333'),
        ('44444444-4444-4444-4444-444444444444'),
        ('55555555-5555-5555-5555-555555555555');
      INSERT INTO public.profiles (id, role) VALUES
        ('11111111-1111-1111-1111-111111111111', 'reader'),
        ('22222222-2222-2222-2222-222222222222', 'reader'),
        ('33333333-3333-3333-3333-333333333333', 'reader'),
        ('44444444-4444-4444-4444-444444444444', 'admin'),
        ('55555555-5555-5555-5555-555555555555', 'reader');

      INSERT INTO public.provider_connections (id, user_id, provider, provider_user_id, status) VALUES
        ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', '11111111-1111-1111-1111-111111111111', 'patreon', '10001', 'active'),
        ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2', '22222222-2222-2222-2222-222222222222', 'patreon', '10002', 'active'),
        ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa3', '33333333-3333-3333-3333-333333333333', 'patreon', '10003', 'active'),
        ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa4', '44444444-4444-4444-4444-444444444444', 'patreon', '10004', 'active'),
        ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa5', '55555555-5555-5555-5555-555555555555', 'patreon', '10005', 'active');

      -- u2 has legacy NULL Patreon grant; u3 has finite future Patreon grant + independent manual grant;
      -- u5 is a returning member with status='active' but valid_until = yesterday (expired)!
      INSERT INTO public.user_entitlements (user_id, tier_id, source, provider, provider_connection_id, status, valid_until) VALUES
        ('22222222-2222-2222-2222-222222222222', '00000000-0000-0000-0000-000000000030', 'provider', 'patreon', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2', 'active', NULL),
        ('33333333-3333-3333-3333-333333333333', '00000000-0000-0000-0000-000000000010', 'provider', 'patreon', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa3', 'active', now() + interval '5 days'),
        ('33333333-3333-3333-3333-333333333333', '00000000-0000-0000-0000-000000000030', 'manual', NULL, NULL, 'active', now() + interval '30 days'),
        ('55555555-5555-5555-5555-555555555555', '00000000-0000-0000-0000-000000000030', 'provider', 'patreon', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa5', 'active', now() - interval '1 day');

      -- Seed initial Vault tokens
      SELECT vault.create_secret('initial_access_tok', 'patreon_creator_access_token');
      SELECT vault.create_secret('initial_refresh_tok', 'patreon_creator_refresh_token');
    `);

    // 2. Apply Migration 1 (INERT INFRASTRUCTURE)
    runPsqlFile(port, path.resolve('supabase/migrations/20261211120000_patreon_reconciler_write_foundation.sql'));

    // Verify inert install: is_paused = true, fence_enabled = false, legacy service_role write STILL works!
    const ctrlState = runPsql(port, `SELECT is_paused || ',' || fence_enabled FROM public.patreon_reconciler_control WHERE id = 1;`);
    assert.equal(ctrlState, 'true,false');

    runPsql(port, `
      INSERT INTO public.user_entitlements (user_id, tier_id, source, provider, status, valid_until)
      VALUES ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-000000000010', 'provider', 'patreon', 'revoked', now());
    `, { role: 'service_role' });

    // Verify strict role isolation: service_role, authenticated, anon CANNOT read control/ledger OR execute worker RPCs!
    for (const r of ['anon', 'authenticated', 'service_role']) {
      const err1 = runPsql(port, `SELECT * FROM public.patreon_reconciler_control;`, { role: r, expectError: true });
      assert.match(err1, /permission denied/i, `${r} must not read patreon_reconciler_control`);
      const err2 = runPsql(port, `SELECT public.patreon_reconciler_begin_run('apply', 120);`, { role: r, expectError: true });
      assert.match(err2, /permission denied/i, `${r} must not execute patreon_reconciler_begin_run`);
    }

    // 3. Apply Migration 2 (ENABLE WRITE FENCE)
    runPsqlFile(port, path.resolve('supabase/migrations/20261211121000_patreon_reconciler_enable_write_fence.sql'));

    // Verify DB-identity fence blocks service_role on INSERT, GUC spoof, OLD.provider->manual, AND manual->NEW.provider='patreon'!
    const fenceErr1 = runPsql(port, `
      SET LOCAL app.patreon_reconciler_authorized = 'true';
      INSERT INTO public.user_entitlements (user_id, tier_id, source, provider, status, valid_until)
      VALUES ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-000000000010', 'provider', 'patreon', 'active', now() + interval '8 days');
    `, { role: 'service_role', expectError: true });
    assert.match(fenceErr1, /patreon_entitlement_write_fenced/i);

    const fenceErrOld = runPsql(port, `
      UPDATE public.user_entitlements SET provider = 'manual'
      WHERE user_id = '22222222-2222-2222-2222-222222222222' AND provider = 'patreon';
    `, { role: 'service_role', expectError: true });
    assert.match(fenceErrOld, /patreon_entitlement_write_fenced/i);

    const fenceErrNew = runPsql(port, `
      UPDATE public.user_entitlements SET provider = 'patreon'
      WHERE user_id = '33333333-3333-3333-3333-333333333333' AND source = 'manual';
    `, { role: 'service_role', expectError: true });
    assert.match(fenceErrNew, /patreon_entitlement_write_fenced/i);

    // Boosty / manual / access_key (provider IS NULL!) writes by service_role MUST remain completely unaffected!
    runPsql(port, `
      INSERT INTO public.user_entitlements (user_id, tier_id, source, provider, status, valid_until)
      VALUES ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-000000000010', 'provider', 'boosty_discord', 'active', now() + interval '30 days');
      INSERT INTO public.user_entitlements (user_id, tier_id, source, provider, status, valid_until)
      VALUES ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-000000000010', 'access_key', NULL, 'active', NULL);
    `, { role: 'service_role' });

    // 4. Unpause as worker, then test Agent A's EXPIRED-RUN defect reproduction!
    runPsql(port, `SELECT public.patreon_reconciler_set_pause(false, 'test_start');`, { role: 'patreon_reconciler_worker' });

    const expBegin = JSON.parse(runPsql(port, `SELECT public.patreon_reconciler_begin_run('apply', 60)::text;`, { role: 'patreon_reconciler_worker' }));
    assert.equal(expBegin.ok, true);
    // Force lease expiration in DB
    runPsql(port, `UPDATE public.patreon_reconciler_control SET run_lease_expires_at = clock_timestamp() - interval '5 seconds' WHERE id = 1;`);
    const expApply = JSON.parse(runPsql(port, `
      SELECT public.patreon_reconciler_apply_batch('${expBegin.run_id}'::uuid, ${expBegin.generation}, clock_timestamp(), '[]'::jsonb)::text;
    `, { role: 'patreon_reconciler_worker' }));
    assert.equal(expApply.ok, false);
    assert.equal(expApply.error_code, 'run_lease_expired');
    assert.equal(runPsql(port, `SELECT COALESCE(last_healthy_apply_at::text, 'NULL') FROM public.patreon_reconciler_control WHERE id = 1;`), 'NULL');

    // 5. Test stale observation & duplicate user_id rejection
    const runBad = JSON.parse(runPsql(port, `SELECT public.patreon_reconciler_begin_run('apply', 120)::text;`, { role: 'patreon_reconciler_worker' }));
    const staleRes = JSON.parse(runPsql(port, `
      SELECT public.patreon_reconciler_apply_batch('${runBad.run_id}'::uuid, ${runBad.generation}, clock_timestamp() - interval '20 minutes', '[]'::jsonb)::text;
    `, { role: 'patreon_reconciler_worker' }));
    assert.equal(staleRes.error_code, 'stale_observation');

    const dupRes = JSON.parse(runPsql(port, `
      SELECT public.patreon_reconciler_apply_batch('${runBad.run_id}'::uuid, ${runBad.generation}, clock_timestamp(),
        '[{"action":"grant","user_id":"11111111-1111-1111-1111-111111111111"},{"action":"grant","user_id":"11111111-1111-1111-1111-111111111111"}]'::jsonb)::text;
    `, { role: 'patreon_reconciler_worker' }));
    assert.equal(dupRes.error_code, 'duplicate_user_in_batch');

    // Finish runBad cleanly
    runPsql(port, `SELECT public.patreon_reconciler_finish_run('${runBad.run_id}'::uuid, ${runBad.generation}, 'aborted', 'test_cleanup');`, { role: 'patreon_reconciler_worker' });

    // Verify PostgREST authenticator can switch into BOTH narrow roles, and watchdog is strictly read-only!
    const wdSwitch = JSON.parse(runPsql(port, `
      SET ROLE authenticator;
      SET ROLE patreon_reconciler_watchdog;
      SELECT public.patreon_reconciler_watchdog_snapshot()::text;
    `));
    assert.equal(wdSwitch.control.is_paused, false);

    const wdBlockedWrite = runPsql(port, `
      SET ROLE authenticator;
      SET ROLE patreon_reconciler_watchdog;
      SELECT public.patreon_reconciler_begin_run('apply', 120);
    `, { expectError: true });
    assert.match(wdBlockedWrite, /permission denied/i, 'watchdog role must NOT execute begin_run');

    const wdBlockedCred = runPsql(port, `
      SET ROLE authenticator;
      SET ROLE patreon_reconciler_watchdog;
      SELECT public.patreon_credential_read_runtime_state();
    `, { expectError: true });
    assert.match(wdBlockedCred, /permission denied/i, 'watchdog role must NOT read credentials');

    // Verify real apply batch WITH mandatory expected_updated_at AND full application RLS enabled!
    const u2UpdatedAt = runPsql(port, `SELECT updated_at::text FROM public.user_entitlements WHERE user_id = '22222222-2222-2222-2222-222222222222' AND provider = 'patreon';`);
    const u3UpdatedAt = runPsql(port, `SELECT updated_at::text FROM public.user_entitlements WHERE user_id = '33333333-3333-3333-3333-333333333333' AND provider = 'patreon';`);

    // First verify >192h lease is rejected in SQL!
    const runOver = JSON.parse(runPsql(port, `SELECT public.patreon_reconciler_begin_run('apply', 120)::text;`, { role: 'patreon_reconciler_worker' }));
    const tooLongLeaseIso = new Date(Date.now() + 250 * 3600 * 1000).toISOString();
    const overLeaseErr = runPsql(port, `
      SELECT public.patreon_reconciler_apply_batch(
        '${runOver.run_id}'::uuid, ${runOver.generation}, clock_timestamp(),
        jsonb_build_array(jsonb_build_object('action','grant','user_id','11111111-1111-1111-1111-111111111111','provider_connection_id','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1','provider_user_id','10001','provider_tier_id','28946791','tier_id','00000000-0000-0000-0000-000000000030','valid_until','${tooLongLeaseIso}'))
      )::text;
    `, { role: 'patreon_reconciler_worker', expectError: true });
    assert.match(overLeaseErr, /lease_exceeds_max_192h/i);
    runPsql(port, `SELECT public.patreon_reconciler_finish_run('${runOver.run_id}'::uuid, ${runOver.generation}, 'aborted', 'test_cleanup');`, { role: 'patreon_reconciler_worker' });

    // Real 2-session lock-wait lease-expiry test:
    // Session A locks control row for 1.5s while lease expires in 0.4s; Session B calls apply_batch,
    // blocks on the lock, wakes up AFTER expiry, rechecks clock_timestamp() post-lock, and MUST fail with run_lease_expired!
    const runLock = JSON.parse(runPsql(port, `SELECT public.patreon_reconciler_begin_run('apply', 60)::text;`, { role: 'patreon_reconciler_worker' }));
    runPsql(port, `UPDATE public.patreon_reconciler_control SET run_lease_expires_at = clock_timestamp() + interval '400 milliseconds' WHERE id = 1;`);
    const sessA = spawn('psql', ['-h', '127.0.0.1', '-p', String(port), '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-c',
      'BEGIN; SELECT id FROM public.patreon_reconciler_control WHERE id = 1 FOR UPDATE; SELECT pg_sleep(1.2); COMMIT;']);
    await new Promise((r) => setTimeout(r, 200)); // Ensure Session A holds the row lock first
    const lockWaitApply = JSON.parse(runPsql(port, `
      SELECT public.patreon_reconciler_apply_batch('${runLock.run_id}'::uuid, ${runLock.generation}, clock_timestamp(), '[]'::jsonb)::text;
    `, { role: 'patreon_reconciler_worker' }));
    await new Promise((resolve) => sessA.on('close', resolve));
    assert.equal(lockWaitApply.ok, false);
    assert.equal(lockWaitApply.error_code, 'run_lease_expired');

    // Verify BOTH missing provider_tier_id AND mismatched (provider_tier_id, tier_id) are rejected!
    const runMapDrift = JSON.parse(runPsql(port, `SELECT public.patreon_reconciler_begin_run('apply', 120)::text;`, { role: 'patreon_reconciler_worker' }));
    const leaseValidIso = new Date(Date.now() + 190 * 3600 * 1000).toISOString();
    const missingMapErr = runPsql(port, `
      SELECT public.patreon_reconciler_apply_batch(
        '${runMapDrift.run_id}'::uuid, ${runMapDrift.generation}, clock_timestamp(),
        jsonb_build_array(jsonb_build_object('action','grant','user_id','11111111-1111-1111-1111-111111111111','provider_connection_id','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1','provider_user_id','10001','tier_id','00000000-0000-0000-0000-000000000030','valid_until','${leaseValidIso}'))
      )::text;
    `, { role: 'patreon_reconciler_worker', expectError: true });
    assert.match(missingMapErr, /missing_provider_tier_id/i, 'omitted provider_tier_id must be rejected');

    const mapDriftErr = runPsql(port, `
      SELECT public.patreon_reconciler_apply_batch(
        '${runMapDrift.run_id}'::uuid, ${runMapDrift.generation}, clock_timestamp(),
        jsonb_build_array(jsonb_build_object('action','grant','user_id','11111111-1111-1111-1111-111111111111','provider_connection_id','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1','provider_user_id','10001','provider_tier_id','28946758','tier_id','00000000-0000-0000-0000-000000000030','valid_until','${leaseValidIso}'))
      )::text;
    `, { role: 'patreon_reconciler_worker', expectError: true });
    assert.match(mapDriftErr, /unmapped_or_inactive_patreon_tier/i, 'mismatched (provider_tier_id, tier_id) pair must be rejected');
    runPsql(port, `SELECT public.patreon_reconciler_finish_run('${runMapDrift.run_id}'::uuid, ${runMapDrift.generation}, 'aborted', 'test_cleanup');`, { role: 'patreon_reconciler_worker' });

    // Agent A microsecond + returning-member reproduction through the REAL buildUpdatePlan() path!
    // Force explicit non-zero microseconds (.309542) on u5's expired active row, pass through
    // buildUpdatePlan(), and apply plan.operations directly to PostgreSQL.
    runPsql(port, `UPDATE public.patreon_reconciler_control SET fence_enabled = false WHERE id = 1;`);
    runPsql(port, `UPDATE public.user_entitlements SET updated_at = '2026-12-10T06:00:00.309542+00'::timestamptz WHERE user_id = '55555555-5555-5555-5555-555555555555' AND provider = 'patreon';`);
    runPsql(port, `UPDATE public.patreon_reconciler_control SET fence_enabled = true WHERE id = 1;`);
    const u5ExpiredUpdatedAt = runPsql(port, `SELECT updated_at::text FROM public.user_entitlements WHERE user_id = '55555555-5555-5555-5555-555555555555' AND provider = 'patreon';`);
    assert.ok(u5ExpiredUpdatedAt.includes('.309542'), `expected microsecond precision in ${u5ExpiredUpdatedAt}`);

    const nowIso = new Date().toISOString();
    const realReturningPlan = buildUpdatePlan({
      roster: {
        ok: true,
        source_kind: 'patreon_v2_api',
        campaign_id: '16299373',
        finished_at: nowIso,
        reported_total_final: 1,
        free_tier_ids: [],
        members: [{
          provider_user_id: '10005',
          patron_status: 'active_patron',
          tier_evidence: 'present',
          tier_ids: ['28946758'],
          amount_evidence: 'valid',
          currently_entitled_amount_cents: 300,
        }],
      },
      site: {
        captured_at: nowIso,
        mappings: [
          { provider_tier_id: '28946758', tier_id: '00000000-0000-0000-0000-000000000010', tier_name: 'Resident Licker', tier_slug: 'resident-licker', tier_rank: 10 },
          { provider_tier_id: '28946791', tier_id: '00000000-0000-0000-0000-000000000030', tier_name: 'Resident Nemesis', tier_slug: 'resident-nemesis', tier_rank: 30 },
        ],
        readers: [{
          user_id: '55555555-5555-5555-5555-555555555555',
          provider_connection_id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa5',
          provider_user_id: '10005',
          connection_status: 'active',
          excluded: false,
          patreon_rank: 0,
          patreon_valid_until: null,
          patreon_updated_at: null,
          expired_patreon_updated_at: u5ExpiredUpdatedAt,
          other_rank: 0,
        }],
      },
      observedAt: nowIso,
    });
    assert.equal(realReturningPlan.ok, true);
    assert.equal(realReturningPlan.operations[0].expected_updated_at, u5ExpiredUpdatedAt, 'planner must preserve microseconds verbatim');

    const runReturn = JSON.parse(runPsql(port, `SELECT public.patreon_reconciler_begin_run('apply', 120)::text;`, { role: 'patreon_reconciler_worker' }));
    const opsSqlJson = JSON.stringify(realReturningPlan.operations).replace(/'/g, "''");
    const applyReturn = JSON.parse(runPsql(port, `
      SELECT public.patreon_reconciler_apply_batch(
        '${runReturn.run_id}'::uuid, ${runReturn.generation}, '${nowIso}'::timestamptz, '${opsSqlJson}'::jsonb
      )::text;
    `, { role: 'patreon_reconciler_worker' }));
    assert.equal(applyReturn.ok, true);
    assert.equal(applyReturn.positive_applied_count, 1, 'returning member with microsecond updated_at must be reactivated through real buildUpdatePlan()');
    assert.equal(applyReturn.adverse_applied_count, 0, 'reactivating expired row at lower tier must NOT count as downgrade');
    assert.equal(applyReturn.version_conflict_skipped_count, 0);
    assert.equal(runPsql(port, `SELECT (status = 'active' AND valid_until > clock_timestamp() AND tier_id = '00000000-0000-0000-0000-000000000010')::text FROM public.user_entitlements WHERE user_id = '55555555-5555-5555-5555-555555555555' AND provider = 'patreon';`), 'true');

    // Now that u5 is effective, a second 'grant' attempt MUST skip as version_conflict (protects effective grants)!
    const runReturnDup = JSON.parse(runPsql(port, `SELECT public.patreon_reconciler_begin_run('apply', 120)::text;`, { role: 'patreon_reconciler_worker' }));
    const applyReturnDup = JSON.parse(runPsql(port, `
      SELECT public.patreon_reconciler_apply_batch(
        '${runReturnDup.run_id}'::uuid, ${runReturnDup.generation}, clock_timestamp(),
        jsonb_build_array(
          jsonb_build_object('action','grant','user_id','55555555-5555-5555-5555-555555555555','provider_connection_id','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa5','provider_user_id','10005','provider_tier_id','28946758','tier_id','00000000-0000-0000-0000-000000000010','valid_until','${leaseValidIso}','expected_updated_at','${u5ExpiredUpdatedAt}')
        )
      )::text;
    `, { role: 'patreon_reconciler_worker' }));
    assert.equal(applyReturnDup.ok, true);
    assert.equal(applyReturnDup.positive_applied_count, 0);
    assert.equal(applyReturnDup.version_conflict_skipped_count, 1);

    // 6. Real apply batch (with full RLS enabled & mandatory expected_updated_at):
    //    grant u1, bind legacy NULL u2 (renew), upgrade u3 (10->30), skip admin u4!
    const run1 = JSON.parse(runPsql(port, `SELECT public.patreon_reconciler_begin_run('apply', 120)::text;`, { role: 'patreon_reconciler_worker' }));
    const leaseIso = new Date(Date.now() + 190 * 3600 * 1000).toISOString();
    const apply1 = JSON.parse(runPsql(port, `
      SELECT public.patreon_reconciler_apply_batch(
        '${run1.run_id}'::uuid,
        ${run1.generation},
        clock_timestamp(),
        jsonb_build_array(
          jsonb_build_object('action','grant','user_id','11111111-1111-1111-1111-111111111111','provider_connection_id','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1','provider_user_id','10001','provider_tier_id','28946791','tier_id','00000000-0000-0000-0000-000000000030','valid_until','${leaseIso}'),
          jsonb_build_object('action','renew','user_id','22222222-2222-2222-2222-222222222222','provider_connection_id','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2','provider_user_id','10002','provider_tier_id','28946791','tier_id','00000000-0000-0000-0000-000000000030','valid_until','${leaseIso}','expected_updated_at','${u2UpdatedAt}'),
          jsonb_build_object('action','upgrade','user_id','33333333-3333-3333-3333-333333333333','provider_connection_id','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa3','provider_user_id','10003','provider_tier_id','28946791','tier_id','00000000-0000-0000-0000-000000000030','valid_until','${leaseIso}','expected_updated_at','${u3UpdatedAt}'),
          jsonb_build_object('action','grant','user_id','44444444-4444-4444-4444-444444444444','provider_connection_id','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa4','provider_user_id','10004','provider_tier_id','28946791','tier_id','00000000-0000-0000-0000-000000000030','valid_until','${leaseIso}')
        )
      )::text;
    `, { role: 'patreon_reconciler_worker' }));
    assert.equal(apply1.ok, true);
    assert.equal(apply1.positive_applied_count, 2); // u1 grant + u3 upgrade
    assert.equal(apply1.renewals_applied_count, 1); // u2 renew
    assert.equal(apply1.version_conflict_skipped_count, 1); // admin u4 skipped!

    // 7. Start an in-flight Run 2, then rollback Run 1 -> MUST pause reconciler, invalidate Run 2,
    //    revoke new grant u1, restore finite u3 to rank 10, and route legacy NULL u2 to manual review!
    const run2 = JSON.parse(runPsql(port, `SELECT public.patreon_reconciler_begin_run('apply', 120)::text;`, { role: 'patreon_reconciler_worker' }));
    const rb = JSON.parse(runPsql(port, `SELECT public.patreon_reconciler_rollback_run('${run1.run_id}'::uuid)::text;`, { role: 'patreon_reconciler_worker' }));
    assert.equal(rb.ok, true);
    assert.equal(rb.reconciler_paused, true);
    assert.equal(rb.reverted_count, 2); // u1 revoked + u3 restored to finite prior rank 10
    assert.equal(rb.manual_review_required_count, 1); // u2 legacy NULL NOT restored with fresh 192h!

    // In-flight Run 2 MUST be rejected!
    const run2Apply = JSON.parse(runPsql(port, `
      SELECT public.patreon_reconciler_apply_batch('${run2.run_id}'::uuid, ${run2.generation}, clock_timestamp(), '[]'::jsonb)::text;
    `, { role: 'patreon_reconciler_worker' }));
    assert.equal(run2Apply.ok, false);
    assert.equal(run2Apply.error_code, 'reconciler_paused');

    // Independent manual grant on u3 and boosty_discord grant on u1 MUST still be active!
    assert.equal(runPsql(port, `SELECT count(*) FROM public.user_entitlements WHERE user_id = '33333333-3333-3333-3333-333333333333' AND source = 'manual' AND status = 'active';`), '1');
    assert.equal(runPsql(port, `SELECT count(*) FROM public.user_entitlements WHERE user_id = '11111111-1111-1111-1111-111111111111' AND provider = 'boosty_discord' AND status = 'active';`), '1');

    // 8. End-to-end Vault credential read, commit, and expired-lease rejection!
    const cred1 = JSON.parse(runPsql(port, `SELECT public.patreon_credential_read_runtime_state()::text;`, { role: 'patreon_reconciler_worker' }));
    assert.equal(cred1.access_token, 'initial_access_tok');

    const lease1 = JSON.parse(runPsql(port, `SELECT public.patreon_credential_acquire_refresh_lease(60)::text;`, { role: 'patreon_reconciler_worker' }));
    assert.equal(lease1.ok, true);
    assert.equal(lease1.refresh_token, 'initial_refresh_tok');

    const commit1 = JSON.parse(runPsql(port, `
      SELECT public.patreon_credential_commit_refresh('${lease1.lease_id}'::uuid, 'rotated_access_tok', 'rotated_refresh_tok', clock_timestamp() + interval '30 days')::text;
    `, { role: 'patreon_reconciler_worker' }));
    assert.equal(commit1.ok, true);

    const cred2 = JSON.parse(runPsql(port, `SELECT public.patreon_credential_read_runtime_state()::text;`, { role: 'patreon_reconciler_worker' }));
    assert.equal(cred2.access_token, 'rotated_access_tok');

    // Expired refresh lease MUST be rejected & set needs_manual_intervention = true
    const lease2 = JSON.parse(runPsql(port, `SELECT public.patreon_credential_acquire_refresh_lease(60)::text;`, { role: 'patreon_reconciler_worker' }));
    runPsql(port, `UPDATE public.patreon_creator_credential_state SET refresh_lease_expires_at = clock_timestamp() - interval '5 seconds' WHERE id = 1;`);
    const commitExpired = JSON.parse(runPsql(port, `
      SELECT public.patreon_credential_commit_refresh('${lease2.lease_id}'::uuid, 'x', 'y', clock_timestamp() + interval '30 days')::text;
    `, { role: 'patreon_reconciler_worker' }));
    assert.equal(commitExpired.ok, false);
    assert.equal(commitExpired.error_code, 'refresh_lease_expired');

    // 9. Watchdog snapshot returns health state with ZERO secrets (callable ONLY by patreon_reconciler_watchdog)!
    const wdSnap = runPsql(port, `SELECT public.patreon_reconciler_watchdog_snapshot()::text;`, { role: 'patreon_reconciler_watchdog' });
    assert.ok(!wdSnap.includes('rotated_access_tok'));
    assert.ok(!wdSnap.includes('rotated_refresh_tok'));
    const wdJson = JSON.parse(wdSnap);
    assert.equal(wdJson.control.is_paused, true);
    assert.equal(wdJson.credential.needs_manual_intervention, true);

    // 10. Cascade-safe ledger FKs: deleting u1 from auth.users MUST NOT fail after mutations!
    runPsql(port, `UPDATE public.patreon_reconciler_control SET fence_enabled = false WHERE id = 1;`);
    runPsql(port, `DELETE FROM auth.users WHERE id = '11111111-1111-1111-1111-111111111111';`);
    const snapshotPreserved = runPsql(port, `SELECT count(*) FROM public.patreon_reconciler_mutations WHERE user_id_snapshot = '11111111-1111-1111-1111-111111111111' AND user_id IS NULL;`);
    assert.equal(snapshotPreserved, '1');
  } finally {
    try {
      execFileSync('pg_ctl', ['-D', dataDir, '-m', 'immediate', 'stop'], { stdio: 'pipe' });
    } catch { /* ignore if already stopped */ }
    fs.rmSync(pgDir, { recursive: true, force: true });
  }
});
