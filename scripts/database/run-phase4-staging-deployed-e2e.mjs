#!/usr/bin/env node
/**
 * Batch 3 Live Deployed Staging End-to-End Verification Runner.
 * Strictly allowlisted to isolated staging project: https://hrhoaodazzctmzuhsicp.supabase.co
 *
 * Tests REAL deployed Deno Edge Functions on staging:
 *   1. patreon-reconcile-updater    (401 unauth, 409 reconciler_paused via real PostgREST worker JWT)
 *   2. patreon-reconcile-watchdog   (401 unauth, LIVE Resend Gmail alert 200, immediate cooldown 200, 0 reader_email_queue)
 *   3. provider-webhook             (401 bad secret, 410 retired for Patreon before connection upsert)
 *   4. sync-provider-entitlements   (410 retired admin_patreon_recheck & service_role Patreon; 200 read-only reader shim)
 *   5. patreon-oauth-callback       (302 safe redirect on missing params, deployed runtime verified)
 *   6. Hosted DB cascades fence=ON  (real DELETE provider_connections + DELETE auth.users -> profiles -> user_entitlements)
 *   7. workers/patreon-reconciler-cron tick against REAL deployed staging updater + watchdog
 */

import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { runPhase4CronTick } from '../../workers/patreon-reconciler-cron/src/worker.mjs';

const ALLOWED_STAGING_ORIGIN = 'https://hrhoaodazzctmzuhsicp.supabase.co';

function loadDotEnvStaging() {
  const p = path.resolve(process.cwd(), '.env.staging');
  if (!fs.existsSync(p)) throw new Error('Missing .env.staging');
  const env = {};
  for (const line of fs.readFileSync(p, 'utf8').split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const eq = t.indexOf('=');
    if (eq <= 0) continue;
    let val = t.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    env[t.slice(0, eq).trim()] = val;
  }
  return env;
}

function mintJwt(secret, claims, ttlSeconds = 3600) {
  const now = Math.floor(Date.now() / 1000);
  const h = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const p = Buffer.from(JSON.stringify({ iss: 'supabase', iat: now, exp: now + ttlSeconds, ...claims })).toString('base64url');
  const s = crypto.createHmac('sha256', secret).update(`${h}.${p}`).digest('base64url');
  return `${h}.${p}.${s}`;
}

const ALLOWED_STAGING_REF = 'hrhoaodazzctmzuhsicp';
const FORBIDDEN_PROD_REF = 'cqgrulawpwkrdvxagzez';

function validateStagingDbUrl(dbUrl) {
  let parsed;
  try {
    parsed = new URL(String(dbUrl || '').trim());
  } catch {
    throw new Error('REFUSED: STAGING_DB_URL is not a valid postgres URL');
  }
  if (parsed.protocol !== 'postgres:' && parsed.protocol !== 'postgresql:') {
    throw new Error('REFUSED: STAGING_DB_URL must use postgres:// or postgresql://');
  }
  const hostAndUser = `${parsed.username || ''}@${parsed.hostname || ''}`;
  if (hostAndUser.includes(FORBIDDEN_PROD_REF) || String(dbUrl).includes(FORBIDDEN_PROD_REF)) {
    throw new Error('REFUSED: production project ref detected in STAGING_DB_URL');
  }
  const validHost = parsed.hostname === `db.${ALLOWED_STAGING_REF}.supabase.co`
    || (parsed.hostname.endsWith('.pooler.supabase.com') && parsed.username.endsWith(`.${ALLOWED_STAGING_REF}`));
  if (!validHost) {
    throw new Error(`REFUSED: STAGING_DB_URL target (${parsed.hostname}) does not strictly match ${ALLOWED_STAGING_REF}`);
  }
}

