import test from 'node:test';
import assert from 'node:assert/strict';
import {
  constantTimeTokenEquals,
  handlePatreonReconcileShadow,
  validateShadowWindow,
} from '../supabase/functions/patreon-reconcile-shadow/shadow-handler.mjs';
import workerDefault, {
  PINNED_SHADOW_ORIGIN,
  PINNED_SHADOW_PATH,
  runShadowCronTick,
  validatePinnedTargetUrl,
} from '../workers/patreon-shadow-cron/src/worker.mjs';
import {
  buildUpdatePlan,
  evaluateWatchdogHealth,
  refreshCreatorCredentialsIfNeeded,
} from '../supabase/functions/patreon-reconcile-updater/updater-core.mjs';
import { handlePatreonReconcileUpdate } from '../supabase/functions/patreon-reconcile-updater/updater-handler.mjs';
import { handlePatreonWatchdog } from '../supabase/functions/patreon-reconcile-watchdog/watchdog-handler.mjs';
import {
  handleReconcilerOAuthHandoff,
  validatePinnedUpdaterUrl,
} from '../supabase/functions/patreon-oauth-callback/handoff.mjs';
import phase4CronDefault, {
  runPhase4CronTick,
  validatePinnedSupabaseOrigin,
} from '../workers/patreon-reconciler-cron/src/worker.mjs';
import fs from 'node:fs';
import vm from 'node:vm';

const VALID_SECRET = '0123456789abcdef0123456789abcdef0123456789abcdef';
const WINDOW_START = '2026-12-11T06:00:00.000Z';
const NOW = '2026-12-11T06:05:00.000Z';
const WINDOW_ACTIVE = '2026-12-11T18:00:00.000Z'; // Exactly 12h from WINDOW_START
const WINDOW_24H = '2026-12-12T06:00:00.000Z';    // 24h -> must be rejected!
const WINDOW_EXPIRED = '2026-12-11T06:04:59.000Z';
const PINNED_URL = `${PINNED_SHADOW_ORIGIN}${PINNED_SHADOW_PATH}`;

const MAPPINGS = [
  { provider_tier_id: '28946758', tier_id: 't10', tier_name: 'Resident Licker', tier_slug: 'resident-licker', tier_rank: 10 },
  { provider_tier_id: '29035365', tier_id: 't20', tier_name: 'Resident Tyrant', tier_slug: 'resident-tyrant', tier_rank: 20 },
  { provider_tier_id: '28946791', tier_id: 't30', tier_name: 'Resident Nemesis', tier_slug: 'resident-nemesis', tier_rank: 30 },
  { provider_tier_id: '29035411', tier_id: 't40', tier_name: 'Resident Evil', tier_slug: 'resident-evil', tier_rank: 40 },
];

function makeMember(uid, status, tierIds, cents = 0) {
  return {
    provider_user_id: String(uid),
    patron_status: status,
    tier_evidence: Array.isArray(tierIds) ? (tierIds.length > 0 ? 'present' : 'empty') : 'unknown',
    tier_ids: Array.isArray(tierIds) ? tierIds : [],
    amount_evidence: 'valid',
    currently_entitled_amount_cents: cents,
  };
}

function makeRoster(members) {
  return {
    ok: true,
    source_kind: 'patreon_v2_api',
    campaign_id: '16299373',
    started_at: '2026-12-11T05:59:55.000Z',
    finished_at: NOW,
    reported_total_final: members.length,
    free_tier_ids: ['25999999'],
    conflicting_tier_price_ids: [],
    members,
    telemetry: { duration_ms: 95, pages: 1, patreon_bytes: 1200, member_count: members.length },
  };
}

// ---------------------------------------------------------------------------
// Phase 3: Shadow Edge Function authorization, auto-expiry, fault test & output
// ---------------------------------------------------------------------------

test('Phase 3 shadow handler enforces narrow worker auth, hard <=12h window, post-DB recheck, and slot deduplication', async () => {
  assert.equal(await constantTimeTokenEquals(VALID_SECRET, VALID_SECRET), true);
  assert.equal(await constantTimeTokenEquals(VALID_SECRET.slice(0, -1) + 'x', VALID_SECRET), false);
  assert.equal(await constantTimeTokenEquals('', VALID_SECRET), false);

  // Explicit 12h window validation: 24h window MUST be rejected
  assert.equal(validateShadowWindow(WINDOW_START, WINDOW_24H, Date.parse(NOW)).error_code, 'shadow_window_exceeds_max_duration');
  assert.equal(validateShadowWindow(WINDOW_START, WINDOW_ACTIVE, Date.parse(WINDOW_START) - 1000).error_code, 'shadow_window_not_started');
  assert.equal(validateShadowWindow(WINDOW_START, WINDOW_ACTIVE, Date.parse(WINDOW_ACTIVE)).error_code, 'shadow_window_expired');
  assert.equal(validateShadowWindow(WINDOW_START, WINDOW_ACTIVE, Date.parse(NOW)).ok, true);

  let touchedDb = false;
  let touchedPatreon = false;
  const baseDeps = {
    shadowWorkerSecret: VALID_SECRET,
    shadowWindowStartedAt: WINDOW_START,
    shadowWindowExpiresAt: WINDOW_ACTIVE,
    nowIso: NOW,
    log: () => {},
    slotGuard: { inFlight: new Set(), completed: new Map() },
    serviceClient: () => { touchedDb = true; return {}; },
    loadSiteSnapshot: async () => { touchedDb = true; return { site: {}, db_telemetry: {} }; },
    fetchRoster: async () => { touchedPatreon = true; return makeRoster([]); },
  };

  assert.equal((await handlePatreonReconcileShadow(new Request('https://x.test', { method: 'GET' }), baseDeps)).status, 405);
  assert.equal((await handlePatreonReconcileShadow(
    new Request('https://x.test', { method: 'POST', headers: { 'X-Shadow-Worker-Token': 'short' } }),
    { ...baseDeps, shadowWorkerSecret: 'short' },
  )).status, 500);
  assert.equal((await handlePatreonReconcileShadow(
    new Request('https://x.test', { method: 'POST', headers: { Authorization: 'Bearer some-admin-jwt' } }),
    baseDeps,
  )).status, 401);
  assert.equal((await handlePatreonReconcileShadow(
    new Request('https://x.test', { method: 'POST', headers: { 'X-Shadow-Worker-Token': 'wrong-token-value-with-long-length-1234567890' } }),
    baseDeps,
  )).status, 401);

  // 24-hour window rejected with 500 shadow_window_exceeds_max_duration before DB/Patreon
  const tooLongRes = await handlePatreonReconcileShadow(
    new Request('https://x.test', { method: 'POST', headers: { 'X-Shadow-Worker-Token': VALID_SECRET } }),
    { ...baseDeps, shadowWindowExpiresAt: WINDOW_24H },
  );
  assert.equal(tooLongRes.status, 500);
  assert.equal((await tooLongRes.json()).error_code, 'shadow_window_exceeds_max_duration');

  // Missing start or end rejected with 500
  assert.equal((await handlePatreonReconcileShadow(
    new Request('https://x.test', { method: 'POST', headers: { 'X-Shadow-Worker-Token': VALID_SECRET } }),
    { ...baseDeps, shadowWindowStartedAt: '' },
  )).status, 500);

  // Expired window -> 410
  const expiredRes = await handlePatreonReconcileShadow(
    new Request('https://x.test', { method: 'POST', headers: { 'X-Shadow-Worker-Token': VALID_SECRET } }),
    { ...baseDeps, shadowWindowExpiresAt: WINDOW_EXPIRED },
  );
  assert.equal(expiredRes.status, 410);
  assert.equal((await expiredRes.json()).error_code, 'shadow_window_expired');

  // Fault test off by default (400), simulated cleanly when enabled (502)
  assert.equal((await handlePatreonReconcileShadow(
    new Request('https://x.test', { method: 'POST', headers: { 'X-Shadow-Worker-Token': VALID_SECRET, 'X-Shadow-Test-Fault': 'upstream_503' } }),
    { ...baseDeps, allowFaultTest: false },
  )).status, 400);
  const simFault = await handlePatreonReconcileShadow(
    new Request('https://x.test', { method: 'POST', headers: { 'X-Shadow-Worker-Token': VALID_SECRET, 'X-Shadow-Test-Fault': 'rate_limited_429' } }),
    { ...baseDeps, allowFaultTest: true },
  );
  assert.equal(simFault.status, 502);
  assert.equal((await simFault.json()).fault_simulated, true);

  assert.equal(touchedDb, false);
  assert.equal(touchedPatreon, false);

  // Recheck window AFTER slow DB read -> stops before Patreon fetch!
  let clockMs = Date.parse(WINDOW_ACTIVE) - 500;
  let patreonCalledAfterSlowDb = false;
  const slowDbRes = await handlePatreonReconcileShadow(
    new Request('https://x.test', { method: 'POST', headers: { 'X-Shadow-Worker-Token': VALID_SECRET } }),
    {
      ...baseDeps,
      nowMsFn: () => clockMs,
      serviceClient: () => ({}),
      loadSiteSnapshot: async () => {
        clockMs = Date.parse(WINDOW_ACTIVE) + 1000; // Window expires during DB read!
        return { site: { captured_at: NOW, mappings: MAPPINGS, readers: [] }, db_telemetry: { duration_ms: 1500 } };
      },
      fetchRoster: async () => { patreonCalledAfterSlowDb = true; return makeRoster([]); },
    },
  );
  assert.equal(slowDbRes.status, 410);
  assert.equal((await slowDbRes.json()).error_code, 'shadow_window_expired');
  assert.equal(patreonCalledAfterSlowDb, false, 'Patreon must NOT be called if window expired during DB read');

  // Three simultaneous Edge requests for the same 5-minute slot -> only 1 snapshot start!
  let snapshotStarts = 0;
  const sharedGuard = { inFlight: new Set(), completed: new Map() };
  const makeSlotReq = () => handlePatreonReconcileShadow(
    new Request('https://x.test', { method: 'POST', headers: { 'X-Shadow-Worker-Token': VALID_SECRET, 'X-Shadow-Slot': '5989872' } }),
    {
      ...baseDeps,
      slotGuard: sharedGuard,
      serviceClient: () => ({}),
      loadSiteSnapshot: async () => {
        snapshotStarts++;
        await new Promise((r) => setTimeout(r, 20));
        return {
          site: { captured_at: NOW, mappings: MAPPINGS, readers: [] },
          db_telemetry: { duration_ms: 20, query_count: 6, assembled_projection_bytes: 128 },
        };
      },
      fetchRoster: async () => makeRoster([]),
    },
  );
  const [s1, s2, s3] = await Promise.all([makeSlotReq(), makeSlotReq(), makeSlotReq()]);
  const statuses = [s1.status, s2.status, s3.status].sort();
  assert.deepEqual(statuses, [200, 409, 409]);
  assert.equal(snapshotStarts, 1);
});

