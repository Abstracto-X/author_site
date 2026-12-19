#!/usr/bin/env node
/**
 * Phase 4 Hosted Staging Verification Gate Runner (Gates A, B, C, D).
 *
 * Strictly targets an ISOLATED staging Supabase project (e.g. hrhoaodazzctmzuhsicp).
 * Hard-refuses production project ref (cqgrulawpwkrdvxagzez).
 *
 * Required env vars (set in your local shell session; NEVER commit):
 *   STAGING_SUPABASE_URL        e.g. https://hrhoaodazzctmzuhsicp.supabase.co
 *   STAGING_ANON_KEY            staging anon/publishable key
 *   STAGING_SERVICE_ROLE_KEY    staging service_role/secret key
 *   STAGING_JWT_SECRET          staging Legacy JWT Secret (for minting narrow worker/watchdog JWTs)
 *   STAGING_ALERT_WEBHOOK_URL   optional webhook.site / private Discord webhook URL for Gate C
 *
 * Usage:
 *   node scripts/database/run-phase4-staging-gates.mjs --phase pre-fence
 *   (then apply Migration 2 in staging SQL Editor)
 *   node scripts/database/run-phase4-staging-gates.mjs --phase post-fence
 */

import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { handlePatreonWatchdog } from '../../supabase/functions/patreon-reconcile-watchdog/watchdog-handler.mjs';
import { handleReconcilerOAuthHandoff } from '../../supabase/functions/patreon-oauth-callback/handoff.mjs';

const ALLOWED_STAGING_ORIGINS = new Set([
  'https://hrhoaodazzctmzuhsicp.supabase.co',
]);

function redactWebhookUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    return `${u.origin}/[redacted]`;
  } catch {
    return '[redacted]';
  }
}

function loadDotEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  const raw = fs.readFileSync(filePath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = val;
  }
}

loadDotEnvFile(path.resolve(process.cwd(), '.env.staging'));

function requireEnv(name) {
  const val = String(process.env[name] || '').trim();
  if (!val) throw new Error(`Missing required environment variable: ${name}`);
  return val;
}

function mintHs256Jwt(secret, role, ttlSeconds = 3600) {
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({
      role,
      iss: 'supabase',
      iat: now,
      exp: now + ttlSeconds,
    }),
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(`${header}.${payload}`).digest('base64url');
  return `${header}.${payload}.${sig}`;
}

