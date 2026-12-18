// Phase 4 local entitlement updater core, Vault creator-credential refresh manager, and independent watchdog.
// STAGED LOCALLY — NOT DEPLOYED. Reuses reconcile-core.mjs as the single source of truth for
// three-state Patreon eligibility, 7-day freshness leases, and circuit-breaker caps.

import {
  FRESHNESS_LEASE_HOURS,
  FRESHNESS_RENEW_BELOW_HOURS,
  evaluateCircuitBreaker,
  evaluateFreshnessLease,
  evaluatePatreonEligibility,
  parseIsoDate,
  sanitizeAbortReason,
} from '../patreon-reconcile-readonly/reconcile-core.mjs';

/**
 * Builds the deterministic, provider-scoped Patreon entitlement mutation plan from a complete
 * live Patreon V2 API roster and a complete site snapshot containing internal user_id/connection_id.
 *
 * Guarantees:
 *  - Strictly scoped to provider = 'patreon' (never touches manual, access_key, boosty_discord,
 *    or writer_test_account_tier_override).
 *  - Never emits an indefinite (null) valid_until on any active Patreon grant.
 *  - Includes provider_user_id and expected_updated_at on every op for commit-time DB verification.
 *  - Optionally requires targeted confirmation (confirmedAdverseUserIds) before emitting destructive
 *    downgrade/revoke operations from a single campaign scan.
 *  - Separates positive operations (grant/renew/upgrade) from destructive operations (downgrade/revoke).
 */