test('Phase 3 shadow handler returns compact operational summary only (zero candidates, zero PII)', async () => {
  const res = await handlePatreonReconcileShadow(
    new Request('https://x.test', { method: 'POST', headers: { 'X-Shadow-Worker-Token': VALID_SECRET } }),
    {
      shadowWorkerSecret: VALID_SECRET,
      shadowWindowStartedAt: WINDOW_START,
      shadowWindowExpiresAt: WINDOW_ACTIVE,
      nowIso: NOW,
      log: () => {},
      slotGuard: { inFlight: new Set(), completed: new Map() },
      serviceClient: () => ({}),
      loadSiteSnapshot: async () => ({
        site: {
          captured_at: NOW,
          mappings: MAPPINGS,
          orphan_patreon_grants: 0,
          readers: [
            { provider_user_id: '9001', connection_status: 'active', excluded: false, patreon_rank: 30, patreon_valid_until: null, other_rank: 0 },
          ],
        },
        db_telemetry: { duration_ms: 40, query_count: 6, assembled_projection_bytes: 512 },
      }),
      fetchRoster: async () => makeRoster([makeMember('9001', 'active_patron', ['28946791'], 1000)]),
    },
  );
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.mode, 'shadow_read_only');
  assert.equal(body.summary.provider_states.entitled, 1);
  assert.equal(body.candidates, undefined);
  assert.ok(!JSON.stringify(body).includes('9001'));
});

// ---------------------------------------------------------------------------
// Phase 3: Isolated Cloudflare Worker Cron behavior (all 3 Agent A blockers)
// ---------------------------------------------------------------------------

