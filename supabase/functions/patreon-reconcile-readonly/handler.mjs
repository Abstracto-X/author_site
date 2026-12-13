// Isolated read-only HTTP handler for hosted Patreon creator reconciliation evidence runs.
// Strict guarantees:
//  - Rejects unauthenticated, anonymous, and non-admin callers BEFORE touching service-role DB or Patreon.
//  - Uses paginated exact-count DB reads; fails closed on null data, missing counts, truncation, or duplicates.
//  - Does NOT read raw billing metadata JSONB — only minimal tier/status/valid_until columns.
//  - Performs ZERO database writes (no entitlements, no health/audit rows, no credential updates).
//  - Performs ZERO OAuth token refreshes or rotations.

import { fetchCampaignRoster, reconcileReadOnly, sanitizeAbortReason } from './reconcile-core.mjs';

const DEFAULT_CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function jsonResponse(body, status = 200, corsHeaders = DEFAULT_CORS) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      ...corsHeaders,
    },
  });
}

class SnapshotError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

/**
 * Paginated, fail-closed PostgREST table reader.
 * Detects null data, missing exact count, count drift across pages, truncation, and duplicate PKs.
 */
export async function fetchAllRows(serviceDb, table, columns, {
  filters = [],
  pk = 'id',
  pageSize = 500,
  maxPages = 100,
} = {}) {
  const rows = [];
  const seenKeys = new Set();
  let expectedCount = null;
  let queryCount = 0;

  for (let page = 0; page < maxPages; page++) {
    const from = page * pageSize;
    const to = from + pageSize - 1;
    let q = serviceDb.from(table).select(columns, { count: 'exact' });
    for (const [col, val] of filters) {
      q = q.eq(col, val);
    }
    q = q.order(pk, { ascending: true }).range(from, to);

    const res = await q;
    queryCount++;
    if (!res || res.error) throw new SnapshotError('db_query_failed');
    if (!Array.isArray(res.data)) throw new SnapshotError('db_null_data');
    if (typeof res.count !== 'number' || !Number.isSafeInteger(res.count) || res.count < 0) {
      throw new SnapshotError('db_count_unavailable');
    }

    if (expectedCount === null) {
      expectedCount = res.count;
    } else if (res.count !== expectedCount) {
      throw new SnapshotError('db_snapshot_inconsistent');
    }

    for (const row of res.data) {
      if (!row || row[pk] === undefined || row[pk] === null || String(row[pk]).trim() === '') {
        throw new SnapshotError('db_malformed_row');
      }
      const key = String(row[pk]);
      if (seenKeys.has(key)) throw new SnapshotError('db_duplicate_row');
      seenKeys.add(key);
      rows.push(row);
    }

    if (rows.length === expectedCount) {
      return { rows, expectedCount, queryCount };
    }
    if (rows.length > expectedCount) {
      throw new SnapshotError('db_snapshot_inconsistent');
    }
    if (res.data.length === 0) {
      throw new SnapshotError('db_snapshot_truncated');
    }
  }

  throw new SnapshotError('db_page_limit_exceeded');
}

/**
 * Loads the minimal compact site projection via paginated exact-count reads.
 * No raw billing metadata JSONB is fetched or assembled.
 */
