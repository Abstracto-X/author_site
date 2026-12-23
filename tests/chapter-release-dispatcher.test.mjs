import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  handleChapterReleaseDispatcher,
  buildDiscordWebhookPayload,
  validateDiscordWebhookUrl,
} from '../supabase/functions/chapter-release-dispatcher/dispatcher-core.mjs';

import workerDefault, {
  runChapterReleaseCronTick,
  validatePinnedSupabaseOrigin,
  DISPATCHER_PATH,
} from '../workers/chapter-release-cron/src/worker.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const VALID_SECRET = 'release-dispatcher-secret-test-value-at-least-32-chars-012345';
const WEBHOOK_URL = 'https://discord.com/api/webhooks/123456789012345678/test-webhook-token-abc';

function makeSnapshot({ hideMature = false, roleId = null, chapters = null } = {}) {
  return {
    batch_id: 'batch-1',
    story_id: 'story-1',
    story_title: 'Resident Evil: The Dead Must Breed',
    story_slug: 'resident-evil',
    summary_label: 'Advance all +1 (2 chapters moved)',
    hide_mature_titles: hideMature,
    discord_role_id: roleId,
    reader_gains: [
      {
        audience_slug: 'resident-nemesis',
        audience_name: 'Resident Nemesis',
        audience_rank: 30,
        chapter_count: 2,
        chapters: chapters || [
          {
            chapter_id: 'ch-108',
            reading_position: 96,
            display_number: '108',
            chapter_order: 108,
            title: 'Chapter 108: Secret Mature Title',
            is_nsfw: true,
          },
          {
            chapter_id: 'ch-107',
            reading_position: 95,
            display_number: '107',
            chapter_order: 107,
            title: 'Chapter 107: The Corridor',
            is_nsfw: false,
          },
        ],
      },
    ],
  };
}

function makeMockDb(handlers = {}) {
  const calls = [];
  return {
    calls,
    auth: {
      async getUser() {
        return handlers.getUser ? handlers.getUser() : { data: { user: { id: 'admin-1' } }, error: null };
      },
    },
    async rpc(name, params) {
      calls.push({ name, params });
      if (handlers[name]) return handlers[name](params, calls);
      return { data: { ok: true }, error: null };
    },
  };
}

function makeRequest({ method = 'POST', headers = {}, body = '{}' } = {}) {
  return new Request('https://hrhoaodazzctmzuhsicp.supabase.co/functions/v1/chapter-release-dispatcher', {
    method,
    headers: { 'Content-Type': 'application/json', ...headers },
    body: method === 'POST' ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined,
  });
}

test('cron auth rejects missing/wrong token and fails closed on short secret', async () => {
  const db = makeMockDb();
  const baseDeps = {
    dispatcherSecret: VALID_SECRET,
    discordWebhookUrl: WEBHOOK_URL,
    serviceClient: () => db,
    userClient: () => db,
  };

  // Neither cron token nor Bearer JWT
  const r0 = await handleChapterReleaseDispatcher(makeRequest(), baseDeps);
  assert.equal(r0.status, 401);

  // Wrong cron token
  const r1 = await handleChapterReleaseDispatcher(
    makeRequest({ headers: { 'X-Release-Dispatcher-Token': 'wrong-token-123456789012345678901234567890' } }),
    baseDeps,
  );
  assert.equal(r1.status, 401);

  // Missing / too-short server secret
  const r2 = await handleChapterReleaseDispatcher(
    makeRequest({ headers: { 'X-Release-Dispatcher-Token': VALID_SECRET } }),
    { ...baseDeps, dispatcherSecret: 'too-short' },
  );
  assert.equal(r2.status, 500);
  const b2 = await r2.json();
  assert.equal(b2.error_code, 'dispatcher_not_configured');
  assert.equal(db.calls.length, 0);
});

