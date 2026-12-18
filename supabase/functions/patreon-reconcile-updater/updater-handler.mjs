// Phase 4 local entitlement updater HTTP handler.
// STAGED LOCALLY — NOT DEPLOYED.
// Orchestrates:
//   1. Narrow worker auth (X-Reconciler-Worker-Token, constant-time HMAC check).
//   2. Atomic patreon_reconciler_begin_run (pause + concurrency lease + monotonic generation).
//   3. End-to-end Vault creator credential read + proactive/reactive refresh via committed DB lease.
//   4. Paginated exact-count site snapshot (with updated_at for optimistic version checks) + Patreon V2 roster.
//   5. Pure buildUpdatePlan() (with optional targeted confirmation for destructive ops) +
//      atomic patreon_reconciler_apply_batch() (DB-derived circuit breakers, no bulk override).

import { fetchAllRows } from '../patreon-reconcile-readonly/handler.mjs';
import {
  fetchCampaignRoster,
  parseIsoDate,
  sanitizeAbortReason,
} from '../patreon-reconcile-readonly/reconcile-core.mjs';
import { constantTimeTokenEquals } from '../patreon-reconcile-shadow/shadow-handler.mjs';
import { buildUpdatePlan, confirmDestructiveOperations, refreshCreatorCredentialsIfNeeded } from './updater-core.mjs';

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

export async function loadUpdaterSiteSnapshot(serviceDb, { pageSize = 500 } = {}) {
  const t0 = performance.now();
  const [linksRes, grantsRes, mappingsRes, profilesRes, overridesRes] = await Promise.all([
    fetchAllRows(serviceDb, 'provider_connections', 'id,user_id,provider_user_id,status', {
      filters: [['provider', 'patreon']],
      pk: 'id',
      pageSize,
    }),
    fetchAllRows(serviceDb, 'user_entitlements', 'id,user_id,provider,status,valid_from,valid_until,updated_at,tier_id,reader_access_tiers(tier_rank,slug,is_active)', {
      filters: [['status', 'active']],
      pk: 'id',
      pageSize,
    }),
    fetchAllRows(serviceDb, 'provider_tier_mappings', 'id,provider_tier_id,tier_id,is_active,reader_access_tiers(tier_rank,name,slug,is_active)', {
      filters: [['provider', 'patreon'], ['is_active', true]],
      pk: 'id',
      pageSize,
    }),
    fetchAllRows(serviceDb, 'profiles', 'id,role', {
      filters: [['role', 'admin']],
      pk: 'id',
      pageSize,
    }),
    fetchAllRows(serviceDb, 'writer_test_account_tier_override', 'user_id', {
      pk: 'user_id',
      pageSize,
    }),
  ]);

  const capturedAt = new Date().toISOString();
  const nowMs = Date.parse(capturedAt);
  const adminIds = new Set(profilesRes.rows.map((p) => String(p.id)));
  const overrideIds = new Set(overridesRes.rows.map((o) => String(o.user_id)));

  const mappings = mappingsRes.rows
    .filter((m) => m.is_active && m.reader_access_tiers?.is_active)
    .map((m) => ({
      provider_tier_id: String(m.provider_tier_id),
      tier_id: m.tier_id,
      tier_name: m.reader_access_tiers.name,
      tier_slug: m.reader_access_tiers.slug,
      tier_rank: Number(m.reader_access_tiers.tier_rank || 0),
    }));

  const grantsByUser = new Map();
  for (const g of grantsRes.rows) {
    const tier = g.reader_access_tiers;
    if (!tier || !tier.is_active) continue;
    if (g.valid_from && Date.parse(g.valid_from) > nowMs) continue;
    const uid = String(g.user_id);
    let acc = grantsByUser.get(uid);
    if (!acc) {
      acc = {
        patreon_rank: 0,
        patreon_valid_until: null,
        patreon_updated_at: null,
        expired_patreon_updated_at: null,
        other_rank: 0,
      };
      grantsByUser.set(uid, acc);
    }
    const isExpired = Boolean(g.valid_until && Date.parse(g.valid_until) <= nowMs);
    if (isExpired) {
      // Keep expired status='active' Patreon row version separately from effective access
      // so returning members can reactivate that exact row atomically with version checking.
      if (g.provider === 'patreon' && g.updated_at) {
        if (!acc.expired_patreon_updated_at || Date.parse(g.updated_at) > Date.parse(acc.expired_patreon_updated_at)) {
          acc.expired_patreon_updated_at = g.updated_at;
        }
      }
      continue;
    }
    const rank = Number(tier.tier_rank || 0);
    if (g.provider === 'patreon') {
      if (rank >= acc.patreon_rank) {
        acc.patreon_rank = rank;
        acc.patreon_valid_until = g.valid_until || null;
        acc.patreon_updated_at = g.updated_at || null;
      }
    } else if (rank > acc.other_rank) {
      acc.other_rank = rank;
    }
  }

  const readers = linksRes.rows.map((l) => {
    const uid = String(l.user_id);
    const acc = grantsByUser.get(uid) || {
      patreon_rank: 0,
      patreon_valid_until: null,
      patreon_updated_at: null,
      expired_patreon_updated_at: null,
      other_rank: 0,
    };
    return {
      user_id: uid,
      provider_connection_id: String(l.id),
      provider_user_id: String(l.provider_user_id),
      connection_status: l.status,
      excluded: adminIds.has(uid) || overrideIds.has(uid),
      patreon_rank: acc.patreon_rank,
      patreon_valid_until: acc.patreon_valid_until,
      patreon_updated_at: acc.patreon_updated_at,
      expired_patreon_updated_at: acc.expired_patreon_updated_at,
      other_rank: acc.other_rank,
    };
  });

  return {
    site: { captured_at: capturedAt, mappings, readers },
    db_telemetry: {
      duration_ms: Math.round(performance.now() - t0),
      query_count: linksRes.queryCount + grantsRes.queryCount + mappingsRes.queryCount + profilesRes.queryCount + overridesRes.queryCount,
    },
  };
}