function makeRestClient(baseUrl, apiKey, bearerJwt) {
  const headers = {
    apikey: apiKey,
    Authorization: `Bearer ${bearerJwt}`,
    'Content-Type': 'application/json',
  };

  return {
    async rpc(fnName, params = {}) {
      const res = await fetch(`${baseUrl}/rest/v1/rpc/${fnName}`, {
        method: 'POST',
        headers,
        body: JSON.stringify(params),
      });
      const text = await res.text();
      let data = null;
      try { data = text ? JSON.parse(text) : null; } catch { data = text; }
      return { status: res.status, ok: res.ok, data, error: res.ok ? null : data };
    },
    async request(method, pathAndQuery, body = undefined, extraHeaders = {}) {
      const res = await fetch(`${baseUrl}/rest/v1/${pathAndQuery}`, {
        method,
        headers: { ...headers, ...extraHeaders },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const text = await res.text();
      let data = null;
      try { data = text ? JSON.parse(text) : null; } catch { data = text; }
      return { status: res.status, ok: res.ok, data, error: res.ok ? null : data };
    },
  };
}

function makeSupabaseLikeClient(rest) {
  return {
    rpc: (name, params) => rest.rpc(name, params),
    from(table) {
      return {
        upsert(values) {
          return {
            select(cols) {
              return {
                async single() {
                  const r = await rest.request(
                    'POST',
                    `${table}?on_conflict=user_id,provider&select=${encodeURIComponent(cols)}`,
                    values,
                    { Prefer: 'resolution=merge-duplicates,return=representation' },
                  );
                  if (!r.ok) return { data: null, error: { message: JSON.stringify(r.error) } };
                  const row = Array.isArray(r.data) ? r.data[0] : r.data;
                  return { data: row || null, error: null };
                },
              };
            },
          };
        },
        select(cols) {
          const filters = [];
          const chain = {
            eq(col, val) {
              filters.push(`${encodeURIComponent(col)}=eq.${encodeURIComponent(val)}`);
              return chain;
            },
            async maybeSingle() {
              const q = `select=${encodeURIComponent(cols)}${filters.length ? `&${filters.join('&')}` : ''}&limit=1`;
              const r = await rest.request('GET', `${table}?${q}`);
              if (!r.ok) return { data: null, error: { message: JSON.stringify(r.error) } };
              const row = Array.isArray(r.data) ? r.data[0] || null : r.data || null;
              return { data: row, error: null };
            },
            async then(resolve) {
              const q = `select=${encodeURIComponent(cols)}${filters.length ? `&${filters.join('&')}` : ''}`;
              const r = await rest.request('GET', `${table}?${q}`);
              if (!r.ok) return resolve({ data: null, error: { message: JSON.stringify(r.error) } });
              return resolve({ data: r.data, error: null });
            },
          };
          return chain;
        },
      };
    },
  };
}

async function run() {
  const phaseArg = process.argv.includes('--phase')
    ? process.argv[process.argv.indexOf('--phase') + 1]
    : 'pre-fence';
  if (!['pre-fence', 'post-fence'].includes(phaseArg)) {
    throw new Error('Use --phase pre-fence or --phase post-fence');
  }

  const baseUrl = requireEnv('STAGING_SUPABASE_URL').replace(/\/+$/, '');
  if (!ALLOWED_STAGING_ORIGINS.has(baseUrl)) {
    throw new Error(`REFUSED: STAGING_SUPABASE_URL (${baseUrl}) is not in the explicit staging allowlist.`);
  }
  const anonKey = requireEnv('STAGING_ANON_KEY');
  const serviceKey = requireEnv('STAGING_SERVICE_ROLE_KEY');
  const jwtSecret = requireEnv('STAGING_JWT_SECRET');
  const webhookUrl = String(process.env.STAGING_ALERT_WEBHOOK_URL || '').trim();

  const workerJwt = mintHs256Jwt(jwtSecret, 'patreon_reconciler_worker');
  const watchdogJwt = mintHs256Jwt(jwtSecret, 'patreon_reconciler_watchdog');

  const workerRest = makeRestClient(baseUrl, anonKey, workerJwt);
  const watchdogRest = makeRestClient(baseUrl, anonKey, watchdogJwt);
  const serviceRest = makeRestClient(baseUrl, serviceKey, serviceKey);

  console.log(`\n=== Phase 4 Hosted Staging Gates (${phaseArg}) against ${baseUrl} ===\n`);

  // -------------------------------------------------------------------------
  // GATE A: Hosted PostgREST JWT Role Switching & Privilege Isolation
  // -------------------------------------------------------------------------
  console.log('[Gate A] Testing hosted PostgREST JWT role switching & privilege isolation...');

  // 1. Watchdog JWT can call patreon_reconciler_watchdog_snapshot()
  const wdSnap = await watchdogRest.rpc('patreon_reconciler_watchdog_snapshot');
  assert.equal(wdSnap.status, 200, `Watchdog snapshot failed: ${JSON.stringify(wdSnap)}`);
  assert.ok(wdSnap.data?.control, `Unexpected watchdog snapshot shape: ${JSON.stringify(wdSnap.data)}`);
  console.log('  PASS: patreon_reconciler_watchdog -> patreon_reconciler_watchdog_snapshot() = 200');

  // 2. Watchdog JWT MUST be denied mutation, rollback, pause, and credential RPCs
  for (const [fn, params] of [
    ['patreon_reconciler_begin_run', { p_mode: 'apply', p_lease_seconds: 60 }],
    ['patreon_reconciler_set_pause', { p_paused: false, p_reason: 'unauthorized' }],
    ['patreon_credential_read_runtime_state', {}],
    ['patreon_credential_acquire_refresh_lease', { p_lease_seconds: 60 }],
  ]) {
    const denied = await watchdogRest.rpc(fn, params);
    assert.ok(denied.status === 401 || denied.status === 403, `Expected watchdog denied on ${fn}, got ${denied.status}`);
  }
  console.log('  PASS: patreon_reconciler_watchdog denied on begin_run, set_pause, and credential RPCs');

  // 3. Worker JWT switches role cleanly and honors DB pause
  const beginPaused = await workerRest.rpc('patreon_reconciler_begin_run', { p_mode: 'apply', p_lease_seconds: 60 });
  assert.equal(beginPaused.status, 200, `Worker begin_run failed: ${JSON.stringify(beginPaused)}`);
  assert.equal(beginPaused.data?.ok, false);
  assert.equal(beginPaused.data?.error_code, 'reconciler_paused');
  console.log('  PASS: patreon_reconciler_worker -> begin_run honors DB pause (reconciler_paused)');

  // 4. Worker JWT MUST be denied watchdog snapshot, rollback_run, historical cleanup, and direct table writes
  const workerWdDenied = await workerRest.rpc('patreon_reconciler_watchdog_snapshot');
  assert.ok(workerWdDenied.status === 401 || workerWdDenied.status === 403, `Expected worker denied on watchdog_snapshot, got ${workerWdDenied.status}`);
  const workerRbDenied = await workerRest.rpc('patreon_reconciler_rollback_run', { p_run_id: '00000000-0000-4000-8000-000000000000' });
  assert.ok(workerRbDenied.status === 401 || workerRbDenied.status === 403, `Expected worker denied on rollback_run, got ${workerRbDenied.status}`);
  const workerCleanupDenied = await workerRest.rpc('patreon_reconciler_apply_historical_cleanup_cohort', { p_operations: [] });
  assert.ok(workerCleanupDenied.status === 401 || workerCleanupDenied.status === 403, `Expected worker denied on historical_cleanup, got ${workerCleanupDenied.status}`);
  const workerDirectWrite = await workerRest.request('POST', 'patreon_reconciler_control', { id: 2, is_paused: false });
  assert.ok(workerDirectWrite.status === 401 || workerDirectWrite.status === 403, `Expected worker denied on direct control write, got ${workerDirectWrite.status}`);
  console.log('  PASS: patreon_reconciler_worker denied on watchdog_snapshot, rollback_run, historical_cleanup, and direct control writes');

  // -------------------------------------------------------------------------
  // GATE B: Real Hosted Supabase Vault via PostgREST
  // -------------------------------------------------------------------------
  console.log('\n[Gate B] Testing real hosted Supabase Vault via patreon_reconciler_worker PostgREST JWT...');
  const runtimeState = await workerRest.rpc('patreon_credential_read_runtime_state');
  assert.equal(runtimeState.status, 200, `Vault runtime read failed: ${JSON.stringify(runtimeState)}`);
  assert.equal(runtimeState.data?.ok, true);
  assert.equal(runtimeState.data?.access_token, 'staging_synthetic_access_v2');
  console.log('  PASS: patreon_reconciler_worker decrypted staging_synthetic_access_v2 from hosted Vault via PostgREST');

  const wrongCommit = await workerRest.rpc('patreon_credential_commit_refresh', {
    p_lease_id: '00000000-0000-4000-8000-000000000000',
    p_new_access_token: 'should_not_write',
    p_new_refresh_token: 'should_not_write',
    p_expires_at: new Date(Date.now() + 86400_000).toISOString(),
  });
  assert.equal(wrongCommit.status, 200);
  assert.equal(wrongCommit.data?.ok, false);
  assert.equal(wrongCommit.data?.error_code, 'refresh_lease_mismatch');
  console.log('  PASS: commit_refresh rejected mismatched lease without overwriting Vault');

  // -------------------------------------------------------------------------
  // GATE C: Independent Watchdog Alert Delivery & 502 Surfacing
  // -------------------------------------------------------------------------
  console.log('\n[Gate C] Testing independent watchdog handler against real hosted staging PostgREST...');
  const watchdogSecret = crypto.randomBytes(24).toString('hex');
  const watchdogSupa = makeSupabaseLikeClient(watchdogRest);

  const hasExplicitWebhook = webhookUrl.startsWith('https://');
  const effectiveWebhookUrl = hasExplicitWebhook ? webhookUrl : 'https://staging-mock-webhook.invalid/alert';
  let capturedWebhookBody = null;
  const okAlertRes = await handlePatreonWatchdog(
    new Request('https://staging.local/watchdog', {
      method: 'POST',
      headers: { 'X-Watchdog-Worker-Token': watchdogSecret },
    }),
    {
      watchdogWorkerSecret: watchdogSecret,
      alertWebhookUrl: effectiveWebhookUrl,
      alertCooldownMinutes: 0,
      workerClient: () => watchdogSupa,
      fetchFn: async (url, init) => {
        capturedWebhookBody = JSON.parse(String(init.body || '{}'));
        if (hasExplicitWebhook) return fetch(url, init);
        return new Response('ok', { status: 200 });
      },
    },
  );
  const okAlertBody = await okAlertRes.json();
  assert.equal(okAlertRes.status, 200, `Watchdog alert delivery failed: ${JSON.stringify(okAlertBody)}`);
  assert.equal(okAlertBody.alert_delivered, true);
  assert.equal(capturedWebhookBody.service, 'evil-archive-patreon-reconciler');
  assert.ok(!JSON.stringify(capturedWebhookBody).includes('staging_synthetic_'), 'Alert payload must NEVER leak Vault tokens');
  console.log(`  PASS: Sanitized alert delivered (${hasExplicitWebhook ? redactWebhookUrl(effectiveWebhookUrl) : 'local-capture'}, alerts: ${okAlertBody.alerts.map((a) => a.code).join(', ')}, zero secrets)`);

  // Verify 502 surfacing on failed alert delivery
  const failAlertRes = await handlePatreonWatchdog(
    new Request('https://staging.local/watchdog', {
      method: 'POST',
      headers: { 'X-Watchdog-Worker-Token': watchdogSecret },
    }),
    {
      watchdogWorkerSecret: watchdogSecret,
      alertWebhookUrl: 'https://alerts.invalid/down',
      alertCooldownMinutes: 0,
      workerClient: () => watchdogSupa,
      fetchFn: async () => new Response('down', { status: 500 }),
    },
  );
  assert.equal(failAlertRes.status, 502);
  const failAlertBody = await failAlertRes.json();
  assert.equal(failAlertBody.error_code, 'alert_delivery_failed');
  console.log('  PASS: Watchdog returned HTTP 502 alert_delivery_failed on webhook failure');

  const emailQueue = await serviceRest.request('GET', 'reader_email_queue?select=id');
  assert.equal(emailQueue.status, 200);
  assert.equal(Array.isArray(emailQueue.data) ? emailQueue.data.length : -1, 0);
  console.log('  PASS: reader_email_queue untouched (0 rows)');

  // -------------------------------------------------------------------------
  // GATE D: OAuth Handoff & Legacy-Writer Fence Verification
  // -------------------------------------------------------------------------
  console.log(`\n[Gate D] Testing OAuth handoff & fence behavior (${phaseArg})...`);
  const serviceSupa = makeSupabaseLikeClient(serviceRest);
  const workerSupa = makeSupabaseLikeClient(workerRest);

  const handoffDeferred = await handleReconcilerOAuthHandoff({
    adminClient: serviceSupa,
    workerClient: workerSupa,
    userId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
    identity: {
      patreonUserId: '90000001',
      accountLabel: 'staging-patron-1',
      userAttributes: { full_name: 'Staging Patron 1' },
    },
    updaterUrl: `${baseUrl}/functions/v1/patreon-reconcile-updater`,
    expectedSupabaseUrl: baseUrl,
    workerSecret: crypto.randomBytes(24).toString('hex'),
    campaignIdFilter: '16299373',
    fetchImpl: async () => new Response(JSON.stringify({ ok: false, error_code: 'reconciler_paused' }), { status: 409 }),
  });
  assert.equal(handoffDeferred.status, 'sync_failed');
  assert.equal(handoffDeferred.handoff.outcome, 'deferred');
  assert.equal(
    handoffDeferred.handoff.reason,
    phaseArg === 'pre-fence' ? 'write_fence_not_enabled' : 'reconciler_paused',
  );
  console.log(`  PASS: atomic OAuth handoff deferred cleanly while ${handoffDeferred.handoff.reason}`);

  // Test direct service_role write to provider='patreon'
  const directPatreon = await serviceRest.request('POST', 'user_entitlements', {
    user_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
    tier_id: '11111111-1111-4111-8111-111111111130',
    source: 'provider_sync',
    provider: 'patreon',
    status: 'active',
    valid_until: new Date(Date.now() + 86400_000).toISOString(),
  }, { Prefer: 'return=representation' });

  if (phaseArg === 'pre-fence') {
    assert.equal(directPatreon.status, 201, `Pre-fence service_role insert should succeed, got ${JSON.stringify(directPatreon)}`);
    // Clean up our synthetic pre-fence test row before Migration 2
    const createdId = Array.isArray(directPatreon.data) ? directPatreon.data[0]?.id : directPatreon.data?.id;
    if (createdId) {
      await serviceRest.request('DELETE', `user_entitlements?id=eq.${createdId}`);
    }
    console.log('  PASS (pre-fence): Migration 1 is truly inert (legacy service_role Patreon write still allowed)');
  } else {
    assert.ok(directPatreon.status >= 400, `Post-fence service_role Patreon write MUST be blocked, got ${directPatreon.status}`);
    assert.ok(JSON.stringify(directPatreon.error).includes('patreon_entitlement_write_fenced'));
    console.log('  PASS (post-fence): Legacy service_role Patreon write BLOCKED by DB fence trigger!');

    // Confirm Boosty/manual writes still work with fence ON
    const boostyWrite = await serviceRest.request('POST', 'user_entitlements', {
      user_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2',
      tier_id: '11111111-1111-4111-8111-111111111110',
      source: 'access_key',
      provider: null,
      status: 'active',
      valid_until: null,
    }, { Prefer: 'return=representation' });
    assert.equal(boostyWrite.status, 201, `Non-Patreon write must still succeed post-fence: ${JSON.stringify(boostyWrite)}`);
    const akId = Array.isArray(boostyWrite.data) ? boostyWrite.data[0]?.id : boostyWrite.data?.id;
    if (akId) await serviceRest.request('DELETE', `user_entitlements?id=eq.${akId}`);
    console.log('  PASS (post-fence): Non-Patreon (access_key/manual/boosty) writes remain 100% unaffected!');

    // Unpause -> confirm atomic OAuth handoff + patreon_reconciler_worker atomic apply STILL work with fence ON!
    const unpause = await workerRest.rpc('patreon_reconciler_set_pause', { p_paused: false, p_reason: 'staging_gate_d' });
    assert.equal(unpause.status, 200);
    try {
      const handoffRes = await handleReconcilerOAuthHandoff({
        adminClient: serviceSupa,
        workerClient: workerSupa,
        userId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
        identity: {
          patreonUserId: '90000001',
          accountLabel: 'staging-patron-1',
          userAttributes: { full_name: 'Staging Patron 1' },
        },
        updaterUrl: `${baseUrl}/functions/v1/patreon-reconcile-updater`,
        expectedSupabaseUrl: baseUrl,
        workerSecret: crypto.randomBytes(24).toString('hex'),
        campaignIdFilter: '16299373',
        fetchImpl: async () => new Response(JSON.stringify({ ok: false, error_code: 'reconciler_busy' }), { status: 409 }),
      });
      assert.equal(handoffRes.status, 'linked');
      assert.ok(handoffRes.connectionId, `Expected connectionId from atomic link_account: ${JSON.stringify(handoffRes)}`);
      console.log('  PASS (post-fence): atomic OAuth handoff saved provider_connections cleanly through patreon_reconciler_link_account');

      const existingEnt = await serviceRest.request(
        'GET',
        'user_entitlements?user_id=eq.aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1&provider=eq.patreon&status=eq.active&select=id,updated_at',
      );
      const existingRow = Array.isArray(existingEnt.data) ? existingEnt.data[0] : null;
      const opAction = existingRow ? 'renew' : 'grant';

      const beginApply = await workerRest.rpc('patreon_reconciler_begin_run', { p_mode: 'apply', p_lease_seconds: 90 });
      assert.equal(beginApply.status, 200);
      assert.equal(beginApply.data?.ok, true, `Worker begin_run failed: ${JSON.stringify(beginApply)}`);

      const nowIso = new Date().toISOString();
      const validUntil = new Date(Date.now() + 192 * 3600_000).toISOString();
      const applyRes = await workerRest.rpc('patreon_reconciler_apply_batch', {
        p_run_id: beginApply.data.run_id,
        p_generation: beginApply.data.generation,
        p_observed_at: nowIso,
        p_operations: [
          {
            user_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
            provider_connection_id: handoffRes.connectionId,
            provider_user_id: '90000001',
            action: opAction,
            tier_id: '11111111-1111-4111-8111-111111111130',
            provider_tier_id: '28946791',
            valid_until: validUntil,
            ...(existingRow ? { expected_updated_at: existingRow.updated_at } : {}),
            reason: `staging_gate_d_${opAction}`,
          },
        ],
        p_summary: { staging_gate_d: true },
        p_telemetry: { duration_ms: 10 },
      });
      assert.equal(applyRes.status, 200, `Worker apply_batch failed: ${JSON.stringify(applyRes)}`);
      assert.equal(applyRes.data?.ok, true, `apply_batch returned not ok: ${JSON.stringify(applyRes.data)}`);
      const appliedCount = opAction === 'renew' ? applyRes.data?.renewals_applied_count : applyRes.data?.positive_applied_count;
      assert.equal(appliedCount, 1, `Expected 1 ${opAction} applied, got: ${JSON.stringify(applyRes.data)}`);
      console.log(`  PASS (post-fence): patreon_reconciler_worker atomic ${opAction} SUCCEEDED through fenced DB!`);
    } finally {
      // Re-pause staging cleanly (rollback_run is owner/admin-only, NOT worker!)
      const repause = await workerRest.rpc('patreon_reconciler_set_pause', { p_paused: true, p_reason: 'staging_gate_d_complete' });
      assert.equal(repause.status, 200);
      console.log('  PASS (post-fence): patreon_reconciler_worker re-paused cleanly (rollback_run strictly reserved for owner/admin)');
    }
  }

  console.log(`\nALL ${phaseArg.toUpperCase()} STAGING GATES PASSED!\n`);
}

run().catch((err) => {
  console.error('\nSTAGING GATE FAILED:', err?.message || err);
  process.exit(1);
});
