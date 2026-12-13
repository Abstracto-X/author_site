import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  ALLOWED_ABORT_REASONS,
  FRESHNESS_LEASE_HOURS,
  FRESHNESS_RENEW_BELOW_HOURS,
  PATREON_MEMBER_FIELDS,
  classifyUpstreamHttpFailure,
  evaluateCircuitBreaker,
  evaluateFreshnessLease,
  evaluatePatreonEligibility,
  fetchCampaignRoster,
  parsePatreonApiMember,
  reconcileReadOnly,
  sanitizeAbortReason,
} from '../supabase/functions/patreon-reconcile-readonly/reconcile-core.mjs';
import {
  fetchAllRows,
  handlePatreonReconcileReadOnly,
  loadCompactSiteSnapshot,
} from '../supabase/functions/patreon-reconcile-readonly/handler.mjs';
import {
  ALLOWED_ERROR_CODES,
  CliError,
  REQUIRED_CSV_COLUMNS,
  captureLivePatreonRoster,
  evaluateCaptureAlignment,
  evaluateCsvMember,
  normalizeCompactSite,
  parseArgs,
  parseCsvRows,
  runProvisionalCsvVsSiteAudit,
  runThreeWayVerification,
  sanitizeCliErrorCode,
  validateApiRosterShape,
} from '../scripts/database/run-patreon-readonly-dryrun.mjs';

const MAPPINGS = [
  { provider_tier_id: '25000001', tier_id: 't1', tier_name: 'Henchman', tier_slug: 'henchman', tier_rank: 1 },
  { provider_tier_id: '25000002', tier_id: 't2', tier_name: 'Resident Evil', tier_slug: 'resident-evil', tier_rank: 2 },
  { provider_tier_id: '25000003', tier_id: 't3', tier_name: 'Resident Nemesis', tier_slug: 'resident-nemesis', tier_rank: 3 },
];

const FREE_TIERS = new Set(['25999999']);
const OBS = '2026-12-06T12:00:00.000Z';

function apiMember(uid, status, tierIds, entitledCents = 0, overrides = {}) {
  return {
    provider_user_id: String(uid),
    patron_status: status,
    tier_evidence: Array.isArray(tierIds) ? (tierIds.length > 0 ? 'present' : 'empty') : 'unknown',
    tier_ids: Array.isArray(tierIds) ? tierIds : [],
    amount_evidence: entitledCents === null ? 'null' : entitledCents === undefined ? 'missing' : 'valid',
    currently_entitled_amount_cents: entitledCents === undefined ? null : entitledCents,
    ...overrides,
  };
}

function apiRoster(members, overrides = {}) {
  return {
    ok: true,
    source_kind: 'patreon_v2_api',
    campaign_id: '16299373',
    started_at: '2026-12-06T11:59:58.000Z',
    finished_at: OBS,
    reported_total_final: members.length,
    free_tier_ids: ['25999999'],
    members,
    telemetry: { duration_ms: 120, pages: 1, patreon_bytes: 2048, member_count: members.length },
    ...overrides,
  };
}

function makePaginatedTableMock(tableRows, overrides = {}) {
  const queries = [];
  return {
    queries,
    from(table) {
      const state = { table, cols: null, filters: [], orderCol: null, range: null };
      const q = {
        select(cols, opts) {
          state.cols = cols;
          state.opts = opts;
          return q;
        },
        eq(col, val) {
          state.filters.push([col, val]);
          return q;
        },
        order(col) {
          state.orderCol = col;
          return q;
        },
        range(from, to) {
          state.range = [from, to];
          queries.push({ ...state });
          if (overrides[table]) {
            return Promise.resolve(overrides[table](state));
          }
          let rows = (tableRows[table] || []).slice();
          for (const [col, val] of state.filters) {
            rows = rows.filter((r) => r[col] === val);
          }
          rows.sort((a, b) => String(a[state.orderCol]).localeCompare(String(b[state.orderCol])));
          return Promise.resolve({
            data: rows.slice(from, to + 1),
            count: rows.length,
            error: null,
          });
        },
      };
      return q;
    },
  };
}

// ---------------------------------------------------------------------------
// 1. Architecture simplification & 7-day freshness lease bounds
// ---------------------------------------------------------------------------

test('PATREON_MEMBER_FIELDS excludes billing-cycle and charge-date reconstruction fields', () => {
  assert.deepEqual(PATREON_MEMBER_FIELDS, ['patron_status', 'currently_entitled_amount_cents']);
  for (const forbidden of ['last_charge_date', 'next_charge_date', 'pledge_cadence', 'will_pay_amount_cents', 'last_charge_status']) {
    assert.ok(!PATREON_MEMBER_FIELDS.includes(forbidden), `unexpected billing field ${forbidden}`);
  }
});

test('evaluateFreshnessLease enforces exact 169h boundary, 7-day cushion, and eliminates indefinite grants', () => {
  assert.equal(FRESHNESS_LEASE_HOURS, 192);
  assert.equal(FRESHNESS_RENEW_BELOW_HOURS, 169);

  // Indefinite (null) grant -> bounded 192h lease
  const bound = evaluateFreshnessLease(null, OBS);
  assert.equal(bound.action, 'bound_indefinite_grant');
  assert.equal(bound.remaining_hours, null);
  assert.equal(bound.proposed_valid_until, '2026-12-14T12:00:00.000Z');

  // Exact 169h00m00.000s remaining -> no-op
  const exact169h = new Date(Date.parse(OBS) + 169 * 3600 * 1000).toISOString();
  const noop = evaluateFreshnessLease(exact169h, OBS);
  assert.equal(noop.action, 'lease_fresh_noop');
  assert.equal(noop.proposed_valid_until, exact169h);

  // 1 ms below 169h -> renews to 192h
  const oneMsBelow = new Date(Date.parse(OBS) + 169 * 3600 * 1000 - 1).toISOString();
  const renew1ms = evaluateFreshnessLease(oneMsBelow, OBS);
  assert.equal(renew1ms.action, 'renew_lease');
  assert.equal(renew1ms.proposed_valid_until, '2026-12-14T12:00:00.000Z');

  // Worst-case healthy margins: 168h55m at 5m sweeps and 168h45m at 15m sweeps (both > 168h)
  const before5m = new Date(Date.parse(OBS) + (169 * 60 - 5) * 60 * 1000).toISOString();
  assert.equal(evaluateFreshnessLease(before5m, OBS).action, 'renew_lease');
  assert.ok(evaluateFreshnessLease(before5m, OBS).remaining_hours > 168);

  const before15m = new Date(Date.parse(OBS) + (169 * 60 - 15) * 60 * 1000).toISOString();
  assert.equal(evaluateFreshnessLease(before15m, OBS).action, 'renew_lease');
  assert.ok(evaluateFreshnessLease(before15m, OBS).remaining_hours > 168);
});

// ---------------------------------------------------------------------------
// 2. Upstream HTTP classification, free-tier safety, & pagination completeness
// ---------------------------------------------------------------------------

test('classifyUpstreamHttpFailure separates HTML gateway 403, JSON auth 401/403, 429, and 5xx', () => {
  const cf = classifyUpstreamHttpFailure(403, new Headers({ 'content-type': 'text/html; charset=utf-8', 'cf-mitigated': 'challenge' }));
  assert.equal(cf.code, 'html_gateway_403');
  assert.equal(cf.credential_error, false);
  assert.equal(cf.retryable, true);

  const auth401 = classifyUpstreamHttpFailure(401, new Headers({ 'content-type': 'application/vnd.api+json' }));
  assert.equal(auth401.code, 'api_auth_401');
  assert.equal(auth401.credential_error, true);

  const auth403 = classifyUpstreamHttpFailure(403, new Headers({ 'content-type': 'application/json' }));
  assert.equal(auth403.code, 'api_auth_403');
  assert.equal(auth403.credential_error, true);

  const rl = classifyUpstreamHttpFailure(429, new Headers({ 'retry-after': '42' }));
  assert.equal(rl.code, 'rate_limited_429');
  assert.equal(rl.retry_after_seconds, 42);
  assert.equal(rl.retryable, true);

  const s503 = classifyUpstreamHttpFailure(503, new Headers());
  assert.equal(s503.code, 'upstream_5xx');
  assert.equal(s503.retryable, true);
});

