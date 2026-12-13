import { json } from '../_shared/cors.ts';

type Relationship = { type?: string; id?: string };
type Resource = {
  type: string;
  id?: string;
  attributes?: Record<string, unknown>;
  relationships?: {
    user?: { data?: Relationship | null };
    currently_entitled_tiers?: { data?: Relationship[] };
  };
};
type Status = 'creator_not_configured' | 'creator_access_denied' | 'patreon_unavailable' | 'lookup_incomplete' | 'member_not_found';
type LookupResult = { status: Status } | {
  status: 'member_found';
  patron_status: string | null;
  last_charge_date: string | null;
  next_charge_date: string | null;
  tiers: Array<{ id: string; title: string | null; amount_cents: number | null }>;
};

function isoDate(value: unknown) {
  const time = typeof value === 'string' ? Date.parse(value) : NaN;
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
}

export async function lookupPatreonCampaignMember(
  campaignId: string,
  creatorAccessToken: string,
  patreonUserId: string,
  fetchPage: typeof fetch = fetch,
): Promise<LookupResult> {
  if (!/^\d+$/.test(campaignId) || !creatorAccessToken.trim()) return { status: 'creator_not_configured' };
  if (!/^\d+$/.test(patreonUserId)) return { status: 'lookup_incomplete' };
  const url = new URL(`https://www.patreon.com/api/oauth2/v2/campaigns/${campaignId}/members`);
  url.searchParams.set('include', 'user,currently_entitled_tiers');
  url.searchParams.set('fields[member]', 'patron_status,last_charge_date,next_charge_date');
  url.searchParams.set('fields[tier]', 'title,amount_cents');
  url.searchParams.set('page[count]', '100');
  const signal = AbortSignal.timeout(20000);
  const cursors = new Set<string>();
  let seen = 0;
  let incompleteIdentity = false;

  for (let page = 0; page < 40; page++) {
    let response: Response;
    try {
      response = await fetchPage(url, {
        headers: { Authorization: `Bearer ${creatorAccessToken}`, Accept: 'application/json' },
        signal,
        redirect: 'error',
      });
    } catch {
      return { status: 'patreon_unavailable' };
    }
    if (response.status === 401 || response.status === 403) return { status: 'creator_access_denied' };
    if (!response.ok) return { status: 'patreon_unavailable' };
    const payload = await response.json().catch(() => null);
    if (!Array.isArray(payload?.data)) return { status: 'lookup_incomplete' };
    const members: Resource[] = payload.data;
    seen += members.length;

    for (const member of members) {
      const linked = member?.relationships?.user?.data;
      if (member?.type !== 'member' || linked?.type !== 'user' || !linked.id) {
        incompleteIdentity = true;
        continue;
      }
      if (linked.id !== patreonUserId) continue;

      const tierRefs = member.relationships?.currently_entitled_tiers?.data;
      if (!Array.isArray(tierRefs) || tierRefs.some((tier) => tier?.type !== 'tier' || !/^\d+$/.test(tier.id || ''))) {
        return { status: 'lookup_incomplete' };
      }
      const included: Resource[] = Array.isArray(payload.included) ? payload.included : [];
      const tierData = new Map(included.filter((tier) => tier?.type === 'tier').map((tier) => [tier.id, tier.attributes]));
      const tiers = [...new Set(tierRefs.map((tier) => tier.id!))].map((id) => {
        const attrs = tierData.get(id);
        return {
          id,
          title: typeof attrs?.title === 'string' ? attrs.title.trim().slice(0, 100) || null : null,
          amount_cents: typeof attrs?.amount_cents === 'number' && Number.isSafeInteger(attrs.amount_cents) && attrs.amount_cents >= 0 ? attrs.amount_cents : null,
        };
      });
      const status = member.attributes?.patron_status;
      return {
        status: 'member_found',
        patron_status: typeof status === 'string' && ['active_patron', 'declined_patron', 'former_patron'].includes(status) ? status : null,
        last_charge_date: isoDate(member.attributes?.last_charge_date),
        next_charge_date: isoDate(member.attributes?.next_charge_date),
        tiers,
      };
    }

    let cursor: unknown = payload.meta?.pagination?.cursors?.next;
    if (!cursor && payload.links?.next) {
      try {
        const link = new URL(payload.links.next, url);
        if (!['https://www.patreon.com', 'https://api.patreon.com'].includes(link.origin) || link.pathname !== url.pathname) {
          return { status: 'lookup_incomplete' };
        }
        cursor = link.searchParams.get('page[cursor]');
        if (!cursor) return { status: 'lookup_incomplete' };
      } catch {
        return { status: 'lookup_incomplete' };
      }
    }
    if (!cursor) {
      const total = payload.meta?.pagination?.total;
      return { status: incompleteIdentity || (Number.isSafeInteger(total) && total > seen) ? 'lookup_incomplete' : 'member_not_found' };
    }
    if (typeof cursor !== 'string' || cursor.length > 2000 || cursors.has(cursor)) return { status: 'lookup_incomplete' };
    cursors.add(cursor);
    url.searchParams.set('page[cursor]', cursor);
  }
  return { status: 'lookup_incomplete' };
}

export async function handleAdminPatreonCreatorLookup(
  authorization: string,
  connectionId: unknown,
  caller: (authorization: string) => any,
  lookup: (providerUserId: string) => Promise<LookupResult>,
) {
  const request_id = crypto.randomUUID();
  const reply = (result: { status: string }, status: number) => {
    console.info('admin_patreon_creator_lookup', JSON.stringify({ status: result.status, request_id }));
    return json({ ...result, request_id }, { status, headers: { 'Cache-Control': 'no-store' } });
  };
  if (typeof connectionId !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(connectionId)) {
    return reply({ status: 'invalid_connection' }, 400);
  }
  if (!authorization) return reply({ status: 'unauthorized' }, 401);
  try {
    const db = caller(authorization);
    const { data: { user }, error: authError } = await db.auth.getUser();
    if (authError || !user || user.is_anonymous) return reply({ status: 'unauthorized' }, 401);
    const { data: admin, error: adminError } = await db.rpc('is_admin');
    if (adminError || admin !== true) return reply({ status: 'forbidden' }, 403);
    const { data: connection, error } = await db.from('provider_connections').select('provider_user_id')
      .eq('id', connectionId).eq('provider', 'patreon').eq('status', 'active').maybeSingle();
    if (error) throw error;
    if (!connection?.provider_user_id) return reply({ status: 'connection_not_found' }, 404);
    const result = await lookup(connection.provider_user_id);
    return reply(result, result.status === 'member_found' || result.status === 'member_not_found' ? 200 : 502);
  } catch {
    return reply({ status: 'lookup_failed' }, 500);
  }
}
