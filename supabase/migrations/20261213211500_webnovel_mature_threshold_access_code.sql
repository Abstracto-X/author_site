-- Webnovel Mature-Threshold Access Code & Hosted is_nsfw Gating
-- Independent of Patreon Phase 4 entitlement reconciler migrations.
-- Review and apply manually in Supabase SQL Editor as site owner.

BEGIN;

-- 1. Seed rank-5 lifetime access-code tier (no Patreon/Boosty provider mappings)
INSERT INTO public.reader_access_tiers (slug, name, description, tier_rank, is_active)
VALUES (
  'webnovel-pass',
  'Mature Access Pass',
  'Lifetime access-code pass for hosted mature chapters up to each story''s Webnovel threshold.',
  5,
  TRUE
)
ON CONFLICT (slug) DO UPDATE
SET tier_rank = EXCLUDED.tier_rank,
    is_active = EXCLUDED.is_active,
    updated_at = NOW();

-- 2. Dynamic story-level mature chapter threshold
ALTER TABLE public.stories
  ADD COLUMN IF NOT EXISTS mature_code_max_chapter INTEGER NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'stories_mature_code_max_chapter_check'
      AND conrelid = 'public.stories'::regclass
  ) THEN
    ALTER TABLE public.stories
      ADD CONSTRAINT stories_mature_code_max_chapter_check
      CHECK (mature_code_max_chapter >= 0);
  END IF;
END;
$$;

-- 3. Active tier-rank helper (honors writer_test_account_tier_override)
CREATE OR REPLACE FUNCTION public.has_active_tier_rank(target_user_id uuid, min_rank integer)
RETURNS boolean
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  override_tier_id uuid;
BEGIN
  IF target_user_id IS NULL THEN
    RETURN FALSE;
  END IF;

  SELECT o.tier_id INTO override_tier_id
  FROM public.writer_test_account_tier_override o
  WHERE o.user_id = target_user_id;

  IF FOUND THEN
    RETURN EXISTS (
      SELECT 1
      FROM public.reader_access_tiers held
      WHERE held.id = override_tier_id
        AND held.is_active = TRUE
        AND held.tier_rank >= min_rank
    );
  END IF;

  RETURN EXISTS (
    SELECT 1
    FROM public.user_entitlements ue
    JOIN public.reader_access_tiers held ON held.id = ue.tier_id
    WHERE ue.user_id = target_user_id
      AND ue.status = 'active'
      AND (ue.valid_from IS NULL OR ue.valid_from <= NOW())
      AND (ue.valid_until IS NULL OR ue.valid_until > NOW())
      AND held.is_active = TRUE
      AND held.tier_rank >= min_rank
  );
END;
$function$;

-- 4. Keep mature character gallery paid-only (tier_rank >= 10), preserving test override
CREATE OR REPLACE FUNCTION public.has_active_gallery_subscription()
RETURNS boolean
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  override_tier_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN FALSE;
  END IF;

  SELECT o.tier_id INTO override_tier_id
  FROM public.writer_test_account_tier_override o
  WHERE o.user_id = auth.uid();

  IF FOUND THEN
    RETURN EXISTS (
      SELECT 1
      FROM public.reader_access_tiers t
      WHERE t.id = override_tier_id
        AND t.is_active = TRUE
        AND t.tier_rank >= 10
    );
  END IF;

  RETURN EXISTS (
    SELECT 1
    FROM public.user_entitlements ue
    JOIN public.reader_access_tiers t ON t.id = ue.tier_id
    WHERE ue.user_id = auth.uid()
      AND ue.status = 'active'
      AND (ue.valid_from IS NULL OR ue.valid_from <= NOW())
      AND (ue.valid_until IS NULL OR ue.valid_until > NOW())
      AND t.is_active = TRUE
      AND t.tier_rank >= 10
  );
END;
$function$;

-- 5. Never treat is_nsfw = true chapters as publicly readable
CREATE OR REPLACE FUNCTION public.chapter_is_public(chapter_row public.chapters)
RETURNS boolean
LANGUAGE sql
STABLE
AS $function$
  SELECT chapter_row.is_published = TRUE
     AND COALESCE(chapter_row.is_nsfw, FALSE) = FALSE
     AND (
          chapter_row.required_tier_id IS NULL
          OR (chapter_row.public_release_at IS NOT NULL AND chapter_row.public_release_at <= NOW())
     );
$function$;