test('Agent A reproduction: unmapped tier titled "Free" costing 900 cents is NOT treated as free and never enters revoke', async () => {
  const roster = await fetchCampaignRoster({
    campaignId: '16299373',
    creatorAccessToken: 'tok_test_readonly',
    fetchFn: async () => new Response(JSON.stringify({
      data: [
        {
          id: 'm1',
          type: 'member',
          attributes: { patron_status: 'former_patron', currently_entitled_amount_cents: 0 },
          relationships: {
            user: { data: { id: '4001', type: 'user' } },
            currently_entitled_tiers: { data: [{ id: '99900900', type: 'tier' }] },
          },
        },
        {
          id: 'm2',
          type: 'member',
          attributes: { patron_status: 'former_patron', currently_entitled_amount_cents: 0 },
          relationships: {
            user: { data: { id: '4002', type: 'user' } },
            currently_entitled_tiers: { data: [{ id: '25999999', type: 'tier' }] },
          },
        },
      ],
      included: [
        { id: '99900900', type: 'tier', attributes: { title: 'Free', amount_cents: 900 } },
        { id: '25999999', type: 'tier', attributes: { title: 'Free', amount_cents: 0 } },
      ],
      meta: { pagination: { total: 2, cursors: { next: null } } },
    }), { status: 200 }),
  });

  assert.equal(roster.ok, true);
  assert.deepEqual(roster.free_tier_ids, ['25999999']);
  assert.ok(!roster.free_tier_ids.includes('99900900'), 'paid tier titled Free must never be classified as free');

  const site = {
    captured_at: OBS,
    mappings: MAPPINGS,
    readers: [
      { provider_user_id: '4001', connection_status: 'active', excluded: false, patreon_rank: 2, patreon_valid_until: null, other_rank: 0 },
      { provider_user_id: '4002', connection_status: 'active', excluded: false, patreon_rank: 2, patreon_valid_until: null, other_rank: 0 },
    ],
  };
  const report = await reconcileReadOnly({ roster, site, observedAt: OBS, ephemeralSalt: 'repro-free-900' });
  assert.equal(report.ok, true);
  // 4001 (900-cent tier titled "Free") -> unknown_review, NOT revoke!
  assert.equal(report.candidates.unknown_review.length, 1);
  assert.equal(report.candidates.unknown_review[0].reason, 'unmapped_tier');
  assert.deepEqual(report.candidates.unknown_review[0].unmapped_tier_ids, ['99900900']);
  // 4002 (verified $0 free tier + former_patron) -> revoke!
  assert.equal(report.candidates.revoke.length, 1);
  assert.equal(report.circuit_breaker_preview.proposed_single_run_adverse, 1);
});

test('Agent A reproduction: declined_patron with empty tiers and malformed string amount "900" stays unknown and never enters revoke', async () => {
  const parsed = parsePatreonApiMember({
    id: 'm1',
    type: 'member',
    attributes: { patron_status: 'declined_patron', currently_entitled_amount_cents: '900' },
    relationships: {
      user: { data: { id: '4010', type: 'user' } },
      currently_entitled_tiers: { data: [] },
    },
  }, '4010');

  assert.equal(parsed.amount_evidence, 'malformed');
  assert.equal(parsed.currently_entitled_amount_cents, null);

  const verdict = evaluatePatreonEligibility(parsed, MAPPINGS, FREE_TIERS, OBS);
  assert.equal(verdict.state, 'unknown');
  assert.equal(verdict.reason, 'malformed_entitled_amount');

  const report = await reconcileReadOnly({
    roster: apiRoster([parsed]),
    site: {
      captured_at: OBS,
      mappings: MAPPINGS,
      readers: [
        { provider_user_id: '4010', connection_status: 'active', excluded: false, patreon_rank: 2, patreon_valid_until: null, other_rank: 0 },
      ],
    },
    observedAt: OBS,
    ephemeralSalt: 'repro-malformed-amount',
  });
  assert.equal(report.ok, true);
  assert.equal(report.candidates.revoke.length, 0);
  assert.equal(report.candidates.unknown_review.length, 1);
  assert.equal(report.candidates.unknown_review[0].reason, 'malformed_entitled_amount');
  assert.equal(report.circuit_breaker_preview.proposed_single_run_adverse, 0);

  // Also verify missing vs null vs valid 0 are distinguished cleanly and remain valid
  const missingAmt = parsePatreonApiMember({ attributes: { patron_status: 'former_patron' }, relationships: { currently_entitled_tiers: { data: [] } } }, '4011');
  assert.equal(missingAmt.amount_evidence, 'missing');
  assert.equal(evaluatePatreonEligibility(missingAmt, MAPPINGS, FREE_TIERS, OBS).state, 'not_entitled');

  const nullAmt = parsePatreonApiMember({ attributes: { patron_status: 'former_patron', currently_entitled_amount_cents: null }, relationships: { currently_entitled_tiers: { data: [] } } }, '4012');
  assert.equal(nullAmt.amount_evidence, 'null');
  assert.equal(evaluatePatreonEligibility(nullAmt, MAPPINGS, FREE_TIERS, OBS).state, 'not_entitled');
});