test('Phase 3 Cloudflare Worker enforces 12h max, pins URL, blocks redirects, deduplicates 3 simultaneous ticks, rejects stale ticks, and validates log fields', async () => {
  const httpRes = await workerDefault.fetch();
  assert.equal(httpRes.status, 404);

  // Target URL pinning
  assert.equal(validatePinnedTargetUrl(PINNED_URL), PINNED_URL);
  assert.equal(validatePinnedTargetUrl('https://evil.example/functions/v1/patreon-reconcile-shadow'), null);
  assert.equal(validatePinnedTargetUrl(`${PINNED_URL}?x=1`), null);

  const baseEnv = {
    SUPABASE_SHADOW_URL: PINNED_URL,
    PATREON_SHADOW_WORKER_SECRET: VALID_SECRET,
    SHADOW_WINDOW_STARTED_AT: WINDOW_START,
    SHADOW_WINDOW_EXPIRES_AT: WINDOW_ACTIVE,
  };

  // 1. 24-hour window rejected locally with zero network calls
  let calledFetch = false;
  const r24h = await runShadowCronTick(
    { ...baseEnv, SHADOW_WINDOW_EXPIRES_AT: WINDOW_24H },
    { scheduledTime: Date.parse(NOW), nowMs: Date.parse(NOW), fetchFn: async () => { calledFetch = true; return new Response('{}'); }, log: () => {}, inFlightSlots: new Set(), cacheStore: null },
  );
  assert.equal(r24h.status, 'window_exceeds_max_12h');
  assert.equal(calledFetch, false);

  // 2. Stale tick (> 4m old) rejected locally with zero network calls
  const rStale = await runShadowCronTick(
    baseEnv,
    { scheduledTime: Date.parse(NOW) - 5 * 60 * 1000, nowMs: Date.parse(NOW), fetchFn: async () => { calledFetch = true; return new Response('{}'); }, log: () => {}, inFlightSlots: new Set(), cacheStore: null },
  );
  assert.equal(rStale.status, 'stale_tick_skipped');
  assert.equal(calledFetch, false);

  // 3. Unpinned target URL rejected locally with zero network calls
  const rBadUrl = await runShadowCronTick(
    { ...baseEnv, SUPABASE_SHADOW_URL: 'https://attacker.example/steal-token' },
    { scheduledTime: Date.parse(NOW), nowMs: Date.parse(NOW), fetchFn: async () => { calledFetch = true; return new Response('{}'); }, log: () => {}, inFlightSlots: new Set(), cacheStore: null },
  );
  assert.equal(rBadUrl.status, 'invalid_target_url');
  assert.equal(calledFetch, false);

  // 4. Redirect response (302) blocked with redirect: 'manual' (secret never forwarded)
  let seenRedirectMode = null;
  const rRedir = await runShadowCronTick(
    baseEnv,
    {
      scheduledTime: Date.parse(NOW),
      nowMs: Date.parse(NOW),
      inFlightSlots: new Set(),
      cacheStore: null,
      log: () => {},
      fetchFn: async (_url, init) => {
        seenRedirectMode = init.redirect;
        return new Response(null, { status: 302, headers: { Location: 'https://evil.example/steal' } });
      },
    },
  );
  assert.equal(seenRedirectMode, 'manual');
  assert.equal(rRedir.status, 'redirect_blocked');
  assert.equal(rRedir.http_status, 302);

  // 5. Three simultaneous duplicate ticks for the same 5m slot -> ONLY 1 outbound request!
  let outboundCalls = 0;
  const sharedInFlight = new Set();
  const cacheMap = new Map();
  const mockCache = {
    async match(req) { return cacheMap.get(req.url) || undefined; },
    async put(req, res) { cacheMap.set(req.url, res); },
  };
  const runDupTick = () => runShadowCronTick(baseEnv, {
    scheduledTime: Date.parse(NOW),
    nowMs: Date.parse(NOW),
    inFlightSlots: sharedInFlight,
    cacheStore: mockCache,
    log: () => {},
    fetchFn: async () => {
      outboundCalls++;
      await new Promise((r) => setTimeout(r, 20));
      return new Response(JSON.stringify({
        ok: true,
        run_id: '11111111-2222-3333-4444-555555555555',
        summary: { provider_states: { entitled: 285, not_entitled: 246, unknown: 64 }, decision_partition: { revoke: 112 } },
        telemetry: { total_duration_ms: 4200, patreon: { pages: 8 } },
      }), { status: 200 });
    },
  });
  const [d1, d2, d3] = await Promise.all([runDupTick(), runDupTick(), runDupTick()]);
  assert.equal(outboundCalls, 1, '3 simultaneous duplicate ticks must produce only 1 outbound fetch');
  assert.deepEqual([d1.status, d2.status, d3.status].sort(), ['duplicate_slot_skipped', 'duplicate_slot_skipped', 'ok']);

  // Second tick in a separate isolate hitting the same Cache API slot also skips cleanly
  const d4 = await runShadowCronTick(baseEnv, {
    scheduledTime: Date.parse(NOW),
    nowMs: Date.parse(NOW) + 1000,
    inFlightSlots: new Set(),
    cacheStore: mockCache,
    log: () => {},
    fetchFn: async () => { outboundCalls++; return new Response('{}'); },
  });
  assert.equal(d4.status, 'duplicate_slot_skipped');
  assert.equal(outboundCalls, 1);

  // 6. Arbitrary untrusted response strings are sanitized/rejected in logged output
  const rSanitized = await runShadowCronTick(baseEnv, {
    scheduledTime: Date.parse(NOW) + 300000,
    nowMs: Date.parse(NOW) + 300000,
    inFlightSlots: new Set(),
    cacheStore: null,
    log: () => {},
    fetchFn: async () => new Response(JSON.stringify({
      ok: false,
      run_id: 'ARBITRARY_NON_UUID_LOG_INJECTION',
      error_code: 'ARBITRARY_UNTRUSTED_ERROR_STRING',
      retryable: 'not-a-bool',
      summary: { provider_states: { entitled: '999_evil' } },
    }), { status: 502 }),
  });
  assert.equal(rSanitized.run_id, null);
  assert.equal(rSanitized.error_code, 'unrecognized_error_code');
  assert.equal(rSanitized.retryable, null);
  assert.equal(rSanitized.entitled, null);
  assert.ok(!JSON.stringify(rSanitized).includes('ARBITRARY_'));

  // 7. Cache API exception does NOT leave slotKey stuck in inFlightSlots
  const errInFlight = new Set();
  const throwingCache = { async match() { throw new Error('cache_boom'); }, async put() {} };
  const rCacheErr = await runShadowCronTick(baseEnv, {
    scheduledTime: Date.parse(NOW) + 600000,
    nowMs: Date.parse(NOW) + 600000,
    inFlightSlots: errInFlight,
    cacheStore: throwingCache,
    log: () => {},
    fetchFn: async () => new Response(JSON.stringify({ ok: true, run_id: '11111111-2222-3333-4444-555555555555' }), { status: 200 }),
  });
  assert.equal(rCacheErr.status, 'ok');
  assert.equal(errInFlight.size, 0, 'inFlightSlots must be cleaned up even if Cache API throws');
});

// ---------------------------------------------------------------------------
// Phase 4: Updater plan, Vault credential refresh, watchdog & handler
// ---------------------------------------------------------------------------

test('Phase 4 buildUpdatePlan produces bounded Patreon operations only and protects excluded/unknown/fresh/independent grants', () => {
  const roster = makeRoster([
    makeMember('1', 'active_patron', ['28946791'], 1000), // grant (site=0)
    makeMember('2', 'active_patron', ['28946791'], 1000), // renew (NULL indefinite -> bounded 192h!)
    makeMember('3', 'active_patron', ['28946791'], 1000), // renew (expiring < 169h -> 192h)
    makeMember('4', 'active_patron', ['28946791'], 1000), // lease_fresh_noop (>= 169h)
    makeMember('5', 'active_patron', ['29035411'], 2000), // upgrade (30 -> 40)
    makeMember('6', 'active_patron', ['28946758'], 300),  // downgrade (30 -> 10)
    makeMember('7', 'former_patron', [], 0),              // revoke (site=20 -> revoked)
    makeMember('8', 'declined_patron', ['28946758'], 300),// anomalous status with lower tier -> hold downgrade!
  ]);
  const site = {
    captured_at: NOW,
    mappings: MAPPINGS,
    readers: [
      { user_id: 'u1', provider_connection_id: 'c1', provider_user_id: '1', connection_status: 'active', excluded: false, patreon_rank: 0, patreon_valid_until: null, other_rank: 40 },
      { user_id: 'u2', provider_connection_id: 'c2', provider_user_id: '2', connection_status: 'active', excluded: false, patreon_rank: 30, patreon_valid_until: null, other_rank: 0 },
      { user_id: 'u3', provider_connection_id: 'c3', provider_user_id: '3', connection_status: 'active', excluded: false, patreon_rank: 30, patreon_valid_until: '2026-12-17T00:00:00.000Z', other_rank: 0 },
      { user_id: 'u4', provider_connection_id: 'c4', provider_user_id: '4', connection_status: 'active', excluded: false, patreon_rank: 30, patreon_valid_until: '2026-12-19T00:00:00.000Z', other_rank: 0 },
      { user_id: 'u5', provider_connection_id: 'c5', provider_user_id: '5', connection_status: 'active', excluded: false, patreon_rank: 30, patreon_valid_until: '2026-12-19T00:00:00.000Z', other_rank: 0 },
      { user_id: 'u6', provider_connection_id: 'c6', provider_user_id: '6', connection_status: 'active', excluded: false, patreon_rank: 30, patreon_valid_until: '2026-12-19T00:00:00.000Z', other_rank: 0 },
      { user_id: 'u7', provider_connection_id: 'c7', provider_user_id: '7', connection_status: 'active', excluded: false, patreon_rank: 20, patreon_valid_until: null, other_rank: 0 },
      { user_id: 'u8', provider_connection_id: 'c8', provider_user_id: '8', connection_status: 'active', excluded: false, patreon_rank: 30, patreon_valid_until: '2026-12-19T00:00:00.000Z', other_rank: 0 },
      { user_id: 'u9', provider_connection_id: 'c9', provider_user_id: '999', connection_status: 'active', excluded: false, patreon_rank: 30, patreon_valid_until: null, other_rank: 0 }, // missing -> unknown_held
      { user_id: 'uAdmin', provider_connection_id: 'cA', provider_user_id: '777', connection_status: 'active', excluded: true, patreon_rank: 40, patreon_valid_until: null, other_rank: 40 },
    ],
  };

  const plan = buildUpdatePlan({ roster, site, observedAt: NOW });
  assert.equal(plan.ok, true);
  assert.equal(plan.counts.grant, 1);
  assert.equal(plan.counts.renew, 2);
  assert.equal(plan.counts.upgrade, 1);
  assert.equal(plan.counts.downgrade, 1);
  assert.equal(plan.counts.revoke, 1);
  assert.equal(plan.counts.lease_fresh_noop, 1);
  assert.equal(plan.counts.unknown_held, 2);
  assert.equal(plan.counts.excluded_skipped, 1);
  assert.equal(plan.positive_operations_count, 4);
  assert.equal(plan.adverse_operations_count, 2);

  // Every active operation MUST carry a bounded valid_until (never null!) and exact provider_tier_id
  for (const op of plan.operations) {
    if (op.action !== 'revoke') {
      assert.equal(op.valid_until, '2026-12-19T06:05:00.000Z');
      assert.ok(op.tier_id);
      assert.ok(op.provider_tier_id);
    }
  }

  // Returning member with expired status='active' row carries expired_patreon_updated_at into grant!
  const returningPlan = buildUpdatePlan({
    roster: makeRoster([makeMember('55', 'active_patron', ['28946758'], 300)]),
    site: {
      captured_at: NOW,
      mappings: MAPPINGS,
      readers: [{
        user_id: 'u55',
        provider_connection_id: 'c55',
        provider_user_id: '55',
        connection_status: 'active',
        excluded: false,
        patreon_rank: 0,
        patreon_valid_until: null,
        patreon_updated_at: null,
        expired_patreon_updated_at: '2026-12-10T06:00:00.000Z',
        other_rank: 0,
      }],
    },
    observedAt: NOW,
  });
  assert.equal(returningPlan.ok, true);
  assert.equal(returningPlan.operations.length, 1);
  assert.equal(returningPlan.operations[0].action, 'grant');
  assert.equal(returningPlan.operations[0].provider_tier_id, '28946758');
  assert.equal(returningPlan.operations[0].expected_updated_at, '2026-12-10T06:00:00.000Z');
});