-- 6. Unified chapter read authorization helper
CREATE OR REPLACE FUNCTION public.can_user_read_chapter(
  target_user_id uuid,
  chapter_row public.chapters,
  story_mature_max integer
)
RETURNS boolean
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF target_user_id IS NOT NULL
     AND target_user_id = auth.uid()
     AND public.is_admin() THEN
    RETURN TRUE;
  END IF;

  IF chapter_row.is_published IS NOT TRUE THEN
    RETURN FALSE;
  END IF;

  IF COALESCE(chapter_row.is_nsfw, FALSE) = FALSE THEN
    RETURN public.chapter_is_public(chapter_row)
      OR (
        target_user_id IS NOT NULL
        AND public.has_active_entitlement(target_user_id, chapter_row.required_tier_id)
      );
  END IF;

  -- Mature (is_nsfw = true) chapters always require an authenticated user
  IF target_user_id IS NULL THEN
    RETURN FALSE;
  END IF;

  -- Within dynamic story threshold: rank >= 5 (Webnovel access code + all paid tiers)
  IF COALESCE(story_mature_max, 0) > 0
     AND chapter_row.chapter_order <= story_mature_max THEN
    RETURN public.has_active_tier_rank(target_user_id, 5);
  END IF;

  -- Above dynamic story threshold: require explicit paid tier, otherwise fail closed
  IF EXISTS (
    SELECT 1 FROM public.reader_access_tiers t
    WHERE t.id = chapter_row.required_tier_id AND t.is_active AND t.tier_rank >= 10
  ) THEN
    RETURN public.has_active_entitlement(target_user_id, chapter_row.required_tier_id);
  END IF;

  RETURN FALSE;
END;
$function$;

-- 7. Update chapters RLS policies to prevent PostgREST leaks of is_nsfw prose
DROP POLICY IF EXISTS chapters_public_free_select ON public.chapters;
CREATE POLICY chapters_public_free_select ON public.chapters
  FOR SELECT TO public
  USING (
    is_published = TRUE
    AND COALESCE(is_nsfw, FALSE) = FALSE
    AND (
      required_tier_id IS NULL
      OR (public_release_at IS NOT NULL AND public_release_at <= NOW())
    )
    AND EXISTS (
      SELECT 1
      FROM public.stories s
      WHERE s.id = chapters.story_id
        AND s.is_published = TRUE
    )
  );

DROP POLICY IF EXISTS chapters_entitled_select ON public.chapters;
CREATE POLICY chapters_entitled_select ON public.chapters
  FOR SELECT TO public
  USING (
    is_published = TRUE
    AND auth.uid() IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.stories s
      WHERE s.id = chapters.story_id
        AND s.is_published = TRUE
        AND public.can_user_read_chapter(auth.uid(), chapters, s.mature_code_max_chapter)
    )
  );

-- 8. Update get_chapter_catalog RPC with hosted mature threshold gating
CREATE OR REPLACE FUNCTION public.get_chapter_catalog(target_story_id uuid)
RETURNS TABLE(
  id uuid,
  story_id uuid,
  title text,
  chapter_order integer,
  word_count integer,
  preview_text text,
  required_tier_id uuid,
  required_tier_name text,
  required_tier_slug text,
  required_tier_rank integer,
  public_release_at timestamp with time zone,
  access_state text,
  can_read boolean,
  created_at timestamp with time zone,
  updated_at timestamp with time zone,
  is_nsfw boolean,
  external_url text,
  views integer
)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT
    c.id,
    c.story_id,
    c.title,
    c.chapter_order,
    c.word_count,
    CASE WHEN c.is_nsfw THEN NULL ELSE c.preview_text END AS preview_text,
    c.required_tier_id,
    t.name AS required_tier_name,
    t.slug AS required_tier_slug,
    t.tier_rank AS required_tier_rank,
    c.public_release_at,
    CASE
      WHEN COALESCE(c.is_nsfw, FALSE) = TRUE THEN
        CASE
          WHEN public.can_user_read_chapter(auth.uid(), c, s.mature_code_max_chapter) THEN 'unlocked'
          WHEN COALESCE(s.mature_code_max_chapter, 0) > 0 AND c.chapter_order <= s.mature_code_max_chapter THEN 'locked_mature_code'
          ELSE 'locked_tier'
        END
      WHEN public.chapter_is_public(c) THEN 'free'
      WHEN auth.uid() IS NULL THEN 'locked_tier'
      WHEN public.can_user_read_chapter(auth.uid(), c, s.mature_code_max_chapter) THEN 'unlocked'
      WHEN c.public_release_at IS NOT NULL AND c.public_release_at > NOW() THEN 'early_access'
      ELSE 'locked_tier'
    END AS access_state,
    public.can_user_read_chapter(auth.uid(), c, s.mature_code_max_chapter) AS can_read,
    c.created_at,
    c.updated_at,
    c.is_nsfw,
    CASE WHEN c.is_nsfw THEN NULL ELSE c.external_url END AS external_url,
    COALESCE(c.views, 0) AS views
  FROM public.chapters c
  LEFT JOIN public.reader_access_tiers t ON t.id = c.required_tier_id
  JOIN public.stories s ON s.id = c.story_id
  WHERE c.story_id = target_story_id
    AND c.is_published = TRUE
    AND s.is_published = TRUE
  ORDER BY c.chapter_order;