test('fetchCampaignRoster handles multi-page scan with minimal fields, null final-page total, and fail-closed total/loop/host checks', async () => {
  const seenUrls = [];
  const pages = [
    {
      data: [
        {
          id: 'm1',
          type: 'member',
          attributes: { patron_status: 'active_patron', currently_entitled_amount_cents: 1000 },
          relationships: {
            user: { data: { id: '1001', type: 'user' } },
            currently_entitled_tiers: { data: [{ id: '25000003', type: 'tier' }] },
          },
        },
      ],
      included: [
        { id: '25000003', type: 'tier', attributes: { title: 'Resident Nemesis', amount_cents: 1000 } },
        { id: '25999999', type: 'tier', attributes: { title: 'Free', amount_cents: 0 } },
      ],
      meta: { pagination: { total: 2, cursors: { next: 'cur-2' } } },
    },
    {
      data: [
        {
          id: 'm2',
          type: 'member',
          attributes: { patron_status: 'former_patron', currently_entitled_amount_cents: 0 },
          relationships: {
            user: { data: { id: '1002', type: 'user' } },
            currently_entitled_tiers: { data: [] },
          },
        },
      ],
      included: [],
      // Documented behavior: page 1 supplies usable total (2), final page nulls total -> passes when count matches 2
      meta: { pagination: { total: null, cursors: { next: null } } },
    },
  ];

  let idx = 0;
  const res = await fetchCampaignRoster({
    campaignId: '16299373',
    creatorAccessToken: 'tok_test_readonly',
    fetchFn: async (url) => {
      seenUrls.push(url);
      return new Response(JSON.stringify(pages[idx++]), { status: 200 });
    },
  });
  assert.equal(res.ok, true);
  assert.equal(res.members.length, 2);
  assert.equal(res.reported_total_final, 2);
  assert.deepEqual(res.free_tier_ids, ['25999999']);
  const parsedUrl = new URL(seenUrls[0]);
  assert.equal(parsedUrl.searchParams.get('fields[member]'), 'patron_status,currently_entitled_amount_cents');

  // Missing usable total across entire scan -> fails closed
  const missingTotal = await fetchCampaignRoster({
    campaignId: '16299373',
    creatorAccessToken: 'tok',
    fetchFn: async () => new Response(JSON.stringify({
      data: [{ id: 'm1', type: 'member', attributes: { patron_status: 'active_patron' }, relationships: { user: { data: { id: '1', type: 'user' } }, currently_entitled_tiers: { data: [] } } }],
      meta: { pagination: { cursors: { next: null } } },
    }), { status: 200 }),
  });
  assert.equal(missingTotal.ok, false);
  assert.equal(missingTotal.error.code, 'missing_pagination_total');

  // Malformed total -> fails closed
  const malformedTotal = await fetchCampaignRoster({
    campaignId: '16299373',
    creatorAccessToken: 'tok',
    fetchFn: async () => new Response(JSON.stringify({
      data: [],
      meta: { pagination: { total: '200', cursors: { next: null } } },
    }), { status: 200 }),
  });
  assert.equal(malformedTotal.ok, false);
  assert.equal(malformedTotal.error.code, 'malformed_pagination_total');

  // Drift, shortfall, duplicates, cursor loop, foreign host, timeout
  let c = 0;
  const driftPages = [
    { data: [{ id: 'm1', type: 'member', attributes: { patron_status: 'active_patron' }, relationships: { user: { data: { id: '1', type: 'user' } }, currently_entitled_tiers: { data: [] } } }], meta: { pagination: { total: 2, cursors: { next: 'p2' } } } },
    { data: [{ id: 'm2', type: 'member', attributes: { patron_status: 'active_patron' }, relationships: { user: { data: { id: '2', type: 'user' } }, currently_entitled_tiers: { data: [] } } }], meta: { pagination: { total: 3, cursors: { next: null } } } },
  ];
  assert.equal((await fetchCampaignRoster({ campaignId: '16299373', creatorAccessToken: 'tok', fetchFn: async () => new Response(JSON.stringify(driftPages[c++]), { status: 200 }) })).error.code, 'inconsistent_roster_total');

  assert.equal((await fetchCampaignRoster({
    campaignId: '16299373',
    creatorAccessToken: 'tok',
    fetchFn: async () => new Response(JSON.stringify({
      data: [{ id: 'm1', type: 'member', attributes: { patron_status: 'active_patron' }, relationships: { user: { data: { id: '1', type: 'user' } }, currently_entitled_tiers: { data: [] } } }],
      meta: { pagination: { total: 2, cursors: { next: null } } },
    }), { status: 200 }),
  })).error.code, 'incomplete_pagination');

  assert.equal((await fetchCampaignRoster({
    campaignId: '16299373',
    creatorAccessToken: 'tok',
    fetchFn: async () => new Response(JSON.stringify({
      data: [
        { id: 'm1', type: 'member', attributes: { patron_status: 'active_patron' }, relationships: { user: { data: { id: '99', type: 'user' } }, currently_entitled_tiers: { data: [] } } },
        { id: 'm2', type: 'member', attributes: { patron_status: 'active_patron' }, relationships: { user: { data: { id: '99', type: 'user' } }, currently_entitled_tiers: { data: [] } } },
      ],
      meta: { pagination: { total: 2, cursors: { next: null } } },
    }), { status: 200 }),
  })).error.code, 'duplicate_record');

  let loopCalls = 0;
  assert.equal((await fetchCampaignRoster({
    campaignId: '16299373',
    creatorAccessToken: 'tok',
    fetchFn: async () => {
      loopCalls++;
      return new Response(JSON.stringify({
        data: [{ id: `m${loopCalls}`, type: 'member', attributes: { patron_status: 'active_patron' }, relationships: { user: { data: { id: String(loopCalls), type: 'user' } }, currently_entitled_tiers: { data: [] } } }],
        meta: { pagination: { total: 5, cursors: { next: 'repeat-cursor' } } },
      }), { status: 200 });
    },
  })).error.code, 'cursor_loop');

  assert.equal((await fetchCampaignRoster({
    campaignId: '16299373',
    creatorAccessToken: 'tok',
    fetchFn: async () => new Response(JSON.stringify({
      data: [{ id: 'm1', type: 'member', attributes: { patron_status: 'active_patron' }, relationships: { user: { data: { id: '1', type: 'user' } }, currently_entitled_tiers: { data: [] } } }],
      links: { next: 'https://evil.example/api/oauth2/v2/campaigns/16299373/members?page[cursor]=abc' },
      meta: { pagination: { total: 2 } },
    }), { status: 200 }),
  })).error.code, 'invalid_pagination_host');

  assert.equal((await fetchCampaignRoster({
    campaignId: '16299373',
    creatorAccessToken: 'tok',
    fetchFn: async () => { const e = new Error('t'); e.name = 'TimeoutError'; throw e; },
  })).error.code, 'timeout');
});

// ---------------------------------------------------------------------------
// 3. Definitive 9-row behavioral contract (Agent C table + Agent A reproductions)
// ---------------------------------------------------------------------------

test('Behavioral contract: verified mapped paid tier qualifies for grant/renewal even with declined, former, null, or unrecognized status', async () => {
  for (const [status, expectedAnomaly] of [
    ['declined_patron', 'paid_tier_with_declined_patron'],
    ['former_patron', 'paid_tier_with_former_patron'],
    [null, 'paid_tier_with_null_status'],
    ['mystery_status', 'paid_tier_with_unrecognized'],
  ]) {
    const v = evaluatePatreonEligibility(apiMember('1', status, ['25000003'], 0), MAPPINGS, FREE_TIERS, OBS);
    assert.equal(v.state, 'entitled', `status=${status} with Nemesis tier must stay entitled`);
    assert.equal(v.tier_rank, 3);
    assert.equal(v.tier_slug, 'resident-nemesis');
    assert.equal(v.status_anomaly, expectedAnomaly);
  }

  // End-to-end reconcileReadOnly check:
  // - 5001: Nemesis + declined_patron, site has rank 0 -> recommends grant_or_restore!
  // - 5002: Nemesis + former_patron, site has rank 3 (expiring lease) -> match_noop + renew_lease!
  // - 5003: Resident Evil (rank 2) + declined_patron, site has rank 3 -> downgrade BLOCKED (unknown_review), NOT downgrade!
  const roster = apiRoster([
    apiMember('5001', 'declined_patron', ['25000003'], 1000),
    apiMember('5002', 'former_patron', ['25000003'], 1000),
    apiMember('5003', 'declined_patron', ['25000002'], 500),
  ]);
  const site = {
    captured_at: OBS,
    mappings: MAPPINGS,
    readers: [
      { provider_user_id: '5001', connection_status: 'active', excluded: false, patreon_rank: 0, patreon_valid_until: null, other_rank: 0 },
      { provider_user_id: '5002', connection_status: 'active', excluded: false, patreon_rank: 3, patreon_valid_until: '2026-12-12T12:00:00.000Z', other_rank: 0 },
      { provider_user_id: '5003', connection_status: 'active', excluded: false, patreon_rank: 3, patreon_valid_until: '2026-12-14T00:00:00.000Z', other_rank: 0 },
    ],
  };

  const report = await reconcileReadOnly({ roster, site, observedAt: OBS, ephemeralSalt: 'status-anomaly-salt' });
  assert.equal(report.ok, true);
  assert.equal(report.candidates.grant_or_restore.length, 1);
  assert.equal(report.candidates.grant_or_restore[0].desired_rank, 3);
  assert.equal(report.candidates.grant_or_restore[0].status_anomaly, 'paid_tier_with_declined_patron');
  assert.equal(report.freshness_policy.steady_state_lease_preview.renew_lease, 1);
  assert.equal(report.candidates.downgrade.length, 0, 'anomalous status must block uncertain downgrade');
  assert.equal(report.candidates.unknown_review.length, 1);
  assert.equal(report.candidates.unknown_review[0].reason, 'downgrade_blocked_by_status_anomaly');
  assert.equal(report.anomaly_summary.paid_tier_status_anomalies_total, 3);
  assert.deepEqual(report.anomaly_summary.paid_tier_status_anomalies_by_type, {
    paid_tier_with_declined_patron: 2,
    paid_tier_with_former_patron: 1,
  });
  assert.equal(report.site_meta.link_partition_sum, 3);
});