test('admin JWT auth rejects unauthenticated and non-admin callers', async () => {
  const nonAdminDb = makeMockDb({
    is_admin: async () => ({ data: false, error: null }),
  });
  const badJwtDb = makeMockDb({
    getUser: async () => ({ data: { user: null }, error: null }),
  });

  const r1 = await handleChapterReleaseDispatcher(
    makeRequest({ headers: { Authorization: 'Bearer bad-jwt' }, body: { action: 'run_due' } }),
    { dispatcherSecret: VALID_SECRET, serviceClient: () => nonAdminDb, userClient: () => badJwtDb },
  );
  assert.equal(r1.status, 401);

  const r2 = await handleChapterReleaseDispatcher(
    makeRequest({ headers: { Authorization: 'Bearer reader-jwt' }, body: { action: 'run_due' } }),
    { dispatcherSecret: VALID_SECRET, serviceClient: () => nonAdminDb, userClient: () => nonAdminDb },
  );
  assert.equal(r2.status, 403);
  const b2 = await r2.json();
  assert.equal(b2.error_code, 'forbidden');
});

test('pending_grace -> canceled via admin cancel or reverted batch makes ZERO Discord HTTP calls', async () => {
  const httpCalls = [];
  const fetchFn = async (url, init) => {
    httpCalls.push({ url, init });
    return new Response('{}', { status: 200 });
  };

  // 1) Admin cancel action
  const userDb = makeMockDb({
    is_admin: async () => ({ data: true, error: null }),
    request_discord_announcement_action: async (params) => ({
      data: { ok: true, announcement: { id: params.p_announcement_id, status: 'canceled' } },
      error: null,
    }),
  });
  const resCancel = await handleChapterReleaseDispatcher(
    makeRequest({
      headers: { Authorization: 'Bearer admin-jwt' },
      body: { action: 'cancel', announcement_id: 'ann-cancel-1' },
    }),
    { dispatcherSecret: VALID_SECRET, discordWebhookUrl: WEBHOOK_URL, userClient: () => userDb, serviceClient: () => userDb, fetchFn },
  );
  assert.equal(resCancel.status, 200);
  const cancelBody = await resCancel.json();
  assert.equal(cancelBody.ok, true);
  assert.equal(httpCalls.length, 0);

  // 2) Cron send job whose batch was already reverted before send
  const serviceDb = makeMockDb({
    run_due_chapter_schedules: async () => ({ data: { ok: true, processed_count: 0 }, error: null }),
    claim_due_discord_announcements: async () => ({
      data: {
        ok: true,
        claimed_count: 1,
        jobs: [{
          id: 'ann-reverted',
          job_kind: 'send',
          is_batch_reverted: true,
          live_chapter_count: 0,
          live_chapter_ids: [],
          payload_snapshot: makeSnapshot(),
        }],
      },
      error: null,
    }),
    complete_discord_announcement: async () => ({ data: { ok: true, needs_immediate_retract: false }, error: null }),
  });
  const resCron = await handleChapterReleaseDispatcher(
    makeRequest({ headers: { 'X-Release-Dispatcher-Token': VALID_SECRET } }),
    { dispatcherSecret: VALID_SECRET, discordWebhookUrl: WEBHOOK_URL, serviceClient: () => serviceDb, userClient: () => serviceDb, fetchFn },
  );
  assert.equal(resCron.status, 200);
  assert.equal(httpCalls.length, 0);
  const completeCall = serviceDb.calls.find((c) => c.name === 'complete_discord_announcement');
  assert.equal(completeCall.params.p_result, 'canceled');
});

