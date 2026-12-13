// Phase 4 OAuth initial-grant handoff for patreon-oauth-callback.
// Separates identity linking (provider_connections) from fenced Patreon entitlement
// writes (patreon-reconcile-updater) so new links and reconnects keep working cleanly
// after the database-enforced legacy Patreon writer fence is enabled.

const REQUIRED_UPDATER_PATH_SUFFIX = '/functions/v1/patreon-reconcile-updater';

export function validatePinnedUpdaterUrl(rawUrl) {
  const value = String(rawUrl || '').trim();
  if (!value) throw new Error('missing_updater_url');
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error('invalid_updater_url');
  }
  if (parsed.protocol !== 'https:') throw new Error('updater_url_must_be_https');
  if (parsed.search || parsed.hash) throw new Error('updater_url_must_not_have_query_or_hash');
  if (!parsed.pathname.endsWith(REQUIRED_UPDATER_PATH_SUFFIX)) {
    throw new Error('updater_url_path_mismatch');
  }
  return parsed.toString();
}

export async function savePatreonIdentityLink({
  adminClient,
  userId,
  identity,
  campaignIdFilter = null,
  nowIso = new Date().toISOString(),
}) {
  if (!userId) throw new Error('missing_user_id');
  if (!identity?.patreonUserId) throw new Error('missing_patreon_user_id');

  const connectionValues = {
    user_id: userId,
    provider: 'patreon',
    provider_user_id: String(identity.patreonUserId),
    provider_account_label: String(identity.accountLabel || `Patreon ${identity.patreonUserId}`),
    status: 'active',
    metadata: {
      patreon_user: identity.userAttributes || {},
      campaign_id_filter: campaignIdFilter || null,
      linked_via: 'patreon_oauth_reconciler_handoff',
    },
    last_synced_at: nowIso,
    updated_at: nowIso,
  };

  const { data: connection, error } = await adminClient
    .from('provider_connections')
    .upsert(connectionValues, { onConflict: 'user_id,provider' })
    .select('id,user_id,provider_user_id,status,updated_at')
    .single();

  if (error || !connection) {
    throw new Error(`connection_upsert_failed:${error?.message || 'no_row'}`);
  }
  return connection;
}

export async function triggerReconcilerHandoff({
  updaterUrl,
  workerSecret,
  fetchImpl = fetch,
  timeoutMs = 15_000,
}) {
  const pinnedUrl = validatePinnedUpdaterUrl(updaterUrl);
  const secret = String(workerSecret || '').trim();
  if (!secret || secret.length < 32) {
    throw new Error('missing_updater_worker_secret');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(pinnedUrl, {
      method: 'POST',
      redirect: 'manual',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        'X-Reconciler-Worker-Token': secret,
        'X-Reconciler-Trigger': 'oauth_link',
      },
      body: JSON.stringify({ trigger: 'oauth_link' }),
    });

    if (res.status >= 300 && res.status < 400) {
      return { outcome: 'deferred', reason: 'redirect_blocked', httpStatus: res.status };
    }

    let payload = null;
    try {
      payload = await res.json();
    } catch {
      payload = null;
    }

    if (res.status === 200 && payload?.ok === true) {
      if (payload.paused === true || payload.skipped === true) {
        return { outcome: 'deferred', reason: 'reconciler_paused_or_skipped', httpStatus: 200 };
      }
      return { outcome: 'applied', reason: 'ok', httpStatus: 200 };
    }

    if (res.status === 409) {
      return { outcome: 'deferred', reason: 'reconciler_busy', httpStatus: 409 };
    }

    return { outcome: 'deferred', reason: `updater_http_${res.status}`, httpStatus: res.status };
  } catch (err) {
    const isAbort = err && typeof err === 'object' && err.name === 'AbortError';
    return { outcome: 'deferred', reason: isAbort ? 'updater_timeout' : 'updater_network_error', httpStatus: 0 };
  } finally {
    clearTimeout(timer);
  }
}

export async function readActivePatreonGrantCount({
  adminClient,
  userId,
  nowIso = new Date().toISOString(),
}) {
  const { data, error } = await adminClient
    .from('user_entitlements')
    .select('id,valid_from,valid_until')
    .eq('user_id', userId)
    .eq('provider', 'patreon')
    .eq('status', 'active');

  if (error) {
    throw new Error(`entitlement_read_failed:${error.message}`);
  }

  const nowMs = Date.parse(nowIso);
  const rows = Array.isArray(data) ? data : [];
  let activeCount = 0;
  for (const row of rows) {
    const validFromOk = !row.valid_from || Date.parse(row.valid_from) <= nowMs;
    const validUntilOk = !row.valid_until || Date.parse(row.valid_until) > nowMs;
    if (validFromOk && validUntilOk) activeCount += 1;
  }
  return activeCount;
}

export async function handleReconcilerOAuthHandoff({
  adminClient,
  userId,
  identity,
  updaterUrl,
  workerSecret,
  campaignIdFilter = null,
  fetchImpl = fetch,
  timeoutMs = 15_000,
  nowIso = new Date().toISOString(),
}) {
  // 1. Persist verified Patreon identity link only (never writes user_entitlements).
  const connection = await savePatreonIdentityLink({
    adminClient,
    userId,
    identity,
    campaignIdFilter,
    nowIso,
  });

  // 2. Ask the fenced Phase 4 updater to run an immediate creator-side reconciliation.
  const handoff = await triggerReconcilerHandoff({
    updaterUrl,
    workerSecret,
    fetchImpl,
    timeoutMs,
  });

  // 3. Read back effective Patreon access cleanly (read-only).
  const grants = await readActivePatreonGrantCount({
    adminClient,
    userId,
    nowIso: new Date().toISOString(),
  });

  if (grants > 0) {
    return { status: 'linked', grants, connectionId: connection.id, handoff };
  }
  if (handoff.outcome === 'applied') {
    return { status: 'no_matching_tier', grants: 0, connectionId: connection.id, handoff };
  }
  // Link is saved safely; the updater was busy, paused, or transiently unavailable,
  // so the next 5-minute sweep will grant access automatically.
  return { status: 'linked', grants: 0, connectionId: connection.id, handoff };
}