test('Behavioral contract: mapped tier + unmapped tier preserves confirmed minimum floor without recommending uncertain downgrade', async () => {
  // Mapped Resident Evil (rank 2) + unmapped non-free tier 99999999
  const roster = apiRoster([
    apiMember('6001', 'active_patron', ['25000002', '99999999'], 1500), // site=0 -> grant_or_restore to rank 2
    apiMember('6002', 'active_patron', ['25000002', '99999999'], 1500), // site=1 -> upgrade to rank 2
    apiMember('6003', 'active_patron', ['25000002', '99999999'], 1500), // site=2 (NULL expiry) -> match_noop + bound_indefinite_grant
    apiMember('6004', 'active_patron', ['25000002', '99999999'], 1500), // site=3 -> DO NOT downgrade -> unknown_review!
  ]);
  const site = {
    captured_at: OBS,
    mappings: MAPPINGS,
    readers: [
      { provider_user_id: '6001', connection_status: 'active', excluded: false, patreon_rank: 0, patreon_valid_until: null, other_rank: 0 },
      { provider_user_id: '6002', connection_status: 'active', excluded: false, patreon_rank: 1, patreon_valid_until: null, other_rank: 0 },
      { provider_user_id: '6003', connection_status: 'active', excluded: false, patreon_rank: 2, patreon_valid_until: null, other_rank: 0 },
      { provider_user_id: '6004', connection_status: 'active', excluded: false, patreon_rank: 3, patreon_valid_until: '2026-12-14T00:00:00.000Z', other_rank: 0 },
    ],
  };

  const report = await reconcileReadOnly({ roster, site, observedAt: OBS, ephemeralSalt: 'floor-salt' });
  assert.equal(report.ok, true);
  assert.equal(report.site_meta.link_partition_sum, 4);
  assert.equal(report.candidates.grant_or_restore.length, 1);
  assert.equal(report.candidates.grant_or_restore[0].desired_rank, 2);
  assert.equal(report.candidates.grant_or_restore[0].minimum_floor_preserved, true);
  assert.deepEqual(report.candidates.grant_or_restore[0].unmapped_tier_ids, ['99999999']);

  assert.equal(report.candidates.upgrade.length, 1);
  assert.equal(report.candidates.upgrade[0].desired_rank, 2);
  assert.equal(report.candidates.upgrade[0].minimum_floor_preserved, true);

  assert.equal(report.freshness_policy.steady_state_lease_preview.bound_indefinite_grant, 1);

  assert.equal(report.candidates.downgrade.length, 0);
  assert.equal(report.candidates.revoke.length, 0);
  assert.equal(report.candidates.unknown_review.length, 1);
  assert.equal(report.candidates.unknown_review[0].reason, 'downgrade_blocked_by_unmapped_tier');
  assert.equal(report.candidates.unknown_review[0].known_lower_bound_rank, 2);
  assert.equal(report.anomaly_summary.unmapped_tier_with_confirmed_floor_total, 4);
  assert.equal(report.circuit_breaker_preview.proposed_single_run_adverse, 0);
});

test('Behavioral contract: highest mapped tier, clean revocations, contradictory/malformed unknowns, and missing members', () => {
  // Multiple mapped paid tiers -> highest wins (including gifted $0 paid tier)
  const highest = evaluatePatreonEligibility(apiMember('1', 'active_patron', ['25000001', '25000003', '25999999'], 0), MAPPINGS, FREE_TIERS, OBS);
  assert.equal(highest.state, 'entitled');
  assert.equal(highest.tier_rank, 3);
  assert.equal(highest.status_anomaly, null);

  // Confirmed absence of paid eligibility
  assert.equal(evaluatePatreonEligibility(apiMember('2', 'former_patron', [], 0), MAPPINGS, FREE_TIERS, OBS).state, 'not_entitled');
  assert.equal(evaluatePatreonEligibility(apiMember('3', 'declined_patron', ['25999999'], 0), MAPPINGS, FREE_TIERS, OBS).state, 'not_entitled');

  // Contradictory / malformed / missing -> strictly unknown
  assert.equal(evaluatePatreonEligibility(apiMember('4', 'active_patron', [], 0), MAPPINGS, FREE_TIERS, OBS).reason, 'active_patron_without_mapped_paid_tier');
  assert.equal(evaluatePatreonEligibility(apiMember('5', 'former_patron', [], 1000), MAPPINGS, FREE_TIERS, OBS).reason, 'conflicting_positive_amount_without_tier');
  assert.equal(evaluatePatreonEligibility(apiMember('6', 'former_patron', [], -500), MAPPINGS, FREE_TIERS, OBS).reason, 'malformed_entitled_amount');
  assert.equal(evaluatePatreonEligibility(apiMember('7', 'unrecognized_xyz', [], 0), MAPPINGS, FREE_TIERS, OBS).reason, 'unrecognized_patron_status');
  assert.equal(evaluatePatreonEligibility(apiMember('8', 'active_patron', ['88888888'], 0), MAPPINGS, FREE_TIERS, OBS).reason, 'unmapped_tier');
  assert.equal(evaluatePatreonEligibility(parsePatreonApiMember({ attributes: { patron_status: 'former_patron' }, relationships: {} }, '9'), MAPPINGS, FREE_TIERS, OBS).reason, 'malformed_or_missing_tiers');
  assert.equal(evaluatePatreonEligibility(null, MAPPINGS, FREE_TIERS, OBS).reason, 'missing_from_roster');
});

// ---------------------------------------------------------------------------
// 4. Pure reconcileReadOnly() end-to-end semantics & allowlisted abort reasons
// ---------------------------------------------------------------------------

test('reconcileReadOnly rejects non-API rosters, inconsistent totals, and sanitizes arbitrary roster error codes', async () => {
  const site = { captured_at: OBS, mappings: MAPPINGS, readers: [] };
  const csvRejected = await reconcileReadOnly({
    roster: { ok: true, source_kind: 'relationship_manager_csv', reported_total_final: 0, members: [] },
    site,
  });
  assert.equal(csvRejected.ok, false);
  assert.equal(csvRejected.aborted_reason, 'incomplete_or_non_api_roster');

  const countMismatch = await reconcileReadOnly({
    roster: apiRoster([apiMember('1', 'active_patron', ['25000001'], 300)], { reported_total_final: 5 }),
    site,
  });
  assert.equal(countMismatch.ok, false);
  assert.equal(countMismatch.aborted_reason, 'inconsistent_roster_total');

  // Untrusted arbitrary error.code must be sanitized through ALLOWED_ABORT_REASONS
  const arbitraryErr = await reconcileReadOnly({
    roster: { ok: false, error: { code: 'SECRET_PII_ARBITRARY_STRING_XYZ' } },
    site,
  });
  assert.equal(arbitraryErr.ok, false);
  assert.equal(arbitraryErr.aborted_reason, 'incomplete_or_non_api_roster');
  assert.ok(!JSON.stringify(arbitraryErr).includes('SECRET_PII_ARBITRARY_STRING_XYZ'));
  assert.ok(ALLOWED_ABORT_REASONS.has(sanitizeAbortReason('rate_limited_429')));
  assert.equal(sanitizeAbortReason('raw_arbitrary_error'), 'unknown_roster_error');
});

