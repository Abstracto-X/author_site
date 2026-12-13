/**
 * Standalone, strictly separated read-only dry-run & three-way verification CLI.
 *
 * Separation of concerns:
 *  - Live Patreon V2 API eligibility ALWAYS executes through reconcile-core.mjs (zero CSV code inside core).
 *  - Patreon Relationship Manager CSV parsing, schema validation, and three-way discrepancy comparison
 *    live strictly in this standalone audit CLI.
 *  - Raw Patreon user IDs stay strictly in local process memory during three-way joins and are NEVER
 *    included in hosted Edge Function responses or written to stdout/stderr.
 *
 * Modes:
 *  1. Local-only live three-way verification (recommended reproducible workflow):
 *       PATREON_CREATOR_ACCESS_TOKEN=<env> PATREON_CAMPAIGN_ID=16299373 \
 *       node scripts/database/run-patreon-readonly-dryrun.mjs \
 *         --live-api --csv <path> --site-json <path> --mappings-json <path>
 *     Fetches the live Patreon V2 campaign roster in memory via fetchCampaignRoster(), validates
 *     input shapes and capture times, joins privately by exact numeric Patreon user ID, and outputs
 *     ONLY the pseudonymized three-way verification report.
 *  2. Pre-captured API JSON three-way verification:
 *       --csv <path> --api-roster-json <path> --site-json <path> --mappings-json <path>
 *  3. Live API two-way dry-run:
 *       --live-api --site-json <path> --mappings-json <path>
 *       (or --api-roster-json <path> / --roster-json <path>)
 *  4. Provisional CSV-vs-Site snapshot audit (explicitly non-authoritative):
 *       --csv <path> --site-json <path> --mappings-json <path>
 *
 * Security & fail-closed guarantees:
 *  - Strictly validates required CSV columns, rejects duplicate headers (exact or case-insensitive),
 *    validates row widths, unclosed quotes, and unique numeric User IDs.
 *  - Validates site snapshot and API roster input shapes and ISO capture timestamps.
 *  - Uses strictly closed allowlisted error codes on EVERY exit path (never echoes arbitrary
 *    error strings from malformed JSON/CSV files or filesystem exceptions).
 *  - Reads PATREON_CREATOR_ACCESS_TOKEN strictly from environment variables (never CLI argv).
 *  - Outputs ZERO PII (pseudonymized keys only) and exits nonzero on any validation or abort failure.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ALLOWED_ABORT_REASONS,
  fetchCampaignRoster,
  normalizeLabel,
  parseIsoDate,
  pseudonymizeId,
  reconcileReadOnly,
  sanitizeAbortReason,
} from '../../supabase/functions/patreon-reconcile-readonly/reconcile-core.mjs';

export const REQUIRED_CSV_COLUMNS = [
  'User ID',
  'Patron Status',
  'Tier',
  'Pledge Amount',
  'Charge Frequency',
  'Last Charge Status',
  'Last Charge Date',
  'Access Expiration',
  'Next Charge Date',
  'Subscription Source',
];

export const ALLOWED_ERROR_CODES = new Set([
  'invalid_arguments',
  'input_file_read_failed',
  'json_parse_failed',
  'site_snapshot_json_malformed',
  'site_snapshot_missing_captured_at',
  'site_snapshot_missing_readers_or_mappings',
  'site_snapshot_malformed_reader',
  'api_roster_json_malformed',
  'api_roster_missing_finished_at',
  'live_api_not_configured',
  'live_api_fetch_failed',
  'capture_time_skew_exceeded',
  'csv_unclosed_quote',
  'csv_empty_or_missing_rows',
  'csv_duplicate_header_column',
  'csv_missing_required_columns',
  'csv_malformed_row_width',
  'csv_invalid_user_id',
  'csv_duplicate_user_id',
  'reconcile_aborted',
  'cli_internal_error',
]);

const KNOWN_VALUE_FLAGS = new Set([
  'csv',
  'api-roster-json',
  'roster-json',
  'site-json',
  'mappings-json',
  'campaign',
  'observed-at',
  'as-of',
  'max-skew-minutes',
  'page-size',
]);

const KNOWN_BOOL_FLAGS = new Set([
  'live-api',
  'include-candidates',
  'enforce-max-skew',
]);

export class CliError extends Error {
  constructor(code, abortReason = null) {
    const safeCode = ALLOWED_ERROR_CODES.has(code) ? code : 'cli_internal_error';
    super(safeCode);
    this.code = safeCode;
    this.abortReason = abortReason ? sanitizeAbortReason(abortReason) : null;
  }
}

export function sanitizeCliErrorCode(err) {
  if (err instanceof CliError && ALLOWED_ERROR_CODES.has(err.code)) {
    return err.code;
  }
  return 'cli_internal_error';
}

export function buildSafeAbortPayload({ mode, errorCode = 'reconcile_aborted', abortedReason = 'reconcile_aborted' }) {
  return {
    ok: false,
    mode: typeof mode === 'string' && ['read_only', 'three_way_verification', 'live_api_capture'].includes(mode)
      ? mode
      : 'read_only',
    error_code: ALLOWED_ERROR_CODES.has(errorCode) ? errorCode : 'reconcile_aborted',
    aborted_reason: sanitizeAbortReason(abortedReason, 'reconcile_aborted'),
    destructive_lane_halted: true,
  };
}

function readTextAuto(filePath) {
  let buf;
  try {
    buf = fs.readFileSync(filePath);
  } catch {
    throw new CliError('input_file_read_failed');
  }
  if (buf.length >= 2 && ((buf[0] === 0xff && buf[1] === 0xfe) || (buf[0] === 0xfe && buf[1] === 0xff))) {
    return buf.toString('utf16le').replace(/^\uFEFF/, '');
  }
  return buf.toString('utf8').replace(/^\uFEFF/, '');
}

function readJsonObject(filePath, malformedCode = 'json_parse_failed') {
  const text = readTextAuto(filePath).trim();
  if (!text) throw new CliError(malformedCode);
  try {
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new CliError(malformedCode);
    }
    return parsed;
  } catch (err) {
    if (err instanceof CliError) throw err;
    // Also support single-line JSON wrapped in psql output lines (e.g. query-ai-db.ps1 exports).
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.startsWith('{'));
    if (lines.length !== 1) throw new CliError(malformedCode);
    try {
      const parsed = JSON.parse(lines[0]);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new CliError(malformedCode);
      }
      return parsed;
    } catch {
      throw new CliError(malformedCode);
    }
  }
}

export function parseCsvRows(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      continue;
    } else if (ch === '\n') {
      row.push(field);
      if (row.some((cell) => cell !== '')) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (inQuotes) throw new CliError('csv_unclosed_quote');
  if (field !== '' || row.length > 0) {
    row.push(field);
    if (row.some((cell) => cell !== '')) rows.push(row);
  }
  if (rows.length < 2) throw new CliError('csv_empty_or_missing_rows');

  const header = rows[0].map((h) => h.trim());
  const seenNormalizedHeaders = new Set();
  for (const col of header) {
    const norm = normalizeLabel(col);
    if (!norm || seenNormalizedHeaders.has(norm)) {
      throw new CliError('csv_duplicate_header_column');
    }
    seenNormalizedHeaders.add(norm);
  }

  const headerSet = new Set(header);
  for (const reqCol of REQUIRED_CSV_COLUMNS) {
    if (!headerSet.has(reqCol)) {
      throw new CliError('csv_missing_required_columns');
    }
  }

  const records = [];
  for (let idx = 1; idx < rows.length; idx++) {
    const cells = rows[idx];
    if (cells.length !== header.length) {
      throw new CliError('csv_malformed_row_width');
    }
    records.push(Object.fromEntries(header.map((h, i) => [h, (cells[i] ?? '').trim()])));
  }
  return records;
}

/**
 * Parses a Patreon Relationship Manager CSV export into a validated, non-authoritative
 * comparison snapshot. Never fed into reconcileReadOnly().
 */
