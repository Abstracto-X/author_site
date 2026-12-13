import { json } from '../_shared/cors.ts';
import { expiresAtFromToken, PatreonRefreshRejected } from '../_shared/patreon.ts';
import type { refreshPatreonToken, syncPatreonEntitlements } from '../_shared/patreon.ts';

type Dependencies = {
  caller: (authorization: string) => any;
  service: () => any;
  refreshPatreonToken: typeof refreshPatreonToken;
  syncPatreonEntitlements: typeof syncPatreonEntitlements;
};

export async function handleAdminPatreonRecheck(authorization: string, connectionId: unknown, deps: Dependencies) {
  const requestId = crypto.randomUUID();
  let stage = 'authorization';
  const reply = (status: string, httpStatus: number) => {
    const result = { status, stage, request_id: requestId };
    console.info('admin_patreon_recheck', JSON.stringify(result));
    return json(result, { status: httpStatus });
  };

  if (typeof connectionId !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(connectionId)) {
    return reply('invalid_connection', 400);
  }
  if (!authorization) return reply('unauthorized', 401);
  try {
    const caller = deps.caller(authorization);
    const { data: { user }, error: userError } = await caller.auth.getUser();
    if (userError || !user || user.is_anonymous) return reply('unauthorized', 401);
    const { data: allowed, error: authzError } = await caller.rpc('is_admin');
    if (authzError || allowed !== true) return reply('forbidden', 403);

    stage = 'load_connection';
    const service = deps.service();
    const { data: connection, error: connectionError } = await service.from('provider_connections')
      .select('id,user_id,provider_user_id,updated_at')
      .eq('id', connectionId).eq('provider', 'patreon').eq('status', 'active').maybeSingle();
    if (connectionError) throw connectionError;
    if (!connection?.provider_user_id) return reply('connection_not_found', 404);

    stage = 'load_credentials';
    const { data: saved, error: tokenError } = await service.from('provider_oauth_tokens')
      .select('id,access_token,refresh_token,token_type,scopes,expires_at,updated_at')
      .eq('user_id', connection.user_id).eq('provider', 'patreon')
      .eq('provider_connection_id', connection.id).eq('provider_user_id', connection.provider_user_id)
      .maybeSingle();
    if (tokenError) throw tokenError;
    if (!saved?.access_token && !saved?.refresh_token) return reply('connect_required', 409);

    stage = 'audit';
    const { error: auditError } = await service.from('entitlement_audit_log').insert({
      user_id: connection.user_id,
      actor_user_id: user.id,
      action: 'patreon_admin_recheck',
      source: 'patreon',
      provider: 'patreon',
      details: { request_id: requestId, connection_id: connection.id },
    });
    if (auditError) throw auditError;

    let token = {
      access_token: saved.access_token || '',
      refresh_token: saved.refresh_token || '',
      token_type: saved.token_type || 'Bearer',
      scope: Array.isArray(saved.scopes) ? saved.scopes.join(' ') : '',
      expires_at: saved.expires_at || null,
    };
    const expires = Date.parse(token.expires_at || '');
    if (token.refresh_token && (!token.access_token || !Number.isFinite(expires) || expires < Date.now() + 5 * 60 * 1000)) {
      stage = 'token_refresh';
      const refreshed = await deps.refreshPatreonToken(token.refresh_token);
      token = { ...token, ...refreshed, refresh_token: refreshed.refresh_token || token.refresh_token };
      // Preserve a rotated refresh credential before the separate identity request.
      // Do not replace credentials if another sync or relink has already changed the row.
      stage = 'save_credentials';
      const { data: savedRefresh, error: saveError } = await service.from('provider_oauth_tokens').update({
        access_token: token.access_token,
        refresh_token: token.refresh_token,
        token_type: token.token_type,
        scopes: token.scope.split(/\s+/).filter(Boolean),
        expires_at: expiresAtFromToken(token),
        updated_at: new Date().toISOString(),
      }).eq('id', saved.id).eq('provider_connection_id', connection.id)
        .eq('provider_user_id', connection.provider_user_id).eq('updated_at', saved.updated_at)
        .select('id').maybeSingle();
      if (saveError || !savedRefresh) return reply('failed', 500);
    }

    stage = 'membership_lookup';
    const { grants } = await deps.syncPatreonEntitlements(service, connection.user_id, token, 'patreon_admin_sync', {
      expectedConnection: { id: connection.id, providerUserId: connection.provider_user_id, updatedAt: connection.updated_at },
      onStage: (next) => { stage = next; },
    });
    stage = 'complete';
    return reply(grants > 0 ? 'matched_tier' : 'no_matching_tier', 200);
  } catch (error) {
    if (stage === 'token_refresh' && error instanceof PatreonRefreshRejected) return reply('connect_required', 409);
    return reply('failed', stage === 'token_refresh' || stage === 'membership_lookup' ? 502 : 500);
  }
}
