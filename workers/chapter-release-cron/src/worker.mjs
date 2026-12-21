// Isolated Chapter Release Cron Worker (Scheduled Releases + Mistake-Safe Discord Dispatcher).
// STAGED LOCALLY — crons = [] until owner cutover.
// Strictly isolated from workers/patreon-reconciler-cron.
//
// Security invariants:
//   - Cron-only: HTTP fetch() always returns 404 (zero public trigger surface).
//   - Pinned exact HTTPS SUPABASE_ORIGIN allowlist + exact Edge Function path; redirect: 'manual'.
//   - Dedicated CHAPTER_RELEASE_DISPATCHER_SECRET via X-Release-Dispatcher-Token (zero Admin JWTs, zero service_role keys, zero Discord webhook URLs).
//   - Best-effort per-POP slot dedup (in-memory single-flight + Cache API wrapped in try/catch).
//   - Strict allowlisted structured logging (zero arbitrary upstream strings or secrets).

export const DISPATCHER_PATH = '/functions/v1/chapter-release-dispatcher';
export const ALLOWED_ORIGINS = new Set([
  'https://hrhoaodazzctmzuhsicp.supabase.co',
  'https://cqgrulawpwkrdvxagzez.supabase.co',
]);

const ALLOWED_LOG_ERROR_CODES = new Set([
  'unauthorized',
  'dispatcher_not_configured',
  'schedule_execution_failed',
  'claim_discord_failed',
  'webhook_not_configured',
  'redirect_blocked',
  'network_error',
  'timeout',
]);

const SLOT_MS = 60 * 1000;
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

async function invokePinnedDispatcher(url, secret, { fetchFn = fetch, timeoutMs = 45_000 } = {}) {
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
        'X-Release-Dispatcher-Token': secret,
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
      schedules_processed: Number.isFinite(Number(body?.schedules?.processed_count)) ? Number(body.schedules.processed_count) : null,
      schedules_completed: Number.isFinite(Number(body?.schedules?.completed_count)) ? Number(body.schedules.completed_count) : null,
      schedules_needs_review: Number.isFinite(Number(body?.schedules?.needs_review_count)) ? Number(body.schedules.needs_review_count) : null,
      discord_claimed: Number.isFinite(Number(body?.discord?.claimed_count)) ? Number(body.discord.claimed_count) : null,
      discord_error_code: sanitizeCode(body?.discord?.error_code),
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

export async function runChapterReleaseCronTick(event, env, {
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
  const dispatcherSecret = String(env?.CHAPTER_RELEASE_DISPATCHER_SECRET || '').trim();
  if (dispatcherSecret.length < 32) {
    throw new Error('missing_dispatcher_secret');
  }

  const slotKey = String(Math.floor(scheduledTime / SLOT_MS) * SLOT_MS);
  if (inFlightSlots.has(slotKey)) {
    return { ok: true, skipped: true, reason: 'slot_in_flight', slot_key: slotKey };
  }

  const cacheReq = new Request(`https://chapter-release-slot-lock.internal/${slotKey}`);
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
        await cacheStore.put(cacheReq, new Response('1', { headers: { 'Cache-Control': 'max-age=50' } }));
      } catch {
        // Ignore transient Cache API write failure
      }
    }

    const result = await invokePinnedDispatcher(
      `${origin}${DISPATCHER_PATH}`,
      dispatcherSecret,
      { fetchFn, timeoutMs: 45_000 },
    );

    const summary = {
      event: 'chapter_release_cron_tick',
      slot_key: slotKey,
      dispatcher: {
        ok: result.ok,
        http_status: result.http_status,
        error_code: result.error_code,
        schedules_processed: result.schedules_processed,
        schedules_completed: result.schedules_completed,
        schedules_needs_review: result.schedules_needs_review,
        discord_claimed: result.discord_claimed,
        discord_error_code: result.discord_error_code,
        duration_ms: result.duration_ms,
      },
    };
    logger.log(JSON.stringify(summary));

    if (!result.ok) {
      const err = new Error(`dispatcher_tick_failed:${result.error_code || result.http_status}`);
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
    ctx.waitUntil(runChapterReleaseCronTick(event, env));
  },
};