export function parseRelationshipManagerCsv(csvPath) {
  let stat;
  try {
    stat = fs.statSync(csvPath);
  } catch {
    throw new CliError('input_file_read_failed');
  }
  const raw = readTextAuto(csvPath);
  const rows = parseCsvRows(raw);
  const statusMap = {
    'active patron': 'active_patron',
    'former patron': 'former_patron',
    'declined patron': 'declined_patron',
  };

  const seenUids = new Set();
  const members = [];
  for (const r of rows) {
    const uid = String(r['User ID'] || '').trim();
    if (!/^\d+$/.test(uid)) throw new CliError('csv_invalid_user_id');
    if (seenUids.has(uid)) throw new CliError('csv_duplicate_user_id');
    seenUids.add(uid);

    const rawStatusNorm = normalizeLabel(r['Patron Status']);
    const status = rawStatusNorm ? (statusMap[rawStatusNorm] || 'unrecognized') : null;
    const tierLabel = String(r['Tier'] || '').trim() || null;
    const pledgeNum = Number.parseFloat(String(r['Pledge Amount'] || '').replace(/[^0-9.-]/g, ''));
    const pledgeCents = Number.isFinite(pledgeNum) ? Math.round(pledgeNum * 100) : null;

    members.push({
      provider_user_id: uid,
      patron_status: status,
      tier_label: tierLabel,
      pledge_amount_cents: pledgeCents,
    });
  }

  return {
    source_kind: 'relationship_manager_csv',
    exported_at_mtime: stat.mtime.toISOString(),
    member_count: members.length,
    csv_bytes: Buffer.byteLength(raw, 'utf8'),
    members,
  };
}