export async function loadCompactSiteSnapshot(serviceDb, { pageSize = 500 } = {}) {
  const t0 = performance.now();
  const [linksRes, grantsRes, mappingsRes, profilesRes, overridesRes] = await Promise.all([
    fetchAllRows(serviceDb, 'provider_connections', 'id,user_id,provider_user_id,status', {
      filters: [['provider', 'patreon']],
      pk: 'id',
      pageSize,
    }),
    fetchAllRows(serviceDb, 'user_entitlements', 'id,user_id,provider,status,valid_from,valid_until,tier_id,reader_access_tiers(tier_rank,slug,is_active)', {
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

  const linkedUserIds = new Set();
  for (const l of linksRes.rows) {
    if (!l.user_id || !l.provider_user_id || !l.status) throw new SnapshotError('db_malformed_row');
    linkedUserIds.add(String(l.user_id));
  }

  const grantsByUser = new Map();
  const orphanPatreonUsers = new Set();

  for (const g of grantsRes.rows) {
    if (!g.user_id || !g.tier_id) throw new SnapshotError('db_malformed_row');
    const tier = g.reader_access_tiers;
    if (!tier || !tier.is_active) continue;
    if (g.valid_from && Date.parse(g.valid_from) > nowMs) continue;
    if (g.valid_until && Date.parse(g.valid_until) <= nowMs) continue;
    const uid = String(g.user_id);
    const rank = Number(tier.tier_rank || 0);
    let acc = grantsByUser.get(uid);
    if (!acc) {
      acc = { patreon_rank: 0, patreon_valid_until: null, other_rank: 0 };
      grantsByUser.set(uid, acc);
    }
    if (g.provider === 'patreon') {
      if (rank >= acc.patreon_rank) {
        acc.patreon_rank = rank;
        acc.patreon_valid_until = g.valid_until || null;
      }
      if (!linkedUserIds.has(uid)) orphanPatreonUsers.add(uid);
    } else if (rank > acc.other_rank) {
      acc.other_rank = rank;
    }
  }

  const readers = linksRes.rows.map((l) => {
    const uid = String(l.user_id);
    const acc = grantsByUser.get(uid) || { patreon_rank: 0, patreon_valid_until: null, other_rank: 0 };
    return {
      provider_user_id: String(l.provider_user_id),
      connection_status: l.status,
      excluded: adminIds.has(uid) || overrideIds.has(uid),
      patreon_rank: acc.patreon_rank,
      patreon_valid_until: acc.patreon_valid_until,
      other_rank: acc.other_rank,
    };
  });

  const site = {
    captured_at: capturedAt,
    mappings,
    readers,
    orphan_patreon_grants: orphanPatreonUsers.size,
  };

  const assembledProjectionBytes = new TextEncoder().encode(JSON.stringify(site)).byteLength;
  const totalQueries = linksRes.queryCount + grantsRes.queryCount + mappingsRes.queryCount + profilesRes.queryCount + overridesRes.queryCount;
  return {
    site,
    db_telemetry: {
      duration_ms: Math.round(performance.now() - t0),
      assembled_projection_bytes: assembledProjectionBytes,
      projection_bytes_note: 'In-memory JSON size assembled after paginated reads; not metered Supabase database egress.',
      query_count: totalQueries,
      verified_row_counts: {
        provider_connections: linksRes.expectedCount,
        active_entitlements: grantsRes.expectedCount,
        active_mappings: mappingsRes.expectedCount,
        admin_profiles: profilesRes.expectedCount,
        test_overrides: overridesRes.expectedCount,
      },
    },
  };
}

export async function handlePatreonReconcileReadOnly(req, deps) {
  const corsHeaders = deps.corsHeaders || DEFAULT_CORS;
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return jsonResponse({ ok: false, error_code: 'method_not_allowed' }, 405, corsHeaders);

  const requestId = crypto.randomUUID();
  const t0 = performance.now();
  let stage = 'authorization';

  const reply = (body, status) => {
    const safeLog = {
      event: 'patreon_reconcile_readonly',
      request_id: requestId,
      stage,
      http_status: status,
      ok: !!body.ok,
      error_code: body.error_code || null,
      duration_ms: Math.round(performance.now() - t0),
    };
    (deps.log || console.info)('patreon_reconcile_readonly', JSON.stringify(safeLog));
    return jsonResponse({ request_id: requestId, ...body }, status, corsHeaders);
  };

  const authHeader = req.headers.get('Authorization') || '';
  if (!authHeader || !/^Bearer\s+\S+$/i.test(authHeader)) {
    return reply({ ok: false, error_code: 'unauthorized' }, 401);
  }

  try {
    const caller = deps.callerClient(authHeader);
    const { data: authData, error: authErr } = await caller.auth.getUser();
    const user = authData?.user || null;
    if (authErr || !user || user.is_anonymous === true) {
      return reply({ ok: false, error_code: 'unauthorized' }, 401);
    }
    const { data: isAdmin, error: adminErr } = await caller.rpc('is_admin');
    if (adminErr || isAdmin !== true) {
      return reply({ ok: false, error_code: 'forbidden' }, 403);
    }

    stage = 'load_site_snapshot';
    const serviceDb = deps.serviceClient();
    const { site, db_telemetry } = await (deps.loadSiteSnapshot || loadCompactSiteSnapshot)(serviceDb);

    stage = 'fetch_patreon_roster';
    const roster = await (deps.fetchRoster || fetchCampaignRoster)({
      campaignId: deps.campaignId,
      creatorAccessToken: deps.creatorAccessToken,
      fetchFn: deps.fetchFn,
      pageSize: deps.pageSize || 100,
    });
    if (!roster.ok) {
      const safeRosterErr = sanitizeAbortReason(roster.error?.code, 'unknown_roster_error');
      const status = safeRosterErr === 'creator_not_configured' || safeRosterErr === 'invalid_campaign_id'
        ? 500
        : 502;
      return reply({
        ok: false,
        mode: 'read_only',
        stage,
        error_code: safeRosterErr,
        retryable: !!roster.error?.retryable,
        credential_error: !!roster.error?.credential_error,
        retry_after_seconds: roster.error?.retry_after_seconds ?? null,
        telemetry: {
          total_duration_ms: Math.round(performance.now() - t0),
          db: db_telemetry,
          patreon: roster.telemetry || null,
        },
      }, status);
    }

    stage = 'reconcile_diff';
    const report = await reconcileReadOnly({ roster, site });
    if (!report.ok) {
      return reply({
        ok: false,
        mode: 'read_only',
        stage,
        error_code: sanitizeAbortReason(report.aborted_reason, 'reconcile_aborted'),
        telemetry: {
          total_duration_ms: Math.round(performance.now() - t0),
          db: db_telemetry,
          patreon: roster.telemetry,
        },
      }, 502);
    }

    stage = 'complete';
    return reply({
      ...report,
      telemetry: {
        total_duration_ms: Math.round(performance.now() - t0),
        db: db_telemetry,
        patreon: roster.telemetry,
      },
    }, 200);
  } catch (err) {
    if (err instanceof SnapshotError) {
      return reply({
        ok: false,
        mode: 'read_only',
        stage,
        error_code: err.code,
      }, 502);
    }
    return reply({
      ok: false,
      mode: 'read_only',
      stage,
      error_code: 'internal_error',
    }, 500);
  }
}