test('reconcileReadOnly separates Patreon vs effective access, guards null status, previews leases, and leaks zero raw IDs', async () => {
  const roster = apiRoster([
    apiMember('101', 'active_patron', ['25000003'], 1000), // exact match, indefinite -> bound_indefinite_grant
    apiMember('102', 'active_patron', ['25000003'], 1000), // Aqua-style: missing Patreon grant, covered by manual rank 3
    apiMember('103', 'active_patron', ['25000002'], 500),  // clean active_patron downgrade rank 3 -> 2
    apiMember('104', 'former_patron', [], 0),              // prompt revoke (no independent grant)
    apiMember('105', 'declined_patron', [], 0),            // prompt revoke (covered by independent rank 2)
    apiMember('106', null, [], 0),                         // free follower holding active site grant -> unknown_review!
    apiMember('108', 'active_patron', ['25000001'], 300),  // exact match, lease fresh -> lease_fresh_noop
    apiMember('109', 'active_patron', ['25000001'], 300),  // exact match, lease < 169h -> renew_lease
    apiMember('110', 'active_patron', ['25000002'], 500),  // unlinked entitled patron
  ]);

  const site = {
    captured_at: OBS,
    mappings: MAPPINGS,
    orphan_patreon_grants: 1,
    readers: [
      { provider_user_id: '101', connection_status: 'active', excluded: false, patreon_rank: 3, patreon_valid_until: null, other_rank: 0 },
      { provider_user_id: '102', connection_status: 'active', excluded: false, patreon_rank: 0, patreon_valid_until: null, other_rank: 3 },
      { provider_user_id: '103', connection_status: 'active', excluded: false, patreon_rank: 3, patreon_valid_until: '2026-12-14T00:00:00.000Z', other_rank: 0 },
      { provider_user_id: '104', connection_status: 'active', excluded: false, patreon_rank: 2, patreon_valid_until: null, other_rank: 0 },
      { provider_user_id: '105', connection_status: 'active', excluded: false, patreon_rank: 2, patreon_valid_until: null, other_rank: 2 },
      { provider_user_id: '106', connection_status: 'active', excluded: false, patreon_rank: 1, patreon_valid_until: null, other_rank: 0 },
      { provider_user_id: '108', connection_status: 'active', excluded: false, patreon_rank: 1, patreon_valid_until: '2026-12-14T10:00:00.000Z', other_rank: 0 },
      { provider_user_id: '109', connection_status: 'active', excluded: false, patreon_rank: 1, patreon_valid_until: '2026-12-12T12:00:00.000Z', other_rank: 0 },
      { provider_user_id: '999', connection_status: 'active', excluded: false, patreon_rank: 1, patreon_valid_until: null, other_rank: 0 }, // missing from roster
      { provider_user_id: '777', connection_status: 'active', excluded: true, patreon_rank: 0, patreon_valid_until: null, other_rank: 3 },  // excluded
    ],
  };

  const report = await reconcileReadOnly({ roster, site, observedAt: OBS, ephemeralSalt: 'unit-test-salt' });
  assert.equal(report.ok, true);
  assert.equal(report.site_meta.link_partition_sum, site.readers.length);
  assert.deepEqual(report.freshness_policy.steady_state_lease_preview, {
    bound_indefinite_grant: 1,
    renew_lease: 1,
    lease_fresh_noop: 1,
  });
  assert.equal(report.access_summary.patreon_derived.grant_covered_by_independent_grant, 1);
  assert.equal(report.access_summary.effective_site_access_for_linked_entitled.no_access_lockout, 0);
  assert.equal(report.candidates.downgrade.length, 1);
  assert.equal(report.candidates.revoke.length, 2);
  assert.equal(report.candidates.unknown_review.length, 2);
  assert.deepEqual(report.candidates.unknown_review.map((c) => c.reason).sort(), [
    'active_site_grant_with_null_patron_status',
    'missing_from_roster',
  ]);
  assert.equal(report.access_summary.unlinked.entitled_patrons, 1);
  assert.equal(report.circuit_breaker_preview.destructive_lane_halted, true);

  const serialized = JSON.stringify(report);
  for (const rawId of ['"101"', '"102"', '"103"', '"104"', '"105"', '"106"', '"999"', '"777"']) {
    assert.ok(!serialized.includes(rawId), `raw ID ${rawId} leaked into report`);
  }
});

test('evaluateCircuitBreaker enforces per-run AND rolling 24h cumulative caps', () => {
  assert.equal(evaluateCircuitBreaker({ previousActivePatreonCount: 300, proposedAdverseCount: 10, rollingWindowAdverseCount: 5 }).destructive_lane_halted, false);
  const rollingTrip = evaluateCircuitBreaker({ previousActivePatreonCount: 300, proposedAdverseCount: 10, rollingWindowAdverseCount: 16 });
  assert.equal(rollingTrip.destructive_lane_halted, true);
  assert.ok(rollingTrip.reasons.some((r) => r.startsWith('rolling_24h_cap_exceeded')));
});

// ---------------------------------------------------------------------------
// 5. Handler auth boundary, paginated DB completeness, and zero writes/metadata
// ---------------------------------------------------------------------------

test('fetchAllRows paginates across multiple pages and fails closed on null data, missing count, truncation, drift, and duplicates', async () => {
  const rows = Array.from({ length: 5 }, (_, i) => ({ id: `id-${i + 1}`, val: i }));
  const ok = await fetchAllRows(makePaginatedTableMock({ items: rows }), 'items', 'id,val', { pk: 'id', pageSize: 2 });
  assert.equal(ok.rows.length, 5);
  assert.equal(ok.queryCount, 3);

  await assert.rejects(() => fetchAllRows(makePaginatedTableMock({}, { items: () => ({ data: null, count: 1, error: null }) }), 'items', 'id', { pk: 'id' }), (e) => e.code === 'db_null_data');
  await assert.rejects(() => fetchAllRows(makePaginatedTableMock({}, { items: () => ({ data: [{ id: '1' }], count: null, error: null }) }), 'items', 'id', { pk: 'id' }), (e) => e.code === 'db_count_unavailable');
  await assert.rejects(() => fetchAllRows(makePaginatedTableMock({}, { items: (s) => ({ data: s.range[0] === 0 ? [{ id: '1' }] : [], count: 3, error: null }) }), 'items', 'id', { pk: 'id', pageSize: 1 }), (e) => e.code === 'db_snapshot_truncated');
  await assert.rejects(() => fetchAllRows(makePaginatedTableMock({}, { items: (s) => ({ data: [{ id: s.range[0] === 0 ? '1' : '2' }], count: s.range[0] === 0 ? 2 : 3, error: null }) }), 'items', 'id', { pk: 'id', pageSize: 1 }), (e) => e.code === 'db_snapshot_inconsistent');
  await assert.rejects(() => fetchAllRows(makePaginatedTableMock({}, { items: () => ({ data: [{ id: 'dup' }], count: 2, error: null }) }), 'items', 'id', { pk: 'id', pageSize: 1 }), (e) => e.code === 'db_duplicate_row');
});