/**
 * Validates pre-captured or live-captured API roster JSON before passing into reconcileReadOnly().
 * Preserves fail-closed error objects while sanitizing any untrusted error.code through ALLOWED_ABORT_REASONS.
 */
export function validateApiRosterShape(roster) {
  if (!roster || typeof roster !== 'object' || Array.isArray(roster)) {
    throw new CliError('api_roster_json_malformed');
  }
  if (roster.ok === false) {
    const safeCode = sanitizeAbortReason(roster.error?.code, 'unknown_roster_error');
    return {
      ok: false,
      error: {
        code: safeCode,
        retryable: !!roster.error?.retryable,
        credential_error: !!roster.error?.credential_error,
      },
    };
  }
  if (roster.ok !== true || roster.source_kind !== 'patreon_v2_api' || !Array.isArray(roster.members)) {
    throw new CliError('api_roster_json_malformed');
  }
  if (!/^\d+$/.test(String(roster.campaign_id || ''))) {
    throw new CliError('api_roster_json_malformed');
  }
  const finishedAt = parseIsoDate(roster.finished_at);
  if (!finishedAt) {
    throw new CliError('api_roster_missing_finished_at');
  }
  if (typeof roster.reported_total_final !== 'number' || !Number.isSafeInteger(roster.reported_total_final) || roster.reported_total_final < 0) {
    throw new CliError('api_roster_json_malformed');
  }
  if (roster.free_tier_ids !== undefined) {
    if (!Array.isArray(roster.free_tier_ids) || !roster.free_tier_ids.every((id) => /^\d+$/.test(String(id || '')))) {
      throw new CliError('api_roster_json_malformed');
    }
  }
  for (const m of roster.members) {
    if (!m || typeof m !== 'object' || !/^\d+$/.test(String(m.provider_user_id || ''))) {
      throw new CliError('api_roster_json_malformed');
    }
    if (!['present', 'empty', 'unknown'].includes(m.tier_evidence)) {
      throw new CliError('api_roster_json_malformed');
    }
    if (!Array.isArray(m.tier_ids) || !m.tier_ids.every((id) => /^\d+$/.test(String(id || '')))) {
      throw new CliError('api_roster_json_malformed');
    }
  }
  return {
    ...roster,
    campaign_id: String(roster.campaign_id),
    finished_at: finishedAt,
    free_tier_ids: (roster.free_tier_ids || []).map(String),
  };
}

/**
 * Local-only live Patreon V2 API capture helper for reproducible three-way verification.
 * Uses the exact production fetchCampaignRoster() fetcher in memory; never persists raw IDs
 * or accepts tokens from CLI arguments.
 */
export async function captureLivePatreonRoster({
  campaignId,
  creatorAccessToken,
  fetchFn = globalThis.fetch,
  pageSize = 100,
} = {}) {
  const cid = String(campaignId || '').trim();
  const tok = String(creatorAccessToken || '').trim();
  if (!/^\d+$/.test(cid) || !tok || /\s/.test(tok)) {
    throw new CliError('live_api_not_configured');
  }
  const roster = await fetchCampaignRoster({
    campaignId: cid,
    creatorAccessToken: tok,
    fetchFn,
    pageSize,
  });
  if (!roster.ok) {
    throw new CliError('live_api_fetch_failed', roster.error?.code || 'unknown_roster_error');
  }
  return validateApiRosterShape(roster);
}

/**
 * Computes pairwise capture-time alignment across API, site snapshot, and CSV export.
 */
export function evaluateCaptureAlignment({
  apiFinishedAt,
  siteCapturedAt,
  csvExportedAt = null,
  maxSkewMinutes = 60,
}) {
  const apiMs = Date.parse(apiFinishedAt);
  const siteMs = Date.parse(siteCapturedAt);
  const csvMs = csvExportedAt ? Date.parse(csvExportedAt) : null;
  const roundMin = (msDiff) => Math.round((Math.abs(msDiff) / 60000) * 100) / 100;

  const apiVsSite = roundMin(apiMs - siteMs);
  const apiVsCsv = csvMs !== null ? roundMin(apiMs - csvMs) : null;
  const siteVsCsv = csvMs !== null ? roundMin(siteMs - csvMs) : null;
  const diffs = [apiVsSite, ...(apiVsCsv !== null ? [apiVsCsv, siteVsCsv] : [])];
  const maxPairwise = Math.max(...diffs);

  return {
    api_finished_at: apiFinishedAt,
    site_captured_at: siteCapturedAt,
    csv_exported_at_mtime: csvExportedAt,
    api_vs_site_skew_minutes: apiVsSite,
    api_vs_csv_skew_minutes: apiVsCsv,
    site_vs_csv_skew_minutes: siteVsCsv,
    max_pairwise_skew_minutes: maxPairwise,
    max_allowed_skew_minutes: maxSkewMinutes,
    within_skew_budget: maxPairwise <= maxSkewMinutes,
  };
}

