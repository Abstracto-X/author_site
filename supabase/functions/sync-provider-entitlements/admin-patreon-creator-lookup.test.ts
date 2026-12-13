import { handleAdminPatreonCreatorLookup, lookupPatreonCampaignMember } from './admin-patreon-creator-lookup.ts';

const connectionId = '11111111-1111-4111-8111-111111111111';
const eq = (got: unknown, want: unknown) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`Expected ${JSON.stringify(want)}, got ${JSON.stringify(got)}`);
};
const member = (id: string, tiers: string[] = ['30']) => ({
  type: 'member',
  attributes: { patron_status: 'active_patron', last_charge_date: '2026-11-25T18:19:00Z' },
  relationships: {
    user: { data: { type: 'user', id } },
    currently_entitled_tiers: { data: tiers.map((tier) => ({ type: 'tier', id: tier })) },
  },
});

Deno.test('creator lookup paginates and matches the linked Patreon user ID, not the member ID', async () => {
  const urls: URL[] = [];
  const result = await lookupPatreonCampaignMember('123', 'creator-token-fixture', '456', async (input, init) => {
    const url = new URL(String(input));
    urls.push(url);
    eq(url.pathname, '/api/oauth2/v2/campaigns/123/members');
    eq(url.searchParams.get('include'), 'user,currently_entitled_tiers');
    eq(url.searchParams.has('fields[user]'), false);
    eq(new Headers(init?.headers).get('Authorization'), 'Bearer creator-token-fixture');
    return urls.length === 1
      ? Response.json({ data: [{ ...member('789'), id: '456' }], meta: { pagination: { cursors: { next: 'page-2' } } } })
      : Response.json({ data: [member('456')], included: [
        { type: 'tier', id: '30', attributes: { title: 'Resident Nemesis', amount_cents: 1000 } },
      ] });
  });
  eq(urls[1].searchParams.get('page[cursor]'), 'page-2');
  eq(result, {
    status: 'member_found', patron_status: 'active_patron',
    last_charge_date: '2026-11-25T18:19:00.000Z', next_charge_date: null,
    tiers: [{ id: '30', title: 'Resident Nemesis', amount_cents: 1000 }],
  });
});

Deno.test('creator errors and incomplete data are not mistaken for expired membership', async () => {
  for (const [response, status] of [
    [Response.json({ error: 'private content' }, { status: 401 }), 'creator_access_denied'],
    [Response.json({}, { status: 429 }), 'patreon_unavailable'],
    [Response.json({ data: [], meta: { pagination: { total: 500 } } }), 'lookup_incomplete'],
    [Response.json({ data: [{ type: 'member', relationships: { user: { data: { id: '456', type: 'user' } } } }] }), 'lookup_incomplete'],
    [Response.json({ data: [member('789')] }), 'member_not_found'],
    [Response.json({ data: [member('456', [])] }), 'member_found'],
  ] as const) {
    const result = await lookupPatreonCampaignMember('123', 'creator-token-fixture', '456', async () => response);
    eq(result.status, status);
    eq(JSON.stringify(result).includes('private content'), false);
  }
});

Deno.test('pagination never sends the creator token to a URL supplied by Patreon', async () => {
  let calls = 0;
  const result = await lookupPatreonCampaignMember('123', 'creator-token-fixture', '456', async () => {
    calls++;
    return Response.json({ data: [], links: { next: 'https://example.invalid/?page%5Bcursor%5D=x' } });
  });
  eq(calls, 1);
  eq(result.status, 'lookup_incomplete');
});

Deno.test('creator lookup requires admin and only reads the selected active connection', async () => {
  let allowed = false;
  const reads: unknown[] = [];
  const db = {
    auth: { getUser: () => ({ data: { user: { id: 'admin-fixture' } } }) },
    rpc: (name: string) => { eq(name, 'is_admin'); return { data: allowed }; },
    from: (table: string) => {
      reads.push(table);
      const q = {
        select: (fields: string) => { eq(fields, 'provider_user_id'); return q; },
        eq: (key: string, value: string) => { reads.push([key, value]); return q; },
        maybeSingle: () => ({ data: { provider_user_id: '456' } }),
      };
      return q;
    },
  };
  const lookup = async (userId: string) => {
    reads.push(['patreon', userId]);
    return { status: 'member_not_found' as const };
  };
  const denied = await handleAdminPatreonCreatorLookup('Bearer fixture', connectionId, () => db, lookup);
  eq(denied.status, 403);
  eq(reads, []);
  allowed = true;
  const result = await handleAdminPatreonCreatorLookup('Bearer fixture', connectionId, () => db, lookup);
  eq(result.status, 200);
  eq((await result.json()).status, 'member_not_found');
  eq(reads, ['provider_connections', ['id', connectionId], ['provider', 'patreon'], ['status', 'active'], ['patreon', '456']]);
});