test('Phase 4 refreshCreatorCredentialsIfNeeded uses committed DB lease, blocks redirects, and halts replay on ambiguous failure', async () => {
  const fresh = await refreshCreatorCredentialsIfNeeded({
    credentialState: { token_expires_at: '2026-12-20T00:00:00.000Z', needs_manual_intervention: false },
    nowIso: NOW,
  });
  assert.equal(fresh.ok, true);
  assert.equal(fresh.refreshed, false);

  let committed = null;
  let seenRedirect = null;
  const okRefresh = await refreshCreatorCredentialsIfNeeded({
    credentialState: { token_expires_at: '2026-12-11T12:00:00.000Z', needs_manual_intervention: false },
    nowIso: NOW,
    acquireLease: async () => ({ ok: true, lease_id: 'lease-1', refresh_token: 'old_refresh_tok' }),
    oauthFetchFn: async (_url, init) => {
      seenRedirect = init.redirect;
      return new Response(JSON.stringify({
        access_token: 'new_access_tok',
        refresh_token: 'new_refresh_tok',
        expires_in: 2592000,
      }), { status: 200 });
    },
    commitRefresh: async (leaseId, a, r, exp) => { committed = { leaseId, a, r, exp }; return { ok: true }; },
    markFailure: async () => {},
  });
  assert.equal(okRefresh.ok, true);
  assert.equal(okRefresh.refreshed, true);
  assert.equal(seenRedirect, 'manual');
  assert.equal(committed.leaseId, 'lease-1');
  assert.equal(committed.a, 'new_access_tok');

  // 3xx redirect blocked and marked manual
  let redirMarked = false;
  const redirFail = await refreshCreatorCredentialsIfNeeded({
    credentialState: { token_expires_at: '2026-12-11T12:00:00.000Z', needs_manual_intervention: false },
    nowIso: NOW,
    acquireLease: async () => ({ ok: true, lease_id: 'lease-redir', refresh_token: 'tok' }),
    oauthFetchFn: async () => new Response(null, { status: 302, headers: { Location: 'https://evil.example' } }),
    commitRefresh: async () => ({ ok: true }),
    markFailure: async (_id, code, manual) => { if (code === 'oauth_refresh_redirect_blocked' && manual) redirMarked = true; },
  });
  assert.equal(redirFail.ok, false);
  assert.equal(redirFail.error_code, 'oauth_refresh_redirect_blocked');
  assert.equal(redirMarked, true);

  // Ambiguous network error -> marks needs_manual_intervention = true
  let markedManual = false;
  const failed = await refreshCreatorCredentialsIfNeeded({
    credentialState: { token_expires_at: '2026-12-11T12:00:00.000Z', needs_manual_intervention: false },
    nowIso: NOW,
    acquireLease: async () => ({ ok: true, lease_id: 'lease-2', refresh_token: 'single_use_tok' }),
    oauthFetchFn: async () => { throw new Error('socket hang up'); },
    commitRefresh: async () => ({ ok: true }),
    markFailure: async (_id, code, manual) => { if (code === 'oauth_refresh_network_ambiguous' && manual) markedManual = true; },
  });
  assert.equal(failed.ok, false);
  assert.equal(failed.error_code, 'oauth_refresh_network_ambiguous');
  assert.equal(markedManual, true);
});

test('Phase 4 watchdog handler & evaluator detect missed applies, failures, credential blocks, and nearing grant expiry, and deliver isolated alerts', async () => {
  const healthy = evaluateWatchdogHealth({
    controlState: {
      is_paused: false,
      consecutive_failures: 0,
      last_healthy_sweep_at: '2026-12-11T06:00:00.000Z',
      last_healthy_apply_at: '2026-12-11T06:00:00.000Z',
    },
    credentialState: { needs_manual_intervention: false },
    latestRun: { destructive_lane_halted: false },
    soonestActivePatreonExpiry: '2026-12-18T12:00:00.000Z',
    nowIso: NOW,
  });
  assert.equal(healthy.healthy, true);
  assert.equal(healthy.severity, 'ok');

  let deliveredPayload = null;
  const wdRes = await handlePatreonWatchdog(
    new Request('https://x.test', { method: 'POST', headers: { 'X-Watchdog-Worker-Token': VALID_SECRET } }),
    {
      watchdogWorkerSecret: VALID_SECRET,
      alertWebhookUrl: 'https://alerts.example/patreon-watchdog',
      nowIso: NOW,
      workerClient: () => ({
        rpc: async () => ({
          data: {
            control: { is_paused: false, consecutive_failures: 4, last_healthy_sweep_at: '2026-12-11T05:00:00.000Z', last_healthy_apply_at: '2026-12-11T04:00:00.000Z' },
            credential: { needs_manual_intervention: true, last_error_code: 'oauth_refresh_rejected' },
            latest_run: { id: 'run-9', destructive_lane_halted: true, adverse_skipped_count: 42 },
            soonest_active_patreon_expiry: '2026-12-15T06:00:00.000Z', // 96h < 144h threshold!
          },
          error: null,
        }),
      }),
      fetchFn: async (_url, init) => {
        assert.equal(init.redirect, 'manual');
        deliveredPayload = JSON.parse(init.body);
        return new Response('ok', { status: 200 });
      },
    },
  );
  assert.equal(wdRes.status, 200);
  const wdBody = await wdRes.json();
  assert.equal(wdBody.healthy, false);
  assert.equal(wdBody.alert_delivered, true);
  const codes = deliveredPayload.alerts.map((a) => a.code);
  assert.ok(codes.includes('apply_stalled'));
  assert.ok(codes.includes('consecutive_failures_threshold_reached'));
  assert.ok(codes.includes('credential_needs_manual_intervention'));
  assert.ok(codes.includes('circuit_breaker_halted_destructive_lane'));
  assert.ok(codes.includes('grant_expiry_cushion_eroding'));

  // Arbitrary stored error text is allowlisted ('unrecognized_code') and failed alert delivery returns HTTP 502!
  let failPayload = null;
  const wdFailRes = await handlePatreonWatchdog(
    new Request('https://x.test', { method: 'POST', headers: { 'X-Watchdog-Worker-Token': VALID_SECRET } }),
    {
      watchdogWorkerSecret: VALID_SECRET,
      alertWebhookUrl: 'https://alerts.example/patreon-watchdog',
      nowIso: NOW,
      workerClient: () => ({
        rpc: async () => ({
          data: {
            control: { is_paused: true, pause_reason: 'ARBITRARY_RAW_DB_SECRET_TEXT', consecutive_failures: 0, last_healthy_sweep_at: NOW },
            credential: { needs_manual_intervention: true, last_error_code: 'ARBITRARY_UNTRUSTED_ERROR_TEXT' },
            latest_run: { destructive_lane_halted: false },
            soonest_active_patreon_expiry: null,
          },
          error: null,
        }),
      }),
      fetchFn: async (_url, init) => {
        failPayload = JSON.parse(init.body);
        return new Response('down', { status: 500 });
      },
    },
  );
  assert.equal(wdFailRes.status, 502);
  const wdFailBody = await wdFailRes.json();
  assert.equal(wdFailBody.ok, false);
  assert.equal(wdFailBody.error_code, 'alert_delivery_failed');
  assert.ok(!JSON.stringify(failPayload).includes('ARBITRARY_'));
  assert.equal(failPayload.alerts.find((a) => a.code === 'reconciler_paused').pause_reason, 'unrecognized_code');
  assert.equal(failPayload.alerts.find((a) => a.code === 'credential_needs_manual_intervention').last_error_code, 'unrecognized_code');
});