/**
 * Evaluates a single CSV row strictly for offline three-way / provisional comparison.
 * Does NOT reconstruct billing cycles or expiration dates — only maps CSV Tier + Patron Status.
 */
export function evaluateCsvMember(member, activeMappings) {
  if (!member) {
    return { state: 'missing_from_csv', tier_rank: null, reason: 'missing_from_csv' };
  }
  const status = member.patron_status;
  if (status === 'unrecognized') {
    return { state: 'unknown', tier_rank: null, reason: 'csv_unrecognized_patron_status' };
  }

  const byLabel = new Map();
  for (const m of activeMappings) {
    if (m.tier_name) byLabel.set(normalizeLabel(m.tier_name), m);
    if (m.tier_slug) byLabel.set(normalizeLabel(m.tier_slug), m);
  }

  const rawLabel = member.tier_label ? normalizeLabel(member.tier_label) : '';
  const isExplicitFreeLabel = rawLabel === '' || rawLabel === 'free' || rawLabel === 'free member' || rawLabel === 'no tier';
  const mapped = !isExplicitFreeLabel ? (byLabel.get(rawLabel) || null) : null;

  if (!isExplicitFreeLabel && !mapped) {
    return { state: 'unknown', tier_rank: null, reason: 'csv_unmapped_tier_label' };
  }

  if (mapped) {
    if (status === 'active_patron') {
      return {
        state: 'entitled',
        tier_rank: Number(mapped.tier_rank),
        tier_slug: mapped.tier_slug,
        reason: 'csv_active_patron_mapped_tier',
      };
    }
    return {
      state: 'unknown',
      tier_rank: null,
      reason: status === null ? 'csv_paid_tier_with_null_status' : 'csv_paid_tier_with_non_active_status',
    };
  }

  if (status === 'former_patron') {
    return { state: 'not_entitled', tier_rank: 0, reason: 'csv_former_patron_no_paid_tier' };
  }
  if (status === 'declined_patron') {
    return { state: 'not_entitled', tier_rank: 0, reason: 'csv_declined_patron_no_paid_tier' };
  }
  if (status === 'active_patron') {
    return { state: 'unknown', tier_rank: null, reason: 'csv_active_patron_without_paid_tier' };
  }
  return { state: 'not_entitled', tier_rank: 0, reason: 'csv_free_follower_no_paid_tier' };
}

export function normalizeCompactSite(rawSite, rawMappings) {
  if (!Array.isArray(rawSite.readers) || !Array.isArray(rawMappings.mappings) || rawMappings.mappings.length === 0) {
    throw new CliError('site_snapshot_missing_readers_or_mappings');
  }
  const capturedAt = parseIsoDate(rawSite.captured_at);
  if (!capturedAt) {
    throw new CliError('site_snapshot_missing_captured_at');
  }
  const readers = rawSite.readers.map((r) => {
    if (!r || typeof r !== 'object' || !/^\d+$/.test(String(r.provider_user_id || '')) || typeof r.connection_status !== 'string') {
      throw new CliError('site_snapshot_malformed_reader');
    }
    const pRank = Number(r.patreon_rank || 0);
    let patreonValidUntil = parseIsoDate(r.patreon_valid_until) || null;
    if (!patreonValidUntil && r.patreon_valid_until === undefined && Array.isArray(r.paid_through) && r.paid_through.length > 0) {
      // Compatibility with historical patreon-audit-site-snapshot.sql exports that store grant cutoffs in paid_through.
      const matchingRankRows = r.paid_through.filter((p) => p && typeof p === 'object' && Number(p.rank || 0) === pRank);
      const sourceRows = matchingRankRows.length > 0 ? matchingRankRows : r.paid_through.filter((p) => p && typeof p === 'object');
      const hasExplicitIndefinite = sourceRows.some((p) => p.valid_until === null);
      if (!hasExplicitIndefinite) {
        const finiteDates = sourceRows.map((p) => parseIsoDate(p.valid_until)).filter(Boolean).sort();
        if (finiteDates.length > 0) patreonValidUntil = finiteDates[finiteDates.length - 1];
      }
    }
    return {
      provider_user_id: String(r.provider_user_id),
      connection_status: r.connection_status,
      excluded: !!r.excluded,
      patreon_rank: pRank,
      patreon_valid_until: patreonValidUntil,
      other_rank: Number(r.other_rank || 0),
    };
  });
  return {
    captured_at: capturedAt,
    mappings: rawMappings.mappings,
    orphan_patreon_grants: Number(rawSite.orphan_patreon_grants || 0),
    readers,
  };
}

