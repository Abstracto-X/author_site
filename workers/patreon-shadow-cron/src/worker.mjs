// Fresh, isolated Cloudflare Worker for Phase 3 12-hour automated read-only shadow verification.
// STAGED LOCALLY — awaiting Agent A authorization review before deployment.
//
// Security & scheduling guarantees:
//  - Holds ONLY PATREON_SHADOW_WORKER_SECRET (never Admin JWTs, Patreon tokens, or Supabase service_role).
//  - Cron-only: public HTTP fetch() always returns 404 (zero public trigger surface).
//  - Enforces explicit [SHADOW_WINDOW_STARTED_AT, SHADOW_WINDOW_EXPIRES_AT] with a hard <= 12h maximum.
//  - Pins the exact Supabase shadow Edge Function origin + pathname and rejects all HTTP redirects
//    (`redirect: 'manual'`), preventing cross-origin forwarding of X-Shadow-Worker-Token.
//  - Rejects stale scheduled ticks and claims each 5-minute slot once (in-memory single-flight +
//    Cache API slot claim) without writing to any Supabase entitlement table.
//  - Validates types and allowlisted values for every logged response field.

export const PINNED_SHADOW_ORIGIN = 'https://cqgrulawpwkrdvxagzez.supabase.co';
export const PINNED_SHADOW_PATH = '/functions/v1/patreon-reconcile-shadow';
export const MAX_SHADOW_WINDOW_MS = 12 * 60 * 60 * 1000;
export const SLOT_DURATION_MS = 5 * 60 * 1000;
export const MAX_TICK_AGE_MS = 4 * 60 * 1000; // Reject stale ticks older than 4 minutes
export const MAX_TICK_FUTURE_MS = 60 * 1000;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ALLOWED_LOG_ERROR_CODES = new Set([
  'unauthorized',
  'method_not_allowed',
  'shadow_not_configured',
  'shadow_window_not_configured',
  'shadow_window_invalid_bounds',
  'shadow_window_exceeds_max_duration',
  'shadow_window_not_started',
  'shadow_window_expired',
  'duplicate_slot_skipped',
  'fault_test_not_allowed',
  'invalid_campaign_id',
  'creator_not_configured',
  'timeout',
  'network_error',
  'rate_limited_429',
  'html_gateway_403',
  'api_auth_401',
  'api_auth_403',
  'ambiguous_auth_error',
  'upstream_5xx',
  'upstream_http_error',
  'malformed_response',
  'malformed_pagination_total',
  'missing_pagination_total',
  'inconsistent_roster_total',
  'incomplete_pagination',
  'duplicate_record',
  'invalid_pagination_host',
  'cursor_loop',
  'page_limit_exceeded',
  'reconcile_aborted',
  'unknown_roster_error',
  'db_query_failed',
  'db_null_data',
  'db_count_unavailable',
  'db_snapshot_truncated',
  'db_snapshot_inconsistent',
  'db_duplicate_row',
  'db_malformed_row',
  'db_page_limit_exceeded',
  'internal_error',
]);

// Per-isolate single-flight guard for simultaneous duplicate ticks.
const defaultInFlightSlots = new Set();

function parseIsoMs(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || !/(?:Z|[+-]\d{2}:?\d{2})$/i.test(trimmed)) return null;
  const ms = Date.parse(trimmed);
  return Number.isFinite(ms) ? ms : null;
}

function safeNonNegInt(value) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

function safeUuid(value) {
  return typeof value === 'string' && UUID_RE.test(value) ? value : null;
}

function safeErrorCode(value) {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string') return 'unrecognized_error_code';
  return ALLOWED_LOG_ERROR_CODES.has(value) ? value : 'unrecognized_error_code';
}

export function validatePinnedTargetUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(String(rawUrl || '').trim());
  } catch {
    return null;
  }
  if (
    parsed.protocol !== 'https:' ||
    parsed.origin !== PINNED_SHADOW_ORIGIN ||
    parsed.pathname !== PINNED_SHADOW_PATH ||
    parsed.search !== '' ||
    parsed.hash !== ''
  ) {
    return null;
  }
  return parsed.toString();
}