test('Phase 4 handlePatreonReconcileUpdate reads Vault token every run, enforces targeted confirmation, and calls atomic apply_batch without bulk override', async () => {
  const r401 = await handlePatreonReconcileUpdate(
    new Request('https://x.test', { method: 'POST' }),
    { updaterWorkerSecret: VALID_SECRET, workerClient: () => ({}) },
  );
  assert.equal(r401.status, 401);

  const rPaused = await handlePatreonReconcileUpdate(
    new Request('https://x.test', { method: 'POST', headers: { 'X-Reconciler-Worker-Token': VALID_SECRET } }),
    {
      updaterWorkerSecret: VALID_SECRET,
      workerClient: () => ({
        rpc: async () => ({ data: { ok: false, error_code: 'reconciler_paused' }, error: null }),
      }),
    },
  );
  assert.equal(rPaused.status, 409);

  // Healthy apply: reads Vault token, holds unconfirmed revoke, applies grant via narrow workerClient
  const rpcCalls = [];
  let seenPatreonToken = null;
  const rOk = await handlePatreonReconcileUpdate(
    new Request('https://x.test', { method: 'POST', headers: { 'X-Reconciler-Worker-Token': VALID_SECRET } }),
    {
      updaterWorkerSecret: VALID_SECRET,
      nowIso: NOW,
      campaignId: '16299373',
      requireTargetedConfirmation: true,
      workerClient: () => ({
        rpc: async (name, params) => {
          rpcCalls.push({ name, params });
          if (name === 'patreon_reconciler_begin_run') {
            return { data: { ok: true, run_id: 'run-1', generation: 7, rolling_24h_adverse_count: 0, circuit_breaker_limits: {} }, error: null };
          }
          if (name === 'patreon_credential_read_runtime_state') {
            return { data: { ok: true, access_token: 'vault_persisted_tok', token_expires_at: '2026-12-25T00:00:00.000Z', needs_manual_intervention: false }, error: null };
          }
          if (name === 'patreon_reconciler_apply_batch') {
            return { data: { ok: true, run_id: 'run-1', generation: 7, positive_applied_count: 1, adverse_applied_count: 0 }, error: null };
          }
          return { data: { ok: true }, error: null };
        },
      }),
      loadSiteSnapshot: async () => ({
        site: {
          captured_at: NOW,
          mappings: MAPPINGS,
          readers: [
            { user_id: 'u1', provider_connection_id: 'c1', provider_user_id: '1', connection_status: 'active', excluded: false, patreon_rank: 0, patreon_valid_until: null, other_rank: 0 },
            { user_id: 'u2', provider_connection_id: 'c2', provider_user_id: '2', connection_status: 'active', excluded: false, patreon_rank: 30, patreon_valid_until: null, other_rank: 0 },
            { user_id: 'u3', provider_connection_id: 'c3', provider_user_id: '3', connection_status: 'active', excluded: false, patreon_rank: 30, patreon_valid_until: null, other_rank: 0 },
          ],
        },
        db_telemetry: { duration_ms: 25, query_count: 6 },
      }),
      fetchRoster: async ({ creatorAccessToken }) => {
        seenPatreonToken = creatorAccessToken;
        return makeRoster([
          makeMember('1', 'active_patron', ['28946791'], 1000),
          makeMember('2', 'former_patron', [], 0), // confirmed on 2nd read -> applied!
          makeMember('3', 'former_patron', [], 0), // flips back to active on 2nd read -> held!
        ]);
      },
      fetchConfirmationRoster: async () => makeRoster([
        makeMember('1', 'active_patron', ['28946791'], 1000),
        makeMember('2', 'former_patron', [], 0),
        makeMember('3', 'active_patron', ['28946791'], 1000),
      ]),
    },
  );
  assert.equal(rOk.status, 200);
  const body = await rOk.json();
  assert.equal(body.ok, true);
  assert.equal(seenPatreonToken, 'vault_persisted_tok');
  assert.equal(body.counts.grant, 1);
  assert.equal(body.counts.revoke, 1);
  assert.equal(body.counts.adverse_confirmed, 1);
  assert.equal(body.counts.adverse_unconfirmed_held, 1);
  const applyCall = rpcCalls.find((c) => c.name === 'patreon_reconciler_apply_batch');
  assert.ok(applyCall);
  assert.equal(applyCall.params.p_allow_bulk_override, undefined, 'routine apply_batch must not accept bulk override');
  assert.equal(applyCall.params.p_operations.length, 2);
  assert.deepEqual(applyCall.params.p_operations.map((o) => `${o.user_id}:${o.action}`), ['u1:grant', 'u2:revoke']);
});

