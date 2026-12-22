-- Phase 1: Single-Source Chapter Access, Canonical Ordering & Zero-Loss Migration
-- Works identically on isolated staging (hrhoaodazzctmzuhsicp) and production (cqgrulawpwkrdvxagzez).
-- Review and apply inside a single atomic transaction.

BEGIN;

-- ============================================================================
-- 1. Suppress legacy chapter publish notification trigger & capture baselines
-- ============================================================================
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
  IF COALESCE(current_setting('app.suppress_chapter_notifications', true), '') = 'on' THEN
    RETURN NEW;
  END IF;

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

  IF NEW.required_tier_id IS NOT NULL THEN
    SELECT COALESCE(tier_rank, 0) INTO required_rank
    FROM public.reader_access_tiers
    WHERE id = NEW.required_tier_id
      AND is_active = TRUE;
    IF NOT FOUND THEN
      required_rank := 999999;
    END IF;
  ELSIF COALESCE(NEW.is_nsfw, FALSE) = TRUE THEN
    required_rank := 999999;
  ELSE
    required_rank := 0;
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
        OR public.can_user_read_chapter(p.id, NEW)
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

SET LOCAL app.suppress_chapter_notifications = 'on';
SET LOCAL app.allow_chapter_access_write = 'on';

-- Capture pre-backfill exact row counts, status breakdowns, and full row digests
CREATE TEMP TABLE _phase1_pre_notif_baseline ON COMMIT DROP AS
SELECT
  (SELECT count(*) FROM public.reader_notifications) AS notif_count,
  (
    SELECT md5(COALESCE(string_agg(row_to_json(rn)::text, '|' ORDER BY rn.id), 'empty'))
    FROM public.reader_notifications rn
  ) AS notif_digest,
  (SELECT count(*) FROM public.reader_email_queue) AS email_count,
  (
    SELECT COALESCE(jsonb_object_agg(status, cnt ORDER BY status), '{}'::jsonb)
    FROM (
      SELECT COALESCE(status, '<NULL>') AS status, count(*) AS cnt
      FROM public.reader_email_queue
      GROUP BY COALESCE(status, '<NULL>')
    ) s
  ) AS email_status_counts,
  (
    SELECT md5(COALESCE(string_agg(row_to_json(req)::text, '|' ORDER BY req.id), 'empty'))
    FROM public.reader_email_queue req
  ) AS email_digest;

-- Ensure rank-5 webnovel-pass tier exists and is active
INSERT INTO public.reader_access_tiers (slug, name, description, tier_rank, is_active)
VALUES (
  'webnovel-pass',
  'Mature Access Pass',
  'Lifetime access-code pass for hosted mature chapters.',
  5,
  TRUE
)
ON CONFLICT (slug) DO UPDATE
  SET tier_rank = 5,
      is_active = TRUE,
      updated_at = NOW();

-- ============================================================================
-- 2. Add canonical ordering, display numbering, and release behavior columns
-- ============================================================================
ALTER TABLE public.chapters
  ADD COLUMN IF NOT EXISTS release_behavior text NOT NULL DEFAULT 'standard',
  ADD COLUMN IF NOT EXISTS reading_position integer,
  ADD COLUMN IF NOT EXISTS display_number text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chapters_release_behavior_chk'
      AND conrelid = 'public.chapters'::regclass
  ) THEN
    ALTER TABLE public.chapters
      ADD CONSTRAINT chapters_release_behavior_chk
      CHECK (release_behavior IN ('standard', 'fixed_audience'));
  END IF;
END;
$$;

-- Deterministic backfill of reading_position & display_number (only when unpopulated)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.chapters WHERE reading_position IS NULL) THEN
    WITH ranked AS (
      SELECT
        id,
        ROW_NUMBER() OVER (
          PARTITION BY story_id
          ORDER BY chapter_order ASC, created_at ASC, id ASC
        )::integer AS pos
      FROM public.chapters
    )
    UPDATE public.chapters c
    SET
      reading_position = r.pos,
      display_number = COALESCE(c.display_number, c.chapter_order::text)
    FROM ranked r
    WHERE c.id = r.id;
  END IF;
