// Dedicated Phase 4 Cloudflare Cron Worker (STAGED LOCALLY — NOT DEPLOYED).
// Invokes:
//   1. /functions/v1/patreon-reconcile-updater  (X-Reconciler-Worker-Token)
//   2. /functions/v1/patreon-reconcile-watchdog (X-Watchdog-Worker-Token) — ALWAYS runs even if updater fails!
//
// Security invariants:
//   - Cron-only: HTTP fetch() always returns 404 (no public trigger surface).
//   - Pinned exact HTTPS origin + exact Edge Function paths; redirect: 'manual' on every call.
//   - Zero Admin JWTs, zero Patreon tokens, zero service_role keys.
//   - Best-effort per-POP slot dedup (in-memory single-flight + Cache API wrapped in try/catch).
//   - Strict allowlisted structured logging (zero arbitrary upstream strings or secrets).

export const UPDATER_PATH = '/functions/v1/patreon-reconcile-updater';
export const WATCHDOG_PATH = '/functions/v1/patreon-reconcile-watchdog';
export const ALLOWED_ORIGINS = new Set([
  'https://hrhoaodazzctmzuhsicp.supabase.co',
  'https://cqgrulawpwkrdvxagzez.supabase.co',
]);

const ALLOWED_LOG_ERROR_CODES = new Set([
  'reconciler_paused',
  'write_fence_not_enabled',
  'concurrent_run_active',
  'run_lease_expired',
  'stale_generation',
  'stale_observation',
  'confirmation_roster_failed',
  'credential_needs_manual_intervention',
  'credential_refresh_failed',
  'watchdog_snapshot_failed',
  'watchdog_alert_destination_not_configured',
  'alert_delivery_failed',
  'unauthorized',
  'updater_not_configured',
  'watchdog_not_configured',
  'redirect_blocked',
  'network_error',
  'timeout',
]);

const SLOT_MS = 5 * 60 * 1000;
const MAX_TICK_AGE_MS = 4 * 60 * 1000;
const inFlightSlots = new Set();

export function validatePinnedSupabaseOrigin(rawOrigin) {
  const val = String(rawOrigin || '').trim().replace(/\/+$/, '');
  if (!val) throw new Error('missing_supabase_origin');
  let parsed;
  try {
    parsed = new URL(val);
  } catch {
    throw new Error('invalid_supabase_origin');
  }
  if (parsed.protocol !== 'https:' || parsed.pathname !== '/' || parsed.search || parsed.hash) {
    throw new Error('supabase_origin_must_be_bare_https_origin');
  }
  if (!ALLOWED_ORIGINS.has(parsed.origin)) {
    throw new Error('supabase_origin_not_allowlisted');
  }
  return parsed.origin;
}

function sanitizeCode(raw) {
  const s = typeof raw === 'string' ? raw.trim() : '';
  return ALLOWED_LOG_ERROR_CODES.has(s) ? s : (s ? 'unrecognized_code' : null);
}

