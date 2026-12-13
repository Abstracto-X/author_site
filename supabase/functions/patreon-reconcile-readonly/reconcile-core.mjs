// Isolated, pure, side-effect-free Patreon live-API eligibility engine.
// Web-standard ES module: runs identically in Deno (Supabase Edge Functions) and Node.js 20+.
//
// Design principles:
//  - Patreon's currently_entitled_tiers is the primary authority for present membership benefits.
//  - Zero billing-cycle, charge-date, cadence, or expiration-date reconstruction.
//  - Zero CSV-specific logic (historical CSV / three-way auditing lives in a separate CLI).
//  - Three verification states: 'entitled' | 'not_entitled' | 'unknown' with reason + observed_at.
//  - Bounded verification freshness lease (7-day minimum outage cushion: 192h lease, renew below 169h).
//  - Contains ZERO database writes, ZERO credential rotations, and ZERO live side effects.

export const PATREON_ALLOWED_HOSTS = new Set(['www.patreon.com', 'api.patreon.com']);
export const PATREON_MEMBER_FIELDS = ['patron_status', 'currently_entitled_amount_cents'];
export const PATREON_TIER_FIELDS = ['title', 'amount_cents'];

// Owner-approved 7-day outage protection cushion:
//  - Lease length: 192h (8.00 days) written on grant or renewal.
//  - Renewal trigger: renew whenever remaining protection drops below 169h (7d + 1h),
//    so regularly verified subscribers retain >= 168h 55m (7.04d) at 5m sweeps
//    and >= 168h 45m (7.03d) at 15m sweeps, with at most 192h (8.00d) max lifetime.
export const FRESHNESS_LEASE_HOURS = 192;
export const FRESHNESS_RENEW_BELOW_HOURS = 169;

const VALID_PATRON_STATUSES = new Set(['active_patron', 'declined_patron', 'former_patron']);

export const ALLOWED_ABORT_REASONS = new Set([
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
  'incomplete_or_non_api_roster',
  'invalid_site_snapshot',
  'malformed_roster_user_id',
  'duplicate_roster_user_id',
  'reconcile_aborted',
  'unknown_roster_error',
]);

export function sanitizeAbortReason(rawCode, fallback = 'unknown_roster_error') {
  const safeFallback = ALLOWED_ABORT_REASONS.has(fallback) ? fallback : 'unknown_roster_error';
  if (typeof rawCode !== 'string') return safeFallback;
  const trimmed = rawCode.trim();
  return ALLOWED_ABORT_REASONS.has(trimmed) ? trimmed : safeFallback;
}

