// Chapter Release Dispatcher core module (Scheduled Releases + Mistake-Safe Discord Webhooks).
// Testable in Node (node:test) and executed by Deno in index.ts.
//
// Security invariants:
//   - Dual auth:
//       1. Cron path: constant-time X-Release-Dispatcher-Token against CHAPTER_RELEASE_DISPATCHER_SECRET (>= 32 chars).
//       2. Admin Studio path: Authorization: Bearer <jwt> verified via auth.getUser() + rpc('is_admin').
//   - Discord Incoming Webhook URL lives strictly in Edge Function secrets (DISCORD_RELEASE_WEBHOOK_URL).
//   - Always passes explicit allowed_mentions: { parse: [], roles: roleId ? [roleId] : [] } on POST and PATCH.
//   - Honors hide_mature_titles_in_discord (title-free "Chapter <N> (18+)" line) and [STAGING] prefix.
//   - Never crashes scheduled release execution when DISCORD_RELEASE_WEBHOOK_URL is unset.

export const DISPATCHER_CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-release-dispatcher-token',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const ALLOWED_DISCORD_HOSTS = new Set([
  'discord.com',
  'discordapp.com',
  'canary.discord.com',
  'ptb.discord.com',
]);

const SNOWFLAKE_RE = /^\d{15,25}$/;
const DISCORD_FIELD_LIMIT = 1024;
const DISCORD_MAX_FIELDS = 25;

export function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      ...DISPATCHER_CORS_HEADERS,
    },
  });
}

