// Phase 4 OAuth initial-grant handoff for patreon-oauth-callback.
// Separates identity linking (provider_connections) from fenced Patreon entitlement
// writes (patreon-reconcile-updater) so new links and reconnects keep working cleanly
// after the database-enforced legacy Patreon writer fence is enabled.
//
// Security invariants:
//   1. Pins updater URL to exact SUPABASE_URL origin + exact /functions/v1/patreon-reconcile-updater path.
//   2. Detects 23505 cross-user Patreon account collisions and returns safe status 'already_linked'.
//   3. Detects same-user identity switches (Account A -> Account B) and immediately revokes A's
//      prior active Patreon grant via patreon_reconciler_revoke_switched_identity() before checking B.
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
  adminClient,
  userId,
  identity,
  campaignIdFilter = null,
  nowIso = new Date().toISOString(),
}) {
  if (!userId) throw new Error('missing_user_id');
  const newProviderUserId = String(identity?.patreonUserId || '').trim();
  if (!newProviderUserId) throw new Error('missing_patreon_user_id');

  // Read any existing Patreon connection for this user to detect A -> B identity switches.
  let previousProviderUserId = null;
  const connTable = adminClient.from('provider_connections');
  if (typeof connTable.select === 'function') {
    const existingRes = await connTable
      .select('id,provider_user_id,status')
      .eq('user_id', userId)
      .eq('provider', 'patreon')
      .maybeSingle();
    if (existingRes?.data?.provider_user_id) {
      previousProviderUserId = String(existingRes.data.provider_user_id).trim();
    }
  }

  const connectionValues = {
    user_id: userId,
    provider: 'patreon',
    provider_user_id: newProviderUserId,
    provider_account_label: String(identity.accountLabel || `Patreon ${newProviderUserId}`),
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

  if (error) {
    if (isUniqueViolation(error)) {
      const dupErr = new Error('patreon_account_already_linked');
      dupErr.code = 'already_linked';
      throw dupErr;
    }
    throw new Error(`connection_upsert_failed:${error?.message || 'no_row'}`);
  }
  if (!connection) {
    throw new Error('connection_upsert_failed:no_row');
  }

  const identitySwitched = Boolean(previousProviderUserId && previousProviderUserId !== newProviderUserId);
  return { connection, previousProviderUserId, identitySwitched };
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
  nowIso = new Date().toISOString(),
}) {
  const newProviderUserId = String(identity?.patreonUserId || '').trim();

  // 1. Persist verified Patreon identity link only (never writes user_entitlements).
  let linkResult;
  try {
    linkResult = await savePatreonIdentityLink({
      adminClient,
      userId,
      identity,
      campaignIdFilter,
      nowIso,
    });
  } catch (err) {
    if (err?.code === 'already_linked') {
      return { status: 'already_linked', grants: 0, connectionId: null, identitySwitched: false, handoff: null };
    }
    throw err;
  }

  const { connection, previousProviderUserId, identitySwitched } = linkResult;

  // 2. If user switched Patreon identity A -> B, immediately revoke A's old grant via narrow
  //    internal RPC so burner-account relinking cannot inherit A's access while B is deferred/unknown.
  let switchedRevokedCount = 0;
  if (identitySwitched) {
    if (!workerClient || typeof workerClient.rpc !== 'function') {
      throw new Error('missing_worker_client_for_identity_switch');
    }
    const { data: swData, error: swErr } = await workerClient.rpc('patreon_reconciler_revoke_switched_identity', {
      p_user_id: userId,
      p_old_provider_user_id: previousProviderUserId,
      p_new_provider_user_id: newProviderUserId,
    });
    if (swErr || !swData?.ok) {
      throw new Error(`identity_switch_revoke_failed:${swErr?.message || swData?.error_code || 'unknown'}`);
    }
    switchedRevokedCount = Number(swData.revoked_count || 0);
  }

  // 3. Ask the fenced Phase 4 updater to run an immediate creator-side reconciliation.
  const handoff = await triggerReconcilerHandoff({
    updaterUrl,
    expectedSupabaseUrl,
    workerSecret,
    fetchImpl,
    timeoutMs,
  });

  if (handoff.outcome === 'misconfigured') {
    return { status: 'sync_failed', grants: 0, connectionId: connection.id, identitySwitched, switchedRevokedCount, handoff };
  }

  // 4. Read back effective Patreon access scoped to the verified new identity (read-only).
  const grants = await readActivePatreonGrantCount({
    adminClient,
    userId,
    expectedProviderUserId: newProviderUserId,
    identitySwitched,
    nowIso: new Date().toISOString(),
  });

  if (grants > 0) {
    return { status: 'linked', grants, connectionId: connection.id, identitySwitched, switchedRevokedCount, handoff };
  }
  if (handoff.outcome === 'applied') {
    return { status: 'no_matching_tier', grants: 0, connectionId: connection.id, identitySwitched, switchedRevokedCount, handoff };
  }
  // Link is saved safely; the updater was busy, paused, or transiently unavailable,
  // so the next 5-minute sweep will grant access automatically.
  return { status: 'linked', grants: 0, connectionId: connection.id, identitySwitched, switchedRevokedCount, handoff };
}