$function$;

-- 9. Update get_reader_chapter RPC to return hosted prose for authorized is_nsfw readers
CREATE OR REPLACE FUNCTION public.get_reader_chapter(target_chapter_id uuid)
RETURNS TABLE(
  id uuid,
  story_id uuid,
  title text,
  content text,
  chapter_order integer,
  word_count integer,
  preview_text text,
  required_tier_id uuid,
  required_tier_name text,
  access_state text,
  can_read boolean,
  created_at timestamp with time zone,
  updated_at timestamp with time zone,
  is_nsfw boolean,
  external_url text,
  views integer
)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  RETURN QUERY
  SELECT
    c.id,
    c.story_id,
    c.title,
    CASE
      WHEN public.can_user_read_chapter(auth.uid(), c, s.mature_code_max_chapter) THEN c.content
      ELSE NULL
    END AS content,
    c.chapter_order,
    c.word_count,
    CASE WHEN c.is_nsfw THEN NULL ELSE c.preview_text END AS preview_text,
    c.required_tier_id,
    t.name AS required_tier_name,
    CASE
      WHEN COALESCE(c.is_nsfw, FALSE) = TRUE THEN
        CASE
          WHEN public.can_user_read_chapter(auth.uid(), c, s.mature_code_max_chapter) THEN 'unlocked'
          WHEN COALESCE(s.mature_code_max_chapter, 0) > 0 AND c.chapter_order <= s.mature_code_max_chapter THEN 'locked_mature_code'
          ELSE 'locked_tier'
        END
      WHEN public.chapter_is_public(c) THEN 'free'
      WHEN auth.uid() IS NULL THEN 'locked_tier'
      WHEN public.can_user_read_chapter(auth.uid(), c, s.mature_code_max_chapter) THEN 'unlocked'
      WHEN c.public_release_at IS NOT NULL AND c.public_release_at > NOW() THEN 'early_access'
      ELSE 'locked_tier'
    END AS access_state,
    public.can_user_read_chapter(auth.uid(), c, s.mature_code_max_chapter) AS can_read,
    c.created_at,
    c.updated_at,
    c.is_nsfw,
    CASE WHEN c.is_nsfw THEN NULL ELSE c.external_url END AS external_url,
    COALESCE(c.views, 0) AS views
  FROM public.chapters c
  LEFT JOIN public.reader_access_tiers t ON t.id = c.required_tier_id
  JOIN public.stories s ON s.id = c.story_id
  WHERE c.id = target_chapter_id
    AND c.is_published = TRUE
    AND s.is_published = TRUE;
END;
$function$;

-- 10. Guard chapter publish notifications so is_nsfw chapters never mis-target unentitled readers
CREATE OR REPLACE FUNCTION public.enqueue_chapter_publish_notifications()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  story_row public.stories%ROWTYPE;
  required_rank integer := 0;
  notification_row public.reader_notifications%ROWTYPE;
  reader record;
  chapter_url text;