export function normalizeLabel(value) {
  return String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

export function sanitizePatronStatus(raw) {
  if (raw === null || raw === undefined) return null;
  const trimmed = String(raw).trim();
  if (!trimmed) return null;
  return VALID_PATRON_STATUSES.has(trimmed) ? trimmed : 'unrecognized';
}

export function sanitizeUnmappedTierIds(ids) {
  if (!Array.isArray(ids)) return [];
  return ids.map((id) => (/^\d+$/.test(String(id || '')) ? String(id) : '<redacted_non_numeric_tier>'));
}

export function parseIsoDate(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (!/(?:Z|[+-]\d{2}:?\d{2})$/i.test(trimmed)) return null;
  const ms = Date.parse(trimmed);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

export function parseRetryAfterSeconds(headerValue) {
  if (!headerValue) return null;
  const trimmed = String(headerValue).trim();
  if (/^\d+$/.test(trimmed)) {
    const secs = Number(trimmed);
    return Number.isFinite(secs) ? Math.min(Math.max(secs, 0), 3600) : null;
  }
  const dateMs = Date.parse(trimmed);
  if (Number.isFinite(dateMs)) {
    const secs = Math.ceil((dateMs - Date.now()) / 1000);
    return Math.min(Math.max(secs, 0), 3600);
  }
  return null;
}

/**
 * Classifies upstream Patreon HTTP errors without leaking headers or raw bodies.
 * Explicitly separates HTML/Cloudflare gateway 403s from JSON API auth rejections.
 */
export function classifyUpstreamHttpFailure(status, headers) {
  const getHeader = (name) => {
    if (!headers) return '';
    if (typeof headers.get === 'function') return String(headers.get(name) || '');
    const key = Object.keys(headers).find((k) => k.toLowerCase() === name.toLowerCase());
    return key ? String(headers[key] || '') : '';
  };
  const contentType = getHeader('content-type').toLowerCase();
  const cfMitigated = getHeader('cf-mitigated').toLowerCase();
  const retryAfterSeconds = parseRetryAfterSeconds(getHeader('retry-after'));
  const isHtml = contentType.includes('text/html') || contentType.includes('application/xhtml') || cfMitigated === 'challenge';
  const isJson = contentType.includes('json');

  if (status === 429) {
    return { code: 'rate_limited_429', retryable: true, credential_error: false, http_status: 429, retry_after_seconds: retryAfterSeconds };
  }
  if (status === 403 && isHtml) {
    return { code: 'html_gateway_403', retryable: true, credential_error: false, http_status: 403, retry_after_seconds: null };
  }
  if (status === 401 && isJson) {
    return { code: 'api_auth_401', retryable: false, credential_error: true, http_status: 401, retry_after_seconds: null };
  }
  if (status === 403 && isJson) {
    return { code: 'api_auth_403', retryable: false, credential_error: true, http_status: 403, retry_after_seconds: null };
  }
  if (status === 401 || status === 403) {
    return { code: 'ambiguous_auth_error', retryable: false, credential_error: false, http_status: status, retry_after_seconds: null };
  }
  if (status >= 500 && status <= 599) {
    return { code: 'upstream_5xx', retryable: true, credential_error: false, http_status: status, retry_after_seconds: retryAfterSeconds };
  }
  return { code: 'upstream_http_error', retryable: false, credential_error: false, http_status: status, retry_after_seconds: null };
}

/**
 * Computes the bounded verification-freshness lease action for an entitled subscriber.
 * Never returns an indefinite (null) valid_until.
 */
export function evaluateFreshnessLease(currentValidUntilIso, observedAtIso, {
  leaseHours = FRESHNESS_LEASE_HOURS,
  renewBelowHours = FRESHNESS_RENEW_BELOW_HOURS,
} = {}) {
  const obsMs = Date.parse(observedAtIso);
  if (!Number.isFinite(obsMs)) throw new Error('invalid_observed_at');
  const nextValidUntil = new Date(obsMs + leaseHours * 3600 * 1000).toISOString();
  const parsedCurrent = parseIsoDate(currentValidUntilIso);
  if (!parsedCurrent) {
    return { action: 'bound_indefinite_grant', proposed_valid_until: nextValidUntil, remaining_hours: null };
  }
  const remainingHours = (Date.parse(parsedCurrent) - obsMs) / (3600 * 1000);
  if (remainingHours < renewBelowHours) {
    return { action: 'renew_lease', proposed_valid_until: nextValidUntil, remaining_hours: Math.round(remainingHours * 100) / 100 };
  }
  return { action: 'lease_fresh_noop', proposed_valid_until: parsedCurrent, remaining_hours: Math.round(remainingHours * 100) / 100 };
}

/**
 * Fetches one complete paginated Patreon V2 campaign member roster in read-only mode.
 * Fails closed on:
 *  - HTTP/network/timeout/malformed JSON errors
 *  - no usable meta.pagination.total across the scan, or a malformed total on any page
 *    (note: does not require every page to repeat total if at least one page provides a usable
 *    total and all present totals agree with each other and with members.length)
 *  - changing totals across pages OR fetched count !== reported total
 *  - duplicate member IDs or duplicate user IDs
 *  - cursor loops, foreign pagination hosts, path mismatches, or malformed user relationships
 */
export async function fetchCampaignRoster({
  campaignId,
  creatorAccessToken,
  fetchFn = globalThis.fetch,
  pageSize = 100,
  maxPages = 50,
  timeoutMs = 25000,
} = {}) {
  const startedAt = new Date().toISOString();
  const t0 = performance.now();

  if (!/^\d+$/.test(String(campaignId || ''))) {
    return { ok: false, error: { code: 'invalid_campaign_id', retryable: false, credential_error: false }, telemetry: { duration_ms: 0, pages: 0, patreon_bytes: 0 } };
  }
  const token = String(creatorAccessToken || '').trim();
  if (!token || /\s/.test(token)) {
    return { ok: false, error: { code: 'creator_not_configured', retryable: false, credential_error: false }, telemetry: { duration_ms: 0, pages: 0, patreon_bytes: 0 } };
  }
  const boundedPageSize = Math.min(Math.max(Number(pageSize) || 100, 1), 1000);
  const boundedMaxPages = Math.min(Math.max(Number(maxPages) || 50, 1), 200);

  const baseUrl = new URL(`https://www.patreon.com/api/oauth2/v2/campaigns/${campaignId}/members`);
  baseUrl.searchParams.set('include', 'user,currently_entitled_tiers');
  baseUrl.searchParams.set('fields[member]', PATREON_MEMBER_FIELDS.join(','));
  baseUrl.searchParams.set('fields[tier]', PATREON_TIER_FIELDS.join(','));
  baseUrl.searchParams.set('page[count]', String(boundedPageSize));

  const seenMemberIds = new Set();
  const seenUserIds = new Set();
  const seenCursors = new Set();
  const members = [];
  const tierCatalog = new Map();
  const reportedTotals = [];
  let cursor = null;
  let pages = 0;
  let patreonBytes = 0;
  let malformedIdentityCount = 0;

  const signal = typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
    ? AbortSignal.timeout(timeoutMs)
    : undefined;

  for (let page = 1; page <= boundedMaxPages; page++) {
    const reqUrl = new URL(baseUrl.toString());
    if (cursor) reqUrl.searchParams.set('page[cursor]', cursor);

    let res;
    try {
      res = await fetchFn(reqUrl.toString(), {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
        },
        redirect: 'error',
        signal,
      });
    } catch (err) {
      const isTimeout = err && (err.name === 'TimeoutError' || err.name === 'AbortError');
      return {
        ok: false,
        error: { code: isTimeout ? 'timeout' : 'network_error', retryable: true, credential_error: false },
        telemetry: { duration_ms: Math.round(performance.now() - t0), pages, patreon_bytes: patreonBytes },
      };
    }

    if (!res.ok) {
      return {
        ok: false,
        error: classifyUpstreamHttpFailure(res.status, res.headers),
        telemetry: { duration_ms: Math.round(performance.now() - t0), pages, patreon_bytes: patreonBytes },
      };
    }

    let rawText;
    try {
      rawText = await res.text();
      patreonBytes += new TextEncoder().encode(rawText).byteLength;
    } catch {
      return {
        ok: false,
        error: { code: 'malformed_response', retryable: true, credential_error: false },
        telemetry: { duration_ms: Math.round(performance.now() - t0), pages, patreon_bytes: patreonBytes },
      };
    }

    let payload;
    try {
      payload = JSON.parse(rawText);
    } catch {
      return {
        ok: false,
        error: { code: 'malformed_response', retryable: false, credential_error: false },
        telemetry: { duration_ms: Math.round(performance.now() - t0), pages, patreon_bytes: patreonBytes },
      };
    }

    if (!payload || !Array.isArray(payload.data)) {
      return {
        ok: false,
        error: { code: 'malformed_response', retryable: false, credential_error: false },
        telemetry: { duration_ms: Math.round(performance.now() - t0), pages, patreon_bytes: patreonBytes },
      };
    }

    pages = page;

    if (Array.isArray(payload.included)) {
      for (const inc of payload.included) {
        if (inc && inc.type === 'tier' && typeof inc.id === 'string' && /^\d+$/.test(inc.id)) {
          const attrs = inc.attributes || {};
          const hasAmount = Object.prototype.hasOwnProperty.call(attrs, 'amount_cents');
          const rawAmount = hasAmount ? attrs.amount_cents : undefined;
          const parsedAmount = typeof rawAmount === 'number' && Number.isSafeInteger(rawAmount) && rawAmount >= 0
            ? rawAmount
            : null;
          const amountMalformed = hasAmount && rawAmount !== null && rawAmount !== undefined && parsedAmount === null;
          const title = typeof attrs.title === 'string' ? attrs.title.trim().slice(0, 120) : null;
          const existing = tierCatalog.get(inc.id);
          if (!existing) {
            tierCatalog.set(inc.id, {
              id: inc.id,
              title,
              amount_cents: amountMalformed ? null : parsedAmount,
              conflicting_price: amountMalformed,
            });
          } else {
            const priceConflicts =
              existing.conflicting_price ||
              amountMalformed ||
              existing.amount_cents !== parsedAmount;
            tierCatalog.set(inc.id, {
              id: inc.id,
              title: existing.title || title,
              amount_cents: priceConflicts ? null : existing.amount_cents,
              conflicting_price: priceConflicts,
            });
          }
        }
      }
    }

    const pagination = payload.meta?.pagination || {};
    if (Object.prototype.hasOwnProperty.call(pagination, 'total') && pagination.total !== undefined && pagination.total !== null) {
      if (typeof pagination.total !== 'number' || !Number.isSafeInteger(pagination.total) || pagination.total < 0) {
        return {
          ok: false,
          error: { code: 'malformed_pagination_total', retryable: false, credential_error: false },
          telemetry: { duration_ms: Math.round(performance.now() - t0), pages, patreon_bytes: patreonBytes },
        };
      }
      reportedTotals.push(pagination.total);
    }

    for (const item of payload.data) {
      if (!item || item.type !== 'member' || typeof item.id !== 'string' || !item.id) {
        return {
          ok: false,
          error: { code: 'malformed_response', retryable: false, credential_error: false },
          telemetry: { duration_ms: Math.round(performance.now() - t0), pages, patreon_bytes: patreonBytes },
        };
      }
      if (seenMemberIds.has(item.id)) {
        return {
          ok: false,
          error: { code: 'duplicate_record', retryable: true, credential_error: false },
          telemetry: { duration_ms: Math.round(performance.now() - t0), pages, patreon_bytes: patreonBytes },
        };
      }
      seenMemberIds.add(item.id);

      const userRel = item.relationships?.user?.data;
      const userId = userRel && userRel.type === 'user' && typeof userRel.id === 'string' && /^\d+$/.test(userRel.id)
        ? userRel.id
        : null;
      if (!userId) {
        malformedIdentityCount++;
        continue;
      }
      if (seenUserIds.has(userId)) {
        return {
          ok: false,
          error: { code: 'duplicate_record', retryable: true, credential_error: false },
          telemetry: { duration_ms: Math.round(performance.now() - t0), pages, patreon_bytes: patreonBytes },
        };
      }
      seenUserIds.add(userId);
      members.push(parsePatreonApiMember(item, userId));
    }

    let nextCursor = pagination.cursors?.next || null;
    if (!nextCursor && payload.links?.next) {
      let parsedNext;
      try {
        parsedNext = new URL(String(payload.links.next), baseUrl);
      } catch {
        return {
          ok: false,
          error: { code: 'malformed_response', retryable: false, credential_error: false },
          telemetry: { duration_ms: Math.round(performance.now() - t0), pages, patreon_bytes: patreonBytes },
        };
      }
      if (parsedNext.protocol !== 'https:' || !PATREON_ALLOWED_HOSTS.has(parsedNext.hostname) || parsedNext.pathname !== baseUrl.pathname) {
        return {
          ok: false,
          error: { code: 'invalid_pagination_host', retryable: false, credential_error: false },
          telemetry: { duration_ms: Math.round(performance.now() - t0), pages, patreon_bytes: patreonBytes },
        };
      }
      nextCursor = parsedNext.searchParams.get('page[cursor]');
      if (!nextCursor) {
        return {
          ok: false,
          error: { code: 'incomplete_pagination', retryable: true, credential_error: false },
          telemetry: { duration_ms: Math.round(performance.now() - t0), pages, patreon_bytes: patreonBytes },
        };
      }
    }

    if (!nextCursor) {
      const finishedAt = new Date().toISOString();

      // Require at least one usable meta.pagination.total across the scan, with zero drift
      // across reported pages and an exact match against members.length.
      if (reportedTotals.length === 0) {
        return {
          ok: false,
          error: { code: 'missing_pagination_total', retryable: true, credential_error: false, fetched_count: members.length },
          telemetry: { duration_ms: Math.round(performance.now() - t0), pages, patreon_bytes: patreonBytes },
        };
      }
      const firstTotal = reportedTotals[0];
      const finalTotal = reportedTotals[reportedTotals.length - 1];
      if (new Set(reportedTotals).size > 1) {
        return {
          ok: false,
          error: {
            code: 'inconsistent_roster_total',
            retryable: true,
            credential_error: false,
            reported_total_first: firstTotal,
            reported_total_final: finalTotal,
            fetched_count: members.length,
          },
          telemetry: { duration_ms: Math.round(performance.now() - t0), pages, patreon_bytes: patreonBytes },
        };
      }
      if (malformedIdentityCount > 0 || members.length !== finalTotal) {
        return {
          ok: false,
          error: {
            code: members.length < finalTotal || malformedIdentityCount > 0 ? 'incomplete_pagination' : 'inconsistent_roster_total',
            retryable: true,
            credential_error: false,
            malformed_identity_count: malformedIdentityCount,
            fetched_count: members.length,
            reported_total: finalTotal,
          },
          telemetry: { duration_ms: Math.round(performance.now() - t0), pages, patreon_bytes: patreonBytes },
        };
      }

      // Establish free tiers strictly from verified, non-conflicting $0 catalog price, never from tier title alone.
      const freeTierIds = [...tierCatalog.values()]
        .filter((t) => !t.conflicting_price && t.amount_cents === 0)
        .map((t) => t.id)
        .sort();
      const conflictingTierPriceIds = [...tierCatalog.values()]
        .filter((t) => t.conflicting_price)
        .map((t) => t.id)
        .sort();

      return {
        ok: true,
        source_kind: 'patreon_v2_api',
        campaign_id: String(campaignId),
        started_at: startedAt,
        finished_at: finishedAt,
        reported_total_final: finalTotal,
        free_tier_ids: freeTierIds,
        conflicting_tier_price_ids: conflictingTierPriceIds,
        tier_catalog: Object.fromEntries(tierCatalog),
        members,
        telemetry: {
          duration_ms: Math.round(performance.now() - t0),
          pages,
          patreon_bytes: patreonBytes,
          member_count: members.length,
        },
      };
    }

    if (typeof nextCursor !== 'string' || nextCursor.length > 2048 || seenCursors.has(nextCursor)) {
      return {
        ok: false,
        error: { code: 'cursor_loop', retryable: true, credential_error: false },
        telemetry: { duration_ms: Math.round(performance.now() - t0), pages, patreon_bytes: patreonBytes },
      };
    }
    seenCursors.add(nextCursor);
    cursor = nextCursor;
  }

  return {
    ok: false,
    error: { code: 'page_limit_exceeded', retryable: false, credential_error: false, max_pages: boundedMaxPages },
    telemetry: { duration_ms: Math.round(performance.now() - t0), pages, patreon_bytes: patreonBytes },
  };
}

/**
 * Parses a single Patreon V2 member resource into the minimal eligibility-only record.
 * Strict parser contract:
 *  - omitted / null / malformed currently_entitled_tiers => tier_evidence: 'unknown'
 *  - explicit empty [] => tier_evidence: 'empty'
 *  - valid array of numeric tier IDs => tier_evidence: 'present'
 */
export function parsePatreonApiMember(item, userId) {
  const rel = item?.relationships;
  const hasTierRel = rel && Object.prototype.hasOwnProperty.call(rel, 'currently_entitled_tiers');
  const rawTiers = hasTierRel ? rel.currently_entitled_tiers?.data : undefined;

  let tierEvidence = 'unknown';
  let tierIds = [];
  if (Array.isArray(rawTiers)) {
    const valid = rawTiers.every((t) => t && t.type === 'tier' && typeof t.id === 'string' && /^\d+$/.test(t.id));
    if (valid) {
      tierIds = [...new Set(rawTiers.map((t) => t.id))].sort();
      tierEvidence = tierIds.length > 0 ? 'present' : 'empty';
    }
  }

  const attrs = item?.attributes || {};
  const hasAmount = Object.prototype.hasOwnProperty.call(attrs, 'currently_entitled_amount_cents');
  const rawAmount = hasAmount ? attrs.currently_entitled_amount_cents : undefined;
  let amountEvidence;
  let entitledCents = null;
  if (!hasAmount || rawAmount === undefined) {
    amountEvidence = 'missing';
  } else if (rawAmount === null) {
    amountEvidence = 'null';
  } else if (typeof rawAmount === 'number' && Number.isSafeInteger(rawAmount) && rawAmount >= 0) {
    amountEvidence = 'valid';
    entitledCents = rawAmount;
  } else {
    amountEvidence = 'malformed';
  }

  return {
    provider_user_id: String(userId),
    patron_status: sanitizePatronStatus(attrs.patron_status),
    tier_evidence: tierEvidence,
    tier_ids: tierIds,
    amount_evidence: amountEvidence,
    currently_entitled_amount_cents: entitledCents,
  };
}

/**
 * Evaluates a single Patreon V2 API member into the three-state verification model:
 *   - { state: 'entitled', tier_id, tier_slug, tier_rank, provider_tier_id, patron_status,
 *       status_anomaly, partial_unmapped_tiers, unmapped_tier_ids?, known_lower_bound_rank?,
 *       reason, observed_at }
 *   - { state: 'not_entitled', tier_rank: 0, patron_status, reason, observed_at }
 *   - { state: 'unknown', tier_rank: null, reason, unmapped_tier_ids?, observed_at }
 *
 * Behavioral contract:
 *  - currently_entitled_tiers is the primary authority for present membership benefits.
 *  - A verified mapped paid tier qualifies for positive access (grant/upgrade/renewal) even if
 *    patron_status is declined_patron, former_patron, null, or unrecognized; the unusual status
 *    is reported separately via status_anomaly.
 *  - A verified mapped tier alongside an unmapped non-free tier establishes a confirmed minimum
 *    floor (partial_unmapped_tiers: true, known_lower_bound_rank) without permitting uncertain downgrades.
 *  - Malformed or contradictory evidence (e.g., malformed amount_cents, positive amount with empty
 *    tiers, unmapped non-free tier alone, omitted/malformed tier relationship, missing member)
 *    resolves strictly to 'unknown' and stays out of destructive counts.
 */
export function evaluatePatreonEligibility(member, activeMappings, freeTierIdsSet, observedAtIso) {
  const byProviderId = new Map();
  for (const m of activeMappings) {
    if (m.provider_tier_id) byProviderId.set(String(m.provider_tier_id), m);
  }

  if (!member) {
    return { state: 'unknown', tier_rank: null, reason: 'missing_from_roster', observed_at: observedAtIso };
  }

  if (member.tier_evidence === 'unknown') {
    return { state: 'unknown', tier_rank: null, reason: 'malformed_or_missing_tiers', observed_at: observedAtIso };
  }

  // Distinguish missing / null / valid / malformed currently_entitled_amount_cents.
  const rawCents = member.currently_entitled_amount_cents;
  const amountMalformed =
    member.amount_evidence === 'malformed' ||
    (rawCents !== null &&
      rawCents !== undefined &&
      (typeof rawCents !== 'number' || !Number.isSafeInteger(rawCents) || rawCents < 0));
  if (amountMalformed) {
    return { state: 'unknown', tier_rank: null, reason: 'malformed_entitled_amount', observed_at: observedAtIso };
  }
  const validCents = typeof rawCents === 'number' ? rawCents : null;

  const status = sanitizePatronStatus(member.patron_status);

  const matched = [];
  const unmapped = [];
  for (const tid of (member.tier_ids || [])) {
    const mapped = byProviderId.get(String(tid));
    if (mapped) {
      matched.push(mapped);
    } else if (!freeTierIdsSet.has(String(tid))) {
      unmapped.push(String(tid));
    }
  }

  matched.sort((a, b) => Number(b.tier_rank) - Number(a.tier_rank) || String(b.provider_tier_id).localeCompare(String(a.provider_tier_id)));
  const best = matched[0] || null;

  const statusAnomaly = best && status !== 'active_patron'
    ? (status === null ? 'paid_tier_with_null_status' : `paid_tier_with_${status}`)
    : null;

  // Case 1: Verified mapped paid tier(s) present in currently_entitled_tiers.
  // Preserves positive entitlement even when patron_status is unusual or an unmapped tier is also present.
  if (best) {
    const hasUnmapped = unmapped.length > 0;
    const reason = hasUnmapped
      ? 'entitled_minimum_with_unmapped_tier'
      : statusAnomaly
        ? 'entitled_tier_with_status_anomaly'
        : 'active_patron_entitled_tier';
    return {
      state: 'entitled',
      tier_id: best.tier_id,
      tier_slug: best.tier_slug,
      tier_rank: Number(best.tier_rank),
      provider_tier_id: String(best.provider_tier_id),
      patron_status: status,
      status_anomaly: statusAnomaly,
      partial_unmapped_tiers: hasUnmapped,
      ...(hasUnmapped ? {
        known_lower_bound_rank: Number(best.tier_rank),
        unmapped_tier_ids: sanitizeUnmappedTierIds(unmapped),
      } : {}),
      reason,
      observed_at: observedAtIso,
    };
  }

  // Case 2: Unmapped non-free tier(s) with no mapped paid tier -> strictly unknown.
  if (unmapped.length > 0) {
    return {
      state: 'unknown',
      tier_rank: null,
      patron_status: status,
      unmapped_tier_ids: sanitizeUnmappedTierIds(unmapped),
      reason: 'unmapped_tier',
      observed_at: observedAtIso,
    };
  }

  // Case 3: Explicitly empty currently_entitled_tiers (or verified $0 free tiers only).
  if (status === 'unrecognized') {
    return { state: 'unknown', tier_rank: null, patron_status: 'unrecognized', reason: 'unrecognized_patron_status', observed_at: observedAtIso };
  }
  if (validCents !== null && validCents > 0) {
    return { state: 'unknown', tier_rank: null, patron_status: status, reason: 'conflicting_positive_amount_without_tier', observed_at: observedAtIso };
  }
  if (status === 'former_patron') {
    return { state: 'not_entitled', tier_rank: 0, patron_status: status, reason: 'former_patron_no_entitled_tier', observed_at: observedAtIso };
  }
  if (status === 'declined_patron') {
    return { state: 'not_entitled', tier_rank: 0, patron_status: status, reason: 'declined_patron_no_entitled_tier', observed_at: observedAtIso };
  }
  if (status === 'active_patron') {
    // Active patron with zero paid tiers -> hold for review, never blindly revoke.
    return { state: 'unknown', tier_rank: null, patron_status: status, reason: 'active_patron_without_mapped_paid_tier', observed_at: observedAtIso };
  }
  // status === null (pure free follower):
  // Callers still guard active site grants against revoking on null patron_status.
  return { state: 'not_entitled', tier_rank: 0, patron_status: null, reason: 'free_follower_no_paid_tier', observed_at: observedAtIso };
}

/**
 * Evaluates per-run AND rolling cumulative destructive-change circuit breakers.
 */
export function evaluateCircuitBreaker({
  previousActivePatreonCount,
  proposedAdverseCount,
  rollingWindowAdverseCount = 0,
  maxSingleRunCount = 15,
  maxSingleRunRatio = 0.05,
  maxRolling24hCount = 25,
  maxRolling24hRatio = 0.08,
} = {}) {
  const denom = Math.max(0, Number(previousActivePatreonCount) || 0);
  const single = Math.max(0, Number(proposedAdverseCount) || 0);
  const rollingBase = Math.max(0, Number(rollingWindowAdverseCount) || 0);
  const cumulative = rollingBase + single;

  const singlePctLimit = denom > 0 ? Math.max(1, Math.floor(denom * maxSingleRunRatio)) : 0;
  const cumulativePctLimit = denom > 0 ? Math.max(1, Math.floor(denom * maxRolling24hRatio)) : 0;
  const effectiveSingleLimit = Math.min(maxSingleRunCount, singlePctLimit);
  const effectiveCumulativeLimit = Math.min(maxRolling24hCount, cumulativePctLimit);

  const reasons = [];
  if (denom === 0 && single > 0) {
    reasons.push('missing_previous_denominator');
  } else {
    if (single > effectiveSingleLimit) reasons.push(`single_run_cap_exceeded:${single}>${effectiveSingleLimit}`);
    if (cumulative > effectiveCumulativeLimit) reasons.push(`rolling_24h_cap_exceeded:${cumulative}>${effectiveCumulativeLimit}`);
  }

  return {
    destructive_lane_halted: reasons.length > 0,
    reasons,
    denominator: denom,
    proposed_single_run_adverse: single,
    projected_rolling_24h_adverse: cumulative,
    effective_single_run_limit: effectiveSingleLimit,
    effective_rolling_24h_limit: effectiveCumulativeLimit,
    rolling_24h_is_simulation: rollingBase === 0,
    rolling_24h_note: 'Read-only reconciler does not persist rolling write history; rolling count is simulated locally.',
  };
}

export async function pseudonymizeId(saltHex, value) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(String(saltHex)), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(String(value))));
  return Array.from(sig.slice(0, 12), (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Pure read-only reconciliation comparison for live Patreon V2 API rosters.
 * Separates Patreon-derived access from effective site access, applies the three-state
 * eligibility model (entitled / not_entitled / unknown), previews 7-day freshness leases,
 * and never emits PII or performs mutations.
 */
export async function reconcileReadOnly({
  roster,
  site,
  observedAt = null,
  rollingWindowAdverseCount = 0,
  circuitBreakerConfig = {},
  freshnessConfig = {},
  ephemeralSalt = null,
} = {}) {
  if (!roster || roster.ok !== true || roster.source_kind !== 'patreon_v2_api' || !Array.isArray(roster.members)) {
    const safeReason = sanitizeAbortReason(roster?.error?.code, 'incomplete_or_non_api_roster');
    return {
      ok: false,
      aborted_reason: safeReason,
      roster_error: roster?.error && typeof roster.error === 'object'
        ? {
            code: safeReason,
            retryable: !!roster.error.retryable,
            credential_error: !!roster.error.credential_error,
          }
        : null,
      destructive_lane_halted: true,
    };
  }
  if (typeof roster.reported_total_final !== 'number' || !Number.isSafeInteger(roster.reported_total_final) || roster.reported_total_final !== roster.members.length) {
    return {
      ok: false,
      aborted_reason: 'inconsistent_roster_total',
      roster_error: null,
      destructive_lane_halted: true,
    };
  }
  if (!site || !Array.isArray(site.readers) || !Array.isArray(site.mappings) || site.mappings.length === 0) {
    return {
      ok: false,
      aborted_reason: 'invalid_site_snapshot',
      destructive_lane_halted: true,
    };
  }

  const observedIso = parseIsoDate(observedAt || roster.finished_at || site.captured_at) || new Date().toISOString();
  const salt = ephemeralSalt || (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : String(Date.now()));
  const freeTierIdsSet = new Set((roster.free_tier_ids || []).map(String));

  const membersByUid = new Map();
  for (const m of roster.members) {
    if (!m || !/^\d+$/.test(String(m.provider_user_id || ''))) {
      return { ok: false, aborted_reason: 'malformed_roster_user_id', destructive_lane_halted: true };
    }
    const uid = String(m.provider_user_id);
    if (membersByUid.has(uid)) {
      return { ok: false, aborted_reason: 'duplicate_roster_user_id', destructive_lane_halted: true };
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

  const stateCounts = { entitled: 0, not_entitled: 0, unknown: 0 };
  const decisionCounts = {};
  const leasePreviewCounts = { bound_indefinite_grant: 0, renew_lease: 0, lease_fresh_noop: 0 };
  const bump = (key) => { decisionCounts[key] = (decisionCounts[key] || 0) + 1; };

  const candidates = {
    grant_or_restore: [],
    upgrade: [],
    downgrade: [],
    revoke: [],
    unknown_review: [],
  };

  const anomalies = {
    status_anomalies: [],
    unmapped_tier_with_confirmed_floor: [],
  };
  const statusAnomalyCounts = {};
  const observedUnrecognizedTierIds = new Set();
  const conflictingTierPriceIds = sanitizeUnmappedTierIds(roster.conflicting_tier_price_ids || []);
  let multipleEntitledTierIdsCount = 0;
  let indefinitePatreonGrantsTotal = 0;
  let indefinitePatreonGrantsActiveLinked = 0;

  for (const m of roster.members) {
    if (Array.isArray(m.tier_ids) && m.tier_ids.length > 1) {
      multipleEntitledTierIdsCount++;
    }
  }

  let activePatreonGrantDenominator = 0;
  let effectivePaidExact = 0;
  let effectivePaidAbove = 0;
  let effectivePaidUnder = 0;
  let effectivePaidLockout = 0;
  let patreonExactMatch = 0;
  let patreonMissingCoveredByIndependent = 0;
  let patreonMissingNoAccess = 0;

  const linkedUids = new Set();

  for (const r of site.readers) {
    const pid = String(r.provider_user_id);
    linkedUids.add(pid);
    const pRank = Number(r.patreon_rank || 0);
    const oRank = Number(r.other_rank || 0);
    const effRank = Math.max(pRank, oRank);
    const hasSiteValidUntil = parseIsoDate(r.patreon_valid_until) !== null;
    if (pRank > 0) {
      activePatreonGrantDenominator++;
      if (!hasSiteValidUntil) indefinitePatreonGrantsTotal++;
    }

    if (r.excluded) {
      bump('excluded_admin_or_test');
      continue;
    }
    if (r.connection_status !== 'active' || activeUidCounts.get(pid) !== 1) {
      bump('inactive_or_ambiguous_link');
      continue;
    }
    if (pRank > 0 && !hasSiteValidUntil) {
      indefinitePatreonGrantsActiveLinked++;
    }

    const pseudoKey = await pseudonymizeId(salt, pid);
    const m = membersByUid.get(pid) || null;
    const verdict = evaluatePatreonEligibility(m, site.mappings, freeTierIdsSet, observedIso);
    if (Array.isArray(verdict.unmapped_tier_ids)) {
      for (const tid of verdict.unmapped_tier_ids) observedUnrecognizedTierIds.add(tid);
    }

    // Guard: never revoke an existing active site grant on a null patron_status (free-follower shape).
    if (verdict.state === 'not_entitled' && verdict.patron_status === null && pRank > 0) {
      stateCounts.unknown++;
      bump('unknown_review');
      candidates.unknown_review.push({
        key: pseudoKey,
        state: 'unknown',
        reason: 'active_site_grant_with_null_patron_status',
        current_patreon_rank: pRank,
        independent_rank: oRank,
        has_site_valid_until: hasSiteValidUntil,
      });
      continue;
    }

    stateCounts[verdict.state]++;

    if (verdict.state === 'unknown') {
      bump('unknown_review');
      candidates.unknown_review.push({
        key: pseudoKey,
        state: 'unknown',
        reason: verdict.reason,
        current_patreon_rank: pRank,
        independent_rank: oRank,
        has_site_valid_until: hasSiteValidUntil,
        ...(verdict.unmapped_tier_ids ? { unmapped_tier_ids: verdict.unmapped_tier_ids } : {}),
      });
      continue;
    }

    if (verdict.state === 'entitled') {
      if (verdict.status_anomaly) {
        statusAnomalyCounts[verdict.status_anomaly] = (statusAnomalyCounts[verdict.status_anomaly] || 0) + 1;
        anomalies.status_anomalies.push({
          key: pseudoKey,
          status_anomaly: verdict.status_anomaly,
          patron_status: verdict.patron_status,
          entitled_rank: verdict.tier_rank,
          entitled_tier_slug: verdict.tier_slug,
          current_patreon_rank: pRank,
        });
      }
      if (verdict.partial_unmapped_tiers) {
        anomalies.unmapped_tier_with_confirmed_floor.push({
          key: pseudoKey,
          known_lower_bound_rank: verdict.known_lower_bound_rank,
          known_lower_bound_tier_slug: verdict.tier_slug,
          unmapped_tier_ids: verdict.unmapped_tier_ids,
          current_patreon_rank: pRank,
        });
      }

      if (effRank === 0) effectivePaidLockout++;
      else if (effRank < verdict.tier_rank) effectivePaidUnder++;
      else if (effRank === verdict.tier_rank) effectivePaidExact++;
      else effectivePaidAbove++;

      const lease = evaluateFreshnessLease(r.patreon_valid_until, observedIso, freshnessConfig);
      const anomalyFields = {
        ...(verdict.status_anomaly ? { status_anomaly: verdict.status_anomaly, patron_status: verdict.patron_status } : {}),
        ...(verdict.partial_unmapped_tiers ? {
          minimum_floor_preserved: true,
          known_lower_bound_rank: verdict.known_lower_bound_rank,
          unmapped_tier_ids: verdict.unmapped_tier_ids,
        } : {}),
      };

      if (pRank === verdict.tier_rank) {
        bump('match_noop');
        patreonExactMatch++;
        leasePreviewCounts[lease.action]++;
      } else if (pRank === 0) {
        if (oRank >= verdict.tier_rank) {
          bump('grant_patreon_covered_by_independent');
          patreonMissingCoveredByIndependent++;
        } else {
          bump('grant_or_restore');
          patreonMissingNoAccess++;
        }
        candidates.grant_or_restore.push({
          key: pseudoKey,
          state: 'entitled',
          reason: verdict.reason,
          desired_rank: verdict.tier_rank,
          desired_tier_slug: verdict.tier_slug,
          current_patreon_rank: pRank,
          independent_rank: oRank,
          covered_by_independent_grant: oRank >= verdict.tier_rank,
          lease_action: 'grant_bounded_lease',
          ...anomalyFields,
        });
      } else if (pRank < verdict.tier_rank) {
        bump('upgrade');
        candidates.upgrade.push({
          key: pseudoKey,
          state: 'entitled',
          reason: verdict.reason,
          desired_rank: verdict.tier_rank,
          desired_tier_slug: verdict.tier_slug,
          current_patreon_rank: pRank,
          independent_rank: oRank,
          ...anomalyFields,
        });
      } else if (verdict.partial_unmapped_tiers || verdict.status_anomaly) {
        // Never recommend an uncertain downgrade when an unmapped tier or anomalous patron_status is present.
        bump('unknown_review');
        candidates.unknown_review.push({
          key: pseudoKey,
          state: 'unknown',
          reason: verdict.partial_unmapped_tiers ? 'downgrade_blocked_by_unmapped_tier' : 'downgrade_blocked_by_status_anomaly',
          known_lower_bound_rank: verdict.tier_rank,
          current_patreon_rank: pRank,
          independent_rank: oRank,
          has_site_valid_until: hasSiteValidUntil,
          ...anomalyFields,
        });
      } else {
        // pRank > verdict.tier_rank (clean active_patron with lower entitled tier and zero unmapped tiers)
        bump('downgrade');
        candidates.downgrade.push({
          key: pseudoKey,
          state: 'entitled',
          reason: verdict.reason,
          desired_rank: verdict.tier_rank,
          desired_tier_slug: verdict.tier_slug,
          current_patreon_rank: pRank,
          independent_rank: oRank,
          would_reduce_effective_access: oRank < pRank,
        });
      }
      continue;
    }

    // verdict.state === 'not_entitled'
    if (pRank === 0) {
      bump('correctly_no_patreon_grant');
    } else {
      bump('revoke');
      candidates.revoke.push({
        key: pseudoKey,
        state: 'not_entitled',
        reason: verdict.reason,
        patron_status: verdict.patron_status,
        current_patreon_rank: pRank,
        independent_rank: oRank,
        would_lose_all_paid_access: oRank === 0,
        has_site_valid_until: hasSiteValidUntil,
      });
    }
  }

  let unlinkedEntitledPatrons = 0;
  let unlinkedUnknownMembers = 0;
  for (const [uid, m] of membersByUid.entries()) {
    if (linkedUids.has(uid)) continue;
    const v = evaluatePatreonEligibility(m, site.mappings, freeTierIdsSet, observedIso);
    if (Array.isArray(v.unmapped_tier_ids)) {
      for (const tid of v.unmapped_tier_ids) observedUnrecognizedTierIds.add(tid);
    }
    if (v.state === 'entitled') unlinkedEntitledPatrons++;
    else if (v.state === 'unknown') unlinkedUnknownMembers++;
  }

  const proposedAdverseCount = candidates.revoke.length + candidates.downgrade.length;
  const circuitBreaker = evaluateCircuitBreaker({
    previousActivePatreonCount: activePatreonGrantDenominator,
    proposedAdverseCount,
    rollingWindowAdverseCount,
    ...circuitBreakerConfig,
  });

  const sortedDecisions = Object.fromEntries(Object.entries(decisionCounts).sort(([a], [b]) => a.localeCompare(b)));
  const partitionSum = Object.values(sortedDecisions).reduce((s, n) => s + n, 0);

  return {
    ok: true,
    mode: 'read_only',
    evidence_grade: 'live_provider_api',
    privacy_classification: 'admin_only_pseudonymized_not_anonymous',
    observed_at: observedIso,
    freshness_policy: {
      lease_hours: freshnessConfig.leaseHours ?? FRESHNESS_LEASE_HOURS,
      renew_below_hours: freshnessConfig.renewBelowHours ?? FRESHNESS_RENEW_BELOW_HOURS,
      indefinite_grants_allowed: false,
      prompt_negative_transitions: true,
      steady_state_lease_preview: leasePreviewCounts,
    },
    roster_meta: {
      campaign_id: roster.campaign_id,
      member_count: roster.members.length,
      reported_total_final: roster.reported_total_final,
      started_at: roster.started_at || null,
      finished_at: roster.finished_at || null,
    },
    site_meta: {
      captured_at: site.captured_at || null,
      total_patreon_links: site.readers.length,
      link_partition_sum: partitionSum,
      active_patreon_grants_denominator: activePatreonGrantDenominator,
      indefinite_patreon_grants_total: indefinitePatreonGrantsTotal,
      indefinite_patreon_grants_active_linked: indefinitePatreonGrantsActiveLinked,
      orphan_patreon_grants: Number(site.orphan_patreon_grants || 0),
    },
    provider_states: stateCounts,
    access_summary: {
      patreon_derived: {
        exact_match: patreonExactMatch,
        grant_or_restore_no_site_access: patreonMissingNoAccess,
        grant_covered_by_independent_grant: patreonMissingCoveredByIndependent,
        upgrade: candidates.upgrade.length,
        downgrade: candidates.downgrade.length,
        revoke: candidates.revoke.length,
        unknown_review: candidates.unknown_review.length,
      },
      effective_site_access_for_linked_entitled: {
        exact_tier: effectivePaidExact,
        above_tier: effectivePaidAbove,
        under_tier: effectivePaidUnder,
        no_access_lockout: effectivePaidLockout,
      },
      unlinked: {
        entitled_patrons: unlinkedEntitledPatrons,
        unknown_members: unlinkedUnknownMembers,
      },
    },
    decision_partition: sortedDecisions,
    anomaly_summary: {
      paid_tier_status_anomalies_total: anomalies.status_anomalies.length,
      paid_tier_status_anomalies_by_type: Object.fromEntries(Object.entries(statusAnomalyCounts).sort(([a], [b]) => a.localeCompare(b))),
      unmapped_tier_with_confirmed_floor_total: anomalies.unmapped_tier_with_confirmed_floor.length,
      multiple_entitled_tier_ids_campaign_count: multipleEntitledTierIdsCount,
      unrecognized_tier_ids_observed: [...observedUnrecognizedTierIds].sort(),
      conflicting_tier_price_ids: conflictingTierPriceIds,
    },
    anomalies,
    circuit_breaker_preview: circuitBreaker,
    candidates,
  };
}
