-- Companion Rollback for Phase 1 (20261221230000_chapter_access_canonical_ordering.sql)
-- Restores saved chapter_access_migration_backup values, stories.mature_code_max_chapter,
-- legacy member tier active status, ON DELETE SET NULL FK, and prior cutoff-based RPCs/RLS.
-- Executes inside a single atomic transaction (<30s recovery).

BEGIN;

SET LOCAL app.suppress_chapter_notifications = 'on';
SET LOCAL app.allow_chapter_access_write = 'on';

DO $$
BEGIN
  IF to_regclass('public.chapter_access_migration_backup') IS NULL THEN
    RAISE EXCEPTION 'Rollback aborted: public.chapter_access_migration_backup does not exist.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.chapter_access_migration_backup) THEN
    RAISE EXCEPTION 'Rollback aborted: public.chapter_access_migration_backup is empty.';
  END IF;
END;
$$;

-- 1. Drop Phase 1/2 chapter triggers & NSFW floor invariants so pre-migration rows (e.g. NULL-tier NSFW Ch 93)
--    can restore and legacy admin/writer publish/tier edits work again if rolling back after Migration 2
DROP TRIGGER IF EXISTS trg_guard_chapter_access_writes ON public.chapters;
DROP TRIGGER IF EXISTS trg_validate_chapter_tier_invariants ON public.chapters;
ALTER TABLE public.chapters
  DROP CONSTRAINT IF EXISTS chapters_nsfw_requires_tier_chk;

ALTER TABLE public.chapters
  DROP CONSTRAINT IF EXISTS chapters_required_tier_id_fkey;
ALTER TABLE public.chapters
  ADD CONSTRAINT chapters_required_tier_id_fkey
  FOREIGN KEY (required_tier_id)
  REFERENCES public.reader_access_tiers(id)
  ON DELETE SET NULL;

-- 2. Reactivate legacy `member` tier if it existed
UPDATE public.reader_access_tiers
SET is_active = TRUE,
    updated_at = NOW()
WHERE slug = 'member';

-- 3. Restore stories.mature_code_max_chapter from backup
UPDATE public.stories s
SET mature_code_max_chapter = b.old_mature_max
FROM (
  SELECT story_id, MAX(old_story_mature_code_max_chapter) AS old_mature_max
  FROM public.chapter_access_migration_backup
  GROUP BY story_id
) b
WHERE s.id = b.story_id;

-- 4. Restore chapter required_tier_id and release_behavior from backup
UPDATE public.chapters c
SET
  required_tier_id = b.old_required_tier_id,
  release_behavior = b.old_release_behavior
FROM public.chapter_access_migration_backup b
WHERE c.id = b.chapter_id;

-- 5. Restore prior cutoff-based chapter_is_public, can_user_read_chapter, RLS & catalog/reader RPCs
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

  IF target_user_id IS NULL THEN
    RETURN FALSE;
  END IF;

  IF COALESCE(story_mature_max, 0) > 0
     AND chapter_row.chapter_order <= story_mature_max THEN
    RETURN public.has_active_tier_rank(target_user_id, 5);
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.reader_access_tiers t
    WHERE t.id = chapter_row.required_tier_id AND t.is_active AND t.tier_rank >= 10
  ) THEN
    RETURN public.has_active_entitlement(target_user_id, chapter_row.required_tier_id);
  END IF;

  RETURN FALSE;
END;
$function$;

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

DROP FUNCTION IF EXISTS public.get_chapter_catalog(uuid);
CREATE FUNCTION public.get_chapter_catalog(target_story_id uuid)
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

GRANT EXECUTE ON FUNCTION public.get_chapter_catalog(uuid) TO anon, authenticated, service_role;

DROP FUNCTION IF EXISTS public.get_reader_chapter(uuid);
CREATE FUNCTION public.get_reader_chapter(target_chapter_id uuid)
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

GRANT EXECUTE ON FUNCTION public.get_reader_chapter(uuid) TO anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