test('loadCompactSiteSnapshot fetches zero raw billing metadata and handlePatreonReconcileReadOnly enforces auth order', async () => {
  const db = makePaginatedTableMock({
    provider_connections: [{ id: 'c1', user_id: 'u1', provider: 'patreon', provider_user_id: '1001', status: 'active' }],
    user_entitlements: [{
      id: 'e1', user_id: 'u1', provider: 'patreon', status: 'active', valid_from: '2026-01-01T00:00:00Z', valid_until: null, tier_id: 't3',
      reader_access_tiers: { tier_rank: 3, slug: 'resident-nemesis', is_active: true },
    }],
    provider_tier_mappings: [{
      id: 'm1', provider: 'patreon', provider_tier_id: '25000003', tier_id: 't3', is_active: true,
      reader_access_tiers: { tier_rank: 3, name: 'Resident Nemesis', slug: 'resident-nemesis', is_active: true },
    }],
    profiles: [{ id: 'admin1', role: 'admin' }],
    writer_test_account_tier_override: [],
  });
  const { site } = await loadCompactSiteSnapshot(db, { pageSize: 1 });
  assert.equal(site.readers.length, 1);
  for (const q of db.queries) {
    assert.ok(!String(q.cols).includes('metadata'));
    assert.ok(!String(q.cols).includes('last_synced_at'));
  }

  let touchedService = false;
  let touchedPatreon = false;
  const baseDeps = {
    campaignId: '16299373',
    creatorAccessToken: 'tok',
    log: () => {},
    serviceClient: () => { touchedService = true; return {}; },
    fetchRoster: async () => { touchedPatreon = true; return apiRoster([]); },
  };
  assert.equal((await handlePatreonReconcileReadOnly(new Request('https://x.test', { method: 'GET' }), baseDeps)).status, 405);
  assert.equal((await handlePatreonReconcileReadOnly(new Request('https://x.test', { method: 'POST' }), baseDeps)).status, 401);
  assert.equal((await handlePatreonReconcileReadOnly(
    new Request('https://x.test', { method: 'POST', headers: { Authorization: 'Bearer anon' } }),
    { ...baseDeps, callerClient: () => ({ auth: { getUser: async () => ({ data: { user: { id: 'a1', is_anonymous: true } }, error: null }) } }) },
  )).status, 401);
  assert.equal((await handlePatreonReconcileReadOnly(
    new Request('https://x.test', { method: 'POST', headers: { Authorization: 'Bearer reader' } }),
    { ...baseDeps, callerClient: () => ({ auth: { getUser: async () => ({ data: { user: { id: 'u1', is_anonymous: false } }, error: null }) }, rpc: async () => ({ data: false, error: null }) }) },
  )).status, 403);
  assert.equal(touchedService, false);
  assert.equal(touchedPatreon, false);

  // Admin + truncated DB -> 502
  const truncatedDb = makePaginatedTableMock({}, {
    provider_connections: () => ({ data: [], count: 5, error: null }),
    user_entitlements: () => ({ data: [], count: 0, error: null }),
    provider_tier_mappings: () => ({ data: [], count: 0, error: null }),
    profiles: () => ({ data: [], count: 0, error: null }),
    writer_test_account_tier_override: () => ({ data: [], count: 0, error: null }),
  });
  const r502 = await handlePatreonReconcileReadOnly(
    new Request('https://x.test', { method: 'POST', headers: { Authorization: 'Bearer admin' } }),
    {
      ...baseDeps,
      callerClient: () => ({ auth: { getUser: async () => ({ data: { user: { id: 'admin1', is_anonymous: false } }, error: null }) }, rpc: async () => ({ data: true, error: null }) }),
      serviceClient: () => truncatedDb,
    },
  );
  assert.equal(r502.status, 502);
  assert.equal((await r502.json()).error_code, 'db_snapshot_truncated');
});

// ---------------------------------------------------------------------------
// 6. Local CLI: CSV validation, local live-API capture, capture-time alignment, & zero disclosure
// ---------------------------------------------------------------------------

test('parseCsvRows fails closed on duplicate headers, missing columns, bad row width, and unclosed quotes', () => {
  const validHeader = REQUIRED_CSV_COLUMNS.join(',');
  const validRow = '1001,Active patron,Resident Nemesis,10.00,monthly,Paid,2026-12-01,2027-01-01,2027-01-01,Patreon';

  assert.throws(() => parseCsvRows(`${validHeader},Tier\n${validRow},Extra`), (e) => e instanceof CliError && e.code === 'csv_duplicate_header_column');
  assert.throws(() => parseCsvRows(`${validHeader},user id\n${validRow},9999`), (e) => e instanceof CliError && e.code === 'csv_duplicate_header_column');
  assert.throws(() => parseCsvRows('User ID,Patron Status\n1001,Active patron'), (e) => e instanceof CliError && e.code === 'csv_missing_required_columns');
  assert.throws(() => parseCsvRows(`${validHeader}\n1001,Active patron`), (e) => e instanceof CliError && e.code === 'csv_malformed_row_width');
  assert.throws(() => parseCsvRows(`${validHeader}\n"1001,Active patron`), (e) => e instanceof CliError && e.code === 'csv_unclosed_quote');
  assert.equal(sanitizeCliErrorCode(new Error('ENOENT: C:\\secret\\pii\\members.csv')), 'cli_internal_error');
  assert.ok(ALLOWED_ERROR_CODES.has(sanitizeCliErrorCode(new CliError('csv_duplicate_header_column'))));
});

test('Local-only captureLivePatreonRoster + capture alignment + input shape validation work end-to-end without persisting raw IDs', async () => {
  await assert.rejects(() => captureLivePatreonRoster({ campaignId: 'bad', creatorAccessToken: 'tok' }), (e) => e.code === 'live_api_not_configured');
  await assert.rejects(() => captureLivePatreonRoster({ campaignId: '16299373', creatorAccessToken: '' }), (e) => e.code === 'live_api_not_configured');

  const captured = await captureLivePatreonRoster({
    campaignId: '16299373',
    creatorAccessToken: 'local_env_token',
    fetchFn: async () => new Response(JSON.stringify({
      data: [{
        id: 'm1',
        type: 'member',
        attributes: { patron_status: 'active_patron', currently_entitled_amount_cents: 1000 },
        relationships: {
          user: { data: { id: '8001', type: 'user' } },
          currently_entitled_tiers: { data: [{ id: '25000003', type: 'tier' }] },
        },
      }],
      included: [{ id: '25000003', type: 'tier', attributes: { title: 'Resident Nemesis', amount_cents: 1000 } }],
      meta: { pagination: { total: 1, cursors: { next: null } } },
    }), { status: 200 }),
  });
  assert.equal(captured.ok, true);
  assert.equal(captured.members.length, 1);

  const alignment = evaluateCaptureAlignment({
    apiFinishedAt: '2026-12-06T12:10:00.000Z',
    siteCapturedAt: '2026-12-06T12:00:00.000Z',
    csvExportedAt: '2026-12-06T11:40:00.000Z',
    maxSkewMinutes: 60,
  });
  assert.equal(alignment.max_pairwise_skew_minutes, 30);
  assert.equal(alignment.within_skew_budget, true);

  assert.throws(() => validateApiRosterShape({ ok: true, source_kind: 'patreon_v2_api', campaign_id: '16299373', reported_total_final: 0, members: [] }), (e) => e.code === 'api_roster_missing_finished_at');
  assert.deepEqual(parseArgs(['--live-api', '--include-candidates', '--site-json', 'a.json']), { 'live-api': true, 'include-candidates': true, 'site-json': 'a.json' });
  assert.throws(() => parseArgs(['--unknown-flag', 'x']), (e) => e.code === 'invalid_arguments');
});