export async function constantTimeTokenEquals(provided, expected) {
  const a = String(provided || '');
  const b = String(expected || '');
  if (!a || !b) return false;
  const encoder = new TextEncoder();
  const keyBytes = encoder.encode('chapter-release-dispatcher-token-compare-v1');
  if (globalThis.crypto?.subtle) {
    const key = await globalThis.crypto.subtle.importKey(
      'raw',
      keyBytes,
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign'],
    );
    const [macA, macB] = await Promise.all([
      globalThis.crypto.subtle.sign('HMAC', key, encoder.encode(a)),
      globalThis.crypto.subtle.sign('HMAC', key, encoder.encode(b)),
    ]);
    const viewA = new Uint8Array(macA);
    const viewB = new Uint8Array(macB);
    let diff = viewA.length ^ viewB.length;
    for (let i = 0; i < Math.min(viewA.length, viewB.length); i += 1) {
      diff |= viewA[i] ^ viewB[i];
    }
    return diff === 0;
  }
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function validateDiscordWebhookUrl(rawUrl) {
  const val = String(rawUrl || '').trim();
  if (!val) return null;
  let parsed;
  try {
    parsed = new URL(val);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:') return null;
  if (!ALLOWED_DISCORD_HOSTS.has(parsed.hostname.toLowerCase())) return null;
  const cleanPath = parsed.pathname.replace(/\/+$/, '');
  if (!/^\/api\/webhooks\/[^/]+\/[^/]+$/.test(cleanPath)) return null;
  return `${parsed.origin}${cleanPath}`;
}

function parseRetryAfterSeconds(res, body) {
  const header = res?.headers?.get?.('Retry-After') || res?.headers?.get?.('retry-after');
  if (header) {
    const num = Number(header);
    if (Number.isFinite(num) && num > 0) return Math.ceil(num);
    const dateMs = Date.parse(header);
    if (Number.isFinite(dateMs)) {
      const secs = Math.ceil((dateMs - Date.now()) / 1000);
      if (secs > 0) return secs;
    }
  }
  const bodyRetry = Number(body?.retry_after);
  if (Number.isFinite(bodyRetry) && bodyRetry > 0) return Math.ceil(bodyRetry);
  return 30;
}

// 3-method thin Discord transport interface (Incoming Webhook implementation; swappable to REST Bot later).
export function createDiscordWebhookTransport(webhookUrl, { fetchFn = globalThis.fetch, timeoutMs = 15_000 } = {}) {
  const baseUrl = validateDiscordWebhookUrl(webhookUrl);
  if (!baseUrl) {
    throw new Error('webhook_not_configured');
  }

  async function runRequest(method, url, payload) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const init = {
        method,
        redirect: 'manual',
        signal: controller.signal,
        headers: payload !== undefined ? { 'Content-Type': 'application/json' } : {},
      };
      if (payload !== undefined) init.body = JSON.stringify(payload);
      const res = await fetchFn(url, init);
      if (res.status >= 300 && res.status < 400) {
        return { ok: false, status: res.status, errorCode: 'discord_redirect_blocked', messageId: null, retryAfterSeconds: null };
      }
      let body = null;
      if (res.status !== 204) {
        try {
          body = await res.json();
        } catch {
          body = null;
        }
      }
      if (res.status === 429) {
        return {
          ok: false,
          status: 429,
          errorCode: 'discord_rate_limited',
          messageId: null,
          retryAfterSeconds: parseRetryAfterSeconds(res, body),
        };
      }
      if (res.status >= 200 && res.status < 300) {
        return {
          ok: true,
          status: res.status,
          errorCode: null,
          messageId: body?.id ? String(body.id) : null,
          retryAfterSeconds: null,
        };
      }
      return {
        ok: false,
        status: res.status,
        errorCode: `discord_http_${res.status}`,
        messageId: null,
        retryAfterSeconds: null,
      };
    } catch (err) {
      const isAbort = err && typeof err === 'object' && err.name === 'AbortError';
      return {
        ok: false,
        status: 0,
        errorCode: isAbort ? 'discord_timeout' : 'discord_network_error',
        messageId: null,
        retryAfterSeconds: null,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    postMessage(payload) {
      return runRequest('POST', `${baseUrl}?wait=true`, payload);
    },
    patchMessage(messageId, payload) {
      return runRequest('PATCH', `${baseUrl}/messages/${encodeURIComponent(String(messageId))}`, payload);
    },
    deleteMessage(messageId) {
      return runRequest('DELETE', `${baseUrl}/messages/${encodeURIComponent(String(messageId))}`);
    },
  };
}

function buildChapterUrl(publicBaseUrl, chapterId) {
  const base = String(publicBaseUrl || '').trim().replace(/\/+$/, '');
  if (!base || !chapterId) return '';
  return `${base}/index.html#/read/${encodeURIComponent(String(chapterId))}`;
}

function formatDiscordChapterLine(ch, { hideMatureTitles, publicBaseUrl }) {
  const disp = ch.display_number != null && String(ch.display_number).trim() !== ''
    ? String(ch.display_number).trim()
    : (ch.chapter_order != null ? String(ch.chapter_order) : (ch.reading_position != null ? String(ch.reading_position) : ''));
  const isNsfw = Boolean(ch.is_nsfw);
  let label;
  if (hideMatureTitles && isNsfw) {
    label = disp ? `Chapter ${disp} (18+)` : 'Mature Chapter (18+)';
  } else {
    const rawTitle = String(ch.title || '').trim() || (disp ? `Chapter ${disp}` : 'New Chapter');
    const prefixed = /^chapter\b/i.test(rawTitle) ? rawTitle : (disp ? `Chapter ${disp}: ${rawTitle}` : rawTitle);
    label = isNsfw && !/\(18\+\)|\b18\+\b/i.test(prefixed) ? `${prefixed} (18+)` : prefixed;
  }
  const safeLabel = label.replace(/[\[\]\r\n]/g, ' ').trim();
  const url = buildChapterUrl(publicBaseUrl, ch.chapter_id);
  return url ? `• [${safeLabel}](${url})` : `• ${safeLabel}`;
}

function clampFieldValue(lines) {
  let out = '';
  let omitted = 0;
  for (let i = 0; i < lines.length; i += 1) {
    const candidate = out ? `${out}\n${lines[i]}` : lines[i];
    if (candidate.length > DISCORD_FIELD_LIMIT - 28) {
      omitted = lines.length - i;
      break;
    }
    out = candidate;
  }
  if (omitted > 0) {
    out = out ? `${out}\n• …and ${omitted} more` : `• ${omitted} chapter(s)`;
  }
  return out;
}

export function buildDiscordWebhookPayload(payloadSnapshot, {
  liveChapterIds = null,
  releaseEnv = '',
  publicBaseUrl = '',
} = {}) {
  const snap = payloadSnapshot && typeof payloadSnapshot === 'object' ? payloadSnapshot : {};
  const liveSet = Array.isArray(liveChapterIds)
    ? new Set(liveChapterIds.map((id) => String(id)))
    : null;
  const hideMatureTitles = Boolean(snap.hide_mature_titles || snap.hide_mature_titles_in_discord);
  const rawRoleId = String(snap.discord_role_id || '').trim();
  const validRoleId = SNOWFLAKE_RE.test(rawRoleId) ? rawRoleId : null;
  const isStaging = String(releaseEnv || '').trim().toLowerCase() === 'staging';

  const groups = Array.isArray(snap.reader_gains) ? [...snap.reader_gains] : [];
  groups.sort((a, b) => Number(b?.audience_rank || 0) - Number(a?.audience_rank || 0));

  const fields = [];
  for (const group of groups) {
    const rawChapters = Array.isArray(group?.chapters) ? group.chapters : [];
    // Deduplicate strictly WITHIN each audience (never across audiences), filter to live chapters, sort DESC by reading_position
    const seenInAudience = new Set();
    const filtered = rawChapters
      .filter((ch) => {
        const cid = String(ch?.chapter_id || '');
        if (!cid) return false;
        if (liveSet && !liveSet.has(cid)) return false;
        if (seenInAudience.has(cid)) return false;
        seenInAudience.add(cid);
        return true;
      })
      .sort((a, b) => Number(b?.reading_position || b?.chapter_order || 0) - Number(a?.reading_position || a?.chapter_order || 0));

    if (!filtered.length) continue;
    const audienceName = String(group.audience_name || group.audience_slug || 'Readers').trim();
    const lines = filtered.map((ch) => formatDiscordChapterLine(ch, { hideMatureTitles, publicBaseUrl }));
    fields.push({
      name: `New for ${audienceName}`,
      value: clampFieldValue(lines),
      inline: false,
    });
    if (fields.length >= DISCORD_MAX_FIELDS) break;
  }

  const storyTitle = String(snap.story_title || 'Chapter Release').trim();
  const embedTitle = `${isStaging ? '[STAGING] ' : ''}${storyTitle} — New Chapters`;
  const summary = String(snap.summary_label || '').trim();

  return {
    hasContent: fields.length > 0,
    payload: {
      content: validRoleId ? `<@&${validRoleId}>` : '',
      allowed_mentions: {
        parse: [],
        roles: validRoleId ? [validRoleId] : [],
      },
      embeds: [
        {
          title: embedTitle.slice(0, 256),
          description: summary ? summary.slice(0, 500) : undefined,
          color: isStaging ? 0xf59e0b : 0xd4b06a,
          fields,
          timestamp: new Date().toISOString(),
        },
      ],
    },
  };
}

function classifyFailureResult(res) {
  if (res.status === 401 || res.status === 403) {
    return { result: 'failed', errorCode: res.errorCode || `discord_http_${res.status}`, retryAfter: null };
  }
  if (res.status === 429) {
    return { result: 'retry_wait', errorCode: 'discord_rate_limited', retryAfter: res.retryAfterSeconds || 30 };
  }
  if (res.status === 0 || res.status >= 500) {
    return { result: 'retry_wait', errorCode: res.errorCode || `discord_http_${res.status}`, retryAfter: null };
  }
  return { result: 'failed', errorCode: res.errorCode || `discord_http_${res.status}`, retryAfter: null };
}

async function completeAnnouncement(db, announcementId, result, { messageId = null, errorCode = null, retryAfterSeconds = null } = {}) {
  const res = await db.rpc('complete_discord_announcement', {
    p_announcement_id: announcementId,
    p_result: result,
    p_discord_message_id: messageId,
    p_error_code: errorCode,
    p_retry_after_seconds: retryAfterSeconds,
  });
  if (res?.error) throw new Error(res.error.message || 'complete_discord_announcement_failed');
  return res?.data || { ok: true, needs_immediate_retract: false };
}

async function executeRetractJob(db, transport, job, { releaseEnv, publicBaseUrl }) {
  const messageId = job.discord_message_id;
  if (!messageId) {
    await completeAnnouncement(db, job.id, 'deleted');
    return { id: job.id, action: 'deleted_no_message', status: 'deleted' };
  }

  const liveCount = Number(job.live_chapter_count || 0);
  const mustDelete = Boolean(job.is_batch_reverted) || liveCount === 0;

  if (mustDelete) {
    const delRes = await transport.deleteMessage(messageId);
    if (delRes.ok || delRes.status === 404) {
      await completeAnnouncement(db, job.id, 'deleted', { messageId });
      return { id: job.id, action: 'delete', status: 'deleted', http_status: delRes.status };
    }
    const fail = classifyFailureResult(delRes);
    await completeAnnouncement(db, job.id, fail.result, {
      messageId,
      errorCode: fail.errorCode,
      retryAfterSeconds: fail.retryAfter,
    });
    return { id: job.id, action: 'delete', status: fail.result, error_code: fail.errorCode, http_status: delRes.status };
  }

  const built = buildDiscordWebhookPayload(job.payload_snapshot, {
    liveChapterIds: job.live_chapter_ids,
    releaseEnv,
    publicBaseUrl,
  });

  if (!built.hasContent) {
    const delRes = await transport.deleteMessage(messageId);
    if (delRes.ok || delRes.status === 404) {
      await completeAnnouncement(db, job.id, 'deleted', { messageId });
      return { id: job.id, action: 'delete', status: 'deleted', http_status: delRes.status };
    }
    const fail = classifyFailureResult(delRes);
    await completeAnnouncement(db, job.id, fail.result, {
      messageId,
      errorCode: fail.errorCode,
      retryAfterSeconds: fail.retryAfter,
    });
    return { id: job.id, action: 'delete', status: fail.result, error_code: fail.errorCode, http_status: delRes.status };
  }

  const patchRes = await transport.patchMessage(messageId, built.payload);
  if (patchRes.ok) {
    await completeAnnouncement(db, job.id, 'edited', { messageId });
    return { id: job.id, action: 'patch', status: 'edited', http_status: patchRes.status };
  }
  if (patchRes.status === 404) {
    await completeAnnouncement(db, job.id, 'deleted', { messageId });
    return { id: job.id, action: 'patch_404_deleted', status: 'deleted', http_status: 404 };
  }
  const fail = classifyFailureResult(patchRes);
  await completeAnnouncement(db, job.id, fail.result, {
    messageId,
    errorCode: fail.errorCode,
    retryAfterSeconds: fail.retryAfter,
  });
  return { id: job.id, action: 'patch', status: fail.result, error_code: fail.errorCode, http_status: patchRes.status };
}

async function processDiscordJob(db, transport, job, { releaseEnv, publicBaseUrl }) {
  if (job.job_kind === 'retract') {
    return executeRetractJob(db, transport, job, { releaseEnv, publicBaseUrl });
  }

  // Outbound send job
  const liveCount = Number(job.live_chapter_count || 0);
  if (job.is_batch_reverted || liveCount === 0) {
    await completeAnnouncement(db, job.id, 'canceled');
    return { id: job.id, action: 'canceled_before_send', status: 'canceled' };
  }

  const built = buildDiscordWebhookPayload(job.payload_snapshot, {
    liveChapterIds: job.live_chapter_ids,
    releaseEnv,
    publicBaseUrl,
  });
  if (!built.hasContent) {
    await completeAnnouncement(db, job.id, 'canceled');
    return { id: job.id, action: 'canceled_empty', status: 'canceled' };
  }

  const postRes = await transport.postMessage(built.payload);
  if (!postRes.ok) {
    const fail = classifyFailureResult(postRes);
    await completeAnnouncement(db, job.id, fail.result, {
      errorCode: fail.errorCode,
      retryAfterSeconds: fail.retryAfter,
    });
    return { id: job.id, action: 'post', status: fail.result, error_code: fail.errorCode, http_status: postRes.status };
  }

  const completion = await completeAnnouncement(db, job.id, 'sent', { messageId: postRes.messageId });
  const outcome = {
    id: job.id,
    action: 'post',
    status: completion?.needs_immediate_retract ? 'retract_pending' : 'sent',
    discord_message_id: postRes.messageId,
    http_status: postRes.status,
    immediate_retract: null,
  };

  // In-flight race safety: if unpublish/undo happened while POST was in flight,
  // complete_discord_announcement marked the row 'retract_pending' and returned needs_immediate_retract = true.
  // Immediately re-claim & execute DELETE or PATCH in the same invocation!
  if (completion?.needs_immediate_retract) {
    const reclaimRes = await db.rpc('claim_due_discord_announcements', { p_limit: 20 });
    const reclaimedJobs = Array.isArray(reclaimRes?.data?.jobs) ? reclaimRes.data.jobs : [];
    const matched = reclaimedJobs.find((j) => j.id === job.id);
    if (matched) {
      outcome.immediate_retract = await executeRetractJob(db, transport, matched, { releaseEnv, publicBaseUrl });
      outcome.status = outcome.immediate_retract.status;
    } else {
      // Fallback: if mock or race already resolved, still retract directly using messageId
      outcome.immediate_retract = await executeRetractJob(
        db,
        transport,
        {
          ...job,
          job_kind: 'retract',
          discord_message_id: postRes.messageId,
          is_batch_reverted: true,
          live_chapter_count: 0,
          live_chapter_ids: [],
        },
        { releaseEnv, publicBaseUrl },
      );
      outcome.status = outcome.immediate_retract.status;
    }
  }

  return outcome;
}

async function drainDiscordQueue(db, deps) {
  const validWebhook = validateDiscordWebhookUrl(deps.discordWebhookUrl);
  if (!validWebhook) {
    return {
      ok: false,
      error_code: 'webhook_not_configured',
      message: 'DISCORD_RELEASE_WEBHOOK_URL is not configured in Edge Function secrets.',
      claimed_count: 0,
      results: [],
    };
  }
  const transport = deps.discordTransport || createDiscordWebhookTransport(validWebhook, { fetchFn: deps.fetchFn });
  const claimRes = await db.rpc('claim_due_discord_announcements', { p_limit: 20 });
  if (claimRes?.error) {
    return {
      ok: false,
      error_code: 'claim_discord_failed',
      message: claimRes.error.message || 'Failed to claim due Discord announcements.',
      claimed_count: 0,
      results: [],
    };
  }
  const jobs = Array.isArray(claimRes?.data?.jobs) ? claimRes.data.jobs : [];
  const results = [];
  for (const job of jobs) {
    const r = await processDiscordJob(db, transport, job, {
      releaseEnv: deps.releaseEnv || '',
      publicBaseUrl: deps.publicBaseUrl || '',
    });
    results.push(r);
  }
  return {
    ok: true,
    claimed_count: jobs.length,
    results,
  };
}

export async function handleChapterReleaseDispatcher(req, deps) {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: DISPATCHER_CORS_HEADERS });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ ok: false, error_code: 'method_not_allowed', error: 'method_not_allowed' }, 405);
  }

  const cronHeader = String(req.headers.get('X-Release-Dispatcher-Token') || '').trim();
  const authHeader = String(req.headers.get('Authorization') || '').trim();

  // ---- PATH 1: Cron Worker Trigger (X-Release-Dispatcher-Token) ----
  if (cronHeader) {
    const expectedSecret = String(deps.dispatcherSecret || '').trim();
    if (expectedSecret.length < 32) {
      return jsonResponse({ ok: false, error_code: 'dispatcher_not_configured', error: 'dispatcher_not_configured' }, 500);
    }
    if (!(await constantTimeTokenEquals(cronHeader, expectedSecret))) {
      return jsonResponse({ ok: false, error_code: 'unauthorized', error: 'unauthorized' }, 401);
    }

    const serviceDb = deps.serviceClient();
    const schedRes = await serviceDb.rpc('run_due_chapter_schedules', { p_limit: 20 });
    if (schedRes?.error) {
      return jsonResponse({
        ok: false,
        mode: 'cron',
        error_code: 'schedule_execution_failed',
        message: schedRes.error.message || 'run_due_chapter_schedules failed.',
      }, 500);
    }

    const discordRes = await drainDiscordQueue(serviceDb, deps);
    return jsonResponse({
      ok: true,
      mode: 'cron',
      schedules: schedRes?.data || { ok: true, processed_count: 0 },
      discord: discordRes,
    }, 200);
  }

  // ---- PATH 2: Admin Studio Trigger (Authorization: Bearer <jwt>) ----
  if (!authHeader.toLowerCase().startsWith('bearer ')) {
    return jsonResponse({ ok: false, error_code: 'unauthorized', error: 'unauthorized', message: 'Authentication required.' }, 401);
  }
  const jwt = authHeader.slice(7).trim();
  if (!jwt) {
    return jsonResponse({ ok: false, error_code: 'unauthorized', error: 'unauthorized', message: 'Authentication required.' }, 401);
  }

  const userDb = deps.userClient(jwt);
  let user = null;
  try {
    const userRes = await userDb.auth.getUser();
    user = userRes?.data?.user || null;
  } catch {
    user = null;
  }
  if (!user) {
    return jsonResponse({ ok: false, error_code: 'unauthorized', error: 'unauthorized', message: 'Invalid or expired session.' }, 401);
  }

  const adminCheck = await userDb.rpc('is_admin');
  if (adminCheck?.error || adminCheck?.data !== true) {
    return jsonResponse({ ok: false, error_code: 'forbidden', error: 'forbidden', message: 'Admin privileges required.' }, 403);
  }

  let body = {};
  try {
    const rawText = await req.text();
    body = rawText ? JSON.parse(rawText) : {};
  } catch {
    return jsonResponse({ ok: false, error_code: 'invalid_json', error: 'invalid_json', message: 'Request body must be valid JSON.' }, 400);
  }

  const action = String(body?.action || '').trim().toLowerCase();
  const announcementId = body?.announcement_id ? String(body.announcement_id).trim() : '';

  if (action === 'cancel') {
    if (!announcementId) {
      return jsonResponse({ ok: false, error_code: 'missing_announcement_id', error: 'missing_announcement_id' }, 400);
    }
    const res = await userDb.rpc('request_discord_announcement_action', {
      p_announcement_id: announcementId,
      p_action: 'cancel',
    });
    if (res?.error) {
      return jsonResponse({ ok: false, error_code: 'cancel_failed', error: 'cancel_failed', message: res.error.message }, 400);
    }
    return jsonResponse({ ok: true, action: 'cancel', result: res?.data || null }, 200);
  }

  if (action === 'send_now' || action === 'retry' || action === 'retract') {
    if (!announcementId) {
      return jsonResponse({ ok: false, error_code: 'missing_announcement_id', error: 'missing_announcement_id' }, 400);
    }
    // Transition row in DB via admin RPC (tolerate already-queued state if Studio transitioned it before invoking)
    const reqRes = await userDb.rpc('request_discord_announcement_action', {
      p_announcement_id: announcementId,
      p_action: action,
    });
    if (reqRes?.error) {
      return jsonResponse({ ok: false, error_code: 'action_failed', error: 'action_failed', message: reqRes.error.message }, 400);
    }
    const serviceDb = deps.serviceClient();
    const discordRes = await drainDiscordQueue(serviceDb, deps);
    if (!discordRes.ok && discordRes.error_code === 'webhook_not_configured') {
      return jsonResponse({
        ok: false,
        action,
        error_code: 'webhook_not_configured',
        error: 'webhook_not_configured',
        message: discordRes.message,
      }, 200);
    }
    return jsonResponse({
      ok: discordRes.ok,
      action,
      error_code: discordRes.ok ? null : discordRes.error_code,
      discord: discordRes,
    }, 200);
  }

  if (action === 'run_due') {
    const serviceDb = deps.serviceClient();
    const schedRes = await serviceDb.rpc('run_due_chapter_schedules', { p_limit: 20 });
    if (schedRes?.error) {
      return jsonResponse({
        ok: false,
        action: 'run_due',
        error_code: 'schedule_execution_failed',
        error: 'schedule_execution_failed',
        message: schedRes.error.message || 'run_due_chapter_schedules failed.',
      }, 500);
    }
    const discordRes = await drainDiscordQueue(serviceDb, deps);
    return jsonResponse({
      ok: true,
      action: 'run_due',
      schedules: schedRes?.data || { ok: true, processed_count: 0 },
      discord: discordRes,
    }, 200);
  }

  if (action === 'test_webhook') {
    const validWebhook = validateDiscordWebhookUrl(deps.discordWebhookUrl);
    if (!validWebhook) {
      return jsonResponse({
        ok: false,
        action: 'test_webhook',
        error_code: 'webhook_not_configured',
        error: 'webhook_not_configured',
        message: 'DISCORD_RELEASE_WEBHOOK_URL is not configured in Edge Function secrets.',
      }, 200);
    }
    const transport = deps.discordTransport || createDiscordWebhookTransport(validWebhook, { fetchFn: deps.fetchFn });
    const isStaging = String(deps.releaseEnv || '').trim().toLowerCase() === 'staging';
    const postRes = await transport.postMessage({
      content: '',
      allowed_mentions: { parse: [], roles: [] },
      embeds: [
        {
          title: `${isStaging ? '[STAGING] ' : ''}[TEST] Chapter Release Webhook Check`,
          description: 'Automated webhook verification message. This message will be deleted immediately.',
          color: 0x34d399,
          timestamp: new Date().toISOString(),
        },
      ],
    });
    if (!postRes.ok) {
      return jsonResponse({
        ok: false,
        action: 'test_webhook',
        error_code: postRes.errorCode || `discord_http_${postRes.status}`,
        error: postRes.errorCode || `discord_http_${postRes.status}`,
        http_status: postRes.status,
        message: `Discord webhook test POST failed (HTTP ${postRes.status || 'network'}).`,
      }, 200);
    }
    let deleted = false;
    if (postRes.messageId) {
      const delRes = await transport.deleteMessage(postRes.messageId);
      deleted = delRes.ok || delRes.status === 404;
    }
    return jsonResponse({
      ok: true,
      action: 'test_webhook',
      message_id: postRes.messageId,
      deleted,
      message: deleted
        ? 'Webhook verified: [TEST] embed posted and cleaned up successfully.'
        : 'Webhook test embed posted (cleanup delete returned non-2xx).',
    }, 200);
  }

  return jsonResponse({
    ok: false,
    error_code: 'invalid_action',
    error: 'invalid_action',
    message: 'Expected action: send_now, cancel, retry, retract, run_due, or test_webhook.',
  }, 400);
}