export function buildUpdatePlan({
  roster,
  site,
  observedAt = null,
  freshnessConfig = {},
  rolling24hAdverseCount = 0,
  circuitBreakerConfig = {},
  requireTargetedConfirmation = false,
  confirmedAdverseUserIds = null,
} = {}) {
  if (!roster || roster.ok !== true || roster.source_kind !== 'patreon_v2_api' || !Array.isArray(roster.members)) {
    return {
      ok: false,
      aborted_reason: sanitizeAbortReason(roster?.error?.code, 'incomplete_or_non_api_roster'),
      operations: [],
      pending_targeted_confirmation: [],
    };
  }
  if (typeof roster.reported_total_final !== 'number' || roster.reported_total_final !== roster.members.length) {
    return { ok: false, aborted_reason: 'inconsistent_roster_total', operations: [], pending_targeted_confirmation: [] };
  }
  if (!site || !Array.isArray(site.readers) || !Array.isArray(site.mappings) || site.mappings.length === 0) {
    return { ok: false, aborted_reason: 'invalid_site_snapshot', operations: [], pending_targeted_confirmation: [] };
  }

  const observedIso = parseIsoDate(observedAt || roster.finished_at || site.captured_at) || new Date().toISOString();
  const freeTierIdsSet = new Set((roster.free_tier_ids || []).map(String));
  const confirmedSet = confirmedAdverseUserIds instanceof Set ? confirmedAdverseUserIds : new Set(confirmedAdverseUserIds || []);

  const membersByUid = new Map();
  for (const m of roster.members) {
    if (!m || !/^\d+$/.test(String(m.provider_user_id || ''))) {
      return { ok: false, aborted_reason: 'malformed_roster_user_id', operations: [], pending_targeted_confirmation: [] };
    }
    const uid = String(m.provider_user_id);
    if (membersByUid.has(uid)) {
      return { ok: false, aborted_reason: 'duplicate_roster_user_id', operations: [], pending_targeted_confirmation: [] };
    }
    membersByUid.set(uid, m);
  }

  const activeUidCounts = new Map();
  for (const r of site.readers) {
    if (r.connection_status === 'active') {
      const pid = String(r.provider_user_id);
      activeUidCounts.set(pid, (activeUidCounts.get(pid) || 0) + 1);
    }
  }

  const positiveOps = [];
  const adverseOps = [];
  const pendingTargetedConfirmation = [];
  const counts = {
    grant: 0,
    renew: 0,
    upgrade: 0,
    downgrade: 0,
    revoke: 0,
    adverse_awaiting_confirmation: 0,
    lease_fresh_noop: 0,
    correctly_no_patreon_grant: 0,
    unknown_held: 0,
    excluded_skipped: 0,
    inactive_or_ambiguous_skipped: 0,
  };

  let activePatreonDenominator = 0;

  for (const r of site.readers) {
    const pid = String(r.provider_user_id);
    const pRank = Number(r.patreon_rank || 0);
    if (pRank > 0) activePatreonDenominator++;

    if (r.excluded) {
      counts.excluded_skipped++;
      continue;
    }
    if (r.connection_status !== 'active' || activeUidCounts.get(pid) !== 1 || !r.user_id) {
      counts.inactive_or_ambiguous_skipped++;
      continue;
    }

    const m = membersByUid.get(pid) || null;
    const verdict = evaluatePatreonEligibility(m, site.mappings, freeTierIdsSet, observedIso);

    if (verdict.state === 'not_entitled' && verdict.patron_status === null && pRank > 0) {
      counts.unknown_held++;
      continue;
    }
    if (verdict.state === 'unknown') {
      counts.unknown_held++;
      continue;
    }

    // Preserve PostgreSQL timestamptz updated_at verbatim as opaque strings (never round-trip through
    // JS Date, which truncates microseconds to milliseconds and breaks exact SQL version checks!).
    const expectedUpdatedAt = typeof r.patreon_updated_at === 'string' && r.patreon_updated_at.trim()
      ? r.patreon_updated_at.trim()
      : null;
    const expiredPatreonUpdatedAt = typeof r.expired_patreon_updated_at === 'string' && r.expired_patreon_updated_at.trim()
      ? r.expired_patreon_updated_at.trim()
      : null;

    if (verdict.state === 'entitled') {
      const lease = evaluateFreshnessLease(r.patreon_valid_until, observedIso, freshnessConfig);
      const leaseHours = freshnessConfig.leaseHours ?? FRESHNESS_LEASE_HOURS;
      const freshLeaseUntil = new Date(Date.parse(observedIso) + leaseHours * 3600 * 1000).toISOString();

      if (pRank === verdict.tier_rank) {
        if (lease.action === 'lease_fresh_noop') {
          counts.lease_fresh_noop++;
        } else {
          counts.renew++;
          positiveOps.push({
            action: 'renew',
            user_id: r.user_id,
            provider_connection_id: r.provider_connection_id || null,
            provider_user_id: pid,
            provider_tier_id: verdict.provider_tier_id,
            tier_id: verdict.tier_id,
            valid_until: lease.proposed_valid_until,
            expected_updated_at: expectedUpdatedAt,
            reason: lease.action,
          });
        }
      } else if (pRank === 0) {
        counts.grant++;
        positiveOps.push({
          action: 'grant',
          user_id: r.user_id,
          provider_connection_id: r.provider_connection_id || null,
          provider_user_id: pid,
          provider_tier_id: verdict.provider_tier_id,
          tier_id: verdict.tier_id,
          valid_until: freshLeaseUntil,
          expected_updated_at: expiredPatreonUpdatedAt,
          reason: verdict.reason,
        });
      } else if (pRank < verdict.tier_rank) {
        counts.upgrade++;
        positiveOps.push({
          action: 'upgrade',
          user_id: r.user_id,
          provider_connection_id: r.provider_connection_id || null,
          provider_user_id: pid,
          provider_tier_id: verdict.provider_tier_id,
          tier_id: verdict.tier_id,
          valid_until: freshLeaseUntil,
          expected_updated_at: expectedUpdatedAt,
          reason: verdict.reason,
        });
      } else if (verdict.partial_unmapped_tiers || verdict.status_anomaly) {
        counts.unknown_held++;
      } else {
        const op = {
          action: 'downgrade',
          user_id: r.user_id,
          provider_connection_id: r.provider_connection_id || null,
          provider_user_id: pid,
          provider_tier_id: verdict.provider_tier_id,
          tier_id: verdict.tier_id,
          valid_until: freshLeaseUntil,
          expected_updated_at: expectedUpdatedAt,
          reason: verdict.reason,
        };
        if (requireTargetedConfirmation && !confirmedSet.has(pid)) {
          counts.adverse_awaiting_confirmation++;
          pendingTargetedConfirmation.push(op);
        } else {
          counts.downgrade++;
          adverseOps.push(op);
        }
      }
      continue;
    }

    // verdict.state === 'not_entitled'
    if (pRank === 0) {
      counts.correctly_no_patreon_grant++;
    } else {
      const op = {
        action: 'revoke',
        user_id: r.user_id,
        provider_connection_id: r.provider_connection_id || null,
        provider_user_id: pid,
        tier_id: null,
        valid_until: null,
        expected_updated_at: expectedUpdatedAt,
        reason: verdict.reason,
      };
      if (requireTargetedConfirmation && !confirmedSet.has(pid)) {
        counts.adverse_awaiting_confirmation++;
        pendingTargetedConfirmation.push(op);
      } else {
        counts.revoke++;
        adverseOps.push(op);
      }
    }
  }

  const breaker = evaluateCircuitBreaker({
    previousActivePatreonCount: activePatreonDenominator,
    proposedAdverseCount: adverseOps.length,
    rollingWindowAdverseCount: rolling24hAdverseCount,
    ...circuitBreakerConfig,
  });

  return {
    ok: true,
    observed_at: observedIso,
    active_patreon_denominator: activePatreonDenominator,
    freshness_policy: {
      lease_hours: freshnessConfig.leaseHours ?? FRESHNESS_LEASE_HOURS,
      renew_below_hours: freshnessConfig.renewBelowHours ?? FRESHNESS_RENEW_BELOW_HOURS,
    },
    counts,
    positive_operations_count: positiveOps.length,
    adverse_operations_count: adverseOps.length,
    circuit_breaker_preview: breaker,
    pending_targeted_confirmation: pendingTargetedConfirmation,
    operations: [...positiveOps, ...adverseOps],
  };
}