END;
$$;

ALTER TABLE public.chapters
  ALTER COLUMN reading_position SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chapters_reading_position_positive_chk'
      AND conrelid = 'public.chapters'::regclass
  ) THEN
    ALTER TABLE public.chapters
      ADD CONSTRAINT chapters_reading_position_positive_chk
      CHECK (reading_position >= 1);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chapters_story_reading_position_uniq'
      AND conrelid = 'public.chapters'::regclass
  ) THEN
    ALTER TABLE public.chapters
      ADD CONSTRAINT chapters_story_reading_position_uniq
      UNIQUE (story_id, reading_position)
      DEFERRABLE INITIALLY DEFERRED;
  END IF;
END;
$$;

CREATE INDEX IF NOT EXISTS idx_chapters_story_reading_position
  ON public.chapters (story_id, reading_position);

-- Auto-assign next reading_position on INSERT when omitted (and display_number fallback)
CREATE OR REPLACE FUNCTION public.assign_chapter_default_reading_position()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_next_pos integer;
BEGIN
  IF NEW.reading_position IS NULL THEN
    PERFORM pg_advisory_xact_lock(hashtext('chapter_reading_pos:' || NEW.story_id::text));
    SELECT COALESCE(MAX(c.reading_position), 0) + 1
      INTO v_next_pos
    FROM public.chapters c
    WHERE c.story_id = NEW.story_id;
    NEW.reading_position := v_next_pos;
  END IF;

  IF NEW.display_number IS NULL
     AND COALESCE(current_setting('app.explicit_display_number', true), '') <> 'on'
     AND COALESCE(NEW.chapter_order, 0) > 0 THEN
    NEW.display_number := NEW.chapter_order::text;
  END IF;

  IF NEW.release_behavior IS NULL THEN
    NEW.release_behavior := 'standard';
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_chapters_default_reading_position ON public.chapters;
CREATE TRIGGER trg_chapters_default_reading_position
  BEFORE INSERT ON public.chapters
  FOR EACH ROW
  EXECUTE FUNCTION public.assign_chapter_default_reading_position();

-- ============================================================================
-- 3. Update authorization helpers, RLS, catalog/reader RPCs, and story_systems
--    STRICTLY BEFORE zeroing stories.mature_code_max_chapter!
-- ============================================================================