/**
 * Best-effort 5-minute slot deduplication (in-memory single-flight + Cloudflare Cache API).
 * Note: Cloudflare Cache API is per-POP (not a global distributed lock). Any Cache API
 * exception is caught safely so it never leaves slotKey stuck in inFlightSlots.
 * Returns true if this tick claimed the slot, false if another tick already claimed it.
 */
async function claimFiveMinuteSlot(slotKey, { inFlightSlots, cacheStore }) {
  if (inFlightSlots.has(slotKey)) return false;
  inFlightSlots.add(slotKey);

  if (cacheStore && typeof cacheStore.match === 'function' && typeof cacheStore.put === 'function') {
    try {
      const cacheKey = new Request(`https://patreon-shadow-slot.internal/slot/${slotKey}`);
      const existing = await cacheStore.match(cacheKey);
      if (existing) {
        inFlightSlots.delete(slotKey);
        return false;
      }
      await cacheStore.put(
        cacheKey,
        new Response('claimed', { headers: { 'Cache-Control': 'max-age=300' } }),
      );
    } catch {
      // Best-effort cache failure: proceed safely while keeping inFlightSlots cleanup in finally{}.
    }
  }
  return true;
}

export async function runShadowCronTick(env, {
  scheduledTime = null,
  fetchFn = globalThis.fetch,
  nowMs = Date.now(),
  log = console.info,
  timeoutMs = 25000,
  inFlightSlots = defaultInFlightSlots,
  cacheStore = typeof caches !== 'undefined' ? caches.default : null,
} = {}) {
  // 1. Validate explicit [SHADOW_WINDOW_STARTED_AT, SHADOW_WINDOW_EXPIRES_AT] with hard <= 12h max.
  const startedMs = parseIsoMs(env?.SHADOW_WINDOW_STARTED_AT);
  const expiresMs = parseIsoMs(env?.SHADOW_WINDOW_EXPIRES_AT);
  if (startedMs === null || expiresMs === null) {
    const out = { event: 'patreon_shadow_cron', status: 'misconfigured_window', skipped: true };
    log(JSON.stringify(out));
    return out;
  }
  const durationMs = expiresMs - startedMs;
  if (durationMs <= 0 || durationMs > MAX_SHADOW_WINDOW_MS) {
    const out = { event: 'patreon_shadow_cron', status: 'window_exceeds_max_12h', skipped: true };
    log(JSON.stringify(out));
    return out;
  }
  if (nowMs < startedMs) {
    const out = { event: 'patreon_shadow_cron', status: 'window_not_started', skipped: true };
    log(JSON.stringify(out));
    return out;
  }
  if (nowMs >= expiresMs) {
    const out = {
      event: 'patreon_shadow_cron',
      status: 'window_expired_autostopped',
      skipped: true,
    };
    log(JSON.stringify(out));
    return out;
  }

  // 2. Validate scheduledTime and reject stale ticks.
  const schedMs = typeof scheduledTime === 'number' && Number.isFinite(scheduledTime)
    ? scheduledTime
    : nowMs;
  const tickAgeMs = nowMs - schedMs;
  if (tickAgeMs > MAX_TICK_AGE_MS || tickAgeMs < -MAX_TICK_FUTURE_MS) {
    const out = { event: 'patreon_shadow_cron', status: 'stale_tick_skipped', skipped: true };
    log(JSON.stringify(out));
    return out;
  }

  // 3. Pin exact Supabase shadow endpoint URL and validate dedicated Worker secret.
  const targetUrl = validatePinnedTargetUrl(env?.SUPABASE_SHADOW_URL);
  if (!targetUrl) {
    const out = { event: 'patreon_shadow_cron', status: 'invalid_target_url', skipped: true };
    log(JSON.stringify(out));
    return out;
  }
  const workerToken = String(env?.PATREON_SHADOW_WORKER_SECRET || '').trim();
  if (workerToken.length < 32) {
    const out = { event: 'patreon_shadow_cron', status: 'misconfigured_credentials', skipped: true };
    log(JSON.stringify(out));
    return out;
  }

  // 4. Claim this 5-minute slot once (prevents duplicate concurrent/cross-instance scans).
  const slotKey = String(Math.floor(schedMs / SLOT_DURATION_MS));
  const claimed = await claimFiveMinuteSlot(slotKey, { inFlightSlots, cacheStore });
  if (!claimed) {
    const out = { event: 'patreon_shadow_cron', status: 'duplicate_slot_skipped', skipped: true, slot: slotKey };
    log(JSON.stringify(out));
    return out;
  }

  const t0 = Date.now();
  const signal = typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
    ? AbortSignal.timeout(timeoutMs)
    : undefined;

  try {
    let res;
    try {
      res = await fetchFn(targetUrl, {
        method: 'POST',
        redirect: 'manual', // NEVER follow redirects or forward X-Shadow-Worker-Token across origins.
        headers: {
          'Content-Type': 'application/json',
          'X-Shadow-Worker-Token': workerToken,
          'X-Shadow-Trigger': 'cloudflare_cron',
          'X-Shadow-Slot': slotKey,
        },
        body: '{}',
        signal,
      });
    } catch (err) {
      const isTimeout = err && (err.name === 'TimeoutError' || err.name === 'AbortError');
      const out = {
        event: 'patreon_shadow_cron',
        status: isTimeout ? 'timeout' : 'network_error',
        slot: slotKey,
        duration_ms: Date.now() - t0,
      };
      log(JSON.stringify(out));
      return out;
    }

    // Explicitly block any 3xx redirect response.
    if (res.status >= 300 && res.status < 400) {
      const out = {
        event: 'patreon_shadow_cron',
        status: 'redirect_blocked',
        http_status: res.status,
        slot: slotKey,
        duration_ms: Date.now() - t0,
      };
      log(JSON.stringify(out));
      return out;
    }

    let body = null;
    try {
      body = await res.json();
    } catch {
      body = null;
    }

    const validatedErrorCode = safeErrorCode(body?.error_code);
    if (res.status === 410 && validatedErrorCode === 'shadow_window_expired') {
      const out = {
        event: 'patreon_shadow_cron',
        status: 'server_window_expired_autostopped',
        http_status: 410,
        slot: slotKey,
        duration_ms: Date.now() - t0,
      };
      log(JSON.stringify(out));
      return out;
    }

    const out = {
      event: 'patreon_shadow_cron',
      status: res.ok && body?.ok === true ? 'ok' : 'error',
      http_status: safeNonNegInt(res.status),
      slot: slotKey,
      run_id: safeUuid(body?.run_id),
      error_code: validatedErrorCode,
      retryable: typeof body?.retryable === 'boolean' ? body.retryable : null,
      duration_ms: Date.now() - t0,
      edge_duration_ms: safeNonNegInt(body?.telemetry?.total_duration_ms),
      patreon_pages: safeNonNegInt(body?.telemetry?.patreon?.pages),
      entitled: safeNonNegInt(body?.summary?.provider_states?.entitled),
      not_entitled: safeNonNegInt(body?.summary?.provider_states?.not_entitled),
      unknown: safeNonNegInt(body?.summary?.provider_states?.unknown),
      revoke_preview: safeNonNegInt(body?.summary?.decision_partition?.revoke),
    };
    log(JSON.stringify(out));
    return out;
  } finally {
    inFlightSlots.delete(slotKey);
  }
}

export default {
  async fetch() {
    // Cron-only Worker: reject all direct HTTP requests.
    return new Response(JSON.stringify({ ok: false, error_code: 'not_found' }), {
      status: 404,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
  },
  async scheduled(event, env, ctx) {
    ctx.waitUntil(runShadowCronTick(env, { scheduledTime: event?.scheduledTime }));
  },
};