test('POST ?wait=true enforces allowed_mentions, mature title-hiding, and [STAGING] prefix', async () => {
  const httpCalls = [];
  const fetchFn = async (url, init) => {
    httpCalls.push({ url, method: init.method, body: init.body ? JSON.parse(init.body) : null, redirect: init.redirect });
    return new Response(JSON.stringify({ id: '998877665544332211' }), { status: 200 });
  };
  const serviceDb = makeMockDb({
    run_due_chapter_schedules: async () => ({ data: { ok: true, processed_count: 1, completed_count: 1 }, error: null }),
    claim_due_discord_announcements: async () => ({
      data: {
        ok: true,
        claimed_count: 1,
        jobs: [{
          id: 'ann-1',
          job_kind: 'send',
          is_batch_reverted: false,
          live_chapter_count: 2,
          live_chapter_ids: ['ch-108', 'ch-107'],
          payload_snapshot: makeSnapshot({ hideMature: true, roleId: null }),
        }],
      },
      error: null,
    }),
    complete_discord_announcement: async () => ({ data: { ok: true, needs_immediate_retract: false }, error: null }),
  });

  const res = await handleChapterReleaseDispatcher(
    makeRequest({ headers: { 'X-Release-Dispatcher-Token': VALID_SECRET } }),
    {
      dispatcherSecret: VALID_SECRET,
      discordWebhookUrl: WEBHOOK_URL,
      releaseEnv: 'staging',
      publicBaseUrl: 'https://reader.example.com',
      serviceClient: () => serviceDb,
      userClient: () => serviceDb,
      fetchFn,
    },
  );
  assert.equal(res.status, 200);
  assert.equal(httpCalls.length, 1);
  assert.equal(httpCalls[0].method, 'POST');
  assert.equal(httpCalls[0].url, `${WEBHOOK_URL}?wait=true`);
  assert.equal(httpCalls[0].redirect, 'manual');
  assert.deepEqual(httpCalls[0].body.allowed_mentions, { parse: [], roles: [] });
  assert.equal(httpCalls[0].body.content, '');

  const embed = httpCalls[0].body.embeds[0];
  assert.ok(embed.title.startsWith('[STAGING] '), `expected [STAGING] prefix, got: ${embed.title}`);
  const fieldVal = embed.fields[0].value;
  assert.ok(fieldVal.includes('Chapter 108 (18+)'), `expected title-free mature line, got: ${fieldVal}`);
  assert.ok(!fieldVal.includes('Secret Mature Title'), 'mature title MUST NOT leak when hide_mature_titles is true');
  assert.ok(fieldVal.includes('Chapter 107: The Corridor'));

  const completeCall = serviceDb.calls.find((c) => c.name === 'complete_discord_announcement');
  assert.equal(completeCall.params.p_result, 'sent');
  assert.equal(completeCall.params.p_discord_message_id, '998877665544332211');

  // Verify explicit role ping when valid snowflake configured
  const withRole = buildDiscordWebhookPayload(makeSnapshot({ roleId: '123456789012345678' }));
  assert.deepEqual(withRole.payload.allowed_mentions, { parse: [], roles: ['123456789012345678'] });
  assert.equal(withRole.payload.content, '<@&123456789012345678>');
});

