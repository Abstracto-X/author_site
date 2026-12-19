// Phase 4 OAuth initial-grant handoff for patreon-oauth-callback.
// Separates identity linking (via atomic patreon_reconciler_link_account RPC) from fenced Patreon
// entitlement grants (patreon-reconcile-updater) so new links, switches, retries, and reconnects
// keep working cleanly after the database-enforced legacy Patreon writer fence is enabled.
//
// Security invariants:
//   1. Pins updater URL to exact SUPABASE_URL origin + exact /functions/v1/patreon-reconcile-updater path.
//   2. Saves provider_connections AND revokes non-matching/prior active Patreon grants in ONE atomic DB
//      transaction via patreon_reconciler_link_account() (rejecting paused/unfenced mutations cleanly).
//   3. Detects 23505 cross-user Patreon account collisions inside DB and returns safe status 'already_linked'.
//   4. Counts only active Patreon grants bound to the newly linked Patreon identity.

const REQUIRED_UPDATER_PATH = '/functions/v1/patreon-reconcile-updater';

export function validatePinnedUpdaterUrl(rawUrl, expectedSupabaseUrl = null) {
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
  if (parsed.pathname !== REQUIRED_UPDATER_PATH) {
    throw new Error('updater_url_path_mismatch');
  }
  if (expectedSupabaseUrl !== null && expectedSupabaseUrl !== undefined) {
    let expected;
    try {
      expected = new URL(String(expectedSupabaseUrl).trim());
    } catch {
      throw new Error('invalid_expected_supabase_origin');
    }
    if (expected.protocol !== 'https:' || parsed.origin !== expected.origin) {
      throw new Error('updater_url_origin_mismatch');
    }
  }
  return parsed.toString();
}

function isUniqueViolation(error) {
  if (!error) return false;
  if (String(error.code || '') === '23505') return true;
  const msg = String(error.message || '');
  return msg.includes('23505') || msg.includes('provider_connections_provider_provider_user_id_key');
}

export async function savePatreonIdentityLink({
  workerClient,
  userId,
  identity,
  campaignIdFilter = null,
}) {
  if (!userId) throw new Error('missing_user_id');
  const newProviderUserId = String(identity?.patreonUserId || '').trim();
  if (!newProviderUserId) throw new Error('missing_patreon_user_id');
  if (!workerClient || typeof workerClient.rpc !== 'function') {
    throw new Error('missing_worker_client_for_link_account');
  }

  const { data, error } = await workerClient.rpc('patreon_reconciler_link_account', {
    p_user_id: userId,
    p_provider_user_id: newProviderUserId,
    p_account_label: String(identity.accountLabel || `Patreon ${newProviderUserId}`),
    p_metadata: {
      patreon_user: identity.userAttributes || {},
      campaign_id_filter: campaignIdFilter || null,
      linked_via: 'patreon_oauth_reconciler_handoff',
    },
  });

  if (error) {
    if (isUniqueViolation(error)) {
      const dupErr = new Error('patreon_account_already_linked');
      dupErr.code = 'already_linked';
      throw dupErr;
    }
    throw new Error(`patreon_link_account_failed:${error.message || 'rpc_error'}`);
  }

  if (!data || data.ok !== true) {
    const code = String(data?.error_code || 'unknown');
    if (code === 'already_linked') {
      const dupErr = new Error('patreon_account_already_linked');
      dupErr.code = 'already_linked';
      throw dupErr;
    }
    if (code === 'reconciler_paused' || code === 'write_fence_not_enabled') {
      const defErr = new Error(`patreon_link_deferred:${code}`);
      defErr.code = code;
      throw defErr;
    }
    throw new Error(`patreon_link_account_failed:${code}`);
  }

  return {
    connection: {
      id: data.connection_id,
      user_id: userId,
      provider_user_id: newProviderUserId,
      status: 'active',
    },
    previousProviderUserId: data.previous_provider_user_id || null,
    identitySwitched: Boolean(data.identity_switched),
    relinkedAfterDisconnect: Boolean(data.relinked_after_disconnect),
    switchedRevokedCount: Number(data.revoked_count || 0),
  };
}