-- 3a. has_active_entitlement: require required.is_active = TRUE in both branches
CREATE OR REPLACE FUNCTION public.has_active_entitlement(target_user_id uuid, target_tier_id uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  override_tier_id uuid;
BEGIN
  IF target_tier_id IS NULL THEN
    RETURN TRUE;
  END IF;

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
      JOIN public.reader_access_tiers required ON required.id = target_tier_id
      WHERE held.id = override_tier_id
        AND held.is_active = TRUE
        AND required.is_active = TRUE
        AND held.tier_rank >= required.tier_rank
    );
  END IF;

  RETURN EXISTS (
    SELECT 1
    FROM public.user_entitlements ue
    JOIN public.reader_access_tiers held ON held.id = ue.tier_id
    JOIN public.reader_access_tiers required ON required.id = target_tier_id
    WHERE ue.user_id = target_user_id
      AND ue.status = 'active'
      AND (ue.valid_from IS NULL OR ue.valid_from <= NOW())
      AND (ue.valid_until IS NULL OR ue.valid_until > NOW())
      AND held.is_active = TRUE
      AND required.is_active = TRUE
      AND held.tier_rank >= required.tier_rank
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.has_active_entitlement(uuid, uuid) TO anon, authenticated, service_role;

-- 3b. chapter_is_public: single-source required_tier_id (public_release_at retired)
CREATE OR REPLACE FUNCTION public.chapter_is_public(chapter_row public.chapters)
RETURNS boolean
LANGUAGE sql
STABLE
AS $function$
  SELECT chapter_row.is_published = TRUE
     AND COALESCE(chapter_row.is_nsfw, FALSE) = FALSE
     AND chapter_row.required_tier_id IS NULL;
$function$;

GRANT EXECUTE ON FUNCTION public.chapter_is_public(public.chapters) TO anon, authenticated, service_role;

-- 3c. can_user_read_chapter (2-arg canonical: single-source required_tier_id, rank >= 5 for NSFW, active tier required)
CREATE OR REPLACE FUNCTION public.can_user_read_chapter(
  target_user_id uuid,
  chapter_row public.chapters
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
    IF chapter_row.required_tier_id IS NULL THEN
      RETURN TRUE;
    END IF;
    IF target_user_id IS NULL THEN
      RETURN FALSE;
    END IF;
    RETURN EXISTS (
      SELECT 1
      FROM public.reader_access_tiers t
      WHERE t.id = chapter_row.required_tier_id
        AND t.is_active = TRUE
    ) AND public.has_active_entitlement(target_user_id, chapter_row.required_tier_id);
  END IF;

  -- Mature (is_nsfw = true) always requires an authenticated reader + active tier with rank >= 5
  IF target_user_id IS NULL OR chapter_row.required_tier_id IS NULL THEN
    RETURN FALSE;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.reader_access_tiers t
    WHERE t.id = chapter_row.required_tier_id
      AND t.is_active = TRUE
      AND t.tier_rank >= 5
  ) THEN
    RETURN public.has_active_entitlement(target_user_id, chapter_row.required_tier_id);
  END IF;

  RETURN FALSE;
END;
$function$;

GRANT EXECUTE ON FUNCTION public.can_user_read_chapter(uuid, public.chapters) TO anon, authenticated, service_role;

-- 3d. 3-arg compatibility wrapper delegating directly to canonical 2-arg function
CREATE OR REPLACE FUNCTION public.can_user_read_chapter(
  target_user_id uuid,
  chapter_row public.chapters,
  story_mature_max integer
)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT public.can_user_read_chapter(target_user_id, chapter_row);
$function$;

GRANT EXECUTE ON FUNCTION public.can_user_read_chapter(uuid, public.chapters, integer) TO anon, authenticated, service_role;

-- 3e. Update chapters RLS policies
DROP POLICY IF EXISTS chapters_public_free_select ON public.chapters;
CREATE POLICY chapters_public_free_select ON public.chapters
  FOR SELECT TO public
  USING (
    is_published = TRUE
    AND COALESCE(is_nsfw, FALSE) = FALSE
    AND required_tier_id IS NULL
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
    )
    AND public.can_user_read_chapter(auth.uid(), chapters)
  );

-- 3f. Update get_chapter_catalog (canonical reading_position order + display_number + release_behavior)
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
  views integer,
  reading_position integer,
  display_number text,
  release_behavior text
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
          WHEN public.can_user_read_chapter(auth.uid(), c) THEN 'unlocked'
          WHEN t.is_active = TRUE AND t.slug = 'webnovel-pass' THEN 'locked_mature_code'
          ELSE 'locked_tier'
        END
      WHEN public.chapter_is_public(c) THEN 'free'
      WHEN auth.uid() IS NULL THEN 'locked_tier'
      WHEN public.can_user_read_chapter(auth.uid(), c) THEN 'unlocked'
      ELSE 'locked_tier'
    END AS access_state,
    public.can_user_read_chapter(auth.uid(), c) AS can_read,
    c.created_at,
    c.updated_at,
    c.is_nsfw,
    CASE WHEN c.is_nsfw THEN NULL ELSE c.external_url END AS external_url,
    COALESCE(c.views, 0) AS views,
    c.reading_position,
    c.display_number,
    c.release_behavior
  FROM public.chapters c
  LEFT JOIN public.reader_access_tiers t ON t.id = c.required_tier_id
  JOIN public.stories s ON s.id = c.story_id
  WHERE c.story_id = target_story_id
    AND c.is_published = TRUE
    AND s.is_published = TRUE
  ORDER BY c.reading_position ASC, c.id ASC;
$function$;

GRANT EXECUTE ON FUNCTION public.get_chapter_catalog(uuid) TO anon, authenticated, service_role;