/**
 * Coordinates automatic Vault-backed creator OAuth token refresh using a committed DB lease.
 * Enforces bounded timeout + redirect: 'manual' (never forwards client_secret/refresh_token across redirects),
 * and halts automatic replay on any ambiguous failure so single-use refresh tokens are never replayed.
 */
export async function refreshCreatorCredentialsIfNeeded({
  credentialState,
  acquireLease,
  commitRefresh,
  markFailure,
  oauthFetchFn = globalThis.fetch,
  clientId,
  clientSecret,
  nowIso = new Date().toISOString(),
  refreshWindowHours = 24,
  timeoutMs = 15000,
  forceRefresh = false,
} = {}) {
  const nowMs = Date.parse(nowIso);
  if (credentialState?.needs_manual_intervention) {
    return { ok: false, refreshed: false, error_code: 'credential_needs_manual_intervention' };
  }

  const expiresMs = parseIsoDate(credentialState?.token_expires_at)
    ? Date.parse(credentialState.token_expires_at)
    : null;
  const needsProactiveRefresh = expiresMs !== null && (expiresMs - nowMs) <= refreshWindowHours * 3600 * 1000;
  if (!forceRefresh && !needsProactiveRefresh) {
    return { ok: true, refreshed: false, reason: 'token_still_fresh' };
  }

  const leaseRes = await acquireLease();
  if (!leaseRes || !leaseRes.ok || !leaseRes.lease_id) {
    return { ok: false, refreshed: false, error_code: leaseRes?.error_code || 'refresh_lease_denied' };
  }

  const leaseId = leaseRes.lease_id;
  const refreshToken = String(leaseRes.refresh_token || '').trim();
  if (!refreshToken) {
    await markFailure(leaseId, 'missing_refresh_token', true);
    return { ok: false, refreshed: false, error_code: 'missing_refresh_token' };
  }

  const signal = typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
    ? AbortSignal.timeout(timeoutMs)
    : undefined;

  let res;
  try {
    const form = new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
      client_id: String(clientId || ''),
      client_secret: String(clientSecret || ''),
    });
    res = await oauthFetchFn('https://www.patreon.com/api/oauth2/token', {
      method: 'POST',
      redirect: 'manual',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: form.toString(),
      signal,
    });
  } catch {
    await markFailure(leaseId, 'oauth_refresh_network_ambiguous', true);
    return { ok: false, refreshed: false, error_code: 'oauth_refresh_network_ambiguous' };
  }

  if (res.status >= 300 && res.status < 400) {
    await markFailure(leaseId, 'oauth_refresh_redirect_blocked', true);
    return { ok: false, refreshed: false, error_code: 'oauth_refresh_redirect_blocked' };
  }

  if (!res.ok) {
    const errCode = res.status === 400 || res.status === 401 ? 'oauth_refresh_rejected' : 'oauth_refresh_http_error';
    await markFailure(leaseId, errCode, true);
    return { ok: false, refreshed: false, error_code: errCode };
  }

  let payload;
  try {
    payload = await res.json();
  } catch {
    await markFailure(leaseId, 'oauth_refresh_malformed_json', true);
    return { ok: false, refreshed: false, error_code: 'oauth_refresh_malformed_json' };
  }

  const newAccess = String(payload?.access_token || '').trim();
  const newRefresh = String(payload?.refresh_token || '').trim();
  const expiresIn = Number(payload?.expires_in || 0);
  if (!newAccess || !newRefresh || !Number.isFinite(expiresIn) || expiresIn < 300) {
    await markFailure(leaseId, 'oauth_refresh_incomplete_payload', true);
    return { ok: false, refreshed: false, error_code: 'oauth_refresh_incomplete_payload' };
  }

  const newExpiresAt = new Date(nowMs + expiresIn * 1000).toISOString();
  const commitRes = await commitRefresh(leaseId, newAccess, newRefresh, newExpiresAt, leaseRes.credential_generation ?? null);
  if (!commitRes || !commitRes.ok) {
    return { ok: false, refreshed: false, error_code: commitRes?.error_code || 'credential_commit_failed' };
  }

  return {
    ok: true,
    refreshed: true,
    token_expires_at: newExpiresAt,
  };
}