test('runThreeWayVerification neutrally explains all discrepancy buckets and reports capture alignment', async () => {
  const api = apiRoster([
    apiMember('201', 'active_patron', ['25000003'], 1000),
    apiMember('202', 'former_patron', [], 0),
    apiMember('203', 'former_patron', [], 0),
    apiMember('204', 'active_patron', ['25000003'], 1000),
    apiMember('205', 'active_patron', ['25000001'], 300),
    apiMember('206', 'active_patron', ['25000002'], 500),
    apiMember('207', 'former_patron', [], 0),
    apiMember('208', 'active_patron', ['25000003'], 1000),
    apiMember('209', 'former_patron', [], 900), // contradictory positive amount without tier -> API unknown
    apiMember('210', 'active_patron', ['25000001'], 300),
  ]);

  const csvSnapshot = {
    source_kind: 'relationship_manager_csv',
    exported_at_mtime: '2026-12-06T11:50:00.000Z',
    member_count: 10,
    csv_bytes: 1024,
    members: [
      { provider_user_id: '201', patron_status: 'active_patron', tier_label: 'Resident Nemesis', pledge_amount_cents: 1000 },
      { provider_user_id: '202', patron_status: 'former_patron', tier_label: null, pledge_amount_cents: 0 },
      { provider_user_id: '203', patron_status: 'former_patron', tier_label: null, pledge_amount_cents: 0 },
      { provider_user_id: '204', patron_status: 'active_patron', tier_label: 'Resident Nemesis', pledge_amount_cents: 1000 },
      { provider_user_id: '205', patron_status: 'active_patron', tier_label: 'Henchman', pledge_amount_cents: 300 },
      { provider_user_id: '206', patron_status: 'former_patron', tier_label: null, pledge_amount_cents: 0 },
      { provider_user_id: '207', patron_status: 'active_patron', tier_label: 'Resident Evil', pledge_amount_cents: 500 },
      { provider_user_id: '208', patron_status: 'active_patron', tier_label: 'Resident Evil', pledge_amount_cents: 500 },
      { provider_user_id: '209', patron_status: 'former_patron', tier_label: null, pledge_amount_cents: 0 },
      { provider_user_id: '299', patron_status: 'active_patron', tier_label: 'Henchman', pledge_amount_cents: 300 },
    ],
  };

  const site = {
    captured_at: OBS,
    mappings: MAPPINGS,
    readers: [
      { provider_user_id: '201', connection_status: 'active', excluded: false, patreon_rank: 3, patreon_valid_until: '2026-12-14T00:00:00.000Z', other_rank: 0 },
      { provider_user_id: '202', connection_status: 'active', excluded: false, patreon_rank: 0, patreon_valid_until: null, other_rank: 0 },
      { provider_user_id: '203', connection_status: 'active', excluded: false, patreon_rank: 2, patreon_valid_until: null, other_rank: 0 },
      { provider_user_id: '204', connection_status: 'active', excluded: false, patreon_rank: 0, patreon_valid_until: null, other_rank: 0 },
      { provider_user_id: '205', connection_status: 'active', excluded: false, patreon_rank: 3, patreon_valid_until: null, other_rank: 0 },
      { provider_user_id: '206', connection_status: 'active', excluded: false, patreon_rank: 2, patreon_valid_until: '2026-12-14T00:00:00.000Z', other_rank: 0 },
      { provider_user_id: '207', connection_status: 'active', excluded: false, patreon_rank: 2, patreon_valid_until: null, other_rank: 0 },
      { provider_user_id: '208', connection_status: 'active', excluded: false, patreon_rank: 1, patreon_valid_until: null, other_rank: 0 },
      { provider_user_id: '209', connection_status: 'active', excluded: false, patreon_rank: 2, patreon_valid_until: null, other_rank: 0 },
      { provider_user_id: '210', connection_status: 'active', excluded: false, patreon_rank: 1, patreon_valid_until: null, other_rank: 0 },
    ],
  };

  const res = await runThreeWayVerification({ apiRoster: api, csvSnapshot, site, observedAt: OBS, ephemeralSalt: 'three-way-salt' });
  assert.equal(res.ok, true);
  assert.equal(res.capture_alignment.within_skew_budget, true);
  assert.equal(res.capture_alignment.max_pairwise_skew_minutes, 10);
  assert.deepEqual(res.three_way_partition, {
    all_three_agree_entitled: 1,
    all_three_agree_not_entitled: 1,
    all_three_diverge: 1,
    api_and_site_agree_csv_differs: 1,
    api_unknown_requires_review: 1,
    csv_and_site_agree_live_api_differs: 1,
    csv_unknown_or_missing_api_clear: 1,
    site_over_api_and_csv_agree_lower_tier: 1,
    site_stale_api_and_csv_agree_not_entitled: 1,
    site_under_or_missing_api_and_csv_agree_entitled: 1,
  });
});