-- 3g. Update get_reader_chapter (canonical fields + single-source access_state)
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
  views integer,
  reading_position integer,
  display_number text,
  release_behavior text,
  required_tier_slug text,
  required_tier_rank integer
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
      WHEN public.can_user_read_chapter(auth.uid(), c) THEN c.content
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
          WHEN public.can_user_read_chapter(auth.uid(), c) THEN 'unlocked'
          WHEN t.is_active = TRUE AND t.slug = 'webnovel-pass' THEN 'locked_mature_code'
          ELSE 'locked_tier'
        END
      WHEN public.chapter_is_public(c) THEN 'free'
      WHEN auth.uid() IS NULL THEN 'locked_tier'
      WHEN public.can_user_read_chapter(auth.uid(), c) THEN 'unlocked'
      ELSE 'locked_tier'
    END AS access_state,
    public.can_user_read_chapter(auth.uid(), c) AS can_read,
    c.created_at,
    c.updated_at,
    c.is_nsfw,
    CASE WHEN c.is_nsfw THEN NULL ELSE c.external_url END AS external_url,
    COALESCE(c.views, 0) AS views,
    c.reading_position,
    c.display_number,
    c.release_behavior,
    t.slug AS required_tier_slug,
    t.tier_rank AS required_tier_rank
  FROM public.chapters c
  LEFT JOIN public.reader_access_tiers t ON t.id = c.required_tier_id
  JOIN public.stories s ON s.id = c.story_id
  WHERE c.id = target_chapter_id
    AND c.is_published = TRUE
    AND s.is_published = TRUE;
END;
$function$;

GRANT EXECUTE ON FUNCTION public.get_reader_chapter(uuid) TO anon, authenticated, service_role;

