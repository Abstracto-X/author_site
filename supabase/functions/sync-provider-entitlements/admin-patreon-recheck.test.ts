import { handleAdminPatreonRecheck } from './admin-patreon-recheck.ts';
import { PatreonRefreshRejected, refreshPatreonToken, syncPatreonEntitlements } from '../_shared/patreon.ts';

const id = '11111111-1111-4111-8111-111111111111';
const eq = (got: unknown, want: unknown) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) {
    throw new Error(`Expected ${JSON.stringify(want)}, got ${JSON.stringify(got)}`);
  }
};

function fixture(options: { admin?: boolean; signedIn?: boolean; linked?: boolean; stage?: 'refresh' | 'rejected' | 'identity'; audited?: boolean; credentialsChanged?: boolean } = {}) {
  const calls: unknown[] = [];
  const deps = {
    caller: () => ({
      auth: { getUser: () => ({ data: { user: options.signedIn === false ? null : { id: 'operator' } } }) },
      rpc: (name: string) => {
        eq(name, 'is_admin');
        return { data: options.admin !== false };
      },
    }),
    service: () => {
      calls.push('service');
      return {
        from(table: string) {
          const filters: Record<string, string> = {};
          let patch: unknown;
          const query = {
            select: (_columns: string) => query,
            update: (values: unknown) => { patch = values; return query; },
            eq: (key: string, value: string) => { filters[key] = value; return query; },
            maybeSingle: () => {
              if (patch) {
                calls.push(['checkpoint', filters, patch]);
                return { data: options.credentialsChanged ? null : { id: 'token-row' } };
              }
              calls.push([table, filters]);
              if (table === 'provider_connections') {
                return { data: options.linked === false ? null : { id, user_id: 'reader', provider_user_id: 'patron', updated_at: 'connection-version' } };
              }
              return { data: { id: 'token-row', updated_at: 'token-version', access_token: 'old', refresh_token: 'saved', expires_at: '2000-01-01T00:00:00Z', scopes: [] } };
            },
            insert: (record: unknown) => {
              calls.push([table, record]);
              return { error: options.audited === false ? { message: 'private audit error' } : null };
            },
          };
          return query;
        },
      };
    },
    refreshPatreonToken: (async (token: string) => {
      calls.push(['refresh', token]);
      if (options.stage === 'refresh') throw new Error('private upstream error');
      if (options.stage === 'rejected') throw new PatreonRefreshRejected('private rejection');
      return { access_token: 'fresh', refresh_token: 'rotated' };
    }) as typeof refreshPatreonToken,
    syncPatreonEntitlements: (async (_db: unknown, target: string, token: { access_token: string }, action: string, context: { expectedConnection: unknown; onStage: (stage: 'membership_lookup') => void }) => {
      calls.push(['sync', target, token.access_token, action, context.expectedConnection]);
      context.onStage('membership_lookup');
      if (options.stage === 'identity') throw new Error('private credential material');
      return { grants: 1 };
    }) as unknown as typeof syncPatreonEntitlements,
  };
  return { calls, deps };
}

Deno.test('non-admin and unauthenticated callers never reach the service client', async () => {
  for (const [options, status] of [[{ admin: false }, 403], [{ signedIn: false }, 401]] as const) {
    const { calls, deps } = fixture(options);
    eq((await handleAdminPatreonRecheck('Bearer session', id, deps)).status, status);
    eq(calls, []);
  }
});

Deno.test('malformed or stale connection cannot reach credentials or mutations', async () => {
  const { calls, deps } = fixture({ linked: false });
  eq((await handleAdminPatreonRecheck('Bearer session', 'bad', deps)).status, 400);
  eq(calls, []);
  eq((await handleAdminPatreonRecheck('Bearer session', id, deps)).status, 404);
  eq(calls, ['service', ['provider_connections', { id, provider: 'patreon', status: 'active' }]]);
});