test('Phase 4 OAuth initial-grant handoff links identity without direct entitlement writes and handles applied, no-tier, busy, paused, and redirect outcomes', async () => {
  assert.throws(() => validatePinnedUpdaterUrl('http://cqgrulawpwkrdvxagzez.supabase.co/functions/v1/patreon-reconcile-updater'), /https/);
  assert.throws(() => validatePinnedUpdaterUrl('https://cqgrulawpwkrdvxagzez.supabase.co/functions/v1/other-fn'), /path_mismatch/);
  assert.throws(() => validatePinnedUpdaterUrl('https://cqgrulawpwkrdvxagzez.supabase.co/functions/v1/patreon-reconcile-updater?x=1'), /query_or_hash/);

  const UPDATER_URL = 'https://cqgrulawpwkrdvxagzez.supabase.co/functions/v1/patreon-reconcile-updater';

  const makeAdminMock = (activeGrants = []) => ({
    from(table) {
      if (table === 'user_entitlements') {
        return {
          select() {
            const chain = {
              eq() { return chain; },
              then(resolve) { return resolve({ data: activeGrants, error: null }); },
            };
            return chain;
          },
        };
      }
      throw new Error(`unexpected_table_access:${table}`);
    },
  });

  const makeWorkerLinkMock = (overrideResult = {}) => {
    const rpcCalls = [];
    return {
      rpcCalls,
      rpc: async (name, params) => {
        rpcCalls.push({ name, params });
        return {
          data: {
            ok: true,
            connection_id: 'conn-1',
            previous_provider_user_id: null,
            identity_switched: false,
            relinked_after_disconnect: false,
            revoked_count: 0,
            ...overrideResult,
          },
          error: null,
        };
      },
    };
  };

  // 1. Immediate grant applied -> linked + grants: 1 via atomic patreon_reconciler_link_account RPC.
  const admin1 = makeAdminMock([{ id: 'e1', valid_from: '2026-12-01T00:00:00.000Z', valid_until: '2099-01-01T00:00:00.000Z', metadata: { patreon_provider_user_id: '999' } }]);
  const worker1 = makeWorkerLinkMock();
  let seenHeaders = null;
  let seenRedirect = null;
  const res1 = await handleReconcilerOAuthHandoff({
    adminClient: admin1,
    workerClient: worker1,
    userId: 'u-new',
    identity: { patreonUserId: '999', accountLabel: 'patron@example.test', userAttributes: { full_name: 'Patron' } },
    updaterUrl: UPDATER_URL,
    workerSecret: VALID_SECRET,
    campaignIdFilter: '16299373',
    fetchImpl: async (_url, init) => {
      seenHeaders = init.headers;
      seenRedirect = init.redirect;
      return new Response(JSON.stringify({ ok: true, applied: 1 }), { status: 200 });
    },
  });
  assert.equal(res1.status, 'linked');
  assert.equal(res1.grants, 1);
  assert.equal(seenRedirect, 'manual');
  assert.equal(seenHeaders['X-Reconciler-Worker-Token'], VALID_SECRET);
  assert.equal(worker1.rpcCalls.length, 1);
  assert.equal(worker1.rpcCalls[0].name, 'patreon_reconciler_link_account');

  // 2. Updater completed cleanly, reader has no active paid tier -> no_matching_tier.
  const admin2 = makeAdminMock([]);
  const res2 = await handleReconcilerOAuthHandoff({
    adminClient: admin2,
    workerClient: makeWorkerLinkMock(),
    userId: 'u-free',
    identity: { patreonUserId: '998', accountLabel: 'free@example.test' },
    updaterUrl: UPDATER_URL,
    workerSecret: VALID_SECRET,
    fetchImpl: async () => new Response(JSON.stringify({ ok: true, applied: 0 }), { status: 200 }),
  });
  assert.equal(res2.status, 'no_matching_tier');
  assert.equal(res2.grants, 0);

  // 3. Updater busy (409), paused, or redirecting (302) -> link saved safely, returns linked (grants: 0) for next sweep.
  for (const [status, body, expectedReason] of [
    [409, { ok: false, error_code: 'lease_held' }, 'reconciler_busy_or_paused'],
    [200, { ok: true, paused: true }, 'reconciler_paused_or_skipped'],
    [302, null, 'redirect_blocked'],
  ]) {
    const adminDeferred = makeAdminMock([]);
    const workerDeferred = makeWorkerLinkMock();
    const resDef = await handleReconcilerOAuthHandoff({
      adminClient: adminDeferred,
      workerClient: workerDeferred,
      userId: 'u-def',
      identity: { patreonUserId: '997', accountLabel: 'def@example.test' },
      updaterUrl: UPDATER_URL,
      workerSecret: VALID_SECRET,
      fetchImpl: async () => new Response(body ? JSON.stringify(body) : '', { status }),
    });
    assert.equal(resDef.status, 'linked');
    assert.equal(resDef.grants, 0);
    assert.equal(resDef.handoff.outcome, 'deferred');
    assert.equal(resDef.handoff.reason, expectedReason);
    assert.equal(workerDeferred.rpcCalls.length, 1);
  }
});

test('Phase 4 watchdog supports direct Resend Gmail alert delivery (isolated from reader_email_queue), sanitizes text, and returns 502 on failure', async () => {
  let sentUrl = null;
  let sentAuth = null;
  let sentBody = null;
  const mockSnapClient = () => ({
    rpc: async () => ({
      data: {
        control: { is_paused: true, pause_reason: 'ARBITRARY_SECRET_LEAK', consecutive_failures: 0, last_healthy_sweep_at: NOW },
        credential: { needs_manual_intervention: false },
        latest_run: { destructive_lane_halted: false },
        soonest_active_patreon_expiry: null,
      },
      error: null,
    }),
  });

  const okRes = await handlePatreonWatchdog(
    new Request('https://x.test', { method: 'POST', headers: { 'X-Watchdog-Worker-Token': VALID_SECRET } }),
    {
      watchdogWorkerSecret: VALID_SECRET,
      resendApiKey: 're_test_key_123',
      alertEmailTo: 'owner@gmail.com',
      alertEmailFrom: 'Evil Archive Alerts <alerts@evilarchives.com>',
      nowIso: NOW,
      workerClient: mockSnapClient,
      fetchFn: async (url, init) => {
        sentUrl = url;
        sentAuth = init.headers.Authorization;
        assert.equal(init.redirect, 'manual');
        sentBody = JSON.parse(init.body);
        return new Response(JSON.stringify({ id: 'email-1' }), { status: 200 });
      },
    },
  );
  assert.equal(okRes.status, 200);
  const okBody = await okRes.json();
  assert.equal(okBody.alert_channel, 'resend_email');
  assert.equal(okBody.alert_delivered, true);
  assert.equal(sentUrl, 'https://api.resend.com/emails');
  assert.equal(sentAuth, 'Bearer re_test_key_123');
  assert.deepEqual(sentBody.to, ['owner@gmail.com']);
  assert.ok(!sentBody.text.includes('ARBITRARY_SECRET_LEAK'));
  assert.ok(sentBody.text.includes('unrecognized_code'));

  const failRes = await handlePatreonWatchdog(
    new Request('https://x.test', { method: 'POST', headers: { 'X-Watchdog-Worker-Token': VALID_SECRET } }),
    {
      watchdogWorkerSecret: VALID_SECRET,
      resendApiKey: 're_test_key_123',
      alertEmailTo: 'owner@gmail.com',
      alertEmailFrom: 'Evil Archive Alerts <alerts@evilarchives.com>',
      nowIso: NOW,
      workerClient: mockSnapClient,
      fetchFn: async () => new Response('rate limited', { status: 429 }),
    },
  );
  assert.equal(failRes.status, 502);
  const failBody = await failRes.json();
  assert.equal(failBody.error_code, 'alert_delivery_failed');
  assert.equal(failBody.alert_channel, 'resend_email');
  assert.equal(failBody.alert_status, 429);
});