-- 3h. Close mature bypass in advance_reader_system_progress() & get_reader_system_state()
--     when story_systems tables exist (both production and updated staging)
DO $$
BEGIN
  IF to_regclass('public.story_systems') IS NOT NULL
     AND to_regclass('public.story_system_versions') IS NOT NULL
     AND to_regclass('public.story_system_checkpoints') IS NOT NULL
     AND to_regclass('public.reader_system_progress') IS NOT NULL THEN

    CREATE OR REPLACE FUNCTION public.get_reader_system_state(
      target_story_id uuid,
      context_chapter_id uuid DEFAULT NULL,
      include_context boolean DEFAULT true
    )
    RETURNS jsonb
    LANGUAGE plpgsql
    STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $fn$
    DECLARE
      system_row public.story_systems%ROWTYPE;
      checkpoint_row public.story_system_checkpoints%ROWTYPE;
      definition_row public.story_system_versions%ROWTYPE;
      context_pos integer;
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM public.stories s
        WHERE s.id = target_story_id AND (s.is_published = TRUE OR public.is_admin())
      ) THEN
        RETURN NULL;
      END IF;

      SELECT * INTO system_row
      FROM public.story_systems ss
      WHERE ss.story_id = target_story_id AND ss.is_enabled = TRUE;

      IF NOT FOUND THEN
        RETURN NULL;
      END IF;

      IF context_chapter_id IS NOT NULL THEN
        SELECT c.reading_position INTO context_pos
        FROM public.chapters c
        WHERE c.id = context_chapter_id
          AND c.story_id = target_story_id
          AND c.is_published = TRUE
          AND public.can_user_read_chapter(auth.uid(), c);
        IF context_pos IS NULL THEN
          RETURN NULL;
        END IF;
      ELSIF auth.uid() IS NOT NULL THEN
        SELECT c.reading_position INTO context_pos
        FROM public.reader_system_progress rp
        JOIN public.chapters c ON c.id = rp.revealed_chapter_id
        WHERE rp.user_id = auth.uid()
          AND rp.story_id = target_story_id
          AND c.is_published = TRUE
          AND public.can_user_read_chapter(auth.uid(), c);
      END IF;

      SELECT cp.* INTO checkpoint_row
      FROM public.story_system_checkpoints cp
      LEFT JOIN public.chapters c ON c.id = cp.chapter_id
      WHERE cp.system_id = system_row.id
        AND cp.status = 'published'
        AND (
          cp.chapter_id IS NULL
          OR (
            context_pos IS NOT NULL
            AND c.is_published = TRUE
            AND (c.reading_position < context_pos OR (include_context AND c.reading_position = context_pos))
            AND public.can_user_read_chapter(auth.uid(), c)
          )
        )
      ORDER BY c.reading_position DESC NULLS LAST, cp.published_at DESC NULLS LAST
      LIMIT 1;

      IF checkpoint_row.id IS NULL THEN
        RETURN jsonb_build_object('available', false, 'systemId', system_row.id, 'name', system_row.name);
      END IF;

      SELECT * INTO definition_row FROM public.story_system_versions WHERE id = checkpoint_row.version_id;

      RETURN jsonb_build_object(
        'available', true,
        'systemId', system_row.id,
        'name', system_row.name,
        'appearance', system_row.appearance,
        'definition', definition_row.definition,
        'version', definition_row.version_number,
        'checkpoint', jsonb_build_object(
          'id', checkpoint_row.id,
          'chapterId', checkpoint_row.chapter_id,
          'chapterOrder', (SELECT chapter_order FROM public.chapters WHERE id = checkpoint_row.chapter_id),
          'readingPosition', (SELECT reading_position FROM public.chapters WHERE id = checkpoint_row.chapter_id),
          'state', checkpoint_row.state,
          'changes', checkpoint_row.change_set
        )
      );
    END;
    $fn$;

    CREATE OR REPLACE FUNCTION public.advance_reader_system_progress(
      target_story_id uuid,
      target_chapter_id uuid
    )
    RETURNS boolean
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path TO 'public'
    AS $fn$
    DECLARE
      next_pos integer;
      current_pos integer;
    BEGIN
      IF auth.uid() IS NULL THEN
        RETURN FALSE;
      END IF;

      SELECT c.reading_position INTO next_pos
      FROM public.chapters c
      JOIN public.stories s ON s.id = c.story_id
      WHERE c.id = target_chapter_id
        AND c.story_id = target_story_id
        AND c.is_published = TRUE
        AND s.is_published = TRUE
        AND public.can_user_read_chapter(auth.uid(), c);

      IF next_pos IS NULL THEN
        RETURN FALSE;
      END IF;

      SELECT c.reading_position INTO current_pos
      FROM public.reader_system_progress rp
      LEFT JOIN public.chapters c ON c.id = rp.revealed_chapter_id
      WHERE rp.user_id = auth.uid() AND rp.story_id = target_story_id;

      IF current_pos IS NULL OR next_pos >= current_pos THEN
        INSERT INTO public.reader_system_progress(user_id, story_id, revealed_chapter_id, updated_at)
        VALUES (auth.uid(), target_story_id, target_chapter_id, NOW())
        ON CONFLICT (user_id, story_id) DO UPDATE
          SET revealed_chapter_id = EXCLUDED.revealed_chapter_id,
              updated_at = NOW();
      END IF;

      RETURN TRUE;
    END;
    $fn$;

    GRANT EXECUTE ON FUNCTION public.get_reader_system_state(uuid, uuid, boolean) TO anon, authenticated, service_role;
    GRANT EXECUTE ON FUNCTION public.advance_reader_system_progress(uuid, uuid) TO authenticated, service_role;
  END IF;
END;
$$;

-- ============================================================================
-- 4. Snapshot pre-migration chapter access rows into admin-only backup table
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.chapter_access_migration_backup (
  chapter_id uuid PRIMARY KEY,
  story_id uuid NOT NULL,
  old_chapter_order integer NOT NULL,
  old_required_tier_id uuid NULL,
  old_is_nsfw boolean NOT NULL,
  old_is_published boolean NOT NULL,
  old_release_behavior text NOT NULL DEFAULT 'standard',
  old_story_mature_code_max_chapter integer NOT NULL DEFAULT 0,
  backed_up_at timestamptz NOT NULL DEFAULT NOW()
);

ALTER TABLE public.chapter_access_migration_backup ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.chapter_access_migration_backup FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.chapter_access_migration_backup TO authenticated;

DROP POLICY IF EXISTS chapter_access_migration_backup_admin_only ON public.chapter_access_migration_backup;
CREATE POLICY chapter_access_migration_backup_admin_only ON public.chapter_access_migration_backup
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ai_editor') THEN
    REVOKE INSERT, UPDATE, DELETE ON TABLE public.chapter_access_migration_backup FROM ai_editor;
  END IF;
