-- Owner review only. Do not apply via ai_editor.
-- Additive read-only RPC for inline chapter embeds to resolve specific published
-- media posts by UUID even when they are older than the latest feed page.
-- Mirrors public.get_media_post_feed entitlement and redaction rules exactly.

BEGIN;

CREATE OR REPLACE FUNCTION public.get_media_posts_by_ids(
  p_ids uuid[]
)
RETURNS TABLE (
  id uuid,
  story_id uuid,
  slug text,
  title text,
  caption text,
  required_tier_id uuid,
  required_tier_name text,
  required_tier_slug text,
  is_nsfw boolean,
  is_published boolean,
  published_at timestamptz,
  tags text[],
  like_count bigint,
  user_liked boolean,
  comment_count bigint,
  items jsonb
)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_anon boolean := COALESCE((auth.jwt()->>'is_anonymous')::boolean, false);
  v_admin boolean := (NOT v_is_anon) AND public.is_admin();
  v_ids uuid[] := COALESCE(p_ids[1:20], ARRAY[]::uuid[]);
BEGIN
  IF array_length(v_ids, 1) IS NULL THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    mp.id,
    mp.story_id,
    mp.slug,
    mp.title,
    mp.caption,
    mp.required_tier_id,
    t.name AS required_tier_name,
    t.slug AS required_tier_slug,
    mp.is_nsfw,
    mp.is_published,
    mp.published_at,
    mp.tags,
    (SELECT count(*) FROM public.media_post_likes mpl WHERE mpl.post_id = mp.id) AS like_count,
    (v_uid IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.media_post_likes mpl WHERE mpl.post_id = mp.id AND mpl.user_id = v_uid
    )) AS user_liked,
    (SELECT count(*) FROM public.comments c WHERE c.target_type = 'media_post' AND c.target_id = mp.id) AS comment_count,
    COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', it.id,
          'media_type', it.media_type,
          'access_mode', it.access_mode,
          'studio_private', it.studio_audience IS NOT NULL,
          'content_label', it.content_label,
          'audience', it.studio_audience,
          'required_tier_id', effective.tier_id,
          'required_tier_name', it_tier.name,
          'locked', NOT it_can.allowed,
          'media_url', CASE WHEN it_can.allowed THEN it.media_url ELSE NULL END,
          'poster_url', CASE WHEN it_can.allowed THEN it.poster_url ELSE NULL END,
          'blur_thumb_url', CASE
            WHEN it_can.allowed THEN it.blur_thumb_url
            WHEN it.access_mode = 'blur_teaser' THEN it.blur_thumb_url
            ELSE NULL
          END,
          'width', it.width,
          'height', it.height,
          'duration_seconds', it.duration_seconds,
          'sort_order', it.sort_order,
          'show_in_strip', it.show_in_strip
        )
        ORDER BY it.sort_order ASC, it.created_at ASC
      )
      FROM public.media_post_items it
      CROSS JOIN LATERAL (
        SELECT CASE WHEN it.has_tier_override THEN it.required_tier_id ELSE mp.required_tier_id END AS tier_id
      ) effective
      LEFT JOIN public.reader_access_tiers it_tier ON it_tier.id = effective.tier_id
      CROSS JOIN LATERAL (
        SELECT (
          v_admin
          OR CASE WHEN it.studio_audience IS NOT NULL THEN public.studio_media_audience_allows(it.studio_audience, effective.tier_id)
             ELSE it.access_mode = 'public' END
          OR (
            NOT v_is_anon
            AND v_uid IS NOT NULL
            AND it.studio_audience IS NULL AND COALESCE(it_tier.is_active, false)
            AND COALESCE(public.has_active_entitlement(v_uid, effective.tier_id), false)
          )
        ) AS allowed
      ) it_can
      WHERE it.post_id = mp.id
    ), '[]'::jsonb) AS items
  FROM public.media_posts mp
  LEFT JOIN public.reader_access_tiers t ON t.id = mp.required_tier_id
  WHERE mp.is_published = true
    AND (NOT mp.studio_managed OR public.studio_media_story_published(mp.story_id))
    AND mp.id = ANY(v_ids)
  ORDER BY COALESCE(mp.published_at, mp.created_at) DESC, mp.created_at DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.get_media_posts_by_ids(uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_media_posts_by_ids(uuid[]) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