export async function handlePatreonReconcileUpdate(req, deps) {
  if (req.method !== 'POST') return jsonResponse({ ok: false, error_code: 'method_not_allowed' }, 405);

  const t0 = performance.now();
  const expectedSecret = String(deps.updaterWorkerSecret || '').trim();
  if (expectedSecret.length < 32) {
    return jsonResponse({ ok: false, error_code: 'updater_not_configured' }, 500);
  }
  const provided = String(req.headers.get('X-Reconciler-Worker-Token') || '').trim();
  if (!(await constantTimeTokenEquals(provided, expectedSecret))) {
    return jsonResponse({ ok: false, error_code: 'unauthorized' }, 401);
  }

  // Dedicated narrow worker DB client (role: patreon_reconciler_worker) for write RPCs,
  // plus read-only snapshot loader.
  const workerDb = deps.workerClient();
  const readDb = deps.readClient ? deps.readClient() : workerDb;
  const nowIso = parseIsoDate(deps.nowIso) || new Date().toISOString();

  // 1. Begin atomic run (enforces pause, concurrency lease, and monotonic generation BEFORE external reads).
  const { data: beginData, error: beginErr } = await workerDb.rpc('patreon_reconciler_begin_run', {
    p_mode: 'apply',
    p_lease_seconds: deps.leaseSeconds || 120,
  });
  if (beginErr || !beginData?.ok) {
    const code = beginData?.error_code || 'begin_run_failed';
    const status = code === 'reconciler_paused' || code === 'concurrent_run_active' ? 409 : 500;
    return jsonResponse({ ok: false, error_code: code }, status);
  }

  const runId = beginData.run_id;
  const generation = beginData.generation;
  const rolling24h = Number(beginData.rolling_24h_adverse_count || 0);

  const abortRun = async (errorCode, httpStatus = 502, extra = {}) => {
    await workerDb.rpc('patreon_reconciler_finish_run', {
      p_run_id: runId,
      p_generation: generation,
      p_status: 'aborted',
      p_error_code: errorCode,
      p_summary: extra,
      p_telemetry: { total_duration_ms: Math.round(performance.now() - t0) },
    });
    return jsonResponse({ ok: false, run_id: runId, generation, error_code: errorCode }, httpStatus);
  };

  try {
    // 2. Read committed Vault creator credential on EVERY run; proactively refresh if expiring within 24h.
    const { data: credState, error: credErr } = await workerDb.rpc('patreon_credential_read_runtime_state');
    if (credErr || !credState?.ok) {
      return abortRun('credential_state_unavailable', 502);
    }
    if (credState.needs_manual_intervention) {
      return abortRun('credential_needs_manual_intervention', 502);
    }

    const doRefresh = async (forceRefresh = false) => refreshCreatorCredentialsIfNeeded({
      credentialState: credState,
      acquireLease: async () => (await workerDb.rpc('patreon_credential_acquire_refresh_lease', { p_lease_seconds: 120 })).data,
      commitRefresh: async (leaseId, a, r, exp, expectedGen) => (await workerDb.rpc('patreon_credential_commit_refresh', {
        p_lease_id: leaseId,
        p_new_access_token: a,
        p_new_refresh_token: r,
        p_expires_at: exp,
        p_expected_generation: expectedGen ?? null,
      })).data,
      markFailure: async (leaseId, code, manual) => (await workerDb.rpc('patreon_credential_mark_refresh_failure', {
        p_lease_id: leaseId,
        p_error_code: code,
        p_needs_manual: manual,
      })).data,
      oauthFetchFn: deps.oauthFetchFn || deps.fetchFn,
      clientId: deps.patreonClientId,
      clientSecret: deps.patreonClientSecret,
      nowIso: parseIsoDate(deps.nowIso) || new Date().toISOString(),
      forceRefresh,
    });

    const proactiveRef = await doRefresh(false);
    if (!proactiveRef.ok) {
      return abortRun(proactiveRef.error_code || 'credential_refresh_failed', 502);
    }

    // Re-read committed Vault token after refresh so we ALWAYS use the persisted Vault value.
    let activeAccessToken = credState.access_token;
    if (proactiveRef.refreshed) {
      const { data: freshCred } = await workerDb.rpc('patreon_credential_read_runtime_state');
      activeAccessToken = freshCred?.access_token || null;
    }
    if (!activeAccessToken) {
      return abortRun('creator_not_configured', 500);
    }

    // 3. Load complete site snapshot & complete Patreon V2 roster.
    const { site, db_telemetry } = await (deps.loadSiteSnapshot || loadUpdaterSiteSnapshot)(readDb);
    let roster = await (deps.fetchRoster || fetchCampaignRoster)({
      campaignId: deps.campaignId,
      creatorAccessToken: activeAccessToken,
      fetchFn: deps.fetchFn,
      pageSize: deps.pageSize || 100,
    });

    // Reactive single refresh on api_auth_401 (only if we didn't already refresh proactively).
    if (!roster.ok && roster.error?.code === 'api_auth_401' && !proactiveRef.refreshed) {
      const reactiveRef = await doRefresh(true);
      if (!reactiveRef.ok) {
        return abortRun(reactiveRef.error_code || 'credential_refresh_failed', 502);
      }
      const { data: freshCred } = await workerDb.rpc('patreon_credential_read_runtime_state');
      activeAccessToken = freshCred?.access_token || null;
      if (!activeAccessToken) return abortRun('creator_not_configured', 500);
      roster = await (deps.fetchRoster || fetchCampaignRoster)({
        campaignId: deps.campaignId,
        creatorAccessToken: activeAccessToken,
        fetchFn: deps.fetchFn,
        pageSize: deps.pageSize || 100,
      });
    }

    if (!roster.ok) {
      return abortRun(sanitizeAbortReason(roster.error?.code, 'unknown_roster_error'), 502);
    }

    // 4. Build deterministic provider-scoped update plan using post-fetch observation time
    //    (so 192h leases reflect actual Patreon observation time rather than pre-fetch request entry).
    const observedAt = parseIsoDate(deps.nowIso) || parseIsoDate(roster.finished_at) || new Date().toISOString();
    const requireConfirm = deps.requireTargetedConfirmation !== false;
    const plan = buildUpdatePlan({
      roster,
      site,
      observedAt,
      rolling24hAdverseCount: rolling24h,
      circuitBreakerConfig: beginData.circuit_breaker_limits || {},
      requireTargetedConfirmation: requireConfirm,
    });
    if (!plan.ok) {
      return abortRun(sanitizeAbortReason(plan.aborted_reason, 'reconcile_aborted'), 502);
    }

    let finalOperations = plan.operations;
    if (requireConfirm && plan.pending_targeted_confirmation.length > 0) {
      const confirmRoster = await (deps.fetchConfirmationRoster || deps.fetchRoster || fetchCampaignRoster)({
        campaignId: deps.campaignId,
        creatorAccessToken: activeAccessToken,
        fetchFn: deps.fetchFn,
        pageSize: deps.pageSize || 100,
      });
      // Do NOT silently swallow a failed confirmation scan into healthy completion!
      if (!confirmRoster || confirmRoster.ok !== true) {
        return abortRun(
          sanitizeAbortReason(confirmRoster?.error?.code, 'confirmation_roster_failed'),
          502,
          { confirmation_scan_failed: true, pending_adverse_count: plan.pending_targeted_confirmation.length },
        );
      }
      const { confirmed, unconfirmed_count } = confirmDestructiveOperations({
        pendingOps: plan.pending_targeted_confirmation,
        confirmationRoster: confirmRoster,
        mappings: site.mappings,
        observedAt: plan.observed_at,
      });
      finalOperations = [...plan.operations, ...confirmed];
      plan.counts.adverse_confirmed = confirmed.length;
      plan.counts.adverse_unconfirmed_held = unconfirmed_count;
      plan.counts.downgrade += confirmed.filter((o) => o.action === 'downgrade').length;
      plan.counts.revoke += confirmed.filter((o) => o.action === 'revoke').length;
    }

    // 5. Atomically apply batch (DB derives denominator & rolling 24h breaker, rechecks lease/mode/links/versions).
    const telemetry = {
      total_duration_ms: Math.round(performance.now() - t0),
      db: db_telemetry,
      patreon: roster.telemetry || null,
    };
    const { data: applyData, error: applyErr } = await workerDb.rpc('patreon_reconciler_apply_batch', {
      p_run_id: runId,
      p_generation: generation,
      p_observed_at: plan.observed_at,
      p_operations: finalOperations,
      p_summary: plan.counts,
      p_telemetry: telemetry,
    });
    if (applyErr || !applyData?.ok) {
      const code = applyData?.error_code || 'apply_batch_failed';
      return jsonResponse({ ok: false, run_id: runId, generation, error_code: code }, code === 'stale_generation' || code === 'reconciler_paused' || code === 'run_lease_expired' ? 409 : 500);
    }

    return jsonResponse({
      ok: true,
      run_id: runId,
      generation,
      counts: plan.counts,
      applied: applyData,
      telemetry,
    }, 200);
  } catch (err) {
    const code = err && typeof err.code === 'string' && err.code.startsWith('db_') ? err.code : 'internal_error';
    return abortRun(code, code.startsWith('db_') ? 502 : 500);
  }
}