/**
 * Three-way comparison across:
 *   1. Live Patreon V2 API roster (via reconcileReadOnly)
 *   2. Fresh Evil Archive site snapshot
 *   3. Patreon Relationship Manager CSV export
 * Explains every discrepancy bucket neutrally without assuming the old site or CSV is always right.
 */
export async function runThreeWayVerification({
  apiRoster,
  csvSnapshot,
  site,
  observedAt = null,
  ephemeralSalt = null,
  maxSkewMinutes = 60,
}) {
  const validatedRoster = validateApiRosterShape(apiRoster);
  const salt = ephemeralSalt || (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : String(Date.now()));
  const apiReport = await reconcileReadOnly({
    roster: validatedRoster,
    site,
    observedAt,
    ephemeralSalt: salt,
  });
  if (!apiReport.ok) {
    return buildSafeAbortPayload({
      mode: 'three_way_verification',
      errorCode: 'reconcile_aborted',
      abortedReason: apiReport.aborted_reason,
    });
  }

  const captureAlignment = evaluateCaptureAlignment({
    apiFinishedAt: validatedRoster.finished_at,
    siteCapturedAt: site.captured_at,
    csvExportedAt: csvSnapshot.exported_at_mtime,
    maxSkewMinutes,
  });

  const csvByUid = new Map(csvSnapshot.members.map((m) => [m.provider_user_id, m]));
  const apiByUid = new Map(validatedRoster.members.map((m) => [String(m.provider_user_id), m]));

  let inApiMissingFromCsv = 0;
  for (const uid of apiByUid.keys()) {
    if (!csvByUid.has(uid)) inApiMissingFromCsv++;
  }
  let inCsvMissingFromApi = 0;
  for (const uid of csvByUid.keys()) {
    if (!apiByUid.has(uid)) inCsvMissingFromApi++;
  }

  const apiCandidateByKey = new Map();
  for (const [bucket, list] of Object.entries(apiReport.candidates || {})) {
    for (const item of list) {
      apiCandidateByKey.set(item.key, { bucket, item });
    }
  }
  const partialFloorByKey = new Map(
    (apiReport.anomalies?.unmapped_tier_with_confirmed_floor || []).map((a) => [a.key, a]),
  );

  const activeUidCounts = new Map();
  for (const r of site.readers) {
    if (r.connection_status === 'active') {
      const pid = String(r.provider_user_id);
      activeUidCounts.set(pid, (activeUidCounts.get(pid) || 0) + 1);
    }
  }

  const bucketCounts = {};
  const bump = (name) => { bucketCounts[name] = (bucketCounts[name] || 0) + 1; };
  const discrepancies = [];

  for (const r of site.readers) {
    const pid = String(r.provider_user_id);
    if (r.excluded) {
      bump('excluded_admin_or_test');
      continue;
    }
    if (r.connection_status !== 'active' || activeUidCounts.get(pid) !== 1) {
      bump('inactive_or_ambiguous_link');
      continue;
    }

    const key = await pseudonymizeId(salt, pid);
    const pRank = Number(r.patreon_rank || 0);
    const oRank = Number(r.other_rank || 0);
    const siteState = pRank > 0 ? 'entitled' : 'not_entitled';

    const cand = apiCandidateByKey.get(key) || null;
    let apiState;
    let apiRank;
    let apiReason;
    let apiDecision;

    if (cand) {
      apiState = cand.item.state;
      apiRank = apiState === 'entitled' ? Number(cand.item.desired_rank) : apiState === 'not_entitled' ? 0 : null;
      apiReason = cand.item.reason;
      apiDecision = cand.bucket;
    } else if (pRank > 0) {
      apiState = 'entitled';
      apiRank = pRank;
      apiReason = 'active_patron_entitled_tier';
      apiDecision = 'match_noop';
    } else {
      apiState = 'not_entitled';
      apiRank = 0;
      apiReason = 'confirmed_not_entitled_no_site_grant';
      apiDecision = 'correctly_no_patreon_grant';
    }

    const csvVerdict = evaluateCsvMember(csvByUid.get(pid) || null, site.mappings);
    const partialFloor = partialFloorByKey.get(key) || null;

    let bucket;
    if (apiState === 'unknown') {
      bucket = 'api_unknown_requires_review';
    } else if (partialFloor) {
      // Partial eligibility (mapped tier + unknown additional tier) must never hide inside all_three_agree_entitled.
      if (apiState === 'entitled' && csvVerdict.state === 'entitled' && apiRank === csvVerdict.tier_rank && pRank === apiRank) {
        bucket = 'partial_agreement_with_unmapped_tier';
      } else {
        bucket = 'api_partial_floor_with_unmapped_tier_review';
      }
    } else if (csvVerdict.state === 'unknown' || csvVerdict.state === 'missing_from_csv') {
      bucket = 'csv_unknown_or_missing_api_clear';
    } else if (apiState === 'entitled' && csvVerdict.state === 'entitled' && apiRank === csvVerdict.tier_rank) {
      if (pRank === apiRank) bucket = 'all_three_agree_entitled';
      else if (pRank < apiRank) bucket = 'site_under_or_missing_api_and_csv_agree_entitled';
      else bucket = 'site_over_api_and_csv_agree_lower_tier';
    } else if (apiState === 'not_entitled' && csvVerdict.state === 'not_entitled') {
      if (pRank === 0) bucket = 'all_three_agree_not_entitled';
      else bucket = 'site_stale_api_and_csv_agree_not_entitled';
    } else if ((apiState === siteState && (apiState === 'not_entitled' || apiRank === pRank))) {
      bucket = 'api_and_site_agree_csv_differs';
    } else if (csvVerdict.state === siteState && (csvVerdict.state === 'not_entitled' || csvVerdict.tier_rank === pRank)) {
      bucket = 'csv_and_site_agree_live_api_differs';
    } else {
      bucket = 'all_three_diverge';
    }

    bump(bucket);
    if (bucket !== 'all_three_agree_entitled' && bucket !== 'all_three_agree_not_entitled') {
      discrepancies.push({
        key,
        bucket,
        site_patreon_rank: pRank,
        site_independent_rank: oRank,
        api_state: apiState,
        api_rank: apiRank,
        api_decision: apiDecision,
        api_reason: apiReason,
        ...(partialFloor ? {
          partial_unmapped_tiers: true,
          known_lower_bound_rank: partialFloor.known_lower_bound_rank,
          unmapped_tier_ids: partialFloor.unmapped_tier_ids,
        } : {}),
        csv_state: csvVerdict.state,
        csv_rank: csvVerdict.tier_rank,
        csv_reason: csvVerdict.reason,
      });
    }
  }

  const sortedBuckets = Object.fromEntries(Object.entries(bucketCounts).sort(([a], [b]) => a.localeCompare(b)));
  return {
    ok: true,
    mode: 'three_way_verification',
    evidence_grade: 'live_api_compared_with_site_and_csv',
    privacy_classification: 'admin_only_pseudonymized_not_anonymous',
    observed_at: apiReport.observed_at,
    capture_alignment: captureAlignment,
    comparison_notes: [
      'Live Patreon V2 API (currently_entitled_tiers) is evaluated by reconcile-core.mjs.',
      'Relationship Manager CSV is treated as an independent point-in-time admin export, never assumed infallible.',
      'Evil Archive site state is treated as the observed baseline under audit, never assumed infallible.',
    ],
    roster_cross_check: {
      api_member_count: validatedRoster.members.length,
      csv_member_count: csvSnapshot.member_count,
      member_count_delta_api_minus_csv: validatedRoster.members.length - csvSnapshot.member_count,
      in_api_missing_from_csv: inApiMissingFromCsv,
      in_csv_missing_from_api: inCsvMissingFromApi,
      csv_exported_at_mtime: csvSnapshot.exported_at_mtime,
    },
    three_way_partition: sortedBuckets,
    discrepancy_count: discrepancies.length,
    discrepancies,
    live_api_report: apiReport,
  };
}