async function invokePinnedEdgeEndpoint(url, tokenHeaderName, secret, { fetchFn = fetch, timeoutMs = 45_000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const t0 = Date.now();
  try {
    const res = await fetchFn(url, {
      method: 'POST',
      redirect: 'manual',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        [tokenHeaderName]: secret,
      },
      body: '{}',
    });
    const durationMs = Date.now() - t0;
    if (res.status >= 300 && res.status < 400) {
      return { ok: false, http_status: res.status, error_code: 'redirect_blocked', duration_ms: durationMs };
    }
    let body = null;
    try {
      body = await res.json();
    } catch {
      body = null;
    }
    return {
      ok: res.status === 200 && body?.ok === true,
      http_status: res.status,
      error_code: sanitizeCode(body?.error_code),
      healthy: typeof body?.healthy === 'boolean' ? body.healthy : null,
      alert_delivered: typeof body?.alert_delivered === 'boolean' ? body.alert_delivered : null,
      duration_ms: durationMs,
    };
  } catch (err) {
    const isAbort = err && typeof err === 'object' && err.name === 'AbortError';
    return {
      ok: false,
      http_status: 0,
      error_code: isAbort ? 'timeout' : 'network_error',
      duration_ms: Date.now() - t0,
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function runPhase4CronTick(event, env, {
  fetchFn = fetch,
  cacheStore = typeof caches !== 'undefined' ? caches.default : null,
  logger = console,
  nowMs = Date.now(),
} = {}) {
  const scheduledTime = Number(event?.scheduledTime || nowMs);
  if (Math.abs(nowMs - scheduledTime) > MAX_TICK_AGE_MS) {
    return { ok: false, skipped: true, reason: 'stale_tick' };
  }

  const origin = validatePinnedSupabaseOrigin(env?.SUPABASE_ORIGIN);
  const updaterSecret = String(env?.PATREON_RECONCILER_WORKER_SECRET || '').trim();
  const watchdogSecret = String(env?.PATREON_WATCHDOG_WORKER_SECRET || '').trim();
  if (updaterSecret.length < 32 || watchdogSecret.length < 32) {
    throw new Error('missing_worker_secrets');
  }

  const slotKey = String(Math.floor(scheduledTime / SLOT_MS) * SLOT_MS);
  if (inFlightSlots.has(slotKey)) {
    return { ok: true, skipped: true, reason: 'slot_in_flight', slot_key: slotKey };
  }

  // Best-effort per-POP Cache API dedup (wrapped in try/catch so cache exceptions never leak inFlightSlots).
  const cacheReq = new Request(`https://phase4-slot-lock.internal/${slotKey}`);
  if (cacheStore) {
    try {
      const hit = await cacheStore.match(cacheReq);
      if (hit) return { ok: true, skipped: true, reason: 'slot_already_claimed', slot_key: slotKey };
    } catch {
      // Ignore transient Cache API read failure
    }
  }

  inFlightSlots.add(slotKey);
  try {
    if (cacheStore) {
      try {
        await cacheStore.put(cacheReq, new Response('1', { headers: { 'Cache-Control': 'max-age=240' } }));
      } catch {
        // Ignore transient Cache API write failure
      }
    }

    // 1. Run updater sweep
    const updaterResult = await invokePinnedEdgeEndpoint(
      `${origin}${UPDATER_PATH}`,
      'X-Reconciler-Worker-Token',
      updaterSecret,
      { fetchFn, timeoutMs: 60_000 },
    );

    // 2. ALWAYS run independent watchdog check even when updater failed/paused!
    const watchdogResult = await invokePinnedEdgeEndpoint(
      `${origin}${WATCHDOG_PATH}`,
      'X-Watchdog-Worker-Token',
      watchdogSecret,
      { fetchFn, timeoutMs: 25_000 },
    );

    const summary = {
      event: 'patreon_phase4_cron_tick',
      slot_key: slotKey,
      updater: {
        ok: updaterResult.ok,
        http_status: updaterResult.http_status,
        error_code: updaterResult.error_code,
        duration_ms: updaterResult.duration_ms,
      },
      watchdog: {
        ok: watchdogResult.ok,
        http_status: watchdogResult.http_status,
        healthy: watchdogResult.healthy,
        alert_delivered: watchdogResult.alert_delivered,
        error_code: watchdogResult.error_code,
        duration_ms: watchdogResult.duration_ms,
      },
    };
    logger.log(JSON.stringify(summary));

    // Surface watchdog failure explicitly so Cloudflare Cron Observability marks the tick failed.
    if (!watchdogResult.ok) {
      const err = new Error(`watchdog_tick_failed:${watchdogResult.error_code || watchdogResult.http_status}`);
      err.summary = summary;
      throw err;
    }

    return { ok: true, ...summary };
  } finally {
    inFlightSlots.delete(slotKey);
  }
}

export default {
  async fetch() {
    return new Response(JSON.stringify({ ok: false, error_code: 'not_found' }), {
      status: 404,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
  },
  async scheduled(event, env, ctx) {
    ctx.waitUntil(runPhase4CronTick(event, env));
  },
};