export async function triggerReconcilerHandoff({
  updaterUrl,
  expectedSupabaseUrl = null,
  workerSecret,
  fetchImpl = fetch,
  timeoutMs = 15_000,
}) {
  const pinnedUrl = validatePinnedUpdaterUrl(updaterUrl, expectedSupabaseUrl);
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
      return { outcome: 'deferred', reason: 'reconciler_busy_or_paused', httpStatus: 409 };
    }

    if (res.status === 401 || res.status === 403 || res.status === 500) {
      return { outcome: 'misconfigured', reason: `updater_http_${res.status}`, httpStatus: res.status };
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
  expectedProviderUserId = null,
  identitySwitched = false,
  nowIso = new Date().toISOString(),
}) {
  const { data, error } = await adminClient
    .from('user_entitlements')
    .select('id,valid_from,valid_until,metadata')
    .eq('user_id', userId)
    .eq('provider', 'patreon')
    .eq('status', 'active');

  if (error) {
    throw new Error(`entitlement_read_failed:${error.message}`);
  }

  const nowMs = Date.parse(nowIso);
  const rows = Array.isArray(data) ? data : [];
  const expectedPid = expectedProviderUserId ? String(expectedProviderUserId).trim() : null;
  let activeCount = 0;
  for (const row of rows) {
    const validFromOk = !row.valid_from || Date.parse(row.valid_from) <= nowMs;
    const validUntilOk = !row.valid_until || Date.parse(row.valid_until) > nowMs;
    if (!validFromOk || !validUntilOk) continue;

    const grantPid = row.metadata?.patreon_provider_user_id ? String(row.metadata.patreon_provider_user_id).trim() : null;
    if (identitySwitched) {
      // After an A -> B switch, ONLY count a grant explicitly bound to the new identity B.
      if (!expectedPid || grantPid !== expectedPid) continue;
    } else if (expectedPid && grantPid && grantPid !== expectedPid) {
      continue;
    }
    activeCount += 1;
  }
  return activeCount;
}

export async function handleReconcilerOAuthHandoff({
  adminClient,
  workerClient = null,
  userId,
  identity,
  updaterUrl,
  expectedSupabaseUrl = null,
  workerSecret,
  campaignIdFilter = null,
  fetchImpl = fetch,
  timeoutMs = 15_000,
}) {
  const newProviderUserId = String(identity?.patreonUserId || '').trim();

  // 1. Atomically persist verified Patreon identity link AND revoke any prior grant that does not
  //    belong to the newly linked Patreon account (honors pause & write-fence state inside DB).
  let linkResult;
  try {
    linkResult = await savePatreonIdentityLink({
      workerClient,
      userId,
      identity,
      campaignIdFilter,
    });
  } catch (err) {
    if (err?.code === 'already_linked') {
      return {
        status: 'already_linked',
        grants: 0,
        connectionId: null,
        identitySwitched: false,
        relinkedAfterDisconnect: false,
        switchedRevokedCount: 0,
        handoff: null,
      };
    }
    if (err?.code === 'reconciler_paused' || err?.code === 'write_fence_not_enabled') {
      return {
        status: 'sync_failed',
        grants: 0,
        connectionId: null,
        identitySwitched: false,
        relinkedAfterDisconnect: false,
        switchedRevokedCount: 0,
        handoff: { outcome: 'deferred', reason: err.code, httpStatus: 409 },
      };
    }
    throw err;
  }

  const { connection, identitySwitched, relinkedAfterDisconnect, switchedRevokedCount } = linkResult;

  // 2. Ask the fenced Phase 4 updater to run an immediate creator-side reconciliation.
  const handoff = await triggerReconcilerHandoff({
    updaterUrl,
    expectedSupabaseUrl,
    workerSecret,
    fetchImpl,
    timeoutMs,
  });

  if (handoff.outcome === 'misconfigured') {
    return {
      status: 'sync_failed',
      grants: 0,
      connectionId: connection.id,
      identitySwitched,
      relinkedAfterDisconnect,
      switchedRevokedCount,
      handoff,
    };
  }

  // 3. Read back effective Patreon access scoped to the verified new identity (read-only).
  const grants = await readActivePatreonGrantCount({
    adminClient,
    userId,
    expectedProviderUserId: newProviderUserId,
    identitySwitched: identitySwitched || relinkedAfterDisconnect || switchedRevokedCount > 0,
    nowIso: new Date().toISOString(),
  });

  if (grants > 0) {
    return { status: 'linked', grants, connectionId: connection.id, identitySwitched, relinkedAfterDisconnect, switchedRevokedCount, handoff };
  }
  if (handoff.outcome === 'applied') {
    return { status: 'no_matching_tier', grants: 0, connectionId: connection.id, identitySwitched, relinkedAfterDisconnect, switchedRevokedCount, handoff };
  }
  // Link is saved safely; the updater was busy, paused, or transiently unavailable,
  // so the next 5-minute sweep will grant access automatically.
  return { status: 'linked', grants: 0, connectionId: connection.id, identitySwitched, relinkedAfterDisconnect, switchedRevokedCount, handoff };
}