/**
 * Provisional CSV-vs-Site audit when no live Patreon V2 API roster is supplied yet.
 * Explicitly non-authoritative and strictly separated from reconcile-core.mjs.
 */
export async function runProvisionalCsvVsSiteAudit({ csvSnapshot, site, ephemeralSalt = null }) {
  const salt = ephemeralSalt || (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : String(Date.now()));
  const csvByUid = new Map(csvSnapshot.members.map((m) => [m.provider_user_id, m]));

  const activeUidCounts = new Map();
  for (const r of site.readers) {
    if (r.connection_status === 'active') {
      const pid = String(r.provider_user_id);
      activeUidCounts.set(pid, (activeUidCounts.get(pid) || 0) + 1);
    }
  }

  const counts = {};
  const bump = (k) => { counts[k] = (counts[k] || 0) + 1; };
  const rows = [];

  for (const r of site.readers) {
    const pid = String(r.provider_user_id);
    if (r.excluded) {
      bump('excluded_admin_or_test');
      continue;
    }
    if (r.connection_status !== 'active' || activeUidCounts.get(pid) !== 1) {
      bump('inactive_or_ambiguous_link');
      continue;
    }
    const key = await pseudonymizeId(salt, pid);
    const pRank = Number(r.patreon_rank || 0);
    const oRank = Number(r.other_rank || 0);
    const verdict = evaluateCsvMember(csvByUid.get(pid) || null, site.mappings);

    let bucket;
    if (verdict.state === 'unknown' || verdict.state === 'missing_from_csv') {
      bucket = 'csv_unknown_or_missing';
    } else if (verdict.state === 'entitled') {
      if (pRank === verdict.tier_rank) bucket = 'csv_and_site_match_entitled';
      else if (pRank < verdict.tier_rank) bucket = 'csv_entitled_site_missing_or_under';
      else bucket = 'csv_lower_tier_than_site';
    } else {
      bucket = pRank === 0 ? 'csv_and_site_match_not_entitled' : 'csv_not_entitled_site_has_patreon_grant';
    }
    bump(bucket);
    if (bucket !== 'csv_and_site_match_entitled' && bucket !== 'csv_and_site_match_not_entitled') {
      rows.push({
        key,
        bucket,
        site_patreon_rank: pRank,
        site_independent_rank: oRank,
        csv_state: verdict.state,
        csv_rank: verdict.tier_rank,
        csv_reason: verdict.reason,
      });
    }
  }

  return {
    ok: true,
    mode: 'provisional_csv_vs_site_audit',
    evidence_grade: 'provisional_csv_snapshot_only',
    privacy_classification: 'admin_only_pseudonymized_not_anonymous',
    non_authoritative_notice: 'CSV exports are point-in-time admin snapshots; run three-way mode with --live-api or --api-roster-json for live Patreon API verification.',
    csv_meta: {
      exported_at_mtime: csvSnapshot.exported_at_mtime,
      member_count: csvSnapshot.member_count,
    },
    site_meta: {
      captured_at: site.captured_at,
      total_patreon_links: site.readers.length,
    },
    partition: Object.fromEntries(Object.entries(counts).sort(([a], [b]) => a.localeCompare(b))),
    discrepancy_count: rows.length,
    discrepancies: rows,
  };
}