BEGIN
  IF NEW.is_published IS NOT TRUE THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE'
     AND COALESCE(OLD.is_published, FALSE) IS TRUE
     AND OLD.title IS NOT DISTINCT FROM NEW.title
     AND OLD.required_tier_id IS NOT DISTINCT FROM NEW.required_tier_id THEN
    RETURN NEW;
  END IF;

  SELECT * INTO story_row FROM public.stories WHERE id = NEW.story_id AND is_published = TRUE;
  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  IF COALESCE(NEW.is_nsfw, FALSE) = TRUE THEN
    IF COALESCE(story_row.mature_code_max_chapter, 0) > 0
       AND NEW.chapter_order <= story_row.mature_code_max_chapter THEN
      required_rank := 5;
    ELSIF NEW.required_tier_id IS NOT NULL THEN
      SELECT COALESCE(tier_rank, 0) INTO required_rank
      FROM public.reader_access_tiers
      WHERE id = NEW.required_tier_id;
    ELSE
      required_rank := 999999;
    END IF;
  ELSIF NEW.required_tier_id IS NOT NULL THEN
    SELECT COALESCE(tier_rank, 0) INTO required_rank
    FROM public.reader_access_tiers
    WHERE id = NEW.required_tier_id;
  END IF;

  chapter_url := '#/read/' || NEW.id::text;

  FOR reader IN
    SELECT
      p.id AS user_id,
      p.role,
      u.email,
      COALESCE(pref.browser_enabled, TRUE) AS browser_enabled,
      COALESCE(pref.email_enabled, TRUE) AS email_enabled,
      COALESCE(pref.new_chapters_enabled, TRUE) AS new_chapters_enabled,
      COALESCE(pref.minimum_tier_rank, 0) AS minimum_tier_rank
    FROM public.profiles p
    LEFT JOIN public.reader_notification_preferences pref ON pref.user_id = p.id
    LEFT JOIN auth.users u ON u.id = p.id
    WHERE COALESCE(pref.new_chapters_enabled, TRUE) = TRUE
      AND COALESCE(pref.minimum_tier_rank, 0) <= required_rank
      AND (
        p.role = 'admin'
        OR public.can_user_read_chapter(p.id, NEW, story_row.mature_code_max_chapter)
      )
  LOOP
    INSERT INTO public.reader_notifications(
      user_id, story_id, chapter_id, notification_type, title, body, url,
      required_tier_id, required_tier_rank, metadata
    )
    VALUES (
      reader.user_id,
      NEW.story_id,
      NEW.id,
      'chapter',
      'New chapter: ' || NEW.title,
      story_row.title || ' has a new chapter ready for your access tier.',
      chapter_url,
      NEW.required_tier_id,
      required_rank,
      jsonb_build_object('story_slug', story_row.slug, 'chapter_order', NEW.chapter_order)
    )
    ON CONFLICT (user_id, chapter_id, notification_type) DO UPDATE
    SET title = EXCLUDED.title,
        body = EXCLUDED.body,
        url = EXCLUDED.url,
        required_tier_id = EXCLUDED.required_tier_id,
        required_tier_rank = EXCLUDED.required_tier_rank,
        metadata = EXCLUDED.metadata
    RETURNING * INTO notification_row;

    IF reader.email_enabled AND reader.email IS NOT NULL AND position('@' in reader.email) > 1 THEN
      INSERT INTO public.reader_email_queue(notification_id, user_id, to_email, subject, body)
      VALUES (
        notification_row.id,
        reader.user_id,
        reader.email,
        notification_row.title,
        notification_row.body || E'\n\nOpen: ' || chapter_url
      )
      ON CONFLICT (notification_id, user_id) DO UPDATE
      SET to_email = EXCLUDED.to_email,
          subject = EXCLUDED.subject,
          body = EXCLUDED.body,
          status = CASE WHEN public.reader_email_queue.status = 'sent' THEN public.reader_email_queue.status ELSE 'queued' END,
          error = NULL;
    END IF;
  END LOOP;

  RETURN NEW;
END;
$function$;

-- Extend the existing admin-only test account selector.
CREATE OR REPLACE FUNCTION public.set_writer_test_account_tier(selected_slug text)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  test_user_id constant uuid := '56ea0e7f-b744-4b5f-af6f-134eb167625f';
  normalized_slug text := lower(btrim(selected_slug));
  selected_tier_id uuid;
  previous_slug text;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Admin privileges required.' USING ERRCODE = '42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = test_user_id) THEN
    RAISE EXCEPTION 'Testing account not found.';
  END IF;

  SELECT COALESCE(t.slug, 'free') INTO previous_slug
  FROM public.writer_test_account_tier_override o
  LEFT JOIN public.reader_access_tiers t ON t.id = o.tier_id
  WHERE o.user_id = test_user_id;

  IF selected_slug IS NULL THEN
    DELETE FROM public.writer_test_account_tier_override WHERE user_id = test_user_id;
  ELSE
    IF normalized_slug NOT IN ('free', 'webnovel-pass', 'resident-licker', 'resident-tyrant', 'resident-nemesis', 'resident-evil') THEN
      RAISE EXCEPTION 'Unsupported testing tier.';
    END IF;
    IF normalized_slug <> 'free' THEN
      SELECT t.id INTO selected_tier_id FROM public.reader_access_tiers t
      WHERE t.slug = normalized_slug AND t.is_active = true;
      IF selected_tier_id IS NULL THEN RAISE EXCEPTION 'Selected tier is unavailable.'; END IF;
    END IF;
    INSERT INTO public.writer_test_account_tier_override (user_id, tier_id, updated_by, updated_at)
    VALUES (test_user_id, selected_tier_id, auth.uid(), now())
    ON CONFLICT (user_id) DO UPDATE
      SET tier_id = EXCLUDED.tier_id, updated_by = EXCLUDED.updated_by, updated_at = EXCLUDED.updated_at;
  END IF;

  INSERT INTO public.entitlement_audit_log (user_id, actor_user_id, action, source, details)
  VALUES (test_user_id, auth.uid(),
          CASE WHEN selected_slug IS NULL THEN 'test_tier_override_restored' ELSE 'test_tier_override_set' END,
          'manual',
          jsonb_build_object('previous_override_slug', previous_slug,
                             'selected_slug', normalized_slug));

  RETURN public.get_writer_test_account_tier();
END;
$$;

REVOKE ALL ON FUNCTION public.set_writer_test_account_tier(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_writer_test_account_tier(text) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