test('Batch 2: Watchdog fails closed on missing destinations, fails over Resend->webhook, alerts on snapshot failure, throttles via cooldown, and catches fence/lockout', async () => {
  // 1. Missing alert destinations MUST return HTTP 500 even on healthy state (never silent 200!).
  const noDestRes = await handlePatreonWatchdog(
    new Request('https://x.test', { method: 'POST', headers: { 'X-Watchdog-Worker-Token': VALID_SECRET } }),
    {
      watchdogWorkerSecret: VALID_SECRET,
      nowIso: NOW,
      workerClient: () => ({ rpc: async () => { throw new Error('should not query DB before checking destinations'); } }),
    },
  );
  assert.equal(noDestRes.status, 500);
  assert.equal((await noDestRes.json()).error_code, 'watchdog_alert_destination_not_configured');

  // 2. Resend 429 automatically fails over to webhook_failover (NOT dead else-if!).
  const calls = [];
  const recordedSigs = [];
  const failoverRes = await handlePatreonWatchdog(
    new Request('https://x.test', { method: 'POST', headers: { 'X-Watchdog-Worker-Token': VALID_SECRET } }),
    {
      watchdogWorkerSecret: VALID_SECRET,
      resendApiKey: 're_test_key',
      alertEmailTo: 'owner@gmail.com',
      alertEmailFrom: 'alerts@evilarchives.com',
      alertWebhookUrl: 'https://failover.example/hook',
      nowIso: NOW,
      workerClient: () => ({
        rpc: async (name, params) => {
          if (name === 'patreon_reconciler_record_watchdog_alert') {
            recordedSigs.push(params.p_signature);
            return { data: { ok: true }, error: null };
          }
          return {
            data: {
              control: { is_paused: false, fence_enabled: false, consecutive_failures: 0, last_healthy_sweep_at: NOW, last_healthy_apply_at: NOW },
              credential: { needs_manual_intervention: false },
              latest_run: { destructive_lane_halted: false },
              soonest_active_patreon_expiry: null,
              active_future_patreon_grants_count: 0,
              expired_active_patreon_grants_count: 12,
            },
            error: null,
          };
        },
      }),
      fetchFn: async (url) => {
        calls.push(url);
        if (url.includes('resend.com')) return new Response('rate limited', { status: 429 });
        return new Response('ok', { status: 200 });
      },
    },
  );
  assert.equal(failoverRes.status, 200);
  const failoverBody = await failoverRes.json();
  assert.equal(failoverBody.alert_channel, 'webhook_failover');
  assert.equal(failoverBody.alert_delivered, true);
  assert.deepEqual(calls, ['https://api.resend.com/emails', 'https://failover.example/hook']);
  const alertCodes = failoverBody.alerts.map((a) => a.code);
  assert.ok(alertCodes.includes('write_fence_disabled'));
  assert.ok(alertCodes.includes('all_patreon_grants_expired'));
  assert.equal(recordedSigs.length, 1);

  // 3. Cooldown suppresses identical repeat alert within 180 min without calling Resend!
  let cooldownFetchCount = 0;
  const cdRes = await handlePatreonWatchdog(
    new Request('https://x.test', { method: 'POST', headers: { 'X-Watchdog-Worker-Token': VALID_SECRET } }),
    {
      watchdogWorkerSecret: VALID_SECRET,
      resendApiKey: 're_test_key',
      alertEmailTo: 'owner@gmail.com',
      alertEmailFrom: 'alerts@evilarchives.com',
      nowIso: NOW,
      workerClient: () => ({
        rpc: async () => ({
          data: {
            control: {
              is_paused: true,
              pause_reason: 'manual_pause',
              consecutive_failures: 0,
              last_healthy_sweep_at: NOW,
              last_alert_signature: 'warning:reconciler_paused',
              last_alert_sent_at: '2026-12-11T05:30:00.000Z', // 35 min ago < 180 min
            },
            credential: { needs_manual_intervention: false },
            latest_run: { destructive_lane_halted: false },
            soonest_active_patreon_expiry: null,
          },
          error: null,
        }),
      }),
      fetchFn: async () => { cooldownFetchCount++; return new Response('ok', { status: 200 }); },
    },
  );
  assert.equal(cdRes.status, 200);
  const cdBody = await cdRes.json();
  assert.equal(cdBody.alert_suppressed_cooldown, true);
  assert.equal(cooldownFetchCount, 0);

  // 4. Snapshot DB/JWT error OR thrown exception STILL delivers critical alert before returning HTTP 502!
  let snapAlertSent = 0;
  for (const badClient of [
    () => ({ rpc: async () => ({ data: null, error: { message: 'db down' } }) }),
    () => ({ rpc: async () => { throw new Error('network reset'); } }),
  ]) {
    const snapFailRes = await handlePatreonWatchdog(
      new Request('https://x.test', { method: 'POST', headers: { 'X-Watchdog-Worker-Token': VALID_SECRET } }),
      {
        watchdogWorkerSecret: VALID_SECRET,
        alertWebhookUrl: 'https://failover.example/hook',
        nowIso: NOW,
        workerClient: badClient,
        fetchFn: async (_url, init) => {
          const b = JSON.parse(init.body);
          assert.equal(b.alerts[0].code, 'watchdog_snapshot_failed');
          snapAlertSent += 1;
          return new Response('ok', { status: 200 });
        },
      },
    );
    assert.equal(snapFailRes.status, 502);
  }
  assert.equal(snapAlertSent, 2);

  // 5. Cooldown RPC error is surfaced cleanly via cooldown_recorded: false
  const cdErrRes = await handlePatreonWatchdog(
    new Request('https://x.test', { method: 'POST', headers: { 'X-Watchdog-Worker-Token': VALID_SECRET } }),
    {
      watchdogWorkerSecret: VALID_SECRET,
      alertWebhookUrl: 'https://failover.example/hook',
      nowIso: NOW,
      workerClient: () => ({
        rpc: async (name) => {
          if (name === 'patreon_reconciler_record_watchdog_alert') {
            return { data: null, error: { message: 'write_timeout' } };
          }
          return {
            data: {
              control: { is_paused: true, pause_reason: 'manual_pause', consecutive_failures: 0, last_healthy_sweep_at: NOW },
              credential: { needs_manual_intervention: false },
              latest_run: { destructive_lane_halted: false },
              soonest_active_patreon_expiry: null,
            },
            error: null,
          };
        },
      }),
      fetchFn: async () => new Response('ok', { status: 200 }),
    },
  );
  assert.equal(cdErrRes.status, 200);
  const cdErrBody = await cdErrRes.json();
  assert.equal(cdErrBody.alert_delivered, true);
  assert.equal(cdErrBody.cooldown_recorded, false);
});

test('Batch 2: OAuth handoff pins exact origin, handles already_linked, paused deferral, atomic A->B switch, and 401/500 misconfig', async () => {
  const SUPA_ORIGIN = 'https://hrhoaodazzctmzuhsicp.supabase.co';
  assert.throws(() => validatePinnedUpdaterUrl('https://evil.example/functions/v1/patreon-reconcile-updater', SUPA_ORIGIN), /origin_mismatch/);
  assert.equal(
    validatePinnedUpdaterUrl(`${SUPA_ORIGIN}/functions/v1/patreon-reconcile-updater`, SUPA_ORIGIN),
    `${SUPA_ORIGIN}/functions/v1/patreon-reconcile-updater`,
  );

  const emptyGrantsAdmin = {
    from() {
      return {
        select() {
          const chain = {
            eq() { return chain; },
            then(resolve) { return resolve({ data: [], error: null }); },
          };
          return chain;
        },
      };
    },
  };

  // 1. Cross-user collision -> returns already_linked (NOT sync_failed!).
  const dupRes = await handleReconcilerOAuthHandoff({
    adminClient: emptyGrantsAdmin,
    workerClient: { rpc: async () => ({ data: { ok: false, error_code: 'already_linked' }, error: null }) },
    userId: 'u2',
    identity: { patreonUserId: '10001', accountLabel: 'dup@example.test' },
    updaterUrl: `${SUPA_ORIGIN}/functions/v1/patreon-reconcile-updater`,
    expectedSupabaseUrl: SUPA_ORIGIN,
    workerSecret: VALID_SECRET,
  });
  assert.equal(dupRes.status, 'already_linked');
  assert.equal(dupRes.grants, 0);

  // 1b. Reconciler paused -> defers cleanly via sync_failed without committing a link!
  const pausedRes = await handleReconcilerOAuthHandoff({
    adminClient: emptyGrantsAdmin,
    workerClient: { rpc: async () => ({ data: { ok: false, error_code: 'reconciler_paused' }, error: null }) },
    userId: 'u2',
    identity: { patreonUserId: '10001', accountLabel: 'paused@example.test' },
    updaterUrl: `${SUPA_ORIGIN}/functions/v1/patreon-reconcile-updater`,
    expectedSupabaseUrl: SUPA_ORIGIN,
    workerSecret: VALID_SECRET,
  });
  assert.equal(pausedRes.status, 'sync_failed');
  assert.equal(pausedRes.connectionId, null);
  assert.equal(pausedRes.handoff.reason, 'reconciler_paused');

  // 2. Atomic identity switch A(10001) -> B(99999) via patreon_reconciler_link_account AND ignores any stale grant bound to A!
  const switchRpcCalls = [];
  const swapAdmin = {
    from(table) {
      assert.equal(table, 'user_entitlements');
      return {
        select() {
          const chain = {
            eq() { return chain; },
            then(resolve) {
              return resolve({
                data: [{ id: 'e-old-a', valid_from: '2026-01-01T00:00:00Z', valid_until: '2099-01-01T00:00:00Z', metadata: { patreon_provider_user_id: '10001' } }],
                error: null,
              });
            },
          };
          return chain;
        },
      };
    },
  };
  const swapRes = await handleReconcilerOAuthHandoff({
    adminClient: swapAdmin,
    workerClient: {
      rpc: async (name, params) => {
        switchRpcCalls.push({ name, params });
        return {
          data: {
            ok: true,
            connection_id: 'c1',
            previous_provider_user_id: '10001',
            identity_switched: true,
            relinked_after_disconnect: false,
            revoked_count: 1,
          },
          error: null,
        };
      },
    },
    userId: 'u1',
    identity: { patreonUserId: '99999', accountLabel: 'burner@example.test' },
    updaterUrl: `${SUPA_ORIGIN}/functions/v1/patreon-reconcile-updater`,
    expectedSupabaseUrl: SUPA_ORIGIN,
    workerSecret: VALID_SECRET,
    fetchImpl: async () => new Response(JSON.stringify({ ok: false, error_code: 'concurrent_run_active' }), { status: 409 }),
  });
  assert.equal(switchRpcCalls.length, 1);
  assert.equal(switchRpcCalls[0].name, 'patreon_reconciler_link_account');
  assert.equal(switchRpcCalls[0].params.p_provider_user_id, '99999');
  assert.equal(swapRes.identitySwitched, true);
  assert.equal(swapRes.switchedRevokedCount, 1);
  assert.equal(swapRes.grants, 0, 'A->B switch must NEVER carry over Account A grant count');

  // 3. 401/500 from updater surfaces sync_failed (distinguishable from 409 deferred!).
  const misconfRes = await handleReconcilerOAuthHandoff({
    adminClient: emptyGrantsAdmin,
    workerClient: { rpc: async () => ({ data: { ok: true, connection_id: 'c2', identity_switched: false, revoked_count: 0 }, error: null }) },
    userId: 'u3',
    identity: { patreonUserId: '77777', accountLabel: 'test@example.test' },
    updaterUrl: `${SUPA_ORIGIN}/functions/v1/patreon-reconcile-updater`,
    expectedSupabaseUrl: SUPA_ORIGIN,
    workerSecret: VALID_SECRET,
    fetchImpl: async () => new Response(JSON.stringify({ ok: false, error_code: 'unauthorized' }), { status: 401 }),
  });
  assert.equal(misconfRes.status, 'sync_failed');
  assert.equal(misconfRes.handoff.outcome, 'misconfigured');
});