/**
 * Confirms pending destructive operations (downgrade / revoke) against a fresh, independent
 * second Patreon V2 API roster read. Verifies BOTH exact provider_user_id AND the exact
 * proposed transition (same revoke status or same lower tier_id with zero anomalies).
 */
export function confirmDestructiveOperations({
  pendingOps,
  confirmationRoster,
  mappings,
  observedAt,
}) {
  if (!Array.isArray(pendingOps) || pendingOps.length === 0) {
    return { confirmed: [], unconfirmed_count: 0 };
  }
  if (!confirmationRoster || confirmationRoster.ok !== true || confirmationRoster.source_kind !== 'patreon_v2_api' || !Array.isArray(confirmationRoster.members)) {
    return { confirmed: [], unconfirmed_count: pendingOps.length };
  }
  const freeTierIdsSet = new Set((confirmationRoster.free_tier_ids || []).map(String));
  const byUid = new Map(confirmationRoster.members.map((m) => [String(m.provider_user_id), m]));

  const confirmed = [];
  let unconfirmedCount = 0;
  for (const op of pendingOps) {
    const pid = String(op.provider_user_id || '');
    const m = byUid.get(pid) || null;
    const verdict = evaluatePatreonEligibility(m, mappings, freeTierIdsSet, observedAt);
    if (op.action === 'revoke') {
      if (verdict.state === 'not_entitled' && (verdict.patron_status === 'former_patron' || verdict.patron_status === 'declined_patron')) {
        confirmed.push(op);
      } else {
        unconfirmedCount++;
      }
    } else if (op.action === 'downgrade') {
      if (
        verdict.state === 'entitled' &&
        verdict.tier_id === op.tier_id &&
        !verdict.status_anomaly &&
        !verdict.partial_unmapped_tiers
      ) {
        confirmed.push(op);
      } else {
        unconfirmedCount++;
      }
    } else {
      unconfirmedCount++;
    }
  }
  return { confirmed, unconfirmed_count: unconfirmedCount };
}

const ALLOWED_WATCHDOG_REASON_CODES = new Set([
  'initial_inert_install_paused',
  'manual_pause',
  'paused_by_rollback',
  'incident_hold',
  'prior_refresh_lease_uncommitted',
  'refresh_lease_expired_before_commit',
  'refresh_lease_expired_before_failure_clear',
  'late_lease_commit_recovered',
  'oauth_refresh_network_ambiguous',
  'oauth_refresh_redirect_blocked',
  'oauth_refresh_rejected',
  'oauth_refresh_http_error',
  'oauth_refresh_malformed_json',
  'oauth_refresh_incomplete_payload',
  'missing_refresh_token',
  'refresh_failed',
]);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function sanitizeWatchdogReasonCode(raw) {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw !== 'string') return 'unrecognized_code';
  return ALLOWED_WATCHDOG_REASON_CODES.has(raw.trim()) ? raw.trim() : 'unrecognized_code';
}

/**
 * Pure independent watchdog health evaluator for outage monitoring and administrative alerts.
 * Checks missed applies, repeated failures, credential recovery, circuit-breaker halts,
 * disabled write fence while unpaused, total grant lockout, and nearing active Patreon grant expiry.
 * Allowlists all outward reason/error codes so arbitrary DB strings never reach external destinations.
 * Completely decoupled from dormant reader_email_queue.
 */