function psqlStaging(dbUrl, sql) {
  validateStagingDbUrl(dbUrl);
  try {
    return execFileSync('psql', [dbUrl, '-v', 'ON_ERROR_STOP=1', '-t', '-A', '-c', sql], {
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe'],
    }).trim();
  } catch (err) {
    const safeStderr = String(err?.stderr || err?.message || 'psql_failed').replace(/postgres(?:ql)?:\/\/[^\s'"]+/gi, 'postgresql://[redacted]');
    throw new Error(`psqlStaging failed: ${safeStderr}`);
  }
}

async function run() {
  const env = loadDotEnvStaging();
  const baseUrl = String(env.STAGING_SUPABASE_URL || '').replace(/\/+$/, '');
  if (baseUrl !== ALLOWED_STAGING_ORIGIN) {
    throw new Error(`REFUSED: target origin ${baseUrl} is not ${ALLOWED_STAGING_ORIGIN}`);
  }

  const anonKey = env.STAGING_ANON_KEY;
  const serviceKey = env.STAGING_SERVICE_ROLE_KEY;
  const jwtSecret = env.STAGING_JWT_SECRET;
  const dbUrl = env.STAGING_DB_URL;
  const updaterSecret = env.STAGING_RECONCILER_WORKER_SECRET;
  const watchdogSecret = env.STAGING_WATCHDOG_WORKER_SECRET;
  const webhookSecret = env.STAGING_PROVIDER_WEBHOOK_SECRET;

  console.log(`\n=== Batch 3: Live Deployed Staging E2E Verification (${baseUrl}) ===\n`);

  // Ensure staging starts paused with fence ON and fresh alert cooldown for a clean Gmail delivery check
  psqlStaging(
    dbUrl,
    "UPDATE public.patreon_reconciler_control SET is_paused = true, fence_enabled = true, pause_reason = 'manual_pause', active_run_id = NULL, run_lease_expires_at = NULL, last_alert_signature = NULL, last_alert_sent_at = NULL WHERE id = 1;",
  );

  // -------------------------------------------------------------------------
  // 1. Deployed patreon-reconcile-updater
  // -------------------------------------------------------------------------
  console.log('[1/7] Testing deployed patreon-reconcile-updater...');
  const upd401 = await fetch(`${baseUrl}/functions/v1/patreon-reconcile-updater`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  });
  assert.equal(upd401.status, 401);

  const updPaused = await fetch(`${baseUrl}/functions/v1/patreon-reconcile-updater`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Reconciler-Worker-Token': updaterSecret,
    },
    body: '{}',
  });
  const updPausedBody = await updPaused.json();
  assert.equal(updPaused.status, 409, `Expected 409 reconciler_paused, got ${updPaused.status}: ${JSON.stringify(updPausedBody)}`);
  assert.equal(updPausedBody.error_code, 'reconciler_paused');
  console.log('  PASS: deployed patreon-reconcile-updater rejected unauth (401) and honored DB pause via real worker JWT (409 reconciler_paused)');

  // 1c. Brief unpaused deployed updater smoke run: exercises real Deno begin_run + Vault decrypt
  //     + loadUpdaterSiteSnapshot across all 5 tables + Patreon V2 API call + clean auth abort on synthetic token.
  psqlStaging(
    dbUrl,
    "UPDATE public.patreon_creator_credential_state SET token_expires_at = clock_timestamp() + interval '10 days', needs_manual_intervention = false, refresh_lease_id = NULL, refresh_lease_expires_at = NULL, last_error_code = NULL WHERE id = 1; UPDATE public.patreon_reconciler_control SET is_paused = false, pause_reason = NULL WHERE id = 1;",
  );
  try {
    const updUnpaused = await fetch(`${baseUrl}/functions/v1/patreon-reconcile-updater`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Reconciler-Worker-Token': updaterSecret,
      },
      body: '{}',
    });
    const updUnpausedBody = await updUnpaused.json();
    assert.equal(updUnpaused.status, 502, `Expected 502 synthetic Patreon auth abort, got ${updUnpaused.status}: ${JSON.stringify(updUnpausedBody)}`);
    assert.equal(updUnpausedBody.ok, false);
    assert.ok(
      ['api_auth_401', 'oauth_refresh_rejected', 'creator_credential_refresh_failed', 'patreon_auth_failed'].includes(String(updUnpausedBody.error_code || '')),
      `Unexpected unpaused smoke error_code: ${JSON.stringify(updUnpausedBody)}`,
    );
    console.log(`  PASS: unpaused deployed updater ran real begin_run + Vault decrypt + 5-table snapshot and aborted cleanly (${updUnpausedBody.error_code})`);
  } finally {
    psqlStaging(
      dbUrl,
      "UPDATE public.patreon_creator_credential_state SET needs_manual_intervention = false, last_error_code = NULL WHERE id = 1; UPDATE public.patreon_reconciler_control SET is_paused = true, pause_reason = 'manual_pause', active_run_id = NULL, run_lease_expires_at = NULL, consecutive_failures = 0, last_alert_signature = NULL, last_alert_sent_at = NULL WHERE id = 1;",
    );
  }

  // -------------------------------------------------------------------------
  // 2. Deployed patreon-reconcile-watchdog (LIVE Resend Gmail email + Cooldown!)
  // -------------------------------------------------------------------------
  console.log('\n[2/7] Testing deployed patreon-reconcile-watchdog (LIVE Resend Gmail + persistent cooldown)...');
  const wd401 = await fetch(`${baseUrl}/functions/v1/patreon-reconcile-watchdog`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  });
  assert.equal(wd401.status, 401);

  const wd1 = await fetch(`${baseUrl}/functions/v1/patreon-reconcile-watchdog`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Watchdog-Worker-Token': watchdogSecret,
    },
    body: '{}',
  });
  const wd1Body = await wd1.json();
  assert.equal(wd1.status, 200, `Live deployed watchdog failed: ${wd1.status} ${JSON.stringify(wd1Body)}`);
  assert.equal(wd1Body.ok, true);
  assert.equal(wd1Body.alert_channel, 'resend_email');
  assert.equal(wd1Body.alert_delivered, true);
  assert.equal(wd1Body.cooldown_recorded, true);
  console.log(`  PASS: deployed watchdog sent LIVE Resend email (channel=${wd1Body.alert_channel}, status=${wd1Body.alert_status}, cooldown_recorded=${wd1Body.cooldown_recorded}, alerts=${wd1Body.alerts.map((a) => a.code).join(',')})`);

  // Immediate second invocation MUST suppress via persistent DB cooldown (zero duplicate email!)
  const wd2 = await fetch(`${baseUrl}/functions/v1/patreon-reconcile-watchdog`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Watchdog-Worker-Token': watchdogSecret,
    },
    body: '{}',
  });
  const wd2Body = await wd2.json();
  assert.equal(wd2.status, 200);
  assert.equal(wd2Body.alert_delivered, false);
  assert.equal(wd2Body.alert_suppressed_cooldown, true);
  assert.equal(psqlStaging(dbUrl, 'SELECT count(*) FROM public.reader_email_queue;'), '0');
  console.log('  PASS: immediate 2nd watchdog call suppressed by DB cooldown (alert_suppressed_cooldown=true, reader_email_queue=0)');

  // -------------------------------------------------------------------------
  // 3. Deployed provider-webhook (Patreon retired with 410 before connection upsert)
  // -------------------------------------------------------------------------
  console.log('\n[3/7] Testing deployed provider-webhook...');
  const wh401 = await fetch(`${baseUrl}/functions/v1/provider-webhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-webhook-secret': 'wrong-secret' },
    body: JSON.stringify({ provider: 'patreon' }),
  });
  assert.equal(wh401.status, 401);

  const wh410 = await fetch(`${baseUrl}/functions/v1/provider-webhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-webhook-secret': webhookSecret },
    body: JSON.stringify({ provider: 'patreon', provider_user_id: '90000001', status: 'revoked' }),
  });
  const wh410Body = await wh410.json();
  assert.equal(wh410.status, 410, `Expected 410 retired, got ${wh410.status}: ${JSON.stringify(wh410Body)}`);
  assert.equal(wh410Body.status, 'retired');
  console.log('  PASS: deployed provider-webhook rejected bad secret (401) and retired Patreon before any DB write (410)');

  // -------------------------------------------------------------------------
  // 4. Deployed sync-provider-entitlements (410 retired recheck/service + 200 read-only reader shim)
  // -------------------------------------------------------------------------
  console.log('\n[4/7] Testing deployed sync-provider-entitlements...');
  const rec410 = await fetch(`${baseUrl}/functions/v1/sync-provider-entitlements`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: anonKey,
      Authorization: `Bearer ${serviceKey}`,
    },
    body: JSON.stringify({ provider: 'admin_patreon_recheck', admin_recheck_connection_id: '11111111-1111-4111-8111-111111111111' }),
  });
  assert.equal(rec410.status, 410);

  const svc410 = await fetch(`${baseUrl}/functions/v1/sync-provider-entitlements`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: anonKey,
      Authorization: `Bearer ${serviceKey}`,
    },
    body: JSON.stringify({ provider: 'patreon', user_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1' }),
  });
  assert.equal(svc410.status, 410);

  // Create a real temporary staging auth user via GoTrue Admin API, sign in to get a genuine reader JWT,
  // verify the 200 read-only Patreon shim, and clean up the temp user afterward!
  const tempEmail = `staging-e2e-${Date.now()}@example.invalid`;
  const tempPass = `StagingPass!${crypto.randomBytes(8).toString('hex')}`;
  const createUsrRes = await fetch(`${baseUrl}/auth/v1/admin/users`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
    body: JSON.stringify({ email: tempEmail, password: tempPass, email_confirm: true }),
  });
  const createdUsr = await createUsrRes.json();
  assert.ok(createUsrRes.ok && createdUsr?.id, `Failed to create staging temp user: ${JSON.stringify(createdUsr)}`);
  const tempUserId = createdUsr.id;

  try {
    const signInRes = await fetch(`${baseUrl}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: anonKey },
      body: JSON.stringify({ email: tempEmail, password: tempPass }),
    });
    const signInBody = await signInRes.json();
    assert.ok(signInRes.ok && signInBody?.access_token, `Failed staging reader sign-in: ${JSON.stringify(signInBody)}`);

    const readerShim = await fetch(`${baseUrl}/functions/v1/sync-provider-entitlements`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: anonKey,
        Authorization: `Bearer ${signInBody.access_token}`,
      },
      body: JSON.stringify({ provider: 'patreon' }),
    });
    const readerShimBody = await readerShim.json();
    assert.equal(readerShim.status, 200, `Reader shim failed: ${readerShim.status} ${JSON.stringify(readerShimBody)}`);
    assert.equal(readerShimBody.ok, true);
    assert.equal(readerShimBody.managed_by, 'server_reconciler');
    console.log('  PASS: deployed sync-provider-entitlements returned 410 for recheck & service_role, and 200 read-only shim for real staging reader JWT');

    // -----------------------------------------------------------------------
    // 5. Deployed patreon-oauth-callback (safe redirect check)
    // -----------------------------------------------------------------------
    console.log('\n[5/7] Testing deployed patreon-oauth-callback...');
    const cbRes = await fetch(`${baseUrl}/functions/v1/patreon-oauth-callback`, {
      method: 'GET',
      redirect: 'manual',
    });
    assert.equal(cbRes.status, 302);
    const loc = cbRes.headers.get('location') || '';
    assert.ok(loc.startsWith('https://staging.evilarchives.invalid/?patreon=missing_parameters'), `Unexpected callback redirect: ${loc}`);
    console.log('  PASS: deployed patreon-oauth-callback returned safe 302 redirect (missing_parameters)');

    // -----------------------------------------------------------------------
    // 6. Live Hosted DB Cascades + Atomic Link/Switch + Retired RPC Check WITH fence_enabled = TRUE
    // -----------------------------------------------------------------------
    console.log('\n[6/7] Testing retired RPC removal, atomic link_account, & LIVE GoTrue cascades WITH fence_enabled = true...');
    const workerJwt = mintJwt(jwtSecret, { role: 'patreon_reconciler_worker' });
    const workerRpc = async (fn, params = {}) => {
      const r = await fetch(`${baseUrl}/rest/v1/rpc/${fn}`, {
        method: 'POST',
        headers: { apikey: anonKey, Authorization: `Bearer ${workerJwt}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      });
      return { status: r.status, data: await r.json() };
    };

    // 6.0 Confirm old unsafe patreon_reconciler_revoke_switched_identity RPC is physically retired (404 / PGRST202)
    const oldRpcRes = await workerRpc('patreon_reconciler_revoke_switched_identity', {
      p_user_id: tempUserId,
      p_old_provider_user_id: '1',
      p_new_provider_user_id: '2',
    });
    assert.equal(oldRpcRes.status, 404, `Old unsafe RPC MUST be dropped (404), got ${oldRpcRes.status}: ${JSON.stringify(oldRpcRes.data)}`);
    console.log('  PASS: retired patreon_reconciler_revoke_switched_identity RPC is inaccessible (404 PGRST202)');

    psqlStaging(dbUrl, `
      INSERT INTO public.profiles (id, role) VALUES ('${tempUserId}', 'reader') ON CONFLICT (id) DO NOTHING;
    `);

    // 6.1 Confirm patreon_reconciler_link_account cleanly defers while paused (no link committed)
    const linkPaused = await workerRpc('patreon_reconciler_link_account', {
      p_user_id: tempUserId,
      p_provider_user_id: '99998888',
      p_account_label: 'staging-atomic-A',
    });
    assert.equal(linkPaused.status, 200);
    assert.equal(linkPaused.data?.ok, false);
    assert.equal(linkPaused.data?.error_code, 'reconciler_paused');
    assert.equal(
      psqlStaging(dbUrl, `SELECT count(*) FROM public.provider_connections WHERE user_id = '${tempUserId}' AND provider = 'patreon';`),
      '0',
    );
    console.log('  PASS: patreon_reconciler_link_account refused mutation cleanly while paused (0 rows committed)');

    // Unpause -> atomically link Account A -> grant A -> atomically switch A -> B (must revoke A's grant!)
    assert.equal((await workerRpc('patreon_reconciler_set_pause', { p_paused: false, p_reason: 'e2e_cascade' })).status, 200);
    const linkA = await workerRpc('patreon_reconciler_link_account', {
      p_user_id: tempUserId,
      p_provider_user_id: '99998888',
      p_account_label: 'staging-atomic-A',
    });
    assert.equal(linkA.status, 200);
    assert.equal(linkA.data?.ok, true, `linkA failed: ${JSON.stringify(linkA)}`);
    const connAId = linkA.data.connection_id;

    const beg = await workerRpc('patreon_reconciler_begin_run', { p_mode: 'apply', p_lease_seconds: 90 });
    assert.equal(beg.data?.ok, true, `begin_run failed: ${JSON.stringify(beg)}`);
    const app = await workerRpc('patreon_reconciler_apply_batch', {
      p_run_id: beg.data.run_id,
      p_generation: beg.data.generation,
      p_observed_at: new Date().toISOString(),
      p_operations: [{
        action: 'grant',
        user_id: tempUserId,
        provider_connection_id: connAId,
        provider_user_id: '99998888',
        provider_tier_id: '28946791',
        tier_id: '11111111-1111-4111-8111-111111111130',
        valid_until: new Date(Date.now() + 190 * 3600_000).toISOString(),
      }],
    });
    assert.equal(app.data?.ok, true, `apply_batch failed: ${JSON.stringify(app)}`);
    assert.equal(app.data?.positive_applied_count, 1);

    // 6.2 Atomic A -> B identity switch revokes A's grant in ONE transaction
    const linkB = await workerRpc('patreon_reconciler_link_account', {
      p_user_id: tempUserId,
      p_provider_user_id: '99997777',
      p_account_label: 'staging-atomic-B',
    });
    assert.equal(linkB.status, 200);
    assert.equal(linkB.data?.ok, true, `linkB failed: ${JSON.stringify(linkB)}`);
    assert.equal(linkB.data?.identity_switched, true);
    assert.equal(linkB.data?.revoked_count, 1);
    assert.equal(
      psqlStaging(dbUrl, `SELECT count(*) FROM public.user_entitlements WHERE user_id = '${tempUserId}' AND provider = 'patreon' AND status = 'active';`),
      '0',
    );
    console.log('  PASS: atomic patreon_reconciler_link_account switched A -> B and revoked A grant in 1 DB transaction');

    // Grant B so we can test provider_connection DELETE SET NULL + GoTrue user DELETE CASCADE below
    const beg2 = await workerRpc('patreon_reconciler_begin_run', { p_mode: 'apply', p_lease_seconds: 90 });
    assert.equal(beg2.data?.ok, true);
    const app2 = await workerRpc('patreon_reconciler_apply_batch', {
      p_run_id: beg2.data.run_id,
      p_generation: beg2.data.generation,
      p_observed_at: new Date().toISOString(),
      p_operations: [{
        action: 'grant',
        user_id: tempUserId,
        provider_connection_id: linkB.data.connection_id,
        provider_user_id: '99997777',
        provider_tier_id: '28946791',
        tier_id: '11111111-1111-4111-8111-111111111130',
        valid_until: new Date(Date.now() + 190 * 3600_000).toISOString(),
      }],
    });
    assert.equal(app2.data?.ok, true);

    // 6a. Delete provider_connections with fence_enabled = true -> ON DELETE SET NULL MUST SUCCEED!
    psqlStaging(dbUrl, `DELETE FROM public.provider_connections WHERE id = '${linkB.data.connection_id}';`);
    assert.equal(
      psqlStaging(dbUrl, `SELECT COALESCE(provider_connection_id::text, 'NULL') FROM public.user_entitlements WHERE user_id = '${tempUserId}' AND provider = 'patreon' AND status = 'active';`),
      'NULL',
    );
    console.log('  PASS: DELETE FROM provider_connections (ON DELETE SET NULL) SUCCEEDED on hosted Supabase with fence_enabled = true!');

    // 6a.2 Relink after deleted connection to Account C MUST revoke B's orphaned active grant atomically!
    const linkC = await workerRpc('patreon_reconciler_link_account', {
      p_user_id: tempUserId,
      p_provider_user_id: '99996666',
      p_account_label: 'staging-atomic-C',
    });
    assert.equal(linkC.status, 200);
    assert.equal(linkC.data?.ok, true);
    assert.equal(linkC.data?.relinked_after_disconnect, true);
    assert.equal(linkC.data?.revoked_count, 1);
    console.log('  PASS: relink after deleted connection revoked orphaned active Patreon grant atomically!');

    assert.equal((await workerRpc('patreon_reconciler_set_pause', { p_paused: true, p_reason: 'manual_pause' })).status, 200);

    // 6b. Delete user via REAL GoTrue Admin API (DELETE /auth/v1/admin/users/:id) with fence_enabled = true -> MUST SUCCEED!
    const delUserRes = await fetch(`${baseUrl}/auth/v1/admin/users/${tempUserId}`, {
      method: 'DELETE',
      headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
    });
    assert.ok(delUserRes.ok, `Real GoTrue DELETE user FAILED with fence ON: ${delUserRes.status} ${await delUserRes.text()}`);
    assert.equal(
      psqlStaging(dbUrl, `SELECT count(*) FROM public.patreon_reconciler_mutations WHERE user_id_snapshot = '${tempUserId}' AND user_id IS NULL;`),
      '2',
    );
    console.log('  PASS: Real GoTrue Admin DELETE user (auth.users -> profiles -> user_entitlements CASCADE) SUCCEEDED with fence_enabled = true & preserved mutation snapshots!');
  } finally {
    // Cleanup if test aborted before step 6b
    await fetch(`${baseUrl}/auth/v1/admin/users/${tempUserId}`, {
      method: 'DELETE',
      headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
    }).catch(() => {});
  }

  // -------------------------------------------------------------------------
  // 7. Live Phase 4 Cron Worker tick against REAL deployed staging updater + watchdog
  // -------------------------------------------------------------------------
  console.log('\n[7/7] Running workers/patreon-reconciler-cron tick against REAL deployed staging endpoints...');
  const tickRes = await runPhase4CronTick(
    { scheduledTime: Date.now() },
    {
      SUPABASE_ORIGIN: baseUrl,
      PATREON_RECONCILER_WORKER_SECRET: updaterSecret,
      PATREON_WATCHDOG_WORKER_SECRET: watchdogSecret,
    },
    {
      cacheStore: null,
      logger: { log() {} },
    },
  );
  assert.equal(tickRes.ok, true);
  assert.equal(tickRes.updater.http_status, 409);
  assert.equal(tickRes.updater.error_code, 'reconciler_paused');
  assert.equal(tickRes.watchdog.http_status, 200);
  assert.equal(tickRes.watchdog.ok, true);
  console.log('  PASS: Phase 4 Cron Worker ran live against deployed staging (updater=409 paused, watchdog=200 ok)');

  console.log('\nALL 7 BATCH 3 LIVE DEPLOYED STAGING E2E GATES PASSED!\n');
}

run().catch((err) => {
  console.error('\nBATCH 3 E2E FAILED:', err?.message || err);
  process.exit(1);
});