test('Batch 2: Phase 4 Cloudflare Cron Worker returns 404 on HTTP, pins origin, runs watchdog even when updater fails, and throws on watchdog failure', async () => {
  const httpRes = await phase4CronDefault.fetch();
  assert.equal(httpRes.status, 404);
  assert.throws(() => validatePinnedSupabaseOrigin('https://evil.example'), /not_allowlisted/);

  const called = [];
  const tickOk = await runPhase4CronTick(
    { scheduledTime: Date.parse('2026-12-18T12:00:00.000Z') },
    {
      SUPABASE_ORIGIN: 'https://hrhoaodazzctmzuhsicp.supabase.co',
      PATREON_RECONCILER_WORKER_SECRET: VALID_SECRET,
      PATREON_WATCHDOG_WORKER_SECRET: VALID_SECRET,
    },
    {
      nowMs: Date.parse('2026-12-18T12:00:05.000Z'),
      cacheStore: null,
      logger: { log() {} },
      fetchFn: async (url, init) => {
        assert.equal(init.redirect, 'manual');
        called.push(url);
        if (url.endsWith('patreon-reconcile-updater')) {
          return new Response(JSON.stringify({ ok: false, error_code: 'reconciler_paused' }), { status: 409 });
        }
        return new Response(JSON.stringify({ ok: true, healthy: false, alert_delivered: true }), { status: 200 });
      },
    },
  );
  assert.equal(tickOk.ok, true);
  assert.equal(called.length, 2);
  assert.ok(called[1].endsWith('/functions/v1/patreon-reconcile-watchdog'));

  await assert.rejects(
    () => runPhase4CronTick(
      { scheduledTime: Date.parse('2026-12-18T12:05:00.000Z') },
      {
        SUPABASE_ORIGIN: 'https://hrhoaodazzctmzuhsicp.supabase.co',
        PATREON_RECONCILER_WORKER_SECRET: VALID_SECRET,
        PATREON_WATCHDOG_WORKER_SECRET: VALID_SECRET,
      },
      {
        nowMs: Date.parse('2026-12-18T12:05:05.000Z'),
        cacheStore: null,
        logger: { log() {} },
        fetchFn: async () => new Response(JSON.stringify({ ok: false, error_code: 'alert_delivery_failed' }), { status: 502 }),
      },
    ),
    /watchdog_tick_failed:alert_delivery_failed/,
  );
});

test('Batch 2: Reader maybeNotifyExpiredPatreonAccess fixes all 6 F-09 defects (ms/kind, latest ended row, 30d recency, isAdmin guard, future valid_from, storage-throw in-memory dedup)', () => {
  const authSource = fs.readFileSync('js/subscription/auth.js', 'utf8');
  const fnMatch = authSource.match(/const _seenExpiredPatreonNotices[\s\S]*?function maybeNotifyExpiredPatreonAccess[\s\S]*?\n\}/);
  assert.ok(fnMatch, 'maybeNotifyExpiredPatreonAccess must exist in auth.js');

  const toasts = [];
  let adminFlag = false;
  let activeRows = [];
  const ctx = {
    isAdmin: () => adminFlag,
    activeEntitlements: () => activeRows,
    localStorage: {
      getItem() { throw new Error('SecurityError'); },
      setItem() { throw new Error('SecurityError'); },
    },
    toast: (title, detail, opts) => toasts.push({ title, detail, opts }),
    Date,
    Number,
    String,
    Array,
    Set,
  };
  vm.runInNewContext(fnMatch[0], ctx);

  const recentIso = new Date(Date.now() - 2 * 86400_000).toISOString();
  const oldIso = new Date(Date.now() - 90 * 86400_000).toISOString();
  const futureIso = new Date(Date.now() + 2 * 86400_000).toISOString();

  // 1. Admin suppressed
  adminFlag = true;
  ctx.maybeNotifyExpiredPatreonAccess([{ id: 'e1', provider: 'patreon', status: 'revoked', valid_until: recentIso }], 'u-admin');
  assert.equal(toasts.length, 0);
  adminFlag = false;

  // 2. Future valid_from (is_active: false) suppressed
  ctx.maybeNotifyExpiredPatreonAccess([{ id: 'e2', provider: 'patreon', status: 'active', is_active: false, valid_from: futureIso, valid_until: null }], 'u-fut');
  assert.equal(toasts.length, 0);

  // 3. > 30 days old historical row suppressed (no retroactive blast to 107 long-expired readers)
  ctx.maybeNotifyExpiredPatreonAccess([{ id: 'e3', provider: 'patreon', status: 'expired', valid_until: oldIso }], 'u-old');
  assert.equal(toasts.length, 0);

  // 4. Multi-tier history sorted by rank DESC picks MOST RECENTLY ENDED row, uses ms:9000 + kind:'warn' + neutral revoked copy,
  //    and deduplicates in-memory even when localStorage throws!
  const multiRows = [
    { id: 'e-higher-old', provider: 'patreon', tier_rank: 40, status: 'expired', valid_until: oldIso },
    { id: 'e-lower-recent', provider: 'patreon', tier_rank: 10, status: 'revoked', valid_until: recentIso },
  ];
  ctx.maybeNotifyExpiredPatreonAccess(multiRows, 'u-multi');
  ctx.maybeNotifyExpiredPatreonAccess(multiRows, 'u-multi'); // 2nd call with throwing localStorage must NOT repeat!
  assert.equal(toasts.length, 1);
  assert.equal(toasts[0].title, 'Patreon access has ended');
  assert.equal(
    toasts[0].detail,
    "Your Patreon membership is no longer providing access to this site. If you're still subscribed, please check your linked Patreon account or contact support.",
  );
  assert.equal(toasts[0].opts.ms, 9000);
  assert.equal(toasts[0].opts.kind, 'warn');

  // 5. Expired (non-revoked) recent row uses the exact same neutral owner-approved wording (no speculative expiry date)
  ctx.maybeNotifyExpiredPatreonAccess([{ id: 'e-exp', provider: 'patreon', status: 'expired', valid_until: recentIso }], 'u-exp');
  assert.equal(toasts.length, 2);
  assert.equal(toasts[1].title, 'Patreon access has ended');
  assert.equal(
    toasts[1].detail,
    "Your Patreon membership is no longer providing access to this site. If you're still subscribed, please check your linked Patreon account or contact support.",
  );
});