END;
$$;

INSERT INTO public.chapter_access_migration_backup (
  chapter_id,
  story_id,
  old_chapter_order,
  old_required_tier_id,
  old_is_nsfw,
  old_is_published,
  old_release_behavior,
  old_story_mature_code_max_chapter
)
SELECT
  c.id,
  c.story_id,
  c.chapter_order,
  c.required_tier_id,
  COALESCE(c.is_nsfw, FALSE),
  COALESCE(c.is_published, FALSE),
  c.release_behavior,
  COALESCE(s.mature_code_max_chapter, 0)
FROM public.chapters c
JOIN public.stories s ON s.id = c.story_id
ON CONFLICT (chapter_id) DO NOTHING;

-- ============================================================================
-- 5. Lossless access-preserving backfill (Locked-In Decisions 1 & 2)
-- ============================================================================
DO $$
DECLARE
  v_pass_tier_id uuid;
  v_nemesis_tier_id uuid;
BEGIN
  SELECT id INTO v_pass_tier_id
  FROM public.reader_access_tiers
  WHERE slug = 'webnovel-pass' AND is_active = TRUE;

  IF v_pass_tier_id IS NULL THEN
    RAISE EXCEPTION 'Required active webnovel-pass tier not found.';
  END IF;

  SELECT id INTO v_nemesis_tier_id
  FROM public.reader_access_tiers
  WHERE slug = 'resident-nemesis';

  -- Mark cutoff-overridden Nemesis mature rows (e.g. [NON CANON] Ch 74) as fixed_audience
  IF v_nemesis_tier_id IS NOT NULL THEN
    UPDATE public.chapters c
    SET release_behavior = 'fixed_audience'
    FROM public.stories s
    WHERE c.story_id = s.id
      AND COALESCE(s.mature_code_max_chapter, 0) > 0
      AND c.is_published = TRUE
      AND COALESCE(c.is_nsfw, FALSE) = TRUE
      AND c.chapter_order <= s.mature_code_max_chapter
      AND c.required_tier_id = v_nemesis_tier_id;
  END IF;

  -- Backfill ALL published mature chapters within mature_code_max_chapter to webnovel-pass
  -- (strict 0 unintended access loss across all 7 audiences + Admin)
  UPDATE public.chapters c
  SET required_tier_id = v_pass_tier_id
  FROM public.stories s
  WHERE c.story_id = s.id
    AND COALESCE(s.mature_code_max_chapter, 0) > 0
    AND c.is_published = TRUE
    AND COALESCE(c.is_nsfw, FALSE) = TRUE
    AND c.chapter_order <= s.mature_code_max_chapter
    AND c.required_tier_id IS DISTINCT FROM v_pass_tier_id;

  -- Safety net: any unpublished mature draft with NULL required_tier_id gets webnovel-pass
  -- so the NSFW floor CHECK constraint can be applied cleanly
  UPDATE public.chapters
  SET required_tier_id = v_pass_tier_id
  WHERE is_published = FALSE
    AND COALESCE(is_nsfw, FALSE) = TRUE
    AND required_tier_id IS NULL;
END;
$$;

-- ============================================================================
-- 6. Retire stories.mature_code_max_chapter & deactivate legacy `member` tier
-- ============================================================================
UPDATE public.stories
SET mature_code_max_chapter = 0
WHERE mature_code_max_chapter <> 0;

UPDATE public.reader_access_tiers
SET is_active = FALSE,
    updated_at = NOW()
WHERE slug = 'member'
  AND is_active = TRUE;

