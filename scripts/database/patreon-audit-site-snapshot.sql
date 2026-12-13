\set ON_ERROR_STOP on
\pset format unaligned
\pset tuples_only on
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
WITH
links AS (
  SELECT user_id, provider_user_id, status, last_synced_at
  FROM public.provider_connections WHERE provider = 'patreon'
),
active_grants AS (
  SELECT e.user_id, e.provider, e.source, e.valid_until, e.metadata, t.tier_rank
  FROM public.user_entitlements e
  JOIN public.reader_access_tiers t ON t.id = e.tier_id
  WHERE e.status = 'active' AND t.is_active
    AND (e.valid_from IS NULL OR e.valid_from <= now())
    AND (e.valid_until IS NULL OR e.valid_until > now())
),
readers AS (
  SELECT l.provider_user_id, l.status AS connection_status, l.last_synced_at,
    (p.role = 'admin' OR o.user_id IS NOT NULL) AS excluded,
    coalesce(g.patreon_rank, 0) AS patreon_rank, coalesce(g.other_rank, 0) AS other_rank,
    g.patreon_valid_until,
    coalesce(g.paid_through, '[]'::jsonb) AS paid_through,
    EXISTS (
      SELECT FROM public.user_entitlements e
      WHERE e.user_id = l.user_id AND e.provider = 'patreon'
        AND lower(e.metadata->>'patreon_last_charge_status') = 'paid'
    ) AS historical_paid
  FROM links l
  JOIN public.profiles p ON p.id = l.user_id
  LEFT JOIN public.writer_test_account_tier_override o ON o.user_id = l.user_id
  LEFT JOIN LATERAL (
    SELECT max(a.tier_rank) FILTER (WHERE a.provider = 'patreon') AS patreon_rank,
      max(a.tier_rank) FILTER (WHERE a.provider IS DISTINCT FROM 'patreon') AS other_rank,
      max(a.valid_until) FILTER (WHERE a.provider = 'patreon') AS patreon_valid_until,
      jsonb_agg(jsonb_build_object('rank', a.tier_rank, 'valid_until', a.valid_until,
        'provider_paid_through', a.metadata->>'patreon_access_expires_at',
        'provider_period_end', a.metadata->>'patreon_period_ends_at',
        'provider_valid_until', a.metadata->>'provider_valid_until'))
        FILTER (WHERE a.provider = 'patreon') AS paid_through
    FROM active_grants a WHERE a.user_id = l.user_id
  ) g ON true
)
SELECT jsonb_build_object(
  'captured_at', now(),
  'readers', coalesce((SELECT jsonb_agg(to_jsonb(r)) FROM readers r), '[]'::jsonb),
  'mappings', coalesce((SELECT jsonb_object_agg(m.provider_tier_id, t.tier_rank)
    FROM public.provider_tier_mappings m JOIN public.reader_access_tiers t ON t.id = m.tier_id
    WHERE m.provider = 'patreon' AND m.is_active AND t.is_active), '{}'::jsonb),
  'orphan_patreon_grants', (SELECT count(DISTINCT a.user_id) FROM active_grants a
    WHERE a.provider = 'patreon' AND NOT EXISTS (SELECT FROM links l WHERE l.user_id = a.user_id))
);
ROLLBACK;
