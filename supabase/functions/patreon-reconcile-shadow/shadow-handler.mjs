// Isolated read-only shadow verification handler for Phase 3 scheduled sweeps.
// Security & scope guarantees:
//  - Completely separate from the verified Admin endpoint (patreon-reconcile-readonly).
//  - Authenticates ONLY a dedicated narrowly scoped Worker token via constant-time HMAC comparison
//    (X-Shadow-Worker-Token); never accepts Admin JWTs, Patreon tokens, or service-role keys.
//  - Enforces explicit start + end timestamps with a hard 12-hour maximum window duration BEFORE
//    touching DB or Patreon, AND rechecks window expiry after DB snapshot before calling Patreon.
//  - Deduplicates concurrent/duplicate 5-minute slot requests in memory (zero DB writes).
//  - Reuses the exact verified loadCompactSiteSnapshot, fetchCampaignRoster, and reconcileReadOnly engine.
//  - Emits compact operational summaries ONLY (zero PII, zero per-member candidate dumps, zero DB writes).

import { loadCompactSiteSnapshot } from '../patreon-reconcile-readonly/handler.mjs';
import {
  fetchCampaignRoster,
  parseIsoDate,
  reconcileReadOnly,
  sanitizeAbortReason,
} from '../patreon-reconcile-readonly/reconcile-core.mjs';

export const MAX_SHADOW_WINDOW_MS = 12 * 60 * 60 * 1000; // Hard 12-hour maximum trial duration
const SLOT_DEDUP_TTL_MS = 5 * 60 * 1000;

const SHADOW_CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'content-type, x-shadow-worker-token, x-shadow-trigger, x-shadow-slot, x-shadow-test-fault',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const ALLOWED_TEST_FAULTS = new Set(['upstream_503', 'rate_limited_429', 'timeout']);

// Read-only per-isolate slot deduplication guard (zero DB writes).
const defaultSlotGuard = {
  inFlight: new Set(),
  completed: new Map(), // slot -> timestamp ms
};

function jsonResponse(body, status = 200, corsHeaders = SHADOW_CORS) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      ...corsHeaders,
    },
  });
}

/**
 * Constant-time token verification via HMAC-SHA256 digest comparison with an ephemeral key.
 * Eliminates length and timing side-channels without leaking secret material.
 */