test('Agent A CLI reproduction: arbitrary roster error.code cannot bypass allowlist on any exit path', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ea-patreon-cli-'));
  const cliPath = path.resolve('scripts/database/run-patreon-readonly-dryrun.mjs');
  try {
    const siteFile = path.join(tmpDir, 'site.json');
    const mappingsFile = path.join(tmpDir, 'mappings.json');
    const rosterFile = path.join(tmpDir, 'api-roster.json');
    const errRosterFile = path.join(tmpDir, 'err-roster.json');
    const csvFile = path.join(tmpDir, 'members.csv');
    const badCsvFile = path.join(tmpDir, 'SENSITIVE_SECRET_NAME.csv');
    const badJsonFile = path.join(tmpDir, 'SENSITIVE_BROKEN.json');

    fs.writeFileSync(siteFile, JSON.stringify({
      captured_at: OBS,
      orphan_patreon_grants: 0,
      readers: [
        { provider_user_id: '501', connection_status: 'active', excluded: false, patreon_rank: 3, patreon_valid_until: null, other_rank: 0 },
      ],
    }));
    fs.writeFileSync(mappingsFile, JSON.stringify({ mappings: MAPPINGS }));
    fs.writeFileSync(rosterFile, JSON.stringify(apiRoster([
      apiMember('501', 'active_patron', ['25000003'], 1000),
    ])));
    fs.writeFileSync(errRosterFile, JSON.stringify({
      ok: false,
      error: { code: 'ARBITRARY_SECRET_LEAK_PAYLOAD_999' },
    }));
    fs.writeFileSync(csvFile, [
      REQUIRED_CSV_COLUMNS.join(','),
      '501,Active patron,Resident Nemesis,10.00,monthly,Paid,2026-12-01,2027-01-01,2027-01-01,Patreon',
    ].join('\n'));
    fs.writeFileSync(badCsvFile, [
      `${REQUIRED_CSV_COLUMNS.join(',')},Tier`,
      '501,Active patron,SECRET_TIER_VALUE,10.00,monthly,Paid,2026-12-01,2027-01-01,2027-01-01,Patreon,DUP',
    ].join('\n'));
    fs.writeFileSync(badJsonFile, '{ "secret_token": "SUPER_SECRET_PII_TOKEN", broken');

    // Happy three-way CLI run
    const okRun = spawnSync(process.execPath, [
      cliPath, '--csv', csvFile, '--api-roster-json', rosterFile, '--site-json', siteFile, '--mappings-json', mappingsFile,
    ], { encoding: 'utf8' });
    assert.equal(okRun.status, 0, okRun.stderr);
    const okJson = JSON.parse(okRun.stdout);
    assert.equal(okJson.ok, true);
    assert.equal(okJson.three_way_partition.all_three_agree_entitled, 1);

    // Agent A reproduction: error roster JSON with arbitrary error.code MUST NOT leak verbatim (both two-way and three-way paths!)
    for (const extraArgs of [[], ['--csv', csvFile]]) {
      const errRun = spawnSync(process.execPath, [
        cliPath, ...extraArgs, '--api-roster-json', errRosterFile, '--site-json', siteFile, '--mappings-json', mappingsFile,
      ], { encoding: 'utf8' });
      assert.notEqual(errRun.status, 0);
      assert.ok(!errRun.stderr.includes('ARBITRARY_SECRET_LEAK_PAYLOAD_999'), 'arbitrary error.code leaked to stderr');
      assert.ok(!errRun.stdout.includes('ARBITRARY_SECRET_LEAK_PAYLOAD_999'), 'arbitrary error.code leaked to stdout');
      const parsedErr = JSON.parse(errRun.stderr);
      assert.equal(parsedErr.ok, false);
      assert.equal(parsedErr.error_code, 'reconcile_aborted');
      assert.equal(parsedErr.aborted_reason, 'unknown_roster_error');
    }

    // Duplicate CSV header -> closed allowlist, zero path/value leak
    const dupRun = spawnSync(process.execPath, [
      cliPath, '--csv', badCsvFile, '--site-json', siteFile, '--mappings-json', mappingsFile,
    ], { encoding: 'utf8' });
    assert.notEqual(dupRun.status, 0);
    assert.deepEqual(JSON.parse(dupRun.stderr), { ok: false, error_code: 'csv_duplicate_header_column' });
    assert.ok(!dupRun.stderr.includes('SENSITIVE_SECRET_NAME'));

    // Malformed JSON -> closed allowlist, zero leak
    const badJsonRun = spawnSync(process.execPath, [
      cliPath, '--api-roster-json', badJsonFile, '--site-json', siteFile, '--mappings-json', mappingsFile,
    ], { encoding: 'utf8' });
    assert.notEqual(badJsonRun.status, 0);
    assert.deepEqual(JSON.parse(badJsonRun.stderr), { ok: false, error_code: 'api_roster_json_malformed' });
    assert.ok(!badJsonRun.stderr.includes('SUPER_SECRET_PII_TOKEN'));

    // --live-api without env credentials -> fail closed with live_api_not_configured
    const noEnvRun = spawnSync(process.execPath, [
      cliPath, '--live-api', '--site-json', siteFile, '--mappings-json', mappingsFile,
    ], { encoding: 'utf8', env: { ...process.env, PATREON_CREATOR_ACCESS_TOKEN: '', PATREON_CAMPAIGN_ID: '' } });
    assert.notEqual(noEnvRun.status, 0);
    assert.deepEqual(JSON.parse(noEnvRun.stderr), { ok: false, error_code: 'live_api_not_configured' });

    // Combining --live-api and --api-roster-json -> invalid_arguments
    const conflictRun = spawnSync(process.execPath, [
      cliPath, '--live-api', '--api-roster-json', rosterFile, '--site-json', siteFile, '--mappings-json', mappingsFile,
    ], { encoding: 'utf8' });
    assert.equal(conflictRun.status, 2);
    assert.deepEqual(JSON.parse(conflictRun.stderr), { ok: false, error_code: 'invalid_arguments' });
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('provisional CSV audit runs independently without invoking live reconcileReadOnly', async () => {
  const csvSnapshot = {
    source_kind: 'relationship_manager_csv',
    exported_at_mtime: OBS,
    member_count: 2,
    csv_bytes: 200,
    members: [
      { provider_user_id: '301', patron_status: 'former_patron', tier_label: null, pledge_amount_cents: 0 },
      { provider_user_id: '302', patron_status: 'active_patron', tier_label: 'Resident Evil', pledge_amount_cents: 500 },
    ],
  };
  const site = {
    captured_at: OBS,
    mappings: MAPPINGS,
    readers: [
      { provider_user_id: '301', connection_status: 'active', excluded: false, patreon_rank: 2, patreon_valid_until: null, other_rank: 0 },
      { provider_user_id: '302', connection_status: 'active', excluded: false, patreon_rank: 2, patreon_valid_until: null, other_rank: 0 },
    ],
  };
  const audit = await runProvisionalCsvVsSiteAudit({ csvSnapshot, site, ephemeralSalt: 'prov-salt' });
  assert.equal(audit.ok, true);
  assert.equal(audit.evidence_grade, 'provisional_csv_snapshot_only');
  assert.equal(audit.partition.csv_not_entitled_site_has_patreon_grant, 1);
  assert.equal(audit.partition.csv_and_site_match_entitled, 1);
  assert.equal(evaluateCsvMember({ provider_user_id: '303', patron_status: 'former_patron', tier_label: 'Resident Evil' }, MAPPINGS).state, 'unknown');
});

test('Phase 2 follow-up: conflicting tier prices across pages never classify as free and stay out of revoke', async () => {
  let page = 0;
  const pages = [
    {
      data: [{
        id: 'm1',
        type: 'member',
        attributes: { patron_status: 'former_patron', currently_entitled_amount_cents: 0 },
        relationships: {
          user: { data: { id: '7101', type: 'user' } },
          currently_entitled_tiers: { data: [{ id: '99900001', type: 'tier' }] },
        },
      }],
      included: [{ id: '99900001', type: 'tier', attributes: { title: 'Legacy', amount_cents: 900 } }],
      meta: { pagination: { total: 2, cursors: { next: 'p2' } } },
    },
    {
      data: [{
        id: 'm2',
        type: 'member',
        attributes: { patron_status: 'active_patron', currently_entitled_amount_cents: 1000 },
        relationships: {
          user: { data: { id: '7102', type: 'user' } },
          currently_entitled_tiers: { data: [{ id: '25000003', type: 'tier' }] },
        },
      }],
      included: [
        { id: '99900001', type: 'tier', attributes: { title: 'Legacy', amount_cents: 0 } },
        { id: '25000003', type: 'tier', attributes: { title: 'Resident Nemesis', amount_cents: 1000 } },
      ],
      meta: { pagination: { total: 2, cursors: { next: null } } },
    },
  ];

  const roster = await fetchCampaignRoster({
    campaignId: '16299373',
    creatorAccessToken: 'tok_test',
    fetchFn: async () => new Response(JSON.stringify(pages[page++]), { status: 200 }),
  });
  assert.equal(roster.ok, true);
  assert.deepEqual(roster.free_tier_ids, []);
  assert.deepEqual(roster.conflicting_tier_price_ids, ['99900001']);

  const report = await reconcileReadOnly({
    roster,
    site: {
      captured_at: OBS,
      mappings: MAPPINGS,
      readers: [
        { provider_user_id: '7101', connection_status: 'active', excluded: false, patreon_rank: 2, patreon_valid_until: null, other_rank: 0 },
        { provider_user_id: '7102', connection_status: 'active', excluded: false, patreon_rank: 3, patreon_valid_until: null, other_rank: 0 },
      ],
    },
    observedAt: OBS,
    ephemeralSalt: 'conflict-price-salt',
  });
  assert.equal(report.ok, true);
  assert.equal(report.candidates.revoke.length, 0);
  assert.equal(report.candidates.unknown_review.length, 1);
  assert.equal(report.candidates.unknown_review[0].reason, 'unmapped_tier');
  assert.deepEqual(report.anomaly_summary.conflicting_tier_price_ids, ['99900001']);
});

test('Phase 2 follow-up: partial eligibility (mapped + unknown tier) never hides under all_three_agree_entitled', async () => {
  const api = apiRoster([
    apiMember('7201', 'active_patron', ['25000002', '99988877'], 1500),
  ]);
  const csvSnapshot = {
    source_kind: 'relationship_manager_csv',
    exported_at_mtime: OBS,
    member_count: 1,
    csv_bytes: 120,
    members: [
      { provider_user_id: '7201', patron_status: 'active_patron', tier_label: 'Resident Evil', pledge_amount_cents: 500 },
    ],
  };
  const site = {
    captured_at: OBS,
    mappings: MAPPINGS,
    readers: [
      { provider_user_id: '7201', connection_status: 'active', excluded: false, patreon_rank: 2, patreon_valid_until: '2026-12-14T00:00:00.000Z', other_rank: 0 },
    ],
  };
  const res = await runThreeWayVerification({ apiRoster: api, csvSnapshot, site, observedAt: OBS, ephemeralSalt: 'partial-three-way' });
  assert.equal(res.ok, true);
  assert.equal(res.three_way_partition.all_three_agree_entitled, undefined);
  assert.equal(res.three_way_partition.partial_agreement_with_unmapped_tier, 1);
  assert.equal(res.discrepancy_count, 1);
  assert.deepEqual(res.discrepancies[0].unmapped_tier_ids, ['99988877']);
});

test('Phase 2 follow-up: normalizeCompactSite preserves finite valid_until from historical paid_through exports', () => {
  const site = normalizeCompactSite({
    captured_at: OBS,
    readers: [
      {
        provider_user_id: '7301',
        connection_status: 'active',
        excluded: false,
        patreon_rank: 2,
        other_rank: 0,
        paid_through: [{ rank: 2, valid_until: '2026-12-20T00:00:00.000Z' }],
      },
      {
        provider_user_id: '7302',
        connection_status: 'active',
        excluded: false,
        patreon_rank: 3,
        other_rank: 0,
        paid_through: [{ rank: 3, valid_until: null }],
      },
    ],
  }, { mappings: MAPPINGS });

  assert.equal(site.readers[0].patreon_valid_until, '2026-12-20T00:00:00.000Z');
  assert.equal(site.readers[1].patreon_valid_until, null);
});