test('in-flight needs_immediate_retract race: POST -> immediate DELETE (sole withdraw) and immediate PATCH (partial withdraw)', async () => {
  // Case A: Sole withdraw / undo during in-flight POST -> immediate DELETE
  const deleteCalls = [];
  let claimSeqA = 0;
  const dbA = makeMockDb({
    run_due_chapter_schedules: async () => ({ data: { ok: true, processed_count: 0 }, error: null }),
    claim_due_discord_announcements: async () => {
      claimSeqA += 1;
      if (claimSeqA === 1) {
        return {
          data: {
            ok: true,
            claimed_count: 1,
            jobs: [{
              id: 'ann-race-del',
              job_kind: 'send',
              is_batch_reverted: false,
              live_chapter_count: 1,
              live_chapter_ids: ['ch-107'],
              payload_snapshot: makeSnapshot(),
            }],
          },
          error: null,
        };
      }
      return {
        data: {
          ok: true,
          claimed_count: 1,
          jobs: [{
            id: 'ann-race-del',
            job_kind: 'retract',
            discord_message_id: 'msg-race-1',
            is_batch_reverted: true,
            live_chapter_count: 0,
            live_chapter_ids: [],
            payload_snapshot: makeSnapshot(),
          }],
        },
        error: null,
      };
    },
    complete_discord_announcement: async (params) => ({
      data: { ok: true, needs_immediate_retract: params.p_result === 'sent' },
      error: null,
    }),
  });
  const fetchA = async (url, init) => {
    deleteCalls.push({ method: init.method, url });
    if (init.method === 'POST') return new Response(JSON.stringify({ id: 'msg-race-1' }), { status: 200 });
    if (init.method === 'DELETE') return new Response(null, { status: 204 });
    throw new Error('unexpected method');
  };

  const resA = await handleChapterReleaseDispatcher(
    makeRequest({ headers: { 'X-Release-Dispatcher-Token': VALID_SECRET } }),
    { dispatcherSecret: VALID_SECRET, discordWebhookUrl: WEBHOOK_URL, serviceClient: () => dbA, userClient: () => dbA, fetchFn: fetchA },
  );
  assert.equal(resA.status, 200);
  assert.deepEqual(deleteCalls, [
    { method: 'POST', url: `${WEBHOOK_URL}?wait=true` },
    { method: 'DELETE', url: `${WEBHOOK_URL}/messages/msg-race-1` },
  ]);
  const completesA = dbA.calls.filter((c) => c.name === 'complete_discord_announcement').map((c) => c.params.p_result);
  assert.deepEqual(completesA, ['sent', 'deleted']);

  // Case B: Partial withdraw during in-flight POST -> immediate PATCH with remaining live chapter only
  const patchCalls = [];
  let claimSeqB = 0;
  const dbB = makeMockDb({
    run_due_chapter_schedules: async () => ({ data: { ok: true, processed_count: 0 }, error: null }),
    claim_due_discord_announcements: async () => {
      claimSeqB += 1;
      if (claimSeqB === 1) {
        return {
          data: {
            ok: true,
            claimed_count: 1,
            jobs: [{
              id: 'ann-race-patch',
              job_kind: 'send',
              is_batch_reverted: false,
              live_chapter_count: 2,
              live_chapter_ids: ['ch-108', 'ch-107'],
              payload_snapshot: makeSnapshot(),
            }],
          },
          error: null,
        };
      }
      return {
        data: {
          ok: true,
          claimed_count: 1,
          jobs: [{
            id: 'ann-race-patch',
            job_kind: 'retract',
            discord_message_id: 'msg-race-2',
            is_batch_reverted: false,
            live_chapter_count: 1,
            live_chapter_ids: ['ch-107'],
            payload_snapshot: makeSnapshot(),
          }],
        },
        error: null,
      };
    },
    complete_discord_announcement: async (params) => ({
      data: { ok: true, needs_immediate_retract: params.p_result === 'sent' },
      error: null,
    }),
  });
  const fetchB = async (url, init) => {
    patchCalls.push({ method: init.method, url, body: init.body ? JSON.parse(init.body) : null });
    if (init.method === 'POST') return new Response(JSON.stringify({ id: 'msg-race-2' }), { status: 200 });
    if (init.method === 'PATCH') return new Response(JSON.stringify({ id: 'msg-race-2' }), { status: 200 });
    throw new Error('unexpected method');
  };

  const resB = await handleChapterReleaseDispatcher(
    makeRequest({ headers: { 'X-Release-Dispatcher-Token': VALID_SECRET } }),
    { dispatcherSecret: VALID_SECRET, discordWebhookUrl: WEBHOOK_URL, serviceClient: () => dbB, userClient: () => dbB, fetchFn: fetchB },
  );
  assert.equal(resB.status, 200);
  assert.equal(patchCalls.length, 2);
  assert.equal(patchCalls[1].method, 'PATCH');
  assert.equal(patchCalls[1].url, `${WEBHOOK_URL}/messages/msg-race-2`);
  assert.deepEqual(patchCalls[1].body.allowed_mentions, { parse: [], roles: [] });
  assert.ok(patchCalls[1].body.embeds[0].fields[0].value.includes('Chapter 107'));
  assert.ok(!patchCalls[1].body.embeds[0].fields[0].value.includes('Chapter 108'));
  const completesB = dbB.calls.filter((c) => c.name === 'complete_discord_announcement').map((c) => c.params.p_result);
  assert.deepEqual(completesB, ['sent', 'edited']);
});