export async function constantTimeTokenEquals(provided, expected) {
  if (typeof provided !== 'string' || typeof expected !== 'string') return false;
  if (!provided || !expected) return false;
  const enc = new TextEncoder();
  const ephemeralKey = await crypto.subtle.generateKey({ name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const [sigA, sigB] = await Promise.all([
    crypto.subtle.sign('HMAC', ephemeralKey, enc.encode(provided)),
    crypto.subtle.sign('HMAC', ephemeralKey, enc.encode(expected)),
  ]);
  const a = new Uint8Array(sigA);
  const b = new Uint8Array(sigB);
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

/**
 * Validates explicit [startedAt, expiresAt] trial window and enforces <= 12h max duration.
 */
export function validateShadowWindow(startedAtRaw, expiresAtRaw, nowMs) {
  const startedIso = parseIsoDate(startedAtRaw);
  const expiresIso = parseIsoDate(expiresAtRaw);
  if (!startedIso || !expiresIso) {
    return { ok: false, status: 500, error_code: 'shadow_window_not_configured' };
  }
  const startedMs = Date.parse(startedIso);
  const expiresMs = Date.parse(expiresIso);
  const durationMs = expiresMs - startedMs;
  if (durationMs <= 0) {
    return { ok: false, status: 500, error_code: 'shadow_window_invalid_bounds' };
  }
  if (durationMs > MAX_SHADOW_WINDOW_MS) {
    return { ok: false, status: 500, error_code: 'shadow_window_exceeds_max_duration' };
  }
  if (nowMs < startedMs) {
    return { ok: false, status: 410, error_code: 'shadow_window_not_started', startedIso, expiresIso };
  }
  if (nowMs >= expiresMs) {
    return { ok: false, status: 410, error_code: 'shadow_window_expired', startedIso, expiresIso };
  }
  return { ok: true, startedIso, expiresIso, startedMs, expiresMs };
}

export async function handlePatreonReconcileShadow(req, deps) {
  const corsHeaders = deps.corsHeaders || SHADOW_CORS;
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return jsonResponse({ ok: false, error_code: 'method_not_allowed' }, 405, corsHeaders);

  const runId = crypto.randomUUID();
  const t0 = performance.now();
  const getNowMs = () => {
    if (typeof deps.nowMsFn === 'function') return Number(deps.nowMsFn());
    const fixed = parseIsoDate(deps.nowIso);
    return fixed ? Date.parse(fixed) : Date.now();
  };
  const initialNowMs = getNowMs();
  const initialNowIso = new Date(initialNowMs).toISOString();
  let stage = 'authorization';

  const reply = (body, status) => {
    const safeLog = {
      event: 'patreon_reconcile_shadow',
      run_id: runId,
      stage,
      http_status: status,
      ok: !!body.ok,
      error_code: body.error_code || null,
      duration_ms: Math.round(performance.now() - t0),
      ...(body.summary ? {
        entitled: body.summary.provider_states?.entitled ?? null,
        not_entitled: body.summary.provider_states?.not_entitled ?? null,
        unknown: body.summary.provider_states?.unknown ?? null,
        revoke_preview: body.summary.decision_partition?.revoke ?? 0,
        anomalies: body.summary.anomaly_summary?.paid_tier_status_anomalies_total ?? 0,
      } : {}),
    };
    (deps.log || console.info)('patreon_reconcile_shadow', JSON.stringify(safeLog));
    return jsonResponse({ run_id: runId, mode: 'shadow_read_only', ...body }, status, corsHeaders);
  };

  // 1. Verify server-side Worker secret is configured with sufficient entropy (>= 32 chars).
  const expectedSecret = String(deps.shadowWorkerSecret || '').trim();
  if (expectedSecret.length < 32) {
    return reply({ ok: false, error_code: 'shadow_not_configured' }, 500);
  }

  // 2. Verify dedicated Worker header strictly in constant time (never accept Admin JWTs or query params).
  const providedToken = String(req.headers.get('X-Shadow-Worker-Token') || '').trim();
  const authorized = await constantTimeTokenEquals(providedToken, expectedSecret);
  if (!authorized) {
    return reply({ ok: false, error_code: 'unauthorized' }, 401);
  }

  // 3. Enforce explicit start + end <= 12h trial window BEFORE touching DB or Patreon.
  stage = 'window_check';
  const windowCheck = validateShadowWindow(
    deps.shadowWindowStartedAt,
    deps.shadowWindowExpiresAt,
    initialNowMs,
  );
  if (!windowCheck.ok) {
    return reply({
      ok: false,
      active: false,
      error_code: windowCheck.error_code,
      ...(windowCheck.startedIso ? { window_started_at: windowCheck.startedIso } : {}),
      ...(windowCheck.expiresIso ? { window_expires_at: windowCheck.expiresIso } : {}),
      observed_at: initialNowIso,
    }, windowCheck.status);
  }

  // 4. Optional controlled fault-injection test hook (disabled unless explicitly enabled via env).
  const testFault = String(req.headers.get('X-Shadow-Test-Fault') || '').trim();
  if (testFault) {
    if (deps.allowFaultTest !== true || !ALLOWED_TEST_FAULTS.has(testFault)) {
      return reply({ ok: false, error_code: 'fault_test_not_allowed' }, 400);
    }
    stage = 'fault_injection_test';
    const faultMap = {
      upstream_503: { status: 502, code: 'upstream_5xx', retryable: true, retry_after_seconds: null },
      rate_limited_429: { status: 502, code: 'rate_limited_429', retryable: true, retry_after_seconds: 30 },
      timeout: { status: 502, code: 'timeout', retryable: true, retry_after_seconds: null },
    };
    const f = faultMap[testFault];
    return reply({
      ok: false,
      fault_simulated: true,
      stage,
      error_code: f.code,
      retryable: f.retryable,
      retry_after_seconds: f.retry_after_seconds,
      window_started_at: windowCheck.startedIso,
      window_expires_at: windowCheck.expiresIso,
    }, f.status);
  }

  // 5. Read-only in-memory slot deduplication (zero DB writes).
  const slotGuard = deps.slotGuard || defaultSlotGuard;
  const rawSlot = String(req.headers.get('X-Shadow-Slot') || '').trim();
  const slotKey = /^\d{1,12}$/.test(rawSlot) ? rawSlot : null;
  if (slotKey) {
    // Prune stale completed slot entries
    for (const [k, ts] of slotGuard.completed.entries()) {
      if (initialNowMs - ts > SLOT_DEDUP_TTL_MS) slotGuard.completed.delete(k);
    }
    if (slotGuard.inFlight.has(slotKey) || slotGuard.completed.has(slotKey)) {
      return reply({
        ok: false,
        error_code: 'duplicate_slot_skipped',
        window_started_at: windowCheck.startedIso,
        window_expires_at: windowCheck.expiresIso,
      }, 409);
    }
    slotGuard.inFlight.add(slotKey);
  }

  try {
    stage = 'load_site_snapshot';
    const serviceDb = deps.serviceClient();
    const { site, db_telemetry } = await (deps.loadSiteSnapshot || loadCompactSiteSnapshot)(serviceDb);

    // Recheck window expiry after DB read BEFORE starting upstream Patreon requests.
    stage = 'pre_patreon_window_recheck';
    const afterDbNowMs = getNowMs();
    if (afterDbNowMs >= windowCheck.expiresMs) {
      return reply({
        ok: false,
        active: false,
        stage,
        error_code: 'shadow_window_expired',
        window_started_at: windowCheck.startedIso,
        window_expires_at: windowCheck.expiresIso,
        observed_at: new Date(afterDbNowMs).toISOString(),
        telemetry: {
          total_duration_ms: Math.round(performance.now() - t0),
          db: db_telemetry,
          patreon: null,
        },
      }, 410);
    }

    stage = 'fetch_patreon_roster';
    const roster = await (deps.fetchRoster || fetchCampaignRoster)({
      campaignId: deps.campaignId,
      creatorAccessToken: deps.creatorAccessToken,
      fetchFn: deps.fetchFn,
      pageSize: deps.pageSize || 100,
    });
    if (!roster.ok) {
      const safeErr = sanitizeAbortReason(roster.error?.code, 'unknown_roster_error');
      const status = safeErr === 'creator_not_configured' || safeErr === 'invalid_campaign_id' ? 500 : 502;
      return reply({
        ok: false,
        stage,
        error_code: safeErr,
        retryable: !!roster.error?.retryable,
        credential_error: !!roster.error?.credential_error,
        retry_after_seconds: roster.error?.retry_after_seconds ?? null,
        window_started_at: windowCheck.startedIso,
        window_expires_at: windowCheck.expiresIso,
        telemetry: {
          total_duration_ms: Math.round(performance.now() - t0),
          db: db_telemetry,
          patreon: roster.telemetry || null,
        },
      }, status);
    }

    stage = 'reconcile_diff';
    const report = await reconcileReadOnly({ roster, site, observedAt: new Date(getNowMs()).toISOString() });
    if (!report.ok) {
      return reply({
        ok: false,
        stage,
        error_code: sanitizeAbortReason(report.aborted_reason, 'reconcile_aborted'),
        window_started_at: windowCheck.startedIso,
        window_expires_at: windowCheck.expiresIso,
        telemetry: {
          total_duration_ms: Math.round(performance.now() - t0),
          db: db_telemetry,
          patreon: roster.telemetry,
        },
      }, 502);
    }

    if (slotKey) {
      slotGuard.completed.set(slotKey, getNowMs());
    }

    stage = 'complete';
    return reply({
      ok: true,
      active: true,
      observed_at: report.observed_at,
      window_started_at: windowCheck.startedIso,
      window_expires_at: windowCheck.expiresIso,
      summary: {
        roster_meta: report.roster_meta,
        site_meta: report.site_meta,
        provider_states: report.provider_states,
        access_summary: report.access_summary,
        decision_partition: report.decision_partition,
        anomaly_summary: report.anomaly_summary,
        freshness_preview: report.freshness_policy.steady_state_lease_preview,
        circuit_breaker_halted: report.circuit_breaker_preview.destructive_lane_halted,
        proposed_adverse_count: report.circuit_breaker_preview.proposed_single_run_adverse,
      },
      telemetry: {
        total_duration_ms: Math.round(performance.now() - t0),
        db: db_telemetry,
        patreon: roster.telemetry,
      },
    }, 200);
  } catch (err) {
    const code = err && typeof err.code === 'string' && err.code.startsWith('db_') ? err.code : 'internal_error';
    return reply({
      ok: false,
      stage,
      error_code: code,
      window_started_at: windowCheck.startedIso,
      window_expires_at: windowCheck.expiresIso,
    }, code.startsWith('db_') ? 502 : 500);
  } finally {
    if (slotKey) {
      slotGuard.inFlight.delete(slotKey);
    }
  }
}