export function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (!token.startsWith('--')) throw new CliError('invalid_arguments');
    const name = token.slice(2);
    if (KNOWN_BOOL_FLAGS.has(name)) {
      const next = argv[i + 1];
      if (next === 'true' || next === 'false') {
        args[name] = next === 'true';
        i++;
      } else {
        args[name] = true;
      }
      continue;
    }
    if (!KNOWN_VALUE_FLAGS.has(name) || i + 1 >= argv.length || argv[i + 1].startsWith('--')) {
      throw new CliError('invalid_arguments');
    }
    args[name] = argv[i + 1];
    i++;
  }
  return args;
}

function summarizeReportCollections(report, includeCandidates) {
  if (includeCandidates) return report;
  return {
    ...report,
    candidates: Object.fromEntries(
      Object.entries(report.candidates || {}).map(([k, v]) => [k, `${v.length} pseudonymized record(s)`]),
    ),
    anomalies: Object.fromEntries(
      Object.entries(report.anomalies || {}).map(([k, v]) => [k, `${v.length} pseudonymized record(s)`]),
    ),
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const useLiveApi = args['live-api'] === true;
  const apiRosterPath = args['api-roster-json'] || args['roster-json'] || null;
  const csvPath = args.csv || null;
  const sitePath = args['site-json'] || null;
  const mappingsPath = args['mappings-json'] || null;
  const includeCandidates = args['include-candidates'] === true;
  const enforceMaxSkew = args['enforce-max-skew'] === true;
  const maxSkewMinutes = args['max-skew-minutes'] !== undefined ? Number(args['max-skew-minutes']) : 60;
  const pageSize = args['page-size'] !== undefined ? Number(args['page-size']) : 100;

  if (
    !sitePath ||
    !mappingsPath ||
    (useLiveApi && apiRosterPath) ||
    (!useLiveApi && !csvPath && !apiRosterPath) ||
    !Number.isFinite(maxSkewMinutes) ||
    maxSkewMinutes < 0 ||
    !Number.isSafeInteger(pageSize) ||
    pageSize < 1 ||
    pageSize > 1000
  ) {
    throw new CliError('invalid_arguments');
  }

  const t0 = performance.now();
  const rawSite = readJsonObject(sitePath, 'site_snapshot_json_malformed');
  const rawMappings = readJsonObject(mappingsPath, 'site_snapshot_json_malformed');
  const compactSite = normalizeCompactSite(rawSite, rawMappings);
  const assembledProjectionBytes = Buffer.byteLength(JSON.stringify(compactSite), 'utf8');

  let apiRoster = null;
  let liveApiTelemetry = null;
  if (useLiveApi) {
    apiRoster = await captureLivePatreonRoster({
      campaignId: args.campaign || process.env.PATREON_CAMPAIGN_ID,
      creatorAccessToken: process.env.PATREON_CREATOR_ACCESS_TOKEN,
      pageSize,
    });
    liveApiTelemetry = apiRoster.telemetry || null;
  } else if (apiRosterPath) {
    apiRoster = validateApiRosterShape(readJsonObject(apiRosterPath, 'api_roster_json_malformed'));
  }

  const csvSnapshot = csvPath ? parseRelationshipManagerCsv(csvPath) : null;

  let output;
  if (apiRoster && csvSnapshot) {
    const result = await runThreeWayVerification({
      apiRoster,
      csvSnapshot,
      site: compactSite,
      observedAt: args['observed-at'] || args['as-of'] || null,
      maxSkewMinutes,
    });
    if (!result.ok) {
      console.error(JSON.stringify(buildSafeAbortPayload({
        mode: 'three_way_verification',
        errorCode: 'reconcile_aborted',
        abortedReason: result.aborted_reason,
      }), null, 2));
      process.exit(1);
    }
    if (enforceMaxSkew && !result.capture_alignment.within_skew_budget) {
      throw new CliError('capture_time_skew_exceeded');
    }
    output = {
      ...result,
      discrepancies: includeCandidates ? result.discrepancies : `${result.discrepancies.length} pseudonymized record(s)`,
      live_api_report: summarizeReportCollections(result.live_api_report, includeCandidates),
      measured_local_telemetry: {
        duration_ms: Math.round((performance.now() - t0) * 100) / 100,
        assembled_projection_bytes: assembledProjectionBytes,
        projection_bytes_note: 'In-memory JSON size assembled from snapshot; not metered Supabase database egress.',
        csv_bytes: csvSnapshot.csv_bytes,
        live_api_capture: useLiveApi,
        patreon: liveApiTelemetry,
      },
    };
  } else if (apiRoster) {
    const report = await reconcileReadOnly({
      roster: apiRoster,
      site: compactSite,
      observedAt: args['observed-at'] || args['as-of'] || null,
    });
    if (!report.ok) {
      console.error(JSON.stringify(buildSafeAbortPayload({
        mode: 'read_only',
        errorCode: 'reconcile_aborted',
        abortedReason: report.aborted_reason,
      }), null, 2));
      process.exit(1);
    }
    const alignment = evaluateCaptureAlignment({
      apiFinishedAt: apiRoster.finished_at,
      siteCapturedAt: compactSite.captured_at,
      maxSkewMinutes,
    });
    if (enforceMaxSkew && !alignment.within_skew_budget) {
      throw new CliError('capture_time_skew_exceeded');
    }
    output = {
      ...summarizeReportCollections(report, includeCandidates),
      capture_alignment: alignment,
      measured_local_telemetry: {
        duration_ms: Math.round((performance.now() - t0) * 100) / 100,
        assembled_projection_bytes: assembledProjectionBytes,
        projection_bytes_note: 'In-memory JSON size assembled from snapshot; not metered Supabase database egress.',
        live_api_capture: useLiveApi,
        patreon: liveApiTelemetry,
      },
    };
  } else {
    const audit = await runProvisionalCsvVsSiteAudit({ csvSnapshot, site: compactSite });
    output = {
      ...audit,
      discrepancies: includeCandidates ? audit.discrepancies : `${audit.discrepancies.length} pseudonymized record(s)`,
      measured_local_telemetry: {
        duration_ms: Math.round((performance.now() - t0) * 100) / 100,
        assembled_projection_bytes: assembledProjectionBytes,
        projection_bytes_note: 'In-memory JSON size assembled from snapshot; not metered Supabase database egress.',
        csv_bytes: csvSnapshot.csv_bytes,
      },
    };
  }

  console.log(JSON.stringify(output, null, 2));
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  main().catch((err) => {
    const code = sanitizeCliErrorCode(err);
    const payload = { ok: false, error_code: code };
    if (err instanceof CliError && err.abortReason && ALLOWED_ABORT_REASONS.has(err.abortReason)) {
      payload.aborted_reason = err.abortReason;
    }
    console.error(JSON.stringify(payload));
    process.exit(code === 'invalid_arguments' ? 2 : 1);
  });
}