test('sole-withdraw DELETE, partial-withdraw PATCH, and HTTP 404 -> deleted', async () => {
  // 1) Sole-withdraw DELETE returning 404 -> still completes as 'deleted'
  const dbDel404 = makeMockDb({
    run_due_chapter_schedules: async () => ({ data: { ok: true, processed_count: 0 }, error: null }),
    claim_due_discord_announcements: async () => ({
      data: {
        ok: true,
        claimed_count: 1,
        jobs: [{
          id: 'ann-del-404',
          job_kind: 'retract',
          discord_message_id: 'gone-msg-1',
          is_batch_reverted: false,
          live_chapter_count: 0,
          live_chapter_ids: [],
          payload_snapshot: makeSnapshot(),
        }],
      },
      error: null,
    }),
  });
  await handleChapterReleaseDispatcher(
    makeRequest({ headers: { 'X-Release-Dispatcher-Token': VALID_SECRET } }),
    {
      dispatcherSecret: VALID_SECRET,
      discordWebhookUrl: WEBHOOK_URL,
      serviceClient: () => dbDel404,
      userClient: () => dbDel404,
      fetchFn: async () => new Response(JSON.stringify({ message: 'Unknown Message' }), { status: 404 }),
    },
  );
  assert.equal(dbDel404.calls.find((c) => c.name === 'complete_discord_announcement').params.p_result, 'deleted');

  // 2) Partial-withdraw PATCH returning 404 -> completes as 'deleted'
  const dbPatch404 = makeMockDb({
    run_due_chapter_schedules: async () => ({ data: { ok: true, processed_count: 0 }, error: null }),
    claim_due_discord_announcements: async () => ({
      data: {
        ok: true,
        claimed_count: 1,
        jobs: [{
          id: 'ann-patch-404',
          job_kind: 'retract',
          discord_message_id: 'gone-msg-2',
          is_batch_reverted: false,
          live_chapter_count: 1,
          live_chapter_ids: ['ch-107'],
          payload_snapshot: makeSnapshot(),
        }],
      },
      error: null,
    }),
  });
  await handleChapterReleaseDispatcher(
    makeRequest({ headers: { 'X-Release-Dispatcher-Token': VALID_SECRET } }),
    {
      dispatcherSecret: VALID_SECRET,
      discordWebhookUrl: WEBHOOK_URL,
      serviceClient: () => dbPatch404,
      userClient: () => dbPatch404,
      fetchFn: async () => new Response(JSON.stringify({ message: 'Unknown Message' }), { status: 404 }),
    },
  );
  assert.equal(dbPatch404.calls.find((c) => c.name === 'complete_discord_announcement').params.p_result, 'deleted');
});

test('HTTP 429 honors Retry-After (retry_wait) and HTTP 403 marks failed immediately', async () => {
  // 429 Retry-After
  const db429 = makeMockDb({
    run_due_chapter_schedules: async () => ({ data: { ok: true, processed_count: 0 }, error: null }),
    claim_due_discord_announcements: async () => ({
      data: {
        ok: true,
        claimed_count: 1,
        jobs: [{
          id: 'ann-429',
          job_kind: 'send',
          is_batch_reverted: false,
          live_chapter_count: 1,
          live_chapter_ids: ['ch-107'],
          payload_snapshot: makeSnapshot(),
        }],
      },
      error: null,
    }),
  });
  await handleChapterReleaseDispatcher(
    makeRequest({ headers: { 'X-Release-Dispatcher-Token': VALID_SECRET } }),
    {
      dispatcherSecret: VALID_SECRET,
      discordWebhookUrl: WEBHOOK_URL,
      serviceClient: () => db429,
      userClient: () => db429,
      fetchFn: async () => new Response(JSON.stringify({ retry_after: 12 }), {
        status: 429,
        headers: { 'Retry-After': '45' },
      }),
    },
  );
  const c429 = db429.calls.find((c) => c.name === 'complete_discord_announcement').params;
  assert.equal(c429.p_result, 'retry_wait');
  assert.equal(c429.p_retry_after_seconds, 45);
  assert.equal(c429.p_error_code, 'discord_rate_limited');

  // 403 -> failed immediately
  const db403 = makeMockDb({
    run_due_chapter_schedules: async () => ({ data: { ok: true, processed_count: 0 }, error: null }),
    claim_due_discord_announcements: async () => ({
      data: {
        ok: true,
        claimed_count: 1,
        jobs: [{
          id: 'ann-403',
          job_kind: 'send',
          is_batch_reverted: false,
          live_chapter_count: 1,
          live_chapter_ids: ['ch-107'],
          payload_snapshot: makeSnapshot(),
        }],
      },
      error: null,
    }),
  });
  await handleChapterReleaseDispatcher(
    makeRequest({ headers: { 'X-Release-Dispatcher-Token': VALID_SECRET } }),
    {
      dispatcherSecret: VALID_SECRET,
      discordWebhookUrl: WEBHOOK_URL,
      serviceClient: () => db403,
      userClient: () => db403,
      fetchFn: async () => new Response(JSON.stringify({ message: 'Missing Permissions' }), { status: 403 }),
    },
  );
  const c403 = db403.calls.find((c) => c.name === 'complete_discord_announcement').params;
  assert.equal(c403.p_result, 'failed');
  assert.equal(c403.p_error_code, 'discord_http_403');
});