export function evaluateWatchdogHealth({
  controlState,
  credentialState = null,
  latestRun = null,
  soonestActivePatreonExpiry = null,
  activeFuturePatreonGrantsCount = null,
  expiredActivePatreonGrantsCount = null,
  nowIso = new Date().toISOString(),
  maxSweepAgeMinutes = 20,
  maxApplyAgeMinutes = 60,
  maxConsecutiveFailures = 3,
  minRemainingCushionHours = 144,
} = {}) {
  const nowMs = Date.parse(nowIso);
  const alerts = [];

  if (!controlState) {
    return {
      healthy: false,
      severity: 'critical',
      checked_at: nowIso,
      alerts: [{ code: 'control_state_missing', severity: 'critical' }],
    };
  }

  if (controlState.is_paused) {
    alerts.push({
      code: 'reconciler_paused',
      severity: 'warning',
      pause_reason: sanitizeWatchdogReasonCode(controlState.pause_reason),
    });
  } else if (controlState.fence_enabled === false) {
    alerts.push({
      code: 'write_fence_disabled',
      severity: 'critical',
    });
  }

  if (credentialState?.needs_manual_intervention) {
    alerts.push({
      code: 'credential_needs_manual_intervention',
      severity: 'critical',
      last_error_code: sanitizeWatchdogReasonCode(credentialState.last_error_code),
    });
  }

  if (Number(controlState.consecutive_failures || 0) >= maxConsecutiveFailures) {
    alerts.push({
      code: 'consecutive_failures_threshold_reached',
      severity: 'critical',
      consecutive_failures: Number(controlState.consecutive_failures),
    });
  }

  const sweepIso = parseIsoDate(controlState.last_healthy_sweep_at);
  if (!sweepIso) {
    alerts.push({ code: 'no_healthy_sweep_recorded', severity: 'critical' });
  } else {
    const sweepAgeMin = Math.round(((nowMs - Date.parse(sweepIso)) / 60000) * 100) / 100;
    if (sweepAgeMin > maxSweepAgeMinutes) {
      alerts.push({ code: 'sweep_stalled', severity: 'critical', age_minutes: sweepAgeMin });
    }
  }

  if (!controlState.is_paused) {
    const applyIso = parseIsoDate(controlState.last_healthy_apply_at);
    if (!applyIso) {
      alerts.push({ code: 'no_healthy_apply_recorded', severity: 'warning' });
    } else {
      const applyAgeMin = Math.round(((nowMs - Date.parse(applyIso)) / 60000) * 100) / 100;
      if (applyAgeMin > maxApplyAgeMinutes) {
        alerts.push({ code: 'apply_stalled', severity: 'critical', age_minutes: applyAgeMin });
      }
    }
  }

  if (latestRun?.destructive_lane_halted) {
    const safeRunId = typeof latestRun.id === 'string' && UUID_RE.test(latestRun.id) ? latestRun.id : null;
    alerts.push({
      code: 'circuit_breaker_halted_destructive_lane',
      severity: 'critical',
      run_id: safeRunId,
      adverse_skipped_count: Number(latestRun.adverse_skipped_count || 0),
    });
  }

  const soonestIso = parseIsoDate(soonestActivePatreonExpiry);
  if (soonestIso) {
    const remainingHours = Math.round(((Date.parse(soonestIso) - nowMs) / (3600 * 1000)) * 100) / 100;
    if (remainingHours < minRemainingCushionHours) {
      alerts.push({
        code: 'grant_expiry_cushion_eroding',
        severity: 'critical',
        min_remaining_hours: remainingHours,
        threshold_hours: minRemainingCushionHours,
      });
    }
  } else if (
    Number.isFinite(Number(activeFuturePatreonGrantsCount)) &&
    Number.isFinite(Number(expiredActivePatreonGrantsCount)) &&
    Number(activeFuturePatreonGrantsCount) === 0 &&
    Number(expiredActivePatreonGrantsCount) > 0
  ) {
    // Total lockout guard: all active Patreon leases have expired (min(valid_until > now) is NULL)!
    alerts.push({
      code: 'all_patreon_grants_expired',
      severity: 'critical',
      expired_active_grants_count: Number(expiredActivePatreonGrantsCount),
    });
  }

  const hasCritical = alerts.some((a) => a.severity === 'critical');
  const hasWarning = alerts.some((a) => a.severity === 'warning');
  return {
    healthy: alerts.length === 0,
    severity: hasCritical ? 'critical' : hasWarning ? 'warning' : 'ok',
    checked_at: nowIso,
    alerts,
  };
}