Deno.test('operator is audited before a retry scoped to the selected stored connection', async () => {
  const { calls, deps } = fixture();
  const res = await handleAdminPatreonRecheck('Bearer session', id, deps);
  const body = await res.json();
  eq(res.status, 200);
  eq(body.status, 'matched_tier');
  const audit = (calls[3] as [string, Record<string, unknown>]);
  eq(audit[0], 'entitlement_audit_log');
  eq(audit[1].actor_user_id, 'operator');
  eq(audit[1].user_id, 'reader');
  eq(audit[1].details, { request_id: body.request_id, connection_id: id });
  eq(calls[2], ['provider_oauth_tokens', { user_id: 'reader', provider: 'patreon', provider_connection_id: id, provider_user_id: 'patron' }]);
  eq(calls[4], ['refresh', 'saved']);
  eq((calls[5] as unknown[]).slice(0, 2), ['checkpoint', { id: 'token-row', provider_connection_id: id, provider_user_id: 'patron', updated_at: 'token-version' }]);
  eq((calls[5] as [string, unknown, Record<string, unknown>])[2].refresh_token, 'rotated');
  eq(calls[6], ['sync', 'reader', 'fresh', 'patreon_admin_sync', { id, providerUserId: 'patron', updatedAt: 'connection-version' }]);
});

Deno.test('provider failures report the failed stage without returning the original error', async () => {
  for (const [stage, expected] of [['refresh', 'token_refresh'], ['identity', 'membership_lookup']] as const) {
    const { deps } = fixture({ stage });
    const res = await handleAdminPatreonRecheck('Bearer session', id, deps);
    const body = await res.json();
    eq(res.status, 502);
    eq(body.stage, expected);
    eq(body.status, 'failed');
    eq(Object.keys(body).sort(), ['request_id', 'stage', 'status']);
  }
});

Deno.test('failed audit prevents Patreon calls', async () => {
  const { calls, deps } = fixture({ audited: false });
  const res = await handleAdminPatreonRecheck('Bearer session', id, deps);
  eq(res.status, 500);
  eq((await res.json()).stage, 'audit');
  eq(calls.length, 4);
});

Deno.test('a replaced credential stops the admin sync before lookup or access writes', async () => {
  const { calls, deps } = fixture({ credentialsChanged: true });
  const res = await handleAdminPatreonRecheck('Bearer session', id, deps);
  eq(res.status, 500);
  eq((await res.json()).stage, 'save_credentials');
  eq(calls.length, 6);
});

Deno.test('explicit refresh rejection is distinct from an upstream failure', async () => {
  const { calls, deps } = fixture({ stage: 'rejected' });
  const res = await handleAdminPatreonRecheck('Bearer session', id, deps);
  const body = await res.json();
  eq(res.status, 409);
  eq(body.status, 'connect_required');
  eq(body.stage, 'token_refresh');
  eq(calls.length, 5);
});

Deno.test('Patreon identity mismatch cannot touch connection, token, or entitlement rows', async () => {
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = () => Promise.resolve(Response.json({ data: { id: 'different-patron', type: 'user', attributes: {} } }));
    const stages: string[] = [];
    let failed = false;
    try {
      await syncPatreonEntitlements({ from: () => { throw new Error('unexpected database call'); } }, 'reader', {
        access_token: 'fixture-only',
      }, 'patreon_admin_sync', {
        expectedConnection: { id, providerUserId: 'patron', updatedAt: 'connection-version' },
        onStage: (stage) => stages.push(stage),
      });
    } catch (error) {
      eq((error as Error).message, 'Patreon identity did not match the selected connection.');
      failed = true;
    }
    eq(failed, true);
    eq(stages, ['membership_lookup']);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

Deno.test('a stale connection update cannot fall back to upsert or reach entitlements', async () => {
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = () => Promise.resolve(Response.json({ data: { id: 'patron', type: 'user', attributes: {} } }));
    const filters: Record<string, string> = {};
    const tables: string[] = [];
    const stale = new Error('connection write returned no row');
    const query = {
      update: () => query,
      eq: (key: string, value: string) => { filters[key] = value; return query; },
      select: () => query,
      single: () => ({ data: null, error: stale }),
    };
    let failed = false;
    try {
      await syncPatreonEntitlements({ from: (table: string) => { tables.push(table); return query; } },
        'reader', { access_token: 'fixture-only' }, 'patreon_admin_sync',
        { expectedConnection: { id, providerUserId: 'patron', updatedAt: 'connection-version' } });
    } catch (error) {
      if (error !== stale) throw error;
      failed = true;
    }
    eq(failed, true);
    eq(tables, ['provider_connections']);
    eq(filters, { id, user_id: 'reader', provider: 'patreon', provider_user_id: 'patron', status: 'active', updated_at: 'connection-version' });
  } finally {
    globalThis.fetch = originalFetch;
  }
});