test('webhook_not_configured never crashes schedule execution and returns clean status for admin test_webhook', async () => {
  const db = makeMockDb({
    is_admin: async () => ({ data: true, error: null }),
    run_due_chapter_schedules: async () => ({
      data: { ok: true, processed_count: 1, completed_count: 1, needs_review_count: 0, failed_count: 0 },
      error: null,
    }),
  });

  // Cron tick still executes due schedules cleanly!
  const cronRes = await handleChapterReleaseDispatcher(
    makeRequest({ headers: { 'X-Release-Dispatcher-Token': VALID_SECRET } }),
    { dispatcherSecret: VALID_SECRET, discordWebhookUrl: '', serviceClient: () => db, userClient: () => db },
  );
  assert.equal(cronRes.status, 200);
  const cronBody = await cronRes.json();
  assert.equal(cronBody.ok, true);
  assert.equal(cronBody.schedules.completed_count, 1);
  assert.equal(cronBody.discord.ok, false);
  assert.equal(cronBody.discord.error_code, 'webhook_not_configured');
  assert.equal(db.calls.some((c) => c.name === 'claim_due_discord_announcements'), false);

  // Admin test_webhook returns graceful webhook_not_configured
  const testRes = await handleChapterReleaseDispatcher(
    makeRequest({ headers: { Authorization: 'Bearer admin-jwt' }, body: { action: 'test_webhook' } }),
    { dispatcherSecret: VALID_SECRET, discordWebhookUrl: '', serviceClient: () => db, userClient: () => db },
  );
  assert.equal(testRes.status, 200);
  const testBody = await testRes.json();
  assert.equal(testBody.ok, false);
  assert.equal(testBody.error_code, 'webhook_not_configured');

  // Admin test_webhook WITH valid webhook posts [TEST] embed and deletes it
  const calls = [];
  const okTestRes = await handleChapterReleaseDispatcher(
    makeRequest({ headers: { Authorization: 'Bearer admin-jwt' }, body: { action: 'test_webhook' } }),
    {
      dispatcherSecret: VALID_SECRET,
      discordWebhookUrl: WEBHOOK_URL,
      releaseEnv: 'staging',
      serviceClient: () => db,
      userClient: () => db,
      fetchFn: async (url, init) => {
        calls.push({ url, method: init.method, body: init.body ? JSON.parse(init.body) : null });
        if (init.method === 'POST') return new Response(JSON.stringify({ id: 'test-msg-1' }), { status: 200 });
        return new Response(null, { status: 204 });
      },
    },
  );
  const okTestBody = await okTestRes.json();
  assert.equal(okTestBody.ok, true);
  assert.equal(okTestBody.deleted, true);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].method, 'POST');
  assert.ok(calls[0].body.embeds[0].title.includes('[STAGING] [TEST]'));
  assert.equal(calls[1].method, 'DELETE');
  assert.equal(calls[1].url, `${WEBHOOK_URL}/messages/test-msg-1`);
});

test('validateDiscordWebhookUrl rejects non-HTTPS and non-Discord hosts', () => {
  assert.equal(validateDiscordWebhookUrl('http://discord.com/api/webhooks/1/abc'), null);
  assert.equal(validateDiscordWebhookUrl('https://evil.example.com/api/webhooks/1/abc'), null);
  assert.equal(validateDiscordWebhookUrl('https://discord.com/api/webhooks/1/abc?wait=true'), 'https://discord.com/api/webhooks/1/abc');
});