-- ============================================================================
-- 7. Enforce DB invariants & harden required_tier_id FK to ON DELETE RESTRICT
-- ============================================================================
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chapters_nsfw_requires_tier_chk'
      AND conrelid = 'public.chapters'::regclass
  ) THEN
    ALTER TABLE public.chapters
      ADD CONSTRAINT chapters_nsfw_requires_tier_chk
      CHECK (NOT COALESCE(is_nsfw, FALSE) OR required_tier_id IS NOT NULL);
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.validate_chapter_tier_invariants()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_tier record;
BEGIN
  IF COALESCE(NEW.is_nsfw, FALSE) = TRUE AND NEW.required_tier_id IS NULL THEN
    RAISE EXCEPTION 'Mature (is_nsfw) chapters must require an active tier with tier_rank >= 5.'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.required_tier_id IS NOT NULL THEN
    SELECT id, slug, tier_rank, is_active
      INTO v_tier
    FROM public.reader_access_tiers
    WHERE id = NEW.required_tier_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Referenced chapter required_tier_id (%) does not exist.', NEW.required_tier_id
        USING ERRCODE = '23503';
    END IF;

    IF v_tier.is_active IS NOT TRUE THEN
      RAISE EXCEPTION 'Chapter required_tier_id (%) references inactive tier "%".', NEW.required_tier_id, v_tier.slug
        USING ERRCODE = '23514';
    END IF;

    IF COALESCE(NEW.is_nsfw, FALSE) = TRUE AND COALESCE(v_tier.tier_rank, 0) < 5 THEN
      RAISE EXCEPTION 'Mature (is_nsfw) chapters require an active tier with tier_rank >= 5 (got % with rank %).', v_tier.slug, v_tier.tier_rank
        USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_validate_chapter_tier_invariants ON public.chapters;
CREATE TRIGGER trg_validate_chapter_tier_invariants
  BEFORE INSERT OR UPDATE OF is_nsfw, required_tier_id, is_published
  ON public.chapters
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_chapter_tier_invariants();

ALTER TABLE public.chapters
  DROP CONSTRAINT IF EXISTS chapters_required_tier_id_fkey;
ALTER TABLE public.chapters
  ADD CONSTRAINT chapters_required_tier_id_fkey
  FOREIGN KEY (required_tier_id)
  REFERENCES public.reader_access_tiers(id)
  ON DELETE RESTRICT;

-- ============================================================================
-- 8. Post-backfill strict non-mutation assertions (fails & rolls back on ANY diff)
-- ============================================================================
DO $$
DECLARE
  pre record;
  post_notif_count bigint;
  post_notif_digest text;
  post_email_count bigint;
  post_email_status_counts jsonb;
  post_email_digest text;
BEGIN
  SELECT * INTO pre FROM _phase1_pre_notif_baseline;

  SELECT count(*) INTO post_notif_count FROM public.reader_notifications;
  SELECT md5(COALESCE(string_agg(row_to_json(rn)::text, '|' ORDER BY rn.id), 'empty'))
    INTO post_notif_digest
  FROM public.reader_notifications rn;

  SELECT count(*) INTO post_email_count FROM public.reader_email_queue;
  SELECT COALESCE(jsonb_object_agg(status, cnt ORDER BY status), '{}'::jsonb)
    INTO post_email_status_counts
  FROM (
    SELECT COALESCE(status, '<NULL>') AS status, count(*) AS cnt
    FROM public.reader_email_queue
    GROUP BY COALESCE(status, '<NULL>')
  ) s;
  SELECT md5(COALESCE(string_agg(row_to_json(req)::text, '|' ORDER BY req.id), 'empty'))
    INTO post_email_digest
  FROM public.reader_email_queue req;

  IF post_notif_count <> pre.notif_count OR post_notif_digest <> pre.notif_digest THEN
    RAISE EXCEPTION 'Migration non-mutation assertion FAILED on reader_notifications: pre=(%, %), post=(%, %)',
      pre.notif_count, pre.notif_digest, post_notif_count, post_notif_digest;
  END IF;

  IF post_email_count <> pre.email_count
     OR post_email_status_counts <> pre.email_status_counts
     OR post_email_digest <> pre.email_digest THEN
    RAISE EXCEPTION 'Migration non-mutation assertion FAILED on reader_email_queue: pre=(%, %, %), post=(%, %, %)',
      pre.email_count, pre.email_status_counts, pre.email_digest,
      post_email_count, post_email_status_counts, post_email_digest;
  END IF;
END;
$$;

NOTIFY pgrst, 'reload schema';

COMMIT;