test('Cloudflare Cron Worker: 404 on fetch(), origin pinning, redirect blocking, and armed production wrangler.toml', async () => {
  // Public HTTP fetch returns 404
  const fetchRes = await workerDefault.fetch(new Request('https://worker.example.com/'));
  assert.equal(fetchRes.status, 404);
  const fetchBody = await fetchRes.json();
  assert.equal(fetchBody.error_code, 'not_found');

  // Origin allowlist enforcement
  assert.equal(validatePinnedSupabaseOrigin('https://hrhoaodazzctmzuhsicp.supabase.co'), 'https://hrhoaodazzctmzuhsicp.supabase.co');
  assert.equal(validatePinnedSupabaseOrigin('https://cqgrulawpwkrdvxagzez.supabase.co/'), 'https://cqgrulawpwkrdvxagzez.supabase.co');
  assert.throws(() => validatePinnedSupabaseOrigin('http://hrhoaodazzctmzuhsicp.supabase.co'), /bare_https_origin/);
  assert.throws(() => validatePinnedSupabaseOrigin('https://attacker.supabase.co'), /not_allowlisted/);
  assert.throws(() => validatePinnedSupabaseOrigin('https://hrhoaodazzctmzuhsicp.supabase.co/extra'), /bare_https_origin/);

  // Successful scheduled tick
  const logs = [];
  const fetchCalls = [];
  const nowMs = Date.UTC(2026, 11, 21, 18, 0, 0);
  const res = await runChapterReleaseCronTick(
    { scheduledTime: nowMs },
    { SUPABASE_ORIGIN: 'https://hrhoaodazzctmzuhsicp.supabase.co', CHAPTER_RELEASE_DISPATCHER_SECRET: VALID_SECRET },
    {
      nowMs,
      cacheStore: null,
      logger: { log: (m) => logs.push(JSON.parse(m)) },
      fetchFn: async (url, init) => {
        fetchCalls.push({ url, init });
        return new Response(JSON.stringify({
          ok: true,
          schedules: { processed_count: 1, completed_count: 1, needs_review_count: 0 },
          discord: { ok: true, claimed_count: 0 },
        }), { status: 200 });
      },
    },
  );
  assert.equal(res.ok, true);
  assert.equal(fetchCalls.length, 1);
  assert.equal(fetchCalls[0].url, `https://hrhoaodazzctmzuhsicp.supabase.co${DISPATCHER_PATH}`);
  assert.equal(fetchCalls[0].init.redirect, 'manual');
  assert.equal(fetchCalls[0].init.headers['X-Release-Dispatcher-Token'], VALID_SECRET);
  assert.equal(logs[0].event, 'chapter_release_cron_tick');
  assert.equal(logs[0].dispatcher.schedules_completed, 1);

  // 3xx redirect is blocked and throws tick failure
  await assert.rejects(
    () => runChapterReleaseCronTick(
      { scheduledTime: nowMs + 60_000 },
      { SUPABASE_ORIGIN: 'https://hrhoaodazzctmzuhsicp.supabase.co', CHAPTER_RELEASE_DISPATCHER_SECRET: VALID_SECRET },
      {
        nowMs: nowMs + 60_000,
        cacheStore: null,
        logger: { log() {} },
        fetchFn: async () => new Response(null, { status: 302, headers: { Location: 'https://evil.example/' } }),
      },
    ),
    /redirect_blocked/,
  );

  // Verify wrangler.toml is armed for production (Gate 4 cutover)
  const wranglerToml = fs.readFileSync(path.join(__dirname, '../workers/chapter-release-cron/wrangler.toml'), 'utf8');
  assert.match(wranglerToml, /^crons\s*=\s*\[\s*"\*\/1 \* \* \* \*"\s*\]/m, 'wrangler.toml must be armed with 1-minute production cron');
  assert.match(wranglerToml, /^SUPABASE_ORIGIN\s*=\s*"https:\/\/cqgrulawpwkrdvxagzez\.supabase\.co"/m, 'wrangler.toml must pin exact production Supabase origin');
});
