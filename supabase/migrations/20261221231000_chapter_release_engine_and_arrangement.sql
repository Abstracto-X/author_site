-- Phases 2-4: Authoritative Chapter Release Engine, Canonical Arrangement,
-- Release History, Scheduling, Release-Oriented Notifications & Mistake-Safe Discord Queue.
-- Works identically on isolated staging (hrhoaodazzctmzuhsicp) and production (cqgrulawpwkrdvxagzez).

BEGIN;

-- ============================================================================
-- 1. Core Release Engine, Scheduling & Discord Announcement Tables + RLS
-- ============================================================================

-- 1a. chapter_release_batches (immutable release ledger)
CREATE TABLE IF NOT EXISTS public.chapter_release_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  story_id uuid NOT NULL REFERENCES public.stories(id) ON DELETE CASCADE,
  batch_type text NOT NULL CHECK (batch_type IN ('publish', 'advance', 'scheduled', 'manual', 'unpublish', 'undo', 'rebalance')),
  summary_label text NOT NULL,
  idempotency_key text NULL,
  request_hash text NULL,
  request_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  response_snapshot jsonb NULL,
  reverts_batch_id uuid NULL REFERENCES public.chapter_release_batches(id) ON DELETE SET NULL,
  reverted_at timestamptz NULL,
  patreon_status text NOT NULL DEFAULT 'not_posted' CHECK (patreon_status IN ('not_posted', 'copied', 'posted')),
  patreon_copied_at timestamptz NULL,
  patreon_posted_at timestamptz NULL,
  created_by uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS chapter_release_batches_story_idem_uniq
  ON public.chapter_release_batches (story_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS chapter_release_batches_story_created_idx
  ON public.chapter_release_batches (story_id, created_at DESC, id DESC);

ALTER TABLE public.chapter_release_batches ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.chapter_release_batches FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.chapter_release_batches TO authenticated;

DROP POLICY IF EXISTS chapter_release_batches_admin_all ON public.chapter_release_batches;
CREATE POLICY chapter_release_batches_admin_all ON public.chapter_release_batches
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 1b. chapter_release_batch_items (immutable per-chapter transition snapshots)
CREATE TABLE IF NOT EXISTS public.chapter_release_batch_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id uuid NOT NULL REFERENCES public.chapter_release_batches(id) ON DELETE CASCADE,
  chapter_id uuid NULL REFERENCES public.chapters(id) ON DELETE SET NULL,
  reading_position_snapshot integer NOT NULL,
  display_number_snapshot text NULL,
  chapter_order_snapshot integer NOT NULL,
  chapter_title_snapshot text NOT NULL,
  is_nsfw_snapshot boolean NOT NULL DEFAULT FALSE,
  release_behavior_snapshot text NOT NULL DEFAULT 'standard',
  action text NOT NULL CHECK (action IN ('published', 'tier_changed', 'unpublished', 'reverted')),
  from_published boolean NOT NULL,
  to_published boolean NOT NULL,
  from_tier_id uuid NULL REFERENCES public.reader_access_tiers(id) ON DELETE SET NULL,
  to_tier_id uuid NULL REFERENCES public.reader_access_tiers(id) ON DELETE SET NULL,
  from_tier_rank integer NULL,
  to_tier_rank integer NULL,
  from_is_nsfw boolean NULL,
  to_is_nsfw boolean NULL,
  from_release_behavior text NULL,
  to_release_behavior text NULL,
  created_at timestamptz NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS chapter_release_batch_items_batch_idx
  ON public.chapter_release_batch_items (batch_id, reading_position_snapshot DESC);

CREATE INDEX IF NOT EXISTS chapter_release_batch_items_chapter_action_idx
  ON public.chapter_release_batch_items (chapter_id, action);

ALTER TABLE public.chapter_release_batch_items ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.chapter_release_batch_items FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.chapter_release_batch_items TO authenticated;

DROP POLICY IF EXISTS chapter_release_batch_items_admin_all ON public.chapter_release_batch_items;
CREATE POLICY chapter_release_batch_items_admin_all ON public.chapter_release_batch_items
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 1c. chapter_release_schedules (explicit chapter_id + expected starting state)
CREATE TABLE IF NOT EXISTS public.chapter_release_schedules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  story_id uuid NOT NULL REFERENCES public.stories(id) ON DELETE CASCADE,
  chapter_id uuid NOT NULL REFERENCES public.chapters(id) ON DELETE CASCADE,
  schedule_kind text NOT NULL CHECK (schedule_kind IN ('publish_draft', 'tier_drop')),
  expected_from_published boolean NOT NULL,
  expected_from_tier_id uuid NULL REFERENCES public.reader_access_tiers(id) ON DELETE SET NULL,
  target_tier_id uuid NULL REFERENCES public.reader_access_tiers(id) ON DELETE RESTRICT,
  advance_mode text NOT NULL DEFAULT 'none' CHECK (advance_mode IN ('none', 'paid_only', 'all')),
  release_at timestamptz NOT NULL,
  show_reader_timer boolean NOT NULL DEFAULT TRUE,
  announce_discord boolean NOT NULL DEFAULT TRUE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'completed', 'canceled', 'needs_review', 'failed')),
  conflict_reason text NULL,
  executed_batch_id uuid NULL REFERENCES public.chapter_release_batches(id) ON DELETE SET NULL,
  created_by uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT NOW(),
  updated_at timestamptz NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS chapter_release_schedules_active_chapter_uniq
  ON public.chapter_release_schedules (chapter_id)
  WHERE status IN ('pending', 'processing');

CREATE INDEX IF NOT EXISTS chapter_release_schedules_due_idx
  ON public.chapter_release_schedules (status, release_at);

CREATE INDEX IF NOT EXISTS chapter_release_schedules_story_idx
  ON public.chapter_release_schedules (story_id, status, release_at);

ALTER TABLE public.chapter_release_schedules ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.chapter_release_schedules FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.chapter_release_schedules TO authenticated;

DROP POLICY IF EXISTS chapter_release_schedules_admin_all ON public.chapter_release_schedules;
CREATE POLICY chapter_release_schedules_admin_all ON public.chapter_release_schedules
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 1d. discord_announcements (mistake-safe delivery & retraction state machine)
CREATE TABLE IF NOT EXISTS public.discord_announcements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  story_id uuid NOT NULL REFERENCES public.stories(id) ON DELETE CASCADE,
  release_batch_id uuid NOT NULL UNIQUE REFERENCES public.chapter_release_batches(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending_grace' CHECK (
    status IN ('pending_grace', 'sending', 'sent', 'retract_pending', 'retracting', 'edited', 'deleted', 'canceled', 'retry_wait', 'failed', 'paused')
  ),
  send_after timestamptz NOT NULL,
  discord_message_id text NULL,
  attempt_count integer NOT NULL DEFAULT 0,
  next_retry_at timestamptz NULL,
  retract_requested_at timestamptz NULL,
  last_error_code text NULL,
  payload_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  sent_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT NOW(),
  updated_at timestamptz NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS discord_announcements_due_idx
  ON public.discord_announcements (status, send_after, next_retry_at);

CREATE INDEX IF NOT EXISTS discord_announcements_story_idx
  ON public.discord_announcements (story_id, created_at DESC);

ALTER TABLE public.discord_announcements ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.discord_announcements FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.discord_announcements TO authenticated;

DROP POLICY IF EXISTS discord_announcements_admin_all ON public.discord_announcements;
CREATE POLICY discord_announcements_admin_all ON public.discord_announcements
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ai_editor') THEN
    REVOKE INSERT, UPDATE, DELETE ON TABLE
      public.chapter_release_batches,
      public.chapter_release_batch_items,
      public.chapter_release_schedules,
      public.discord_announcements
    FROM ai_editor;
  END IF;
END;
$$;

-- 1e. Additive nullable columns on notification tables (metadata-only; zero pre-cutover row mutation)
ALTER TABLE public.reader_notifications
  ADD COLUMN IF NOT EXISTS release_batch_id uuid NULL REFERENCES public.chapter_release_batches(id) ON DELETE SET NULL;

ALTER TABLE public.reader_email_queue
  ADD COLUMN IF NOT EXISTS release_batch_id uuid NULL REFERENCES public.chapter_release_batches(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS send_after timestamptz NULL;

CREATE INDEX IF NOT EXISTS reader_notifications_release_batch_idx
  ON public.reader_notifications (release_batch_id)
  WHERE release_batch_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS reader_email_queue_release_batch_idx
  ON public.reader_email_queue (release_batch_id)
  WHERE release_batch_id IS NOT NULL;

-- ============================================================================
-- 2. Reader Catalog & Chapter RPCs (pending tier_drop timers + temporarily_unavailable)
-- ============================================================================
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
  release_behavior text,
  next_unlock_at timestamp with time zone,
  next_unlock_tier_id uuid,
  next_unlock_tier_name text,
  next_unlock_tier_rank integer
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
    c.release_behavior,
    sch.release_at AS next_unlock_at,
    sch.target_tier_id AS next_unlock_tier_id,
    CASE
      WHEN sch.id IS NULL THEN NULL
      WHEN sch.target_tier_id IS NULL THEN 'Public'
      ELSE st.name
    END AS next_unlock_tier_name,
    CASE
      WHEN sch.id IS NULL THEN NULL
      WHEN sch.target_tier_id IS NULL THEN 0
      ELSE st.tier_rank
    END AS next_unlock_tier_rank
  FROM public.chapters c
  LEFT JOIN public.reader_access_tiers t ON t.id = c.required_tier_id
  JOIN public.stories s ON s.id = c.story_id
  LEFT JOIN LATERAL (
    SELECT crs.id, crs.release_at, crs.target_tier_id
    FROM public.chapter_release_schedules crs
    WHERE crs.chapter_id = c.id
      AND crs.schedule_kind = 'tier_drop'
      AND crs.status = 'pending'
      AND crs.show_reader_timer = TRUE
      AND crs.release_at > NOW()
    ORDER BY crs.release_at ASC
    LIMIT 1
  ) sch ON TRUE
  LEFT JOIN public.reader_access_tiers st ON st.id = sch.target_tier_id
  WHERE c.story_id = target_story_id
    AND c.is_published = TRUE
    AND s.is_published = TRUE
  ORDER BY c.reading_position ASC, c.id ASC;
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
  views integer,
  reading_position integer,
  display_number text,
  release_behavior text,
  required_tier_slug text,
  required_tier_rank integer,
  next_unlock_at timestamp with time zone,
  next_unlock_tier_id uuid,
  next_unlock_tier_name text,
  next_unlock_tier_rank integer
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
    t.tier_rank AS required_tier_rank,
    sch.release_at AS next_unlock_at,
    sch.target_tier_id AS next_unlock_tier_id,
    CASE
      WHEN sch.id IS NULL THEN NULL
      WHEN sch.target_tier_id IS NULL THEN 'Public'
      ELSE st.name
    END AS next_unlock_tier_name,
    CASE
      WHEN sch.id IS NULL THEN NULL
      WHEN sch.target_tier_id IS NULL THEN 0
      ELSE st.tier_rank
    END AS next_unlock_tier_rank
  FROM public.chapters c
  LEFT JOIN public.reader_access_tiers t ON t.id = c.required_tier_id
  JOIN public.stories s ON s.id = c.story_id
  LEFT JOIN LATERAL (
    SELECT crs.id, crs.release_at, crs.target_tier_id
    FROM public.chapter_release_schedules crs
    WHERE crs.chapter_id = c.id
      AND crs.schedule_kind = 'tier_drop'
      AND crs.status = 'pending'
      AND crs.show_reader_timer = TRUE
      AND crs.release_at > NOW()
    ORDER BY crs.release_at ASC
    LIMIT 1
  ) sch ON TRUE
  LEFT JOIN public.reader_access_tiers st ON st.id = sch.target_tier_id
  WHERE c.id = target_chapter_id
    AND c.is_published = TRUE
    AND s.is_published = TRUE;

  IF FOUND THEN
    RETURN;
  END IF;

  -- Withdrawn (previously published & explicitly unpublished) chapters return a safe stub
  -- Never leaks virgin/never-published drafts!
  RETURN QUERY
  SELECT
    c.id,
    c.story_id,
    NULL::text AS title,
    NULL::text AS content,
    c.chapter_order,
    NULL::integer AS word_count,
    NULL::text AS preview_text,
    NULL::uuid AS required_tier_id,
    NULL::text AS required_tier_name,
    'temporarily_unavailable'::text AS access_state,
    FALSE AS can_read,
    c.created_at,
    c.updated_at,
    FALSE AS is_nsfw,
    NULL::text AS external_url,
    0::integer AS views,
    c.reading_position,
    c.display_number,
    c.release_behavior,
    NULL::text AS required_tier_slug,
    NULL::integer AS required_tier_rank,
    NULL::timestamptz AS next_unlock_at,
    NULL::uuid AS next_unlock_tier_id,
    NULL::text AS next_unlock_tier_name,
    NULL::integer AS next_unlock_tier_rank
  FROM public.chapters c
  JOIN public.stories s ON s.id = c.story_id
  WHERE c.id = target_chapter_id
    AND c.is_published = FALSE
    AND s.is_published = TRUE
    AND EXISTS (
      SELECT 1
      FROM public.chapter_release_batch_items bi
      WHERE bi.chapter_id = c.id
        AND bi.action = 'unpublished'
    );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.get_reader_chapter(uuid) TO anon, authenticated, service_role;

-- ============================================================================
-- 3. Disable legacy row-level notification spam & add release-oriented notifications
-- ============================================================================
CREATE OR REPLACE FUNCTION public.enqueue_chapter_publish_notifications()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  -- Retired in favor of release-oriented enqueue_release_batch_notifications(p_batch_id).
  -- Prose, title, metadata, and arrangement updates NEVER fire reader notifications.
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.enqueue_release_batch_notifications(
  p_batch_id uuid,
  p_grace_seconds integer DEFAULT 180
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_batch public.chapter_release_batches%ROWTYPE;
  v_story public.stories%ROWTYPE;
  v_item record;
  v_live_ch public.chapters%ROWTYPE;
  v_reader record;
  v_can_before boolean;
  v_can_after boolean;
  v_prev_rank integer;
  v_after_rank integer;
  v_eff_rank integer;
  v_chapter_url text;
  v_notif_id uuid;
  v_notif_count integer := 0;
  v_email_count integer := 0;
  v_send_after timestamptz := NOW() + make_interval(secs => GREATEST(0, COALESCE(p_grace_seconds, 180)));
BEGIN
  SELECT * INTO v_batch
  FROM public.chapter_release_batches
  WHERE id = p_batch_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'batch_not_found');
  END IF;

  -- Never notify on unpublish, undo, or non-forward batches
  IF v_batch.batch_type IN ('unpublish', 'undo') THEN
    RETURN jsonb_build_object('ok', true, 'notifications_enqueued', 0, 'emails_enqueued', 0);
  END IF;

  SELECT * INTO v_story
  FROM public.stories
  WHERE id = v_batch.story_id
    AND is_published = TRUE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', true, 'notifications_enqueued', 0, 'emails_enqueued', 0);
  END IF;

  FOR v_item IN
    SELECT bi.*
    FROM public.chapter_release_batch_items bi
    WHERE bi.batch_id = p_batch_id
      AND bi.chapter_id IS NOT NULL
      AND bi.to_published = TRUE
      AND (
        bi.from_published = FALSE
        OR COALESCE(bi.to_tier_rank, 0) < COALESCE(bi.from_tier_rank, 0)
      )
    ORDER BY bi.reading_position_snapshot ASC
  LOOP
    SELECT * INTO v_live_ch
    FROM public.chapters
    WHERE id = v_item.chapter_id;

    IF NOT FOUND OR v_live_ch.is_published IS NOT TRUE THEN
      CONTINUE;
    END IF;

    v_after_rank := COALESCE(v_item.to_tier_rank, 0);
    v_prev_rank := CASE
      WHEN v_item.from_published = FALSE THEN 999999
      ELSE COALESCE(v_item.from_tier_rank, 0)
    END;
    v_chapter_url := '#/read/' || v_live_ch.id::text;

    FOR v_reader IN
      SELECT
        p.id AS user_id,
        p.role,
        u.email,
        COALESCE(pref.browser_enabled, TRUE) AS browser_enabled,
        COALESCE(pref.email_enabled, TRUE) AS email_enabled,
        COALESCE(pref.new_chapters_enabled, TRUE) AS new_chapters_enabled,
        COALESCE(pref.minimum_tier_rank, 0) AS minimum_tier_rank,
        CASE
          WHEN p.role = 'admin' THEN 999999
          WHEN EXISTS (SELECT 1 FROM public.writer_test_account_tier_override o WHERE o.user_id = p.id) THEN
            COALESCE((
              SELECT t.tier_rank
              FROM public.writer_test_account_tier_override o
              JOIN public.reader_access_tiers t ON t.id = o.tier_id AND t.is_active = TRUE
              WHERE o.user_id = p.id
            ), 0)
          ELSE
            COALESCE((
              SELECT MAX(t.tier_rank)
              FROM public.user_entitlements ue
              JOIN public.reader_access_tiers t ON t.id = ue.tier_id AND t.is_active = TRUE
              WHERE ue.user_id = p.id
                AND ue.status = 'active'
                AND (ue.valid_from IS NULL OR ue.valid_from <= NOW())
                AND (ue.valid_until IS NULL OR ue.valid_until > NOW())
            ), 0)
        END AS effective_rank
      FROM public.profiles p
      LEFT JOIN public.reader_notification_preferences pref ON pref.user_id = p.id
      LEFT JOIN auth.users u ON u.id = p.id
      WHERE COALESCE(pref.new_chapters_enabled, TRUE) = TRUE
    LOOP
      v_eff_rank := v_reader.effective_rank;

      -- Evaluate can_read(before)
      IF v_item.from_published IS NOT TRUE THEN
        v_can_before := FALSE;
      ELSIF v_reader.role = 'admin' THEN
        v_can_before := TRUE;
      ELSIF COALESCE(v_item.from_is_nsfw, v_item.is_nsfw_snapshot, FALSE) = FALSE THEN
        IF v_item.from_tier_id IS NULL THEN
          v_can_before := TRUE;
        ELSE
          v_can_before := public.has_active_entitlement(v_reader.user_id, v_item.from_tier_id);
        END IF;
      ELSE
        IF v_item.from_tier_id IS NULL THEN
          v_can_before := FALSE;
        ELSE
          v_can_before := EXISTS (
            SELECT 1 FROM public.reader_access_tiers t
            WHERE t.id = v_item.from_tier_id AND t.is_active = TRUE AND t.tier_rank >= 5
          ) AND public.has_active_entitlement(v_reader.user_id, v_item.from_tier_id);
        END IF;
      END IF;

      -- Evaluate can_read(after)
      IF v_reader.role = 'admin' THEN
        v_can_after := TRUE;
      ELSE
        v_can_after := public.can_user_read_chapter(v_reader.user_id, v_live_ch);
      END IF;

      -- Strictly target readers where can_read(after) AND NOT can_read(before)
      -- AND pref.minimum_tier_rank <= LEAST(reader_effective_rank, prev_rank - 1)
      IF v_can_after = TRUE
         AND v_can_before = FALSE
         AND v_reader.minimum_tier_rank <= LEAST(v_eff_rank, v_prev_rank - 1) THEN

        INSERT INTO public.reader_notifications (
          user_id, story_id, chapter_id, notification_type, title, body, url,
          required_tier_id, required_tier_rank, release_batch_id, metadata
        )
        VALUES (
          v_reader.user_id,
          v_batch.story_id,
          v_live_ch.id,
          'chapter',
          'New chapter: ' || v_live_ch.title,
          v_story.title || ' has a new chapter ready for your access tier.',
          v_chapter_url,
          v_live_ch.required_tier_id,
          v_after_rank,
          p_batch_id,
          jsonb_build_object(
            'story_slug', v_story.slug,
            'chapter_order', v_live_ch.chapter_order,
            'reading_position', v_live_ch.reading_position,
            'display_number', v_live_ch.display_number,
            'release_batch_id', p_batch_id
          )
        )
        ON CONFLICT (user_id, chapter_id, notification_type) DO UPDATE
        SET title = EXCLUDED.title,
            body = EXCLUDED.body,
            url = EXCLUDED.url,
            required_tier_id = EXCLUDED.required_tier_id,
            required_tier_rank = EXCLUDED.required_tier_rank,
            release_batch_id = EXCLUDED.release_batch_id,
            read_at = NULL,
            dismissed_at = NULL,
            metadata = EXCLUDED.metadata,
            created_at = NOW()
        RETURNING id INTO v_notif_id;

        v_notif_count := v_notif_count + 1;

        IF v_reader.email_enabled
           AND v_reader.email IS NOT NULL
           AND position('@' IN v_reader.email) > 1 THEN
          INSERT INTO public.reader_email_queue (
            notification_id, user_id, to_email, subject, body, status, release_batch_id, send_after
          )
          VALUES (
            v_notif_id,
            v_reader.user_id,
            v_reader.email,
            'New chapter: ' || v_live_ch.title,
            v_story.title || ' has a new chapter ready for your access tier.' || E'\n\nOpen: ' || v_chapter_url,
            'queued',
            p_batch_id,
            v_send_after
          )
          ON CONFLICT (notification_id, user_id) DO UPDATE
          SET to_email = EXCLUDED.to_email,
              subject = EXCLUDED.subject,
              body = EXCLUDED.body,
              release_batch_id = EXCLUDED.release_batch_id,
              send_after = EXCLUDED.send_after,
              status = CASE
                WHEN public.reader_email_queue.status = 'sent' THEN public.reader_email_queue.status
                ELSE 'queued'
              END,
              error = NULL;

          v_email_count := v_email_count + 1;
        END IF;
      END IF;
    END LOOP;
  END LOOP;

  RETURN jsonb_build_object(
    'ok', true,
    'batch_id', p_batch_id,
    'notifications_enqueued', v_notif_count,
    'emails_enqueued', v_email_count
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.enqueue_release_batch_notifications(uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.enqueue_release_batch_notifications(uuid, integer) TO service_role;

-- ============================================================================
-- 4. DB-level Write Guard on public.chapters (blocks legacy direct access/order writes)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.guard_chapter_access_writes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF (
       OLD.is_published IS DISTINCT FROM NEW.is_published
       OR OLD.required_tier_id IS DISTINCT FROM NEW.required_tier_id
       OR OLD.release_behavior IS DISTINCT FROM NEW.release_behavior
       OR OLD.reading_position IS DISTINCT FROM NEW.reading_position
     )
     AND COALESCE(current_setting('app.allow_chapter_access_write', true), '') <> 'on' THEN
    RAISE EXCEPTION 'Direct updates to chapter publication, audience, release_behavior, or reading_position are blocked. Use the Chapter Release Engine RPCs.'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_guard_chapter_access_writes ON public.chapters;
CREATE TRIGGER trg_guard_chapter_access_writes
  BEFORE UPDATE ON public.chapters
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_chapter_access_writes();

-- ============================================================================
-- 5. Shared Internal Auth & Fingerprint Helpers
-- ============================================================================
CREATE OR REPLACE FUNCTION public.is_release_engine_worker()
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $function$
  SELECT public.is_admin()
    OR COALESCE(current_setting('request.jwt.claim.role', true), '') = 'service_role'
    OR COALESCE(current_setting('role', true), '') = 'service_role'
    OR COALESCE(
         CASE
           WHEN NULLIF(current_setting('request.jwt.claims', true), '') IS NOT NULL
           THEN (current_setting('request.jwt.claims', true)::jsonb)->>'role'
           ELSE NULL
         END,
         ''
       ) = 'service_role';
$function$;

REVOKE ALL ON FUNCTION public.is_release_engine_worker() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_release_engine_worker() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.compute_story_release_fingerprint(p_story_id uuid)
RETURNS text
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_fp text;
BEGIN
  IF NOT public.is_release_engine_worker() THEN
    RAISE EXCEPTION 'Admin or release worker privileges required.' USING ERRCODE = '42501';
  END IF;

  SELECT md5(COALESCE(
    string_agg(
      concat_ws(
        '|',
        c.id::text,
        c.reading_position::text,
        c.is_published::text,
        COALESCE(c.required_tier_id::text, 'NULL'),
        COALESCE(c.is_nsfw, FALSE)::text,
        c.release_behavior
      ),
      E'\n' ORDER BY c.reading_position ASC, c.id ASC
    ),
    'empty'
  ))
  INTO v_fp
  FROM public.chapters c
  WHERE c.story_id = p_story_id;

  RETURN v_fp;
END;
$function$;

REVOKE ALL ON FUNCTION public.compute_story_release_fingerprint(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.compute_story_release_fingerprint(uuid) TO authenticated, service_role;

-- ============================================================================
-- 6. preview_chapter_release (Full General Set-Containment Model)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.preview_chapter_release(
  p_story_id uuid,
  p_request jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_req jsonb := COALESCE(p_request, '{}'::jsonb);
  v_mode text := lower(btrim(COALESCE(v_req->>'mode', 'advance')));
  v_fingerprint text;

  -- Active paid ladder T[1..m] ordered strictly ascending by tier_rank
  v_tier_ids uuid[] := ARRAY[]::uuid[];
  v_tier_slugs text[] := ARRAY[]::text[];
  v_tier_names text[] := ARRAY[]::text[];
  v_tier_ranks integer[] := ARRAY[]::integer[];
  v_m integer := 0;

  v_pass_tier_id uuid;
  v_pass_tier_name text := 'Mature Access Pass';
  v_pass_tier_rank integer := 5;

  -- Story policy targets
  v_policy_rules jsonb := '{}'::jsonb;

  -- All chapters of story ordered by reading_position ASC
  v_ch_ids uuid[] := ARRAY[]::uuid[];
  v_ch_pos integer[] := ARRAY[]::integer[];
  v_ch_order integer[] := ARRAY[]::integer[];
  v_ch_disp text[] := ARRAY[]::text[];
  v_ch_title text[] := ARRAY[]::text[];
  v_ch_pub boolean[] := ARRAY[]::boolean[];
  v_ch_nsfw boolean[] := ARRAY[]::boolean[];
  v_ch_beh text[] := ARRAY[]::text[];
  v_ch_tier uuid[] := ARRAY[]::uuid[];
  v_ch_rank integer[] := ARRAY[]::integer[];
  v_ch_slug text[] := ARRAY[]::text[];
  v_ch_tname text[] := ARRAY[]::text[];
  v_ch_active boolean[] := ARRAY[]::boolean[];
  v_total integer := 0;

  -- Working target state arrays (1..v_total)
  v_to_pub boolean[];
  v_to_nsfw boolean[];
  v_to_beh text[];
  v_to_tier uuid[];
  v_to_rank integer[];
  v_to_slug text[];
  v_to_tname text[];

  -- Eligible standard sequence E (indices into v_ch_*, 1..v_L)
  v_e_idx integer[] := ARRAY[]::integer[];
  v_e_lvl integer[] := ARRAY[]::integer[];
  v_e_new_lvl integer[] := ARRAY[]::integer[];
  v_L integer := 0;

  -- Request params
  v_scope text;
  v_steps integer;
  v_shortfall_policy text;
  v_allow_expansion boolean;
  v_allow_gap boolean;
  v_cascade_mode text;
  v_schedule_kind text;

  -- Target chapter vars for publish / scheduled / manual
  v_target_ch_id uuid;
  v_target_idx integer;
  v_target_tier_id uuid;
  v_target_tier_slug text;
  v_target_tier_name text;
  v_target_tier_rank integer;
  v_target_tier_active boolean;
  v_target_is_nsfw boolean;
  v_target_beh text;
  v_k_pub integer;

  -- Set-containment working structures (1-based array offset: level k stored at idx k+1, k=0..m)
  v_d_req integer[];
  v_d_eff integer[];
  v_avail integer[];
  v_r_init jsonb[];   -- array of jsonb arrays of chapter index ints
  v_u_list jsonb[];
  v_r_raw jsonb[];
  v_r_star jsonb[];

  v_is_uniform boolean := TRUE;
  v_uniform_n integer := NULL;
  v_has_shortfall boolean := FALSE;
  v_n_safe integer := 2147483647;

  v_warnings jsonb := '[]'::jsonb;
  v_blocking jsonb := '[]'::jsonb;
  v_readiness jsonb := '[]'::jsonb;
  v_movements jsonb := '[]'::jsonb;
  v_reader_gains jsonb := '[]'::jsonb;
  v_conflicting_schedules jsonb := '[]'::jsonb;

  v_before_tally jsonb;
  v_after_tally jsonb;

  -- Loop & scratch vars
  v_rec record;
  v_item jsonb;
  i integer;
  j integer;
  k integer;
  v_idx integer;
  v_lvl integer;
  v_arr integer[];
  v_raw_set integer[];
  v_prev_star integer[];
  v_cur_star integer[];
  v_inherited integer[];
  v_inherited_ids jsonb;
  v_eff_delta integer;
  v_gap_found boolean := FALSE;
  v_max_pub_pos integer := 0;
  v_prev_conflict_id uuid;
  v_prev_conflict_pos integer;
  v_prev_conflict_lvl integer;
  v_next_conflict_id uuid;
  v_next_conflict_pos integer;
  v_next_conflict_lvl integer;
  v_stricter_tier_id uuid;
  v_stricter_tier_name text;
  v_aud_gaining jsonb;
  v_boundaries integer;
  v_from_rank_eff integer;
  v_to_rank_eff integer;
  v_action text;
  v_moved_ids uuid[] := ARRAY[]::uuid[];
  v_summary_label text;
BEGIN
  IF NOT public.is_release_engine_worker() THEN
    RAISE EXCEPTION 'Admin or release worker privileges required.' USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.stories WHERE id = p_story_id) THEN
    RAISE EXCEPTION 'Story % not found.', p_story_id USING ERRCODE = 'P0002';
  END IF;

  v_fingerprint := public.compute_story_release_fingerprint(p_story_id);

  -- Load active paid ladder T[1..m] (tier_rank >= 10)
  FOR v_rec IN
    SELECT id, slug, name, tier_rank
    FROM public.reader_access_tiers
    WHERE is_active = TRUE
      AND tier_rank >= 10
    ORDER BY tier_rank ASC, id ASC
  LOOP
    v_m := v_m + 1;
    v_tier_ids := array_append(v_tier_ids, v_rec.id);
    v_tier_slugs := array_append(v_tier_slugs, v_rec.slug);
    v_tier_names := array_append(v_tier_names, v_rec.name);
    v_tier_ranks := array_append(v_tier_ranks, v_rec.tier_rank);
  END LOOP;

  IF v_m = 0 THEN
    RAISE EXCEPTION 'No active paid reader_access_tiers (tier_rank >= 10) configured.';
  END IF;

  SELECT id, name, tier_rank
    INTO v_pass_tier_id, v_pass_tier_name, v_pass_tier_rank
  FROM public.reader_access_tiers
  WHERE slug = 'webnovel-pass'
    AND is_active = TRUE
  LIMIT 1;

  SELECT COALESCE(rules, '{}'::jsonb) INTO v_policy_rules
  FROM public.story_access_policies
  WHERE story_id = p_story_id
  LIMIT 1;

  -- Load all story chapters ordered by canonical reading_position ASC
  FOR v_rec IN
    SELECT
      c.id,
      c.reading_position,
      c.chapter_order,
      c.display_number,
      c.title,
      c.is_published,
      COALESCE(c.is_nsfw, FALSE) AS is_nsfw,
      c.release_behavior,
      c.required_tier_id,
      COALESCE(t.tier_rank, 0) AS tier_rank,
      t.slug AS tier_slug,
      COALESCE(t.name, 'Public') AS tier_name,
      CASE WHEN c.required_tier_id IS NULL THEN TRUE ELSE COALESCE(t.is_active, FALSE) END AS tier_active
    FROM public.chapters c
    LEFT JOIN public.reader_access_tiers t ON t.id = c.required_tier_id
    WHERE c.story_id = p_story_id
    ORDER BY c.reading_position ASC, c.id ASC
  LOOP
    v_total := v_total + 1;
    v_ch_ids := array_append(v_ch_ids, v_rec.id);
    v_ch_pos := array_append(v_ch_pos, v_rec.reading_position);
    v_ch_order := array_append(v_ch_order, v_rec.chapter_order);
    v_ch_disp := array_append(v_ch_disp, v_rec.display_number);
    v_ch_title := array_append(v_ch_title, v_rec.title);
    v_ch_pub := array_append(v_ch_pub, v_rec.is_published);
    v_ch_nsfw := array_append(v_ch_nsfw, v_rec.is_nsfw);
    v_ch_beh := array_append(v_ch_beh, v_rec.release_behavior);
    v_ch_tier := array_append(v_ch_tier, v_rec.required_tier_id);
    v_ch_rank := array_append(v_ch_rank, v_rec.tier_rank);
    v_ch_slug := array_append(v_ch_slug, COALESCE(v_rec.tier_slug, 'public'));
    v_ch_tname := array_append(v_ch_tname, v_rec.tier_name);
    v_ch_active := array_append(v_ch_active, v_rec.tier_active);
    IF v_rec.is_published AND v_rec.reading_position > v_max_pub_pos THEN
      v_max_pub_pos := v_rec.reading_position;
    END IF;
  END LOOP;

  -- Initialize working target arrays to current live values
  v_to_pub := v_ch_pub;
  v_to_nsfw := v_ch_nsfw;
  v_to_beh := v_ch_beh;
  v_to_tier := v_ch_tier;
  v_to_rank := v_ch_rank;
  v_to_slug := v_ch_slug;
  v_to_tname := v_ch_tname;

  -- Readiness check: duplicate display_numbers & mid-story unpublished draft gaps
  FOR v_rec IN
    SELECT display_number, count(*) AS cnt, jsonb_agg(id ORDER BY reading_position) AS chapter_ids
    FROM public.chapters
    WHERE story_id = p_story_id
      AND display_number IS NOT NULL
      AND btrim(display_number) <> ''
    GROUP BY display_number
    HAVING count(*) > 1
  LOOP
    v_readiness := v_readiness || jsonb_build_array(jsonb_build_object(
      'code', 'duplicate_display_number',
      'severity', 'warning',
      'message', format('Duplicate display number "%s" appears on %s chapters.', v_rec.display_number, v_rec.cnt),
      'details', jsonb_build_object('display_number', v_rec.display_number, 'count', v_rec.cnt, 'chapter_ids', v_rec.chapter_ids)
    ));
  END LOOP;

  -- Common options
  v_shortfall_policy := lower(btrim(COALESCE(
    v_req->>'shortfall_policy',
    CASE WHEN v_mode = 'scheduled' THEN 'strict' ELSE 'preserve_gaps' END
  )));
  v_allow_expansion := COALESCE((v_req->>'allow_hierarchy_expansion')::boolean, FALSE);
  v_allow_gap := COALESCE((v_req->>'allow_reading_gap')::boolean, FALSE);

  -- Compute before_tally helper inline
  SELECT jsonb_build_object(
    'published_total', COALESCE(sum(CASE WHEN is_published THEN 1 ELSE 0 END), 0),
    'draft_count', COALESCE(sum(CASE WHEN NOT is_published THEN 1 ELSE 0 END), 0),
    'public_count', COALESCE(sum(CASE WHEN is_published AND release_behavior = 'standard' AND required_tier_id IS NULL THEN 1 ELSE 0 END), 0),
    'mature_pass_count', COALESCE(sum(CASE WHEN is_published AND release_behavior = 'standard' AND t.slug = 'webnovel-pass' THEN 1 ELSE 0 END), 0),
    'bonus_count', COALESCE(sum(CASE WHEN is_published AND release_behavior = 'fixed_audience' THEN 1 ELSE 0 END), 0),
    'surplus_count', COALESCE(sum(CASE WHEN is_published AND release_behavior = 'standard' AND c.required_tier_id = v_tier_ids[v_m] THEN 1 ELSE 0 END), 0),
    'tiers', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'tier_id', lt.id,
          'slug', lt.slug,
          'name', lt.name,
          'tier_rank', lt.tier_rank,
          'count', (
            SELECT count(*) FROM public.chapters c2
            WHERE c2.story_id = p_story_id AND c2.is_published = TRUE AND c2.release_behavior = 'standard'
              AND c2.required_tier_id = lt.id
          ),
          'target_count', (
            SELECT (w->>'count')::int
            FROM jsonb_array_elements(COALESCE(v_policy_rules->'windows', '[]'::jsonb)) w
            WHERE (w->>'tier_id')::uuid = lt.id
            LIMIT 1
          ),
          'cumulative_advance', (
            SELECT count(*) FROM public.chapters c2
            JOIN public.reader_access_tiers t2 ON t2.id = c2.required_tier_id
            WHERE c2.story_id = p_story_id AND c2.is_published = TRUE AND c2.release_behavior = 'standard'
              AND t2.tier_rank >= 10 AND t2.tier_rank <= lt.tier_rank
          ),
          'min_position', (
            SELECT min(c2.reading_position) FROM public.chapters c2
            WHERE c2.story_id = p_story_id AND c2.is_published = TRUE AND c2.release_behavior = 'standard'
              AND c2.required_tier_id = lt.id
          ),
          'max_position', (
            SELECT max(c2.reading_position) FROM public.chapters c2
            WHERE c2.story_id = p_story_id AND c2.is_published = TRUE AND c2.release_behavior = 'standard'
              AND c2.required_tier_id = lt.id
          )
        ) ORDER BY lt.tier_rank ASC
      )
      FROM public.reader_access_tiers lt
      WHERE lt.id = ANY(v_tier_ids)
    ), '[]'::jsonb)
  ) INTO v_before_tally
  FROM public.chapters c
  LEFT JOIN public.reader_access_tiers t ON t.id = c.required_tier_id
  WHERE c.story_id = p_story_id;

  -- ==========================================================================
  -- BRANCH A: MANUAL MODE (direct audited tier / NSFW / fixed_audience edits)
  -- ==========================================================================
  IF v_mode = 'manual' THEN
    DECLARE
      v_changes jsonb;
      v_ch_edit jsonb;
      v_edit_id uuid;
      v_edit_idx integer;
      v_has_tier boolean;
      v_new_tier_id uuid;
      v_new_tier_slug text;
      v_new_tier_name text;
      v_new_tier_rank integer;
      v_new_tier_active boolean;
      v_new_nsfw boolean;
      v_new_beh text;
      v_new_pub boolean;
    BEGIN
      IF jsonb_typeof(v_req->'changes') = 'array' THEN
        v_changes := v_req->'changes';
      ELSIF v_req ? 'chapter_id' THEN
        v_changes := jsonb_build_array(v_req);
      ELSE
        v_changes := '[]'::jsonb;
      END IF;

      FOR v_ch_edit IN SELECT value FROM jsonb_array_elements(v_changes)
      LOOP
        v_edit_id := (v_ch_edit->>'chapter_id')::uuid;
        v_edit_idx := array_position(v_ch_ids, v_edit_id);
        IF v_edit_idx IS NULL THEN
          v_blocking := v_blocking || jsonb_build_array(jsonb_build_object(
            'code', 'chapter_not_found',
            'message', format('Chapter %s not found in story.', v_edit_id),
            'details', jsonb_build_object('chapter_id', v_edit_id)
          ));
          CONTINUE;
        END IF;

        v_new_pub := COALESCE((v_ch_edit->>'is_published')::boolean, v_to_pub[v_edit_idx]);
        v_new_nsfw := COALESCE((v_ch_edit->>'is_nsfw')::boolean, v_to_nsfw[v_edit_idx]);
        v_new_beh := COALESCE(NULLIF(btrim(v_ch_edit->>'release_behavior'), ''), v_to_beh[v_edit_idx]);

        IF v_new_beh NOT IN ('standard', 'fixed_audience') THEN
          v_blocking := v_blocking || jsonb_build_array(jsonb_build_object(
            'code', 'invalid_release_behavior',
            'message', format('Invalid release_behavior "%s".', v_new_beh),
            'details', jsonb_build_object('chapter_id', v_edit_id)
          ));
          CONTINUE;
        END IF;

        v_has_tier := (v_ch_edit ? 'required_tier_id') OR (v_ch_edit ? 'target_tier_id') OR (v_ch_edit ? 'target_tier_slug');
        IF v_has_tier THEN
          IF v_ch_edit ? 'required_tier_id' THEN
            v_new_tier_id := NULLIF(btrim(COALESCE(v_ch_edit->>'required_tier_id', '')), '')::uuid;
          ELSIF v_ch_edit ? 'target_tier_id' THEN
            v_new_tier_id := NULLIF(btrim(COALESCE(v_ch_edit->>'target_tier_id', '')), '')::uuid;
          ELSIF v_ch_edit ? 'target_tier_slug' THEN
            IF lower(btrim(COALESCE(v_ch_edit->>'target_tier_slug', ''))) IN ('', 'public', 'free') THEN
              v_new_tier_id := NULL;
            ELSE
              SELECT id INTO v_new_tier_id
              FROM public.reader_access_tiers
              WHERE slug = lower(btrim(v_ch_edit->>'target_tier_slug')) AND is_active = TRUE;
              IF v_new_tier_id IS NULL THEN
                v_blocking := v_blocking || jsonb_build_array(jsonb_build_object(
                  'code', 'invalid_tier',
                  'message', format('Unknown or inactive tier slug "%s".', v_ch_edit->>'target_tier_slug'),
                  'details', jsonb_build_object('chapter_id', v_edit_id)
                ));
                CONTINUE;
              END IF;
            END IF;
          END IF;
        ELSE
          v_new_tier_id := v_to_tier[v_edit_idx];
        END IF;

        -- Auto-floor NSFW when toggling is_nsfw=true on a public chapter if no explicit tier supplied
        IF v_new_nsfw = TRUE AND v_new_tier_id IS NULL AND NOT v_has_tier THEN
          v_new_tier_id := v_pass_tier_id;
        END IF;

        IF v_new_tier_id IS NULL THEN
          IF v_new_nsfw = TRUE THEN
            v_blocking := v_blocking || jsonb_build_array(jsonb_build_object(
              'code', 'nsfw_floor_violation',
              'message', 'Mature (18+) chapters require at least Mature Access Pass (rank >= 5).',
              'details', jsonb_build_object('chapter_id', v_edit_id)
            ));
            CONTINUE;
          END IF;
          v_new_tier_slug := 'public';
          v_new_tier_name := 'Public';
          v_new_tier_rank := 0;
        ELSE
          SELECT slug, name, tier_rank, is_active
            INTO v_new_tier_slug, v_new_tier_name, v_new_tier_rank, v_new_tier_active
          FROM public.reader_access_tiers
          WHERE id = v_new_tier_id;

          IF NOT FOUND OR v_new_tier_active IS NOT TRUE THEN
            v_blocking := v_blocking || jsonb_build_array(jsonb_build_object(
              'code', 'invalid_tier',
              'message', 'Selected tier does not exist or is inactive.',
              'details', jsonb_build_object('chapter_id', v_edit_id, 'tier_id', v_new_tier_id)
            ));
            CONTINUE;
          END IF;

          IF v_new_nsfw = TRUE AND v_new_tier_rank < 5 THEN
            v_blocking := v_blocking || jsonb_build_array(jsonb_build_object(
              'code', 'nsfw_floor_violation',
              'message', 'Mature (18+) chapters require an active tier with tier_rank >= 5.',
              'details', jsonb_build_object('chapter_id', v_edit_id, 'tier_id', v_new_tier_id)
            ));
            CONTINUE;
          END IF;
        END IF;

        v_to_pub[v_edit_idx] := v_new_pub;
        v_to_nsfw[v_edit_idx] := v_new_nsfw;
        v_to_beh[v_edit_idx] := v_new_beh;
        v_to_tier[v_edit_idx] := v_new_tier_id;
        v_to_rank[v_edit_idx] := v_new_tier_rank;
        v_to_slug[v_edit_idx] := v_new_tier_slug;
        v_to_tname[v_edit_idx] := v_new_tier_name;
      END LOOP;
    END;

  -- ==========================================================================
  -- BRANCH B: PUBLISH / ADVANCE / SCHEDULED (General Set-Containment Engine)
  -- ==========================================================================
  ELSIF v_mode IN ('advance', 'publish', 'scheduled') THEN
    -- Initialize d_req[1..m] (represents levels k = 0..m-1)
    v_d_req := array_fill(0, ARRAY[v_m]);

    -- Pre-check: all currently published standard chapters must have valid active tiers
    FOR i IN 1..v_total LOOP
      IF v_ch_pub[i] = TRUE AND v_ch_beh[i] = 'standard' THEN
        IF v_ch_active[i] IS NOT TRUE THEN
          v_blocking := v_blocking || jsonb_build_array(jsonb_build_object(
            'code', 'invalid_chapter_tier',
            'message', format('Published chapter "%s" references an inactive or unrecognized tier.', v_ch_title[i]),
            'details', jsonb_build_object('chapter_id', v_ch_ids[i], 'required_tier_id', v_ch_tier[i])
          ));
        ELSIF v_ch_tier[i] IS NOT NULL
              AND v_ch_rank[i] >= 10
              AND array_position(v_tier_ids, v_ch_tier[i]) IS NULL THEN
          v_blocking := v_blocking || jsonb_build_array(jsonb_build_object(
            'code', 'invalid_chapter_tier',
            'message', format('Published chapter "%s" references an unrecognized tier rank.', v_ch_title[i]),
            'details', jsonb_build_object('chapter_id', v_ch_ids[i], 'required_tier_id', v_ch_tier[i])
          ));
        END IF;
      END IF;
    END LOOP;

    -- Mode-specific setup
    IF v_mode = 'publish' OR (v_mode = 'scheduled' AND COALESCE(v_req->>'schedule_kind', 'publish_draft') = 'publish_draft') THEN
      v_target_ch_id := (v_req->>'chapter_id')::uuid;
      v_target_idx := array_position(v_ch_ids, v_target_ch_id);
      IF v_target_idx IS NULL THEN
        v_blocking := v_blocking || jsonb_build_array(jsonb_build_object(
          'code', 'chapter_not_found',
          'message', 'Draft chapter not found in story.',
          'details', jsonb_build_object('chapter_id', v_target_ch_id)
        ));
      ELSIF v_ch_pub[v_target_idx] = TRUE THEN
        v_blocking := v_blocking || jsonb_build_array(jsonb_build_object(
          'code', 'chapter_already_published',
          'message', 'Target chapter is already published.',
          'details', jsonb_build_object('chapter_id', v_target_ch_id)
        ));
      ELSE
        v_target_is_nsfw := COALESCE((v_req->>'is_nsfw')::boolean, v_ch_nsfw[v_target_idx]);
        v_target_beh := COALESCE(NULLIF(btrim(v_req->>'release_behavior'), ''), v_ch_beh[v_target_idx], 'standard');

        IF v_req ? 'target_tier_id' THEN
          v_target_tier_id := NULLIF(btrim(COALESCE(v_req->>'target_tier_id', '')), '')::uuid;
        ELSIF v_req ? 'target_tier_slug' THEN
          IF lower(btrim(COALESCE(v_req->>'target_tier_slug', ''))) IN ('', 'public', 'free') THEN
            v_target_tier_id := NULL;
          ELSE
            SELECT id INTO v_target_tier_id FROM public.reader_access_tiers
            WHERE slug = lower(btrim(v_req->>'target_tier_slug')) AND is_active = TRUE;
          END IF;
        ELSE
          v_target_tier_id := v_ch_tier[v_target_idx];
        END IF;

        IF v_target_tier_id IS NULL THEN
          IF v_target_is_nsfw = TRUE THEN
            v_blocking := v_blocking || jsonb_build_array(jsonb_build_object(
              'code', 'nsfw_floor_violation',
              'message', 'Mature (18+) chapters require at least Mature Access Pass (rank >= 5).',
              'details', jsonb_build_object('chapter_id', v_target_ch_id)
            ));
          ELSE
            v_target_tier_slug := 'public';
            v_target_tier_name := 'Public';
            v_target_tier_rank := 0;
            v_k_pub := 0;
          END IF;
        ELSE
          SELECT slug, name, tier_rank, is_active
            INTO v_target_tier_slug, v_target_tier_name, v_target_tier_rank, v_target_tier_active
          FROM public.reader_access_tiers WHERE id = v_target_tier_id;

          IF NOT FOUND OR v_target_tier_active IS NOT TRUE THEN
            v_blocking := v_blocking || jsonb_build_array(jsonb_build_object(
              'code', 'invalid_tier',
              'message', 'Target tier does not exist or is inactive.',
              'details', jsonb_build_object('tier_id', v_target_tier_id)
            ));
          ELSIF v_target_is_nsfw = TRUE AND v_target_tier_rank < 5 THEN
            v_blocking := v_blocking || jsonb_build_array(jsonb_build_object(
              'code', 'nsfw_floor_violation',
              'message', 'Mature (18+) chapters require an active tier with tier_rank >= 5.',
              'details', jsonb_build_object('tier_id', v_target_tier_id)
            ));
          ELSE
            IF v_target_tier_rank < v_tier_ranks[1] THEN
              v_k_pub := 0;
            ELSE
              v_k_pub := array_position(v_tier_ids, v_target_tier_id);
              IF v_k_pub IS NULL THEN
                v_blocking := v_blocking || jsonb_build_array(jsonb_build_object(
                  'code', 'invalid_tier',
                  'message', 'Target tier is not part of the active paid ladder.',
                  'details', jsonb_build_object('tier_id', v_target_tier_id)
                ));
              END IF;
            END IF;
          END IF;
        END IF;

        IF jsonb_array_length(v_blocking) = 0 THEN
          v_to_pub[v_target_idx] := TRUE;
          v_to_nsfw[v_target_idx] := v_target_is_nsfw;
          v_to_beh[v_target_idx] := v_target_beh;
          v_to_tier[v_target_idx] := v_target_tier_id;
          v_to_rank[v_target_idx] := v_target_tier_rank;
          v_to_slug[v_target_idx] := v_target_tier_slug;
          v_to_tname[v_target_idx] := v_target_tier_name;

          -- Check continuity for publishing a standard chapter
          IF v_target_beh = 'standard' THEN
            v_prev_conflict_id := NULL;
            v_next_conflict_id := NULL;

            FOR i IN 1..v_total LOOP
              IF i <> v_target_idx AND v_ch_pub[i] = TRUE AND v_ch_beh[i] = 'standard' THEN
                v_lvl := CASE WHEN v_ch_rank[i] < v_tier_ranks[1] THEN 0 ELSE array_position(v_tier_ids, v_ch_tier[i]) END;
                IF v_ch_pos[i] < v_ch_pos[v_target_idx] AND v_lvl > v_k_pub THEN
                  v_prev_conflict_id := v_ch_ids[i];
                  v_prev_conflict_pos := v_ch_pos[i];
                  v_prev_conflict_lvl := v_lvl;
                ELSIF v_ch_pos[i] > v_ch_pos[v_target_idx] AND v_lvl < v_k_pub AND v_next_conflict_id IS NULL THEN
                  v_next_conflict_id := v_ch_ids[i];
                  v_next_conflict_pos := v_ch_pos[i];
                  v_next_conflict_lvl := v_lvl;
                END IF;
              END IF;
            END LOOP;

            IF v_prev_conflict_id IS NOT NULL OR v_next_conflict_id IS NOT NULL THEN
              v_stricter_tier_id := CASE WHEN v_prev_conflict_id IS NOT NULL THEN v_tier_ids[v_prev_conflict_lvl] ELSE v_target_tier_id END;
              v_stricter_tier_name := CASE WHEN v_prev_conflict_id IS NOT NULL THEN v_tier_names[v_prev_conflict_lvl] ELSE v_target_tier_name END;
              v_item := jsonb_build_object(
                'code', 'reading_order_inversion',
                'message', CASE
                  WHEN v_prev_conflict_id IS NOT NULL THEN
                    format('Publishing at %s places a looser chapter after an earlier %s chapter (position %s).', v_target_tier_name, v_stricter_tier_name, v_prev_conflict_pos)
                  ELSE
                    format('Publishing at %s places a stricter chapter before a later looser chapter (position %s).', v_target_tier_name, v_next_conflict_pos)
                END,
                'details', jsonb_build_object(
                  'chapter_id', v_target_ch_id,
                  'earlier_stricter_chapter_id', v_prev_conflict_id,
                  'later_looser_chapter_id', v_next_conflict_id
                ),
                'suggested_resolutions', jsonb_build_array(
                  jsonb_build_object(
                    'id', 'publish_stricter_and_advance',
                    'recommended', true,
                    'label', format('Publish to %s and advance earlier chapter to %s', v_stricter_tier_name, v_target_tier_name)
                  ),
                  jsonb_build_object(
                    'id', 'move_both_to_target',
                    'recommended', false,
                    'label', format('Move earlier chapter and this chapter both to %s', v_target_tier_name)
                  ),
                  jsonb_build_object(
                    'id', 'allow_reading_gap',
                    'recommended', false,
                    'label', 'Publish anyway (allow reading-order gap)'
                  )
                )
              );
              IF v_allow_gap THEN
                v_warnings := v_warnings || jsonb_build_array(v_item);
              ELSE
                v_blocking := v_blocking || jsonb_build_array(v_item);
              END IF;
            END IF;

            -- Cascade vector for publish
            v_cascade_mode := lower(btrim(COALESCE(v_req->>'cascade_mode', v_req->>'advance_mode', 'publish_only')));
            IF v_cascade_mode IN ('publish_and_advance_all', 'all') THEN
              FOR k IN 0..(v_k_pub - 1) LOOP
                v_d_req[k + 1] := 1;
              END LOOP;
            ELSIF v_cascade_mode IN ('publish_and_advance_paid', 'paid_only') THEN
              FOR k IN 1..(v_k_pub - 1) LOOP
                v_d_req[k + 1] := 1;
              END LOOP;
            END IF;
          END IF;
        END IF;
      END IF;

    ELSIF v_mode = 'scheduled' AND COALESCE(v_req->>'schedule_kind', '') = 'tier_drop' THEN
      v_target_ch_id := (v_req->>'chapter_id')::uuid;
      v_target_idx := array_position(v_ch_ids, v_target_ch_id);
      IF v_target_idx IS NULL THEN
        v_blocking := v_blocking || jsonb_build_array(jsonb_build_object(
          'code', 'chapter_not_found',
          'message', 'Scheduled chapter not found in story.',
          'details', jsonb_build_object('chapter_id', v_target_ch_id)
        ));
      ELSIF v_ch_pub[v_target_idx] IS NOT TRUE THEN
        v_blocking := v_blocking || jsonb_build_array(jsonb_build_object(
          'code', 'chapter_not_published',
          'message', 'Scheduled tier_drop chapter is not published.',
          'details', jsonb_build_object('chapter_id', v_target_ch_id)
        ));
      ELSE
        v_target_tier_id := NULLIF(btrim(COALESCE(v_req->>'target_tier_id', '')), '')::uuid;
        IF v_target_tier_id IS NULL THEN
          IF v_ch_nsfw[v_target_idx] = TRUE THEN
            v_blocking := v_blocking || jsonb_build_array(jsonb_build_object(
              'code', 'nsfw_floor_violation',
              'message', 'Mature chapter cannot drop to Public (NULL).',
              'details', jsonb_build_object('chapter_id', v_target_ch_id)
            ));
          ELSE
            v_target_tier_slug := 'public';
            v_target_tier_name := 'Public';
            v_target_tier_rank := 0;
            v_k_pub := 0;
          END IF;
        ELSE
          SELECT slug, name, tier_rank, is_active
            INTO v_target_tier_slug, v_target_tier_name, v_target_tier_rank, v_target_tier_active
          FROM public.reader_access_tiers WHERE id = v_target_tier_id;
          IF NOT FOUND OR v_target_tier_active IS NOT TRUE THEN
            v_blocking := v_blocking || jsonb_build_array(jsonb_build_object(
              'code', 'invalid_tier',
              'message', 'Scheduled target tier is missing or inactive.',
              'details', jsonb_build_object('tier_id', v_target_tier_id)
            ));
          ELSIF v_ch_nsfw[v_target_idx] = TRUE AND v_target_tier_rank < 5 THEN
            v_blocking := v_blocking || jsonb_build_array(jsonb_build_object(
              'code', 'nsfw_floor_violation',
              'message', 'Mature chapter requires active tier with rank >= 5.',
              'details', jsonb_build_object('tier_id', v_target_tier_id)
            ));
          ELSE
            v_k_pub := CASE WHEN v_target_tier_rank < v_tier_ranks[1] THEN 0 ELSE array_position(v_tier_ids, v_target_tier_id) END;
          END IF;
        END IF;

        IF jsonb_array_length(v_blocking) = 0 THEN
          v_to_tier[v_target_idx] := v_target_tier_id;
          v_to_rank[v_target_idx] := v_target_tier_rank;
          v_to_slug[v_target_idx] := v_target_tier_slug;
          v_to_tname[v_target_idx] := v_target_tier_name;

          IF v_ch_beh[v_target_idx] = 'standard' THEN
            v_cascade_mode := lower(btrim(COALESCE(v_req->>'cascade_mode', v_req->>'advance_mode', 'none')));
            IF v_cascade_mode IN ('all', 'publish_and_advance_all') THEN
              FOR k IN 0..(v_k_pub - 1) LOOP
                v_d_req[k + 1] := 1;
              END LOOP;
            ELSIF v_cascade_mode IN ('paid_only', 'publish_and_advance_paid') THEN
              FOR k IN 1..(v_k_pub - 1) LOOP
                v_d_req[k + 1] := 1;
              END LOOP;
            END IF;
          END IF;
        END IF;
      END IF;

    ELSIF v_mode = 'advance' THEN
      v_scope := lower(btrim(COALESCE(v_req->>'advance_scope', 'all')));
      v_steps := GREATEST(0, COALESCE((v_req->>'steps')::integer, 1));
      IF v_scope = 'all' THEN
        FOR k IN 0..(v_m - 1) LOOP
          v_d_req[k + 1] := v_steps;
        END LOOP;
      ELSIF v_scope = 'paid_only' THEN
        v_d_req[1] := 0;
        FOR k IN 1..(v_m - 1) LOOP
          v_d_req[k + 1] := v_steps;
        END LOOP;
      ELSIF v_scope = 'custom' THEN
        DECLARE
          v_cd jsonb := COALESCE(v_req->'custom_deltas', '{}'::jsonb);
          v_val text;
        BEGIN
          v_val := COALESCE(v_cd->>'baseline', v_cd->>'public', v_cd->>'0', '0');
          v_d_req[1] := GREATEST(0, v_val::integer);
          FOR k IN 1..(v_m - 1) LOOP
            v_val := COALESCE(v_cd->>(v_tier_slugs[k]), v_cd->>(v_tier_ids[k]::text), v_cd->>(k::text), '0');
            v_d_req[k + 1] := GREATEST(0, v_val::integer);
          END LOOP;
        END;
      ELSE
        v_blocking := v_blocking || jsonb_build_array(jsonb_build_object(
          'code', 'invalid_advance_scope',
          'message', format('Unsupported advance_scope "%s".', v_scope)
        ));
      END IF;
    END IF;

    -- Detect mid-story unpublished draft gaps (always reported even if another conflict blocks!)
    FOR i IN 1..v_total LOOP
      IF v_to_pub[i] = FALSE AND v_ch_pos[i] < GREATEST(v_max_pub_pos, COALESCE(v_ch_pos[v_target_idx], 0)) THEN
        v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
          'code', 'unpublished_draft_gap',
          'message', format('Unpublished draft "%s" at position %s sits before later published chapters and is skipped by advancement.', v_ch_title[i], v_ch_pos[i]),
          'details', jsonb_build_object('chapter_id', v_ch_ids[i], 'reading_position', v_ch_pos[i])
        ));
      END IF;
    END LOOP;

    -- Build eligible standard sequence E (from working target state after draft/tier_drop insertion)
    IF jsonb_array_length(v_blocking) = 0 THEN
      FOR i IN 1..v_total LOOP
        IF v_to_pub[i] = TRUE AND v_to_beh[i] = 'standard' THEN
          v_L := v_L + 1;
          v_e_idx := array_append(v_e_idx, i);
          v_lvl := CASE WHEN v_to_rank[i] < v_tier_ranks[1] THEN 0 ELSE array_position(v_tier_ids, v_to_tier[i]) END;
          v_e_lvl := array_append(v_e_lvl, v_lvl);
        END IF;
      END LOOP;

      -- Detect existing reading-order gaps in E
      IF v_L >= 2 THEN
        FOR i IN 1..(v_L - 1) LOOP
          IF v_e_lvl[i] > v_e_lvl[i + 1] THEN
            v_gap_found := TRUE;
            EXIT;
          END IF;
        END LOOP;
        IF v_gap_found THEN
          v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
            'code', 'reading_order_gap',
            'message', 'Published chapters contain a reading-order tier gap. Set-containment advancement will heal earliest unread chapters cleanly without revoking access.'
          ));
        END IF;
      END IF;

      -- Compute accessible sets R[k] and unread ordered sequences U[k] for k = 0..m-1
      v_avail := array_fill(0, ARRAY[v_m]);
      v_r_init := array_fill('[]'::jsonb, ARRAY[v_m + 1]);
      v_u_list := array_fill('[]'::jsonb, ARRAY[v_m]);

      FOR k IN 0..(v_m - 1) LOOP
        v_arr := ARRAY[]::integer[];
        FOR i IN 1..v_L LOOP
          IF v_e_lvl[i] <= k THEN
            v_r_init[k + 1] := v_r_init[k + 1] || to_jsonb(i);
          ELSE
            v_u_list[k + 1] := v_u_list[k + 1] || to_jsonb(i);
            v_avail[k + 1] := v_avail[k + 1] + 1;
          END IF;
        END LOOP;
      END LOOP;
      -- R[m] = E
      FOR i IN 1..v_L LOOP
        v_r_init[v_m + 1] := v_r_init[v_m + 1] || to_jsonb(i);
      END LOOP;

      -- Step 2: Shortfall Resolution
      v_d_eff := v_d_req;
      FOR k IN 0..(v_m - 1) LOOP
        IF v_d_req[k + 1] > 0 THEN
          IF v_uniform_n IS NULL THEN
            v_uniform_n := v_d_req[k + 1];
          ELSIF v_uniform_n <> v_d_req[k + 1] THEN
            v_is_uniform := FALSE;
          END IF;
          IF v_avail[k + 1] < v_n_safe THEN
            v_n_safe := v_avail[k + 1];
          END IF;
          IF v_d_req[k + 1] > v_avail[k + 1] THEN
            v_has_shortfall := TRUE;
          END IF;
        END IF;
      END LOOP;

      IF v_has_shortfall THEN
        IF v_is_uniform THEN
          IF v_shortfall_policy = 'strict' THEN
            v_blocking := v_blocking || jsonb_build_array(jsonb_build_object(
              'code', 'insufficient_surplus',
              'message', format('Requested +%s exceeds maximum safe uniform advance +%s.', v_uniform_n, v_n_safe),
              'details', jsonb_build_object('requested', v_uniform_n, 'max_safe', v_n_safe, 'available_by_level', to_jsonb(v_avail))
            ));
          ELSIF v_shortfall_policy = 'max_available' THEN
            FOR k IN 0..(v_m - 1) LOOP
              v_d_eff[k + 1] := LEAST(v_d_req[k + 1], v_avail[k + 1]);
            END LOOP;
            v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
              'code', 'shortfall_clamped_max_available',
              'message', format('Insufficient surplus for uniform +%s; clamped per audience (max_available), which shrinks higher tier gaps.', v_uniform_n),
              'details', jsonb_build_object('requested', to_jsonb(v_d_req), 'applied', to_jsonb(v_d_eff), 'available', to_jsonb(v_avail))
            ));
          ELSE
            -- preserve_gaps (default)
            FOR k IN 0..(v_m - 1) LOOP
              IF v_d_req[k + 1] > 0 THEN
                v_d_eff[k + 1] := LEAST(v_d_req[k + 1], v_n_safe);
              END IF;
            END LOOP;
            v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
              'code', CASE WHEN v_n_safe = 0 THEN 'insufficient_surplus_noop' ELSE 'shortfall_clamped_preserve_gaps' END,
              'message', format('Insufficient surplus for +%s; scaled uniform advance to +%s to preserve tier gaps.', v_uniform_n, v_n_safe),
              'details', jsonb_build_object('requested', v_uniform_n, 'applied', v_n_safe, 'available_by_level', to_jsonb(v_avail))
            ));
          END IF;
        ELSE
          -- Unequal custom request with shortfall
          IF v_shortfall_policy = 'max_available' THEN
            FOR k IN 0..(v_m - 1) LOOP
              v_d_eff[k + 1] := LEAST(v_d_req[k + 1], v_avail[k + 1]);
            END LOOP;
            v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
              'code', 'shortfall_clamped_max_available',
              'message', 'Custom advance request exceeded available unread chapters; clamped per audience.',
              'details', jsonb_build_object('requested', to_jsonb(v_d_req), 'applied', to_jsonb(v_d_eff), 'available', to_jsonb(v_avail))
            ));
          ELSE
            v_blocking := v_blocking || jsonb_build_array(jsonb_build_object(
              'code', 'insufficient_surplus',
              'message', 'Custom advance request exceeds available unread chapters for one or more audiences.',
              'details', jsonb_build_object('requested', to_jsonb(v_d_req), 'available', to_jsonb(v_avail))
            ));
          END IF;
        END IF;
      END IF;

      -- Step 3: Raw Target Sets, Set-Containment Inversion Detection & Cumulative Set-Union Closure
      IF jsonb_array_length(v_blocking) = 0 THEN
        v_r_raw := array_fill('[]'::jsonb, ARRAY[v_m + 1]);
        v_r_star := array_fill('[]'::jsonb, ARRAY[v_m + 1]);

        FOR k IN 0..(v_m - 1) LOOP
          -- R_raw(T_k) = R(T_k) U U_k[1..d_eff[k]]
          SELECT COALESCE(jsonb_agg(val ORDER BY val), '[]'::jsonb) INTO v_item
          FROM (
            SELECT value::integer AS val FROM jsonb_array_elements(v_r_init[k + 1])
            UNION
            SELECT value::integer AS val
            FROM jsonb_array_elements(v_u_list[k + 1]) WITH ORDINALITY AS u(value, ord)
            WHERE u.ord <= v_d_eff[k + 1]
          ) s;
          v_r_raw[k + 1] := v_item;
        END LOOP;
        v_r_raw[v_m + 1] := v_r_init[v_m + 1];

        -- Cumulative Set-Union Closure: R*(0) = R_raw(0); R*(k) = R_raw(k) U R*(k-1)
        v_r_star[1] := v_r_raw[1];

        FOR k IN 1..v_m LOOP
          SELECT COALESCE(array_agg(value::integer ORDER BY value::integer), ARRAY[]::integer[])
            INTO v_raw_set
          FROM jsonb_array_elements(v_r_raw[k + 1]);

          SELECT COALESCE(array_agg(value::integer ORDER BY value::integer), ARRAY[]::integer[])
            INTO v_prev_star
          FROM jsonb_array_elements(v_r_star[k]);

          SELECT COALESCE(array_agg(val ORDER BY val), ARRAY[]::integer[])
            INTO v_cur_star
          FROM (
            SELECT unnest(v_raw_set) AS val
            UNION
            SELECT unnest(v_prev_star) AS val
          ) u;

          v_r_star[k + 1] := to_jsonb(v_cur_star);

          -- Set-containment inversion check: inherited = R*(k) \ R_raw(k)
          SELECT COALESCE(array_agg(val ORDER BY val), ARRAY[]::integer[])
            INTO v_inherited
          FROM (
            SELECT unnest(v_cur_star) AS val
            EXCEPT
            SELECT unnest(v_raw_set) AS val
          ) diff;

          IF cardinality(v_inherited) > 0 AND k < v_m THEN
            SELECT COALESCE(jsonb_agg(v_ch_ids[v_e_idx[x]] ORDER BY x), '[]'::jsonb)
              INTO v_inherited_ids
            FROM unnest(v_inherited) AS x;

            SELECT count(*) INTO v_eff_delta
            FROM (
              SELECT unnest(v_cur_star) AS val
              EXCEPT
              SELECT value::integer FROM jsonb_array_elements(v_r_init[k + 1])
            ) gained;

            v_item := jsonb_build_object(
              'code', CASE WHEN v_allow_expansion THEN 'hierarchy_expansion_applied' ELSE 'hierarchy_inversion' END,
              'message', format(
                'Advancing a lower audience would grant chapters not yet in %s''s target set (%s requested +%s, effective +%s via cumulative inheritance).',
                v_tier_names[k], v_tier_names[k], v_d_eff[k + 1], v_eff_delta
              ),
              'details', jsonb_build_object(
                'tier_id', v_tier_ids[k],
                'tier_slug', v_tier_slugs[k],
                'tier_name', v_tier_names[k],
                'requested_delta', v_d_eff[k + 1],
                'effective_delta', v_eff_delta,
                'inherited_chapter_ids', v_inherited_ids
              )
            );
            IF v_allow_expansion THEN
              v_warnings := v_warnings || jsonb_build_array(v_item);
            ELSE
              v_blocking := v_blocking || jsonb_build_array(v_item);
            END IF;
          END IF;

          -- Zero-width collapse warning (non-blocking)
          IF k < v_m
             AND v_r_star[k + 1] = v_r_star[k]
             AND v_r_init[k + 1] <> v_r_init[k] THEN
            v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
              'code', 'tier_zero_width_collapsed',
              'message', format('%s now has the same chapter set as the tier below it (zero exclusive width).', v_tier_names[k]),
              'details', jsonb_build_object('tier_slug', v_tier_slugs[k], 'tier_name', v_tier_names[k])
            ));
          END IF;
        END LOOP;

        -- Step 4: Derive target level l'(c) = min { k in 0..m | c in R*(T_k) }
        v_e_new_lvl := array_fill(v_m, ARRAY[v_L]);
        FOR i IN 1..v_L LOOP
          FOR k IN 0..v_m LOOP
            IF v_r_star[k + 1] @> to_jsonb(i) THEN
              v_e_new_lvl[i] := k;
              EXIT;
            END IF;
          END LOOP;

          v_idx := v_e_idx[i];
          IF v_e_new_lvl[i] < v_e_lvl[i] THEN
            IF v_e_new_lvl[i] >= 1 THEN
              v_to_tier[v_idx] := v_tier_ids[v_e_new_lvl[i]];
              v_to_slug[v_idx] := v_tier_slugs[v_e_new_lvl[i]];
              v_to_tname[v_idx] := v_tier_names[v_e_new_lvl[i]];
              v_to_rank[v_idx] := v_tier_ranks[v_e_new_lvl[i]];
            ELSE
              -- Baseline level 0: Public (NULL) for regular, webnovel-pass (rank 5) for mature
              IF v_to_nsfw[v_idx] = TRUE THEN
                v_to_tier[v_idx] := v_pass_tier_id;
                v_to_slug[v_idx] := 'webnovel-pass';
                v_to_tname[v_idx] := v_pass_tier_name;
                v_to_rank[v_idx] := v_pass_tier_rank;
              ELSE
                v_to_tier[v_idx] := NULL;
                v_to_slug[v_idx] := 'public';
                v_to_tname[v_idx] := 'Public';
                v_to_rank[v_idx] := 0;
              END IF;
            END IF;
          END IF;
        END LOOP;

        -- Scheduled tier_drop post-check: verify no continuity inversion introduced on target chapter
        IF v_mode = 'scheduled' AND COALESCE(v_req->>'schedule_kind', '') = 'tier_drop'
           AND v_target_idx IS NOT NULL AND v_ch_beh[v_target_idx] = 'standard' THEN
          DECLARE
            v_tgt_e integer := array_position(v_e_idx, v_target_idx);
          BEGIN
            IF v_tgt_e IS NOT NULL THEN
              FOR i IN 1..(v_tgt_e - 1) LOOP
                IF v_e_new_lvl[i] > v_e_new_lvl[v_tgt_e] THEN
                  v_item := jsonb_build_object(
                    'code', 'reading_order_inversion',
                    'message', 'Scheduled tier drop would create a reading-order inversion behind a stricter earlier chapter.',
                    'details', jsonb_build_object('chapter_id', v_target_ch_id, 'earlier_chapter_id', v_ch_ids[v_e_idx[i]])
                  );
                  IF v_allow_gap THEN
                    v_warnings := v_warnings || jsonb_build_array(v_item);
                  ELSE
                    v_blocking := v_blocking || jsonb_build_array(v_item);
                  END IF;
                  EXIT;
                END IF;
              END LOOP;
            END IF;
          END;
        END IF;
      END IF;
    END IF;
  ELSE
    v_blocking := v_blocking || jsonb_build_array(jsonb_build_object(
      'code', 'invalid_mode',
      'message', format('Unsupported release preview mode "%s".', v_mode)
    ));
  END IF;

  -- ==========================================================================
  -- Build chapter_movements[], reader_gains[], after_tally & schedule conflicts
  -- ==========================================================================
  FOR i IN 1..v_total LOOP
    IF v_ch_pub[i] IS DISTINCT FROM v_to_pub[i]
       OR v_ch_tier[i] IS DISTINCT FROM v_to_tier[i]
       OR v_ch_nsfw[i] IS DISTINCT FROM v_to_nsfw[i]
       OR v_ch_beh[i] IS DISTINCT FROM v_to_beh[i] THEN

      v_moved_ids := array_append(v_moved_ids, v_ch_ids[i]);
      v_action := CASE
        WHEN v_ch_pub[i] = FALSE AND v_to_pub[i] = TRUE THEN 'published'
        WHEN v_ch_pub[i] = TRUE AND v_to_pub[i] = FALSE THEN 'unpublished'
        ELSE 'tier_changed'
      END;

      v_from_rank_eff := CASE WHEN v_ch_pub[i] = FALSE THEN 999999 ELSE COALESCE(v_ch_rank[i], 0) END;
      v_to_rank_eff := COALESCE(v_to_rank[i], 0);

      -- Compute exact audiences gaining access: A in A(c) where to_rank <= rank(A) < from_rank
      v_aud_gaining := '[]'::jsonb;
      v_boundaries := 0;
      IF v_to_pub[i] = TRUE AND v_to_rank_eff < v_from_rank_eff THEN
        -- Highest paid tier down to lowest paid tier
        FOR k IN REVERSE v_m..1 LOOP
          IF v_to_rank_eff <= v_tier_ranks[k] AND v_tier_ranks[k] < v_from_rank_eff THEN
            v_boundaries := v_boundaries + 1;
            v_aud_gaining := v_aud_gaining || jsonb_build_array(jsonb_build_object(
              'slug', v_tier_slugs[k],
              'name', v_tier_names[k],
              'rank', v_tier_ranks[k]
            ));
          END IF;
        END LOOP;
        -- Baseline rung (Mature Access Pass for NSFW, Public for Regular)
        IF v_to_nsfw[i] = TRUE THEN
          IF v_to_rank_eff <= v_pass_tier_rank AND v_pass_tier_rank < v_from_rank_eff THEN
            v_boundaries := v_boundaries + 1;
            v_aud_gaining := v_aud_gaining || jsonb_build_array(jsonb_build_object(
              'slug', 'webnovel-pass',
              'name', v_pass_tier_name,
              'rank', v_pass_tier_rank
            ));
          END IF;
        ELSE
          IF v_to_rank_eff <= 0 AND 0 < v_from_rank_eff THEN
            v_boundaries := v_boundaries + 1;
            v_aud_gaining := v_aud_gaining || jsonb_build_array(jsonb_build_object(
              'slug', 'public',
              'name', 'Public',
              'rank', 0
            ));
          END IF;
        END IF;
      END IF;

      IF v_boundaries >= 2 THEN
        v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
          'code', 'multi_boundary_crossing',
          'message', format('"%s" crosses %s audience boundaries (%s -> %s).', v_ch_title[i], v_boundaries,
            CASE WHEN v_ch_pub[i] = FALSE THEN 'Draft' ELSE v_ch_tname[i] END, v_to_tname[i]),
          'details', jsonb_build_object('chapter_id', v_ch_ids[i], 'boundaries_crossed', v_boundaries)
        ));
      END IF;

      v_movements := v_movements || jsonb_build_array(jsonb_build_object(
        'chapter_id', v_ch_ids[i],
        'reading_position', v_ch_pos[i],
        'display_number', v_ch_disp[i],
        'chapter_order', v_ch_order[i],
        'title', v_ch_title[i],
        'is_nsfw', v_to_nsfw[i],
        'from_is_nsfw', v_ch_nsfw[i],
        'to_is_nsfw', v_to_nsfw[i],
        'release_behavior', v_to_beh[i],
        'from_release_behavior', v_ch_beh[i],
        'to_release_behavior', v_to_beh[i],
        'action', v_action,
        'from_published', v_ch_pub[i],
        'to_published', v_to_pub[i],
        'from_tier_id', v_ch_tier[i],
        'from_tier_slug', CASE WHEN v_ch_pub[i] = FALSE THEN 'draft' ELSE v_ch_slug[i] END,
        'from_tier_name', CASE WHEN v_ch_pub[i] = FALSE THEN 'Draft' ELSE v_ch_tname[i] END,
        'from_tier_rank', CASE WHEN v_ch_pub[i] = FALSE THEN NULL ELSE v_ch_rank[i] END,
        'to_tier_id', v_to_tier[i],
        'to_tier_slug', v_to_slug[i],
        'to_tier_name', v_to_tname[i],
        'to_tier_rank', v_to_rank[i],
        'boundaries_crossed', v_boundaries,
        'audiences_gaining', v_aud_gaining
      ));
    END IF;
  END LOOP;

  -- Build Format A reader_gains[] ordered highest rank first, chapters sorted DESC by reading_position
  FOR v_rec IN
    SELECT * FROM (
      SELECT slug, name, tier_rank AS rank FROM public.reader_access_tiers WHERE id = ANY(v_tier_ids)
      UNION ALL
      SELECT 'webnovel-pass'::text, v_pass_tier_name, v_pass_tier_rank
      UNION ALL
      SELECT 'public'::text, 'Public'::text, 0
    ) aud
    ORDER BY aud.rank DESC
  LOOP
    DECLARE
      v_aud_chapters jsonb;
    BEGIN
      SELECT COALESCE(jsonb_agg(
        jsonb_build_object(
          'chapter_id', m->>'chapter_id',
          'reading_position', (m->>'reading_position')::integer,
          'display_number', m->>'display_number',
          'chapter_order', (m->>'chapter_order')::integer,
          'title', m->>'title',
          'is_nsfw', (m->>'is_nsfw')::boolean,
          'from_tier_name', m->>'from_tier_name',
          'to_tier_name', m->>'to_tier_name',
          'boundaries_crossed', (m->>'boundaries_crossed')::integer
        )
        ORDER BY (m->>'reading_position')::integer DESC
      ), '[]'::jsonb)
      INTO v_aud_chapters
      FROM jsonb_array_elements(v_movements) m
      WHERE EXISTS (
        SELECT 1 FROM jsonb_array_elements(m->'audiences_gaining') ag
        WHERE ag->>'slug' = v_rec.slug
      );

      IF jsonb_array_length(v_aud_chapters) > 0 THEN
        v_reader_gains := v_reader_gains || jsonb_build_array(jsonb_build_object(
          'audience_slug', v_rec.slug,
          'audience_name', v_rec.name,
          'audience_rank', v_rec.rank,
          'chapter_count', jsonb_array_length(v_aud_chapters),
          'chapters', v_aud_chapters
        ));
      END IF;
    END;
  END LOOP;

  -- Check conflicting pending schedules on moved chapters
  IF cardinality(v_moved_ids) > 0 THEN
    SELECT COALESCE(jsonb_agg(
      jsonb_build_object(
        'schedule_id', s.id,
        'chapter_id', s.chapter_id,
        'schedule_kind', s.schedule_kind,
        'release_at', s.release_at,
        'target_tier_id', s.target_tier_id,
        'advance_mode', s.advance_mode
      ) ORDER BY s.release_at ASC
    ), '[]'::jsonb)
    INTO v_conflicting_schedules
    FROM public.chapter_release_schedules s
    WHERE s.story_id = p_story_id
      AND s.chapter_id = ANY(v_moved_ids)
      AND s.status = 'pending'
      AND (v_mode <> 'scheduled' OR s.id IS DISTINCT FROM NULLIF(v_req->>'schedule_id', '')::uuid);
  END IF;

  -- Build after_tally from working target arrays
  WITH sim AS (
    SELECT
      v_ch_ids[g] AS id,
      v_ch_pos[g] AS reading_position,
      v_to_pub[g] AS is_published,
      v_to_beh[g] AS release_behavior,
      v_to_tier[g] AS required_tier_id,
      v_to_slug[g] AS tier_slug,
      v_to_rank[g] AS tier_rank
    FROM generate_series(1, v_total) g
  )
  SELECT jsonb_build_object(
    'published_total', COALESCE(sum(CASE WHEN is_published THEN 1 ELSE 0 END), 0),
    'draft_count', COALESCE(sum(CASE WHEN NOT is_published THEN 1 ELSE 0 END), 0),
    'public_count', COALESCE(sum(CASE WHEN is_published AND release_behavior = 'standard' AND required_tier_id IS NULL THEN 1 ELSE 0 END), 0),
    'mature_pass_count', COALESCE(sum(CASE WHEN is_published AND release_behavior = 'standard' AND tier_slug = 'webnovel-pass' THEN 1 ELSE 0 END), 0),
    'bonus_count', COALESCE(sum(CASE WHEN is_published AND release_behavior = 'fixed_audience' THEN 1 ELSE 0 END), 0),
    'surplus_count', COALESCE(sum(CASE WHEN is_published AND release_behavior = 'standard' AND required_tier_id = v_tier_ids[v_m] THEN 1 ELSE 0 END), 0),
    'tiers', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'tier_id', lt.id,
          'slug', lt.slug,
          'name', lt.name,
          'tier_rank', lt.tier_rank,
          'count', (SELECT count(*) FROM sim s2 WHERE s2.is_published AND s2.release_behavior = 'standard' AND s2.required_tier_id = lt.id),
          'target_count', (
            SELECT (w->>'count')::int
            FROM jsonb_array_elements(COALESCE(v_policy_rules->'windows', '[]'::jsonb)) w
            WHERE (w->>'tier_id')::uuid = lt.id
            LIMIT 1
          ),
          'cumulative_advance', (
            SELECT count(*) FROM sim s2
            WHERE s2.is_published AND s2.release_behavior = 'standard'
              AND s2.tier_rank >= 10 AND s2.tier_rank <= lt.tier_rank
          ),
          'min_position', (SELECT min(s2.reading_position) FROM sim s2 WHERE s2.is_published AND s2.release_behavior = 'standard' AND s2.required_tier_id = lt.id),
          'max_position', (SELECT max(s2.reading_position) FROM sim s2 WHERE s2.is_published AND s2.release_behavior = 'standard' AND s2.required_tier_id = lt.id)
        ) ORDER BY lt.tier_rank ASC
      )
      FROM public.reader_access_tiers lt
      WHERE lt.id = ANY(v_tier_ids)
    ), '[]'::jsonb)
  ) INTO v_after_tally
  FROM sim;

  v_summary_label := COALESCE(
    NULLIF(btrim(v_req->>'summary_label'), ''),
    CASE v_mode
      WHEN 'publish' THEN format('Publish %s (%s chapter changes)', COALESCE(v_ch_title[v_target_idx], 'chapter'), jsonb_array_length(v_movements))
      WHEN 'advance' THEN format('Advance %s +%s (%s chapters moved)', COALESCE(v_req->>'advance_scope', 'all'), COALESCE(v_req->>'steps', '1'), jsonb_array_length(v_movements))
      WHEN 'scheduled' THEN format('Scheduled release (%s chapter changes)', jsonb_array_length(v_movements))
      ELSE format('Manual access update (%s chapters)', jsonb_array_length(v_movements))
    END
  );

  RETURN jsonb_build_object(
    'ok', jsonb_array_length(v_blocking) = 0,
    'can_apply', jsonb_array_length(v_blocking) = 0 AND jsonb_array_length(v_movements) > 0,
    'mode', v_mode,
    'shortfall_policy', v_shortfall_policy,
    'summary_label', v_summary_label,
    'state_fingerprint', v_fingerprint,
    'chapter_movements', v_movements,
    'reader_gains', v_reader_gains,
    'before_tally', v_before_tally,
    'after_tally', v_after_tally,
    'conflicting_schedules', v_conflicting_schedules,
    'warnings', v_warnings,
    'blocking_conflicts', v_blocking,
    'readiness_checks', v_readiness
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.preview_chapter_release(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.preview_chapter_release(uuid, jsonb) TO authenticated, service_role;

-- ============================================================================
-- 7. apply_chapter_release_batch (Atomic Lock, Idempotency FIRST, Fingerprint SECOND)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.apply_chapter_release_batch(
  p_story_id uuid,
  p_request jsonb,
  p_expected_fingerprint text DEFAULT NULL,
  p_idempotency_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_req jsonb := COALESCE(p_request, '{}'::jsonb);
  v_idem text := NULLIF(btrim(COALESCE(p_idempotency_key, '')), '');
  v_req_hash text := md5(v_req::text);
  v_existing public.chapter_release_batches%ROWTYPE;
  v_story public.stories%ROWTYPE;
  v_live_fp text;
  v_preview jsonb;
  v_batch_id uuid;
  v_batch_type text;
  v_mode text := lower(btrim(COALESCE(v_req->>'mode', 'advance')));
  v_mov jsonb;
  v_moved_ids uuid[] := ARRAY[]::uuid[];
  v_policy_rules jsonb := '{}'::jsonb;
  v_grace_seconds integer := 180;
  v_announcements_paused boolean := FALSE;
  v_hide_mature boolean := FALSE;
  v_discord_role_id text := NULL;
  v_announce_discord boolean := COALESCE((v_req->>'announce_discord')::boolean, TRUE);
  v_cancel_schedules boolean := COALESCE((v_req->>'cancel_conflicting_schedules')::boolean, FALSE);
  v_discord_id uuid := NULL;
  v_notif_res jsonb;
  v_new_fp text;
  v_resp jsonb;
BEGIN
  IF NOT public.is_release_engine_worker() THEN
    RAISE EXCEPTION 'Admin or release worker privileges required.' USING ERRCODE = '42501';
  END IF;

  -- Lock story row for atomic serialization of concurrent releases & reorders
  SELECT * INTO v_story
  FROM public.stories
  WHERE id = p_story_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Story % not found.', p_story_id USING ERRCODE = 'P0002';
  END IF;

  -- 1. Check idempotency_key FIRST (before fingerprint check!)
  IF v_idem IS NOT NULL THEN
    SELECT * INTO v_existing
    FROM public.chapter_release_batches
    WHERE story_id = p_story_id
      AND idempotency_key = v_idem;

    IF FOUND THEN
      IF v_existing.request_hash IS DISTINCT FROM v_req_hash THEN
        RETURN jsonb_build_object(
          'ok', false,
          'error', 'idempotency_conflict',
          'message', 'Idempotency key was already used with a different request payload.',
          'batch_id', v_existing.id
        );
      END IF;

      RETURN COALESCE(
        v_existing.response_snapshot,
        jsonb_build_object('ok', true, 'batch_id', v_existing.id)
      ) || jsonb_build_object(
        'status', 'already_applied',
        'already_applied', true,
        'batch_id', v_existing.id
      );
    END IF;
  END IF;

  -- 2. Check expected_state_fingerprint SECOND
  v_live_fp := public.compute_story_release_fingerprint(p_story_id);
  IF p_expected_fingerprint IS NOT NULL AND p_expected_fingerprint <> v_live_fp THEN
    v_preview := public.preview_chapter_release(p_story_id, v_req);
    RETURN jsonb_build_object(
      'ok', false,
      'error', 'stale_preview',
      'message', 'Story chapter state changed since this preview was created. Review the refreshed preview before applying.',
      'expected_fingerprint', p_expected_fingerprint,
      'current_fingerprint', v_live_fp,
      'fresh_preview', v_preview
    );
  END IF;

  -- 3. Compute authoritative preview under story lock
  v_preview := public.preview_chapter_release(p_story_id, v_req);
  IF jsonb_array_length(v_preview->'blocking_conflicts') > 0 THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error', 'blocked',
      'message', COALESCE((v_preview->'blocking_conflicts'->0->>'message'), 'Release blocked by conflicts.'),
      'blocking_conflicts', v_preview->'blocking_conflicts',
      'preview', v_preview
    );
  END IF;

  IF jsonb_array_length(v_preview->'chapter_movements') = 0 THEN
    RETURN jsonb_build_object(
      'ok', true,
      'status', 'noop',
      'batch_id', NULL,
      'new_state_fingerprint', v_live_fp,
      'preview', v_preview
    );
  END IF;

  v_batch_type := CASE v_mode
    WHEN 'publish' THEN 'publish'
    WHEN 'advance' THEN 'advance'
    WHEN 'scheduled' THEN 'scheduled'
    ELSE 'manual'
  END;

  -- 4. Enable internal write guard bypass & suppress legacy trigger
  PERFORM set_config('app.allow_chapter_access_write', 'on', true);
  PERFORM set_config('app.suppress_chapter_notifications', 'on', true);

  INSERT INTO public.chapter_release_batches (
    story_id, batch_type, summary_label, idempotency_key, request_hash, request_payload, created_by
  )
  VALUES (
    p_story_id,
    v_batch_type,
    COALESCE(v_preview->>'summary_label', 'Chapter release'),
    v_idem,
    v_req_hash,
    v_req,
    auth.uid()
  )
  RETURNING id INTO v_batch_id;

  -- 5. Apply chapter updates & record immutable batch items
  FOR v_mov IN SELECT value FROM jsonb_array_elements(v_preview->'chapter_movements')
  LOOP
    v_moved_ids := array_append(v_moved_ids, (v_mov->>'chapter_id')::uuid);

    UPDATE public.chapters
    SET
      is_published = (v_mov->>'to_published')::boolean,
      required_tier_id = NULLIF(v_mov->>'to_tier_id', '')::uuid,
      is_nsfw = (v_mov->>'to_is_nsfw')::boolean,
      release_behavior = v_mov->>'to_release_behavior',
      updated_at = NOW()
    WHERE id = (v_mov->>'chapter_id')::uuid
      AND story_id = p_story_id;

    INSERT INTO public.chapter_release_batch_items (
      batch_id, chapter_id, reading_position_snapshot, display_number_snapshot,
      chapter_order_snapshot, chapter_title_snapshot, is_nsfw_snapshot, release_behavior_snapshot,
      action, from_published, to_published, from_tier_id, to_tier_id,
      from_tier_rank, to_tier_rank, from_is_nsfw, to_is_nsfw,
      from_release_behavior, to_release_behavior
    )
    VALUES (
      v_batch_id,
      (v_mov->>'chapter_id')::uuid,
      (v_mov->>'reading_position')::integer,
      v_mov->>'display_number',
      (v_mov->>'chapter_order')::integer,
      v_mov->>'title',
      (v_mov->>'to_is_nsfw')::boolean,
      v_mov->>'to_release_behavior',
      v_mov->>'action',
      (v_mov->>'from_published')::boolean,
      (v_mov->>'to_published')::boolean,
      NULLIF(v_mov->>'from_tier_id', '')::uuid,
      NULLIF(v_mov->>'to_tier_id', '')::uuid,
      NULLIF(v_mov->>'from_tier_rank', '')::integer,
      NULLIF(v_mov->>'to_tier_rank', '')::integer,
      (v_mov->>'from_is_nsfw')::boolean,
      (v_mov->>'to_is_nsfw')::boolean,
      v_mov->>'from_release_behavior',
      v_mov->>'to_release_behavior'
    );
  END LOOP;

  -- 6. Handle pending schedules on moved chapters
  IF cardinality(v_moved_ids) > 0 THEN
    IF v_cancel_schedules THEN
      UPDATE public.chapter_release_schedules
      SET status = 'canceled',
          conflict_reason = 'Canceled by manual release batch ' || v_batch_id::text,
          updated_at = NOW()
      WHERE story_id = p_story_id
        AND chapter_id = ANY(v_moved_ids)
        AND status = 'pending'
        AND (v_mode <> 'scheduled' OR id IS DISTINCT FROM NULLIF(v_req->>'schedule_id', '')::uuid);
    ELSE
      UPDATE public.chapter_release_schedules s
      SET status = 'needs_review',
          conflict_reason = 'Chapter state changed by release batch ' || v_batch_id::text,
          updated_at = NOW()
      FROM public.chapters c
      WHERE s.chapter_id = c.id
        AND s.story_id = p_story_id
        AND s.chapter_id = ANY(v_moved_ids)
        AND s.status = 'pending'
        AND (v_mode <> 'scheduled' OR s.id IS DISTINCT FROM NULLIF(v_req->>'schedule_id', '')::uuid)
        AND (
          c.is_published IS DISTINCT FROM s.expected_from_published
          OR c.required_tier_id IS DISTINCT FROM s.expected_from_tier_id
        );
    END IF;
  END IF;

  -- 7. Read story policy delivery defaults
  SELECT COALESCE(rules, '{}'::jsonb) INTO v_policy_rules
  FROM public.story_access_policies
  WHERE story_id = p_story_id
  LIMIT 1;

  v_grace_seconds := GREATEST(0, COALESCE((v_policy_rules->>'grace_seconds')::integer, 180));
  v_announcements_paused := COALESCE((v_policy_rules->>'announcements_paused')::boolean, FALSE);
  v_hide_mature := COALESCE((v_policy_rules->>'hide_mature_titles_in_discord')::boolean, FALSE);
  v_discord_role_id := NULLIF(btrim(COALESCE(v_policy_rules->>'discord_role_id', '')), '');

  -- 8. Release-oriented reader notifications & grace-windowed email queue
  v_notif_res := public.enqueue_release_batch_notifications(v_batch_id, v_grace_seconds);

  -- 9. Optional mistake-safe Discord announcement queue row (only when actual reader gains exist)
  IF v_announce_discord AND jsonb_array_length(v_preview->'reader_gains') > 0 THEN
    INSERT INTO public.discord_announcements (
      story_id, release_batch_id, status, send_after, payload_snapshot
    )
    VALUES (
      p_story_id,
      v_batch_id,
      CASE WHEN v_announcements_paused THEN 'paused' ELSE 'pending_grace' END,
      NOW() + make_interval(secs => v_grace_seconds),
      jsonb_build_object(
        'batch_id', v_batch_id,
        'story_id', p_story_id,
        'story_title', v_story.title,
        'story_slug', v_story.slug,
        'summary_label', v_preview->>'summary_label',
        'reader_gains', v_preview->'reader_gains',
        'hide_mature_titles', v_hide_mature,
        'discord_role_id', v_discord_role_id
      )
    )
    RETURNING id INTO v_discord_id;
  END IF;

  v_new_fp := public.compute_story_release_fingerprint(p_story_id);

  v_resp := jsonb_build_object(
    'ok', true,
    'status', 'applied',
    'already_applied', false,
    'batch_id', v_batch_id,
    'batch_type', v_batch_type,
    'summary_label', v_preview->>'summary_label',
    'moved_count', jsonb_array_length(v_preview->'chapter_movements'),
    'chapter_movements', v_preview->'chapter_movements',
    'reader_gains', v_preview->'reader_gains',
    'after_tally', v_preview->'after_tally',
    'notifications', v_notif_res,
    'discord_announcement_id', v_discord_id,
    'discord_status', CASE
      WHEN v_discord_id IS NULL THEN NULL
      WHEN v_announcements_paused THEN 'paused'
      ELSE 'pending_grace'
    END,
    'new_state_fingerprint', v_new_fp
  );

  UPDATE public.chapter_release_batches
  SET response_snapshot = v_resp
  WHERE id = v_batch_id;

  RETURN v_resp;
END;
$function$;

REVOKE ALL ON FUNCTION public.apply_chapter_release_batch(uuid, jsonb, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.apply_chapter_release_batch(uuid, jsonb, text, text) TO authenticated, service_role;

-- ============================================================================
-- 8. unpublish_chapters (Independent of editor prose; withdraws alerts/emails/Discord)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.unpublish_chapters(
  p_story_id uuid,
  p_chapter_ids uuid[],
  p_idempotency_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_idem text := NULLIF(btrim(COALESCE(p_idempotency_key, '')), '');
  v_req_hash text := md5(COALESCE(p_chapter_ids::text, ''));
  v_existing public.chapter_release_batches%ROWTYPE;
  v_batch_id uuid;
  v_ch record;
  v_unpub_ids uuid[] := ARRAY[]::uuid[];
  v_canceled_scheds integer := 0;
  v_withdrawn_notifs integer := 0;
  v_canceled_emails integer := 0;
  v_flagged_discord integer := 0;
  v_max_pub_pos integer := 0;
  v_warnings jsonb := '[]'::jsonb;
  v_new_fp text;
  v_resp jsonb;
  v_ann record;
  v_remaining_live integer;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin privileges required.' USING ERRCODE = '42501';
  END IF;

  PERFORM 1 FROM public.stories WHERE id = p_story_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Story % not found.', p_story_id USING ERRCODE = 'P0002';
  END IF;

  IF v_idem IS NOT NULL THEN
    SELECT * INTO v_existing
    FROM public.chapter_release_batches
    WHERE story_id = p_story_id AND idempotency_key = v_idem;
    IF FOUND THEN
      IF v_existing.request_hash IS DISTINCT FROM v_req_hash THEN
        RETURN jsonb_build_object('ok', false, 'error', 'idempotency_conflict', 'batch_id', v_existing.id);
      END IF;
      RETURN COALESCE(v_existing.response_snapshot, jsonb_build_object('ok', true, 'batch_id', v_existing.id))
        || jsonb_build_object('status', 'already_applied', 'already_applied', true);
    END IF;
  END IF;

  SELECT COALESCE(array_agg(c.id ORDER BY c.reading_position ASC), ARRAY[]::uuid[])
    INTO v_unpub_ids
  FROM public.chapters c
  WHERE c.story_id = p_story_id
    AND c.id = ANY(COALESCE(p_chapter_ids, ARRAY[]::uuid[]))
    AND c.is_published = TRUE;

  IF cardinality(v_unpub_ids) = 0 THEN
    RETURN jsonb_build_object(
      'ok', true,
      'status', 'noop',
      'unpublished_count', 0,
      'unpublished_chapter_ids', '[]'::jsonb,
      'new_state_fingerprint', public.compute_story_release_fingerprint(p_story_id)
    );
  END IF;

  PERFORM set_config('app.allow_chapter_access_write', 'on', true);
  PERFORM set_config('app.suppress_chapter_notifications', 'on', true);

  INSERT INTO public.chapter_release_batches (
    story_id, batch_type, summary_label, idempotency_key, request_hash, request_payload, created_by
  )
  VALUES (
    p_story_id,
    'unpublish',
    format('Unpublished %s chapter(s)', cardinality(v_unpub_ids)),
    v_idem,
    v_req_hash,
    jsonb_build_object('chapter_ids', to_jsonb(v_unpub_ids)),
    auth.uid()
  )
  RETURNING id INTO v_batch_id;

  FOR v_ch IN
    SELECT c.*, t.tier_rank
    FROM public.chapters c
    LEFT JOIN public.reader_access_tiers t ON t.id = c.required_tier_id
    WHERE c.id = ANY(v_unpub_ids)
    ORDER BY c.reading_position ASC
  LOOP
    -- ONLY flips is_published = FALSE; preserves content, title, required_tier_id, reading_position, display_number
    UPDATE public.chapters
    SET is_published = FALSE,
        updated_at = NOW()
    WHERE id = v_ch.id;

    INSERT INTO public.chapter_release_batch_items (
      batch_id, chapter_id, reading_position_snapshot, display_number_snapshot,
      chapter_order_snapshot, chapter_title_snapshot, is_nsfw_snapshot, release_behavior_snapshot,
      action, from_published, to_published, from_tier_id, to_tier_id,
      from_tier_rank, to_tier_rank, from_is_nsfw, to_is_nsfw,
      from_release_behavior, to_release_behavior
    )
    VALUES (
      v_batch_id, v_ch.id, v_ch.reading_position, v_ch.display_number,
      v_ch.chapter_order, v_ch.title, COALESCE(v_ch.is_nsfw, FALSE), v_ch.release_behavior,
      'unpublished', TRUE, FALSE, v_ch.required_tier_id, v_ch.required_tier_id,
      COALESCE(v_ch.tier_rank, 0), COALESCE(v_ch.tier_rank, 0),
      COALESCE(v_ch.is_nsfw, FALSE), COALESCE(v_ch.is_nsfw, FALSE),
      v_ch.release_behavior, v_ch.release_behavior
    );
  END LOOP;

  -- Cancel pending schedules on unpublished chapters
  UPDATE public.chapter_release_schedules
  SET status = 'canceled',
      conflict_reason = 'Chapter unpublished in batch ' || v_batch_id::text,
      updated_at = NOW()
  WHERE chapter_id = ANY(v_unpub_ids)
    AND status IN ('pending', 'needs_review');
  GET DIAGNOSTICS v_canceled_scheds = ROW_COUNT;

  -- Cancel queued emails first (detaching notification_id so audit row stays 'canceled' when unread alerts are deleted)
  UPDATE public.reader_email_queue req
  SET status = 'canceled',
      notification_id = NULL,
      error = 'Chapter unpublished'
  WHERE req.status = 'queued'
    AND req.notification_id IN (
      SELECT rn.id FROM public.reader_notifications rn
      WHERE rn.chapter_id = ANY(v_unpub_ids)
    );
  GET DIAGNOSTICS v_canceled_emails = ROW_COUNT;

  -- Delete unread in-app alerts
  DELETE FROM public.reader_notifications
  WHERE chapter_id = ANY(v_unpub_ids)
    AND read_at IS NULL;
  GET DIAGNOSTICS v_withdrawn_notifs = ROW_COUNT;

  -- Update or flag linked Discord announcements
  FOR v_ann IN
    SELECT da.*
    FROM public.discord_announcements da
    WHERE da.status IN ('pending_grace', 'sending', 'sent', 'edited', 'retry_wait', 'paused')
      AND EXISTS (
        SELECT 1
        FROM public.chapter_release_batch_items bi
        WHERE bi.batch_id = da.release_batch_id
          AND bi.chapter_id = ANY(v_unpub_ids)
      )
    FOR UPDATE
  LOOP
    SELECT count(*) INTO v_remaining_live
    FROM public.chapter_release_batch_items bi
    JOIN public.chapters c ON c.id = bi.chapter_id
    WHERE bi.batch_id = v_ann.release_batch_id
      AND bi.to_published = TRUE
      AND c.is_published = TRUE;

    IF v_ann.status IN ('pending_grace', 'retry_wait', 'paused') THEN
      IF v_remaining_live = 0 THEN
        UPDATE public.discord_announcements
        SET status = 'canceled', updated_at = NOW()
        WHERE id = v_ann.id;
      ELSE
        UPDATE public.discord_announcements
        SET retract_requested_at = NOW(), updated_at = NOW()
        WHERE id = v_ann.id;
      END IF;
      v_flagged_discord := v_flagged_discord + 1;
    ELSIF v_ann.status IN ('sending', 'sent', 'edited') THEN
      UPDATE public.discord_announcements
      SET retract_requested_at = NOW(),
          status = CASE WHEN v_ann.status = 'sending' THEN 'sending' ELSE 'retract_pending' END,
          updated_at = NOW()
      WHERE id = v_ann.id;
      v_flagged_discord := v_flagged_discord + 1;
    END IF;
  END LOOP;

  -- Detect mid-story reading-gap warnings created by unpublishing
  SELECT COALESCE(MAX(reading_position), 0) INTO v_max_pub_pos
  FROM public.chapters
  WHERE story_id = p_story_id AND is_published = TRUE;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'code', 'unpublished_draft_gap',
      'message', format('Unpublished "%s" (position %s) leaves a mid-story draft gap before later published chapters.', c.title, c.reading_position),
      'details', jsonb_build_object('chapter_id', c.id, 'reading_position', c.reading_position)
    ) ORDER BY c.reading_position ASC
  ), '[]'::jsonb)
  INTO v_warnings
  FROM public.chapters c
  WHERE c.id = ANY(v_unpub_ids)
    AND c.reading_position < v_max_pub_pos;

  v_new_fp := public.compute_story_release_fingerprint(p_story_id);

  v_resp := jsonb_build_object(
    'ok', true,
    'status', 'unpublished',
    'batch_id', v_batch_id,
    'unpublished_count', cardinality(v_unpub_ids),
    'unpublished_chapter_ids', to_jsonb(v_unpub_ids),
    'canceled_schedules_count', v_canceled_scheds,
    'withdrawn_notifications_count', v_withdrawn_notifs,
    'canceled_emails_count', v_canceled_emails,
    'flagged_discord_count', v_flagged_discord,
    'warnings', v_warnings,
    'new_state_fingerprint', v_new_fp
  );

  UPDATE public.chapter_release_batches SET response_snapshot = v_resp WHERE id = v_batch_id;
  RETURN v_resp;
END;
$function$;

REVOKE ALL ON FUNCTION public.unpublish_chapters(uuid, uuid[], text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.unpublish_chapters(uuid, uuid[], text) TO authenticated, service_role;

-- ============================================================================
-- 9. undo_chapter_release_batch (Latest non-reverted + live-match preconditions)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.undo_chapter_release_batch(
  p_story_id uuid,
  p_batch_id uuid,
  p_idempotency_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_idem text := NULLIF(btrim(COALESCE(p_idempotency_key, '')), '');
  v_req_hash text := md5(p_batch_id::text);
  v_existing public.chapter_release_batches%ROWTYPE;
  v_target public.chapter_release_batches%ROWTYPE;
  v_latest_id uuid;
  v_item record;
  v_live public.chapters%ROWTYPE;
  v_mismatches jsonb := '[]'::jsonb;
  v_undo_batch_id uuid;
  v_restored_count integer := 0;
  v_withdrawn_notifs integer := 0;
  v_canceled_emails integer := 0;
  v_discord_action text := NULL;
  v_ann public.discord_announcements%ROWTYPE;
  v_new_fp text;
  v_resp jsonb;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin privileges required.' USING ERRCODE = '42501';
  END IF;

  PERFORM 1 FROM public.stories WHERE id = p_story_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Story % not found.', p_story_id USING ERRCODE = 'P0002';
  END IF;

  IF v_idem IS NOT NULL THEN
    SELECT * INTO v_existing
    FROM public.chapter_release_batches
    WHERE story_id = p_story_id AND idempotency_key = v_idem;
    IF FOUND THEN
      IF v_existing.request_hash IS DISTINCT FROM v_req_hash THEN
        RETURN jsonb_build_object('ok', false, 'error', 'idempotency_conflict', 'batch_id', v_existing.id);
      END IF;
      RETURN COALESCE(v_existing.response_snapshot, jsonb_build_object('ok', true, 'undo_batch_id', v_existing.id))
        || jsonb_build_object('status', 'already_applied', 'already_applied', true);
    END IF;
  END IF;

  SELECT * INTO v_target
  FROM public.chapter_release_batches
  WHERE id = p_batch_id
    AND story_id = p_story_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'batch_not_found', 'message', 'Release batch not found.');
  END IF;

  IF v_target.reverted_at IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'already_reverted', 'message', 'Release batch has already been undone.');
  END IF;

  IF v_target.batch_type = 'undo' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'cannot_undo_undo', 'message', 'Undo batches cannot themselves be undone.');
  END IF;

  -- Enforce latest non-reverted batch precondition
  SELECT id INTO v_latest_id
  FROM public.chapter_release_batches
  WHERE story_id = p_story_id
    AND reverted_at IS NULL
    AND batch_type <> 'undo'
  ORDER BY created_at DESC, id DESC
  LIMIT 1;

  IF v_latest_id IS DISTINCT FROM p_batch_id THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error', 'not_latest_batch',
      'message', 'Only the latest non-reverted release batch can be undone.',
      'latest_batch_id', v_latest_id
    );
  END IF;

  -- Enforce strict live-match precondition on every chapter item
  FOR v_item IN
    SELECT * FROM public.chapter_release_batch_items
    WHERE batch_id = p_batch_id
    ORDER BY reading_position_snapshot ASC
  LOOP
    IF v_item.chapter_id IS NULL THEN
      v_mismatches := v_mismatches || jsonb_build_array(jsonb_build_object(
        'chapter_id', NULL,
        'title', v_item.chapter_title_snapshot,
        'reason', 'Chapter was deleted after this release.'
      ));
      CONTINUE;
    END IF;

    SELECT * INTO v_live FROM public.chapters WHERE id = v_item.chapter_id;
    IF NOT FOUND THEN
      v_mismatches := v_mismatches || jsonb_build_array(jsonb_build_object(
        'chapter_id', v_item.chapter_id,
        'title', v_item.chapter_title_snapshot,
        'reason', 'Chapter no longer exists.'
      ));
      CONTINUE;
    END IF;

    IF v_live.is_published IS DISTINCT FROM v_item.to_published
       OR v_live.required_tier_id IS DISTINCT FROM v_item.to_tier_id
       OR (v_item.to_is_nsfw IS NOT NULL AND COALESCE(v_live.is_nsfw, FALSE) IS DISTINCT FROM v_item.to_is_nsfw)
       OR (v_item.to_release_behavior IS NOT NULL AND v_live.release_behavior IS DISTINCT FROM v_item.to_release_behavior) THEN
      v_mismatches := v_mismatches || jsonb_build_array(jsonb_build_object(
        'chapter_id', v_item.chapter_id,
        'title', v_live.title,
        'reason', 'Live chapter state differs from this batch''s resulting state.'
      ));
    END IF;
  END LOOP;

  IF jsonb_array_length(v_mismatches) > 0 THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error', 'live_state_mismatch',
      'message', 'One or more chapters were modified after this release batch. Undo is blocked to prevent overwriting newer changes.',
      'conflicting_chapters', v_mismatches
    );
  END IF;

  PERFORM set_config('app.allow_chapter_access_write', 'on', true);
  PERFORM set_config('app.suppress_chapter_notifications', 'on', true);

  INSERT INTO public.chapter_release_batches (
    story_id, batch_type, summary_label, idempotency_key, request_hash, request_payload, reverts_batch_id, created_by
  )
  VALUES (
    p_story_id,
    'undo',
    'Undo: ' || v_target.summary_label,
    v_idem,
    v_req_hash,
    jsonb_build_object('reverts_batch_id', p_batch_id),
    p_batch_id,
    auth.uid()
  )
  RETURNING id INTO v_undo_batch_id;

  FOR v_item IN
    SELECT * FROM public.chapter_release_batch_items
    WHERE batch_id = p_batch_id
    ORDER BY reading_position_snapshot ASC
  LOOP
    UPDATE public.chapters
    SET
      is_published = v_item.from_published,
      required_tier_id = v_item.from_tier_id,
      is_nsfw = COALESCE(v_item.from_is_nsfw, is_nsfw),
      release_behavior = COALESCE(v_item.from_release_behavior, release_behavior),
      updated_at = NOW()
    WHERE id = v_item.chapter_id;

    INSERT INTO public.chapter_release_batch_items (
      batch_id, chapter_id, reading_position_snapshot, display_number_snapshot,
      chapter_order_snapshot, chapter_title_snapshot, is_nsfw_snapshot, release_behavior_snapshot,
      action, from_published, to_published, from_tier_id, to_tier_id,
      from_tier_rank, to_tier_rank, from_is_nsfw, to_is_nsfw,
      from_release_behavior, to_release_behavior
    )
    VALUES (
      v_undo_batch_id, v_item.chapter_id, v_item.reading_position_snapshot, v_item.display_number_snapshot,
      v_item.chapter_order_snapshot, v_item.chapter_title_snapshot,
      COALESCE(v_item.from_is_nsfw, v_item.is_nsfw_snapshot),
      COALESCE(v_item.from_release_behavior, v_item.release_behavior_snapshot),
      'reverted', v_item.to_published, v_item.from_published,
      v_item.to_tier_id, v_item.from_tier_id,
      v_item.to_tier_rank, v_item.from_tier_rank,
      v_item.to_is_nsfw, v_item.from_is_nsfw,
      v_item.to_release_behavior, v_item.from_release_behavior
    );

    v_restored_count := v_restored_count + 1;
  END LOOP;

  UPDATE public.chapter_release_batches
  SET reverted_at = NOW()
  WHERE id = p_batch_id;

  -- Cancel unsent batch emails & withdraw batch alerts
  UPDATE public.reader_email_queue
  SET status = 'canceled',
      notification_id = NULL,
      error = 'Release batch undone'
  WHERE release_batch_id = p_batch_id
    AND status = 'queued';
  GET DIAGNOSTICS v_canceled_emails = ROW_COUNT;

  DELETE FROM public.reader_notifications
  WHERE release_batch_id = p_batch_id;
  GET DIAGNOSTICS v_withdrawn_notifs = ROW_COUNT;

  -- Flag or cancel linked Discord announcement
  SELECT * INTO v_ann
  FROM public.discord_announcements
  WHERE release_batch_id = p_batch_id
  FOR UPDATE;

  IF FOUND THEN
    IF v_ann.status IN ('pending_grace', 'retry_wait', 'paused') THEN
      UPDATE public.discord_announcements
      SET status = 'canceled', updated_at = NOW()
      WHERE id = v_ann.id;
      v_discord_action := 'canceled';
    ELSIF v_ann.status IN ('sending', 'sent', 'edited') THEN
      UPDATE public.discord_announcements
      SET retract_requested_at = NOW(),
          status = CASE WHEN v_ann.status = 'sending' THEN 'sending' ELSE 'retract_pending' END,
          updated_at = NOW()
      WHERE id = v_ann.id;
      v_discord_action := 'retract_pending';
    END IF;
  END IF;

  v_new_fp := public.compute_story_release_fingerprint(p_story_id);

  v_resp := jsonb_build_object(
    'ok', true,
    'status', 'undone',
    'undo_batch_id', v_undo_batch_id,
    'reverted_batch_id', p_batch_id,
    'restored_count', v_restored_count,
    'withdrawn_notifications_count', v_withdrawn_notifs,
    'canceled_emails_count', v_canceled_emails,
    'discord_action', v_discord_action,
    'new_state_fingerprint', v_new_fp
  );

  UPDATE public.chapter_release_batches SET response_snapshot = v_resp WHERE id = v_undo_batch_id;
  RETURN v_resp;
END;
$function$;

REVOKE ALL ON FUNCTION public.undo_chapter_release_batch(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.undo_chapter_release_batch(uuid, uuid, text) TO authenticated, service_role;

-- ============================================================================
-- 10. update_release_batch_posting_status (not_posted -> copied -> posted; never downgrades posted)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.update_release_batch_posting_status(
  p_batch_ids uuid[],
  p_status text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_status text := lower(btrim(COALESCE(p_status, '')));
  v_batches jsonb;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin privileges required.' USING ERRCODE = '42501';
  END IF;

  IF v_status NOT IN ('not_posted', 'copied', 'posted') THEN
    RAISE EXCEPTION 'Invalid posting status "%". Expected not_posted, copied, or posted.', v_status USING ERRCODE = '22023';
  END IF;

  IF v_status = 'copied' THEN
    UPDATE public.chapter_release_batches
    SET
      patreon_status = CASE WHEN patreon_status = 'posted' THEN 'posted' ELSE 'copied' END,
      patreon_copied_at = COALESCE(patreon_copied_at, NOW())
    WHERE id = ANY(COALESCE(p_batch_ids, ARRAY[]::uuid[]));
  ELSIF v_status = 'posted' THEN
    UPDATE public.chapter_release_batches
    SET
      patreon_status = 'posted',
      patreon_copied_at = COALESCE(patreon_copied_at, NOW()),
      patreon_posted_at = COALESCE(patreon_posted_at, NOW())
    WHERE id = ANY(COALESCE(p_batch_ids, ARRAY[]::uuid[]));
  ELSE
    -- not_posted never downgrades already-posted batches
    UPDATE public.chapter_release_batches
    SET patreon_status = 'not_posted'
    WHERE id = ANY(COALESCE(p_batch_ids, ARRAY[]::uuid[]))
      AND patreon_status <> 'posted';
  END IF;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', id,
      'patreon_status', patreon_status,
      'patreon_copied_at', patreon_copied_at,
      'patreon_posted_at', patreon_posted_at
    ) ORDER BY created_at DESC
  ), '[]'::jsonb)
  INTO v_batches
  FROM public.chapter_release_batches
  WHERE id = ANY(COALESCE(p_batch_ids, ARRAY[]::uuid[]));

  RETURN jsonb_build_object('ok', true, 'batches', v_batches);
END;
$function$;

REVOKE ALL ON FUNCTION public.update_release_batch_posting_status(uuid[], text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_release_batch_posting_status(uuid[], text) TO authenticated, service_role;

-- ============================================================================
-- 11. Canonical Arrangement RPCs: reorder_story_chapters & insert_chapter_at_position
-- ============================================================================
CREATE OR REPLACE FUNCTION public.reorder_story_chapters(
  p_story_id uuid,
  p_ordered_chapter_ids uuid[],
  p_renumber_mode text DEFAULT 'preserve',
  p_options jsonb DEFAULT '{}'::jsonb,
  p_expected_fingerprint text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_mode text := lower(btrim(COALESCE(p_renumber_mode, 'preserve')));
  v_opts jsonb := COALESCE(p_options, '{}'::jsonb);
  v_live_fp text;
  v_expected_count integer;
  v_input_count integer;
  v_distinct_count integer;
  v_matching_count integer;
  v_moved_count integer := 0;
  v_renumbered_count integer := 0;
  v_first_affected integer := NULL;
  v_include_published boolean := COALESCE((v_opts->>'include_published')::boolean, FALSE);
  v_start_number integer := COALESCE((v_opts->>'start_number')::integer, 1);
  v_reading_gaps jsonb := '[]'::jsonb;
  v_draft_gaps jsonb := '[]'::jsonb;
  v_sched_warnings jsonb := '[]'::jsonb;
  v_sched record;
  v_sched_ch public.chapters%ROWTYPE;
  v_sched_target_rank integer;
  v_sched_conflict boolean;
  v_new_fp text;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin privileges required.' USING ERRCODE = '42501';
  END IF;

  IF v_mode NOT IN ('preserve', 'from_first_affected', 'entire_story') THEN
    RAISE EXCEPTION 'Invalid renumber mode "%". Expected preserve, from_first_affected, or entire_story.', v_mode
      USING ERRCODE = '22023';
  END IF;

  PERFORM 1 FROM public.stories WHERE id = p_story_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Story % not found.', p_story_id USING ERRCODE = 'P0002';
  END IF;

  v_live_fp := public.compute_story_release_fingerprint(p_story_id);
  IF p_expected_fingerprint IS NOT NULL AND p_expected_fingerprint <> v_live_fp THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error', 'stale_preview',
      'message', 'Story chapter order or state changed in another session. Reload before saving order.',
      'expected_fingerprint', p_expected_fingerprint,
      'current_fingerprint', v_live_fp
    );
  END IF;

  -- Strict exact permutation check
  SELECT count(*) INTO v_expected_count FROM public.chapters WHERE story_id = p_story_id;
  v_input_count := COALESCE(cardinality(p_ordered_chapter_ids), 0);
  SELECT count(DISTINCT x) INTO v_distinct_count FROM unnest(COALESCE(p_ordered_chapter_ids, ARRAY[]::uuid[])) x WHERE x IS NOT NULL;
  SELECT count(*) INTO v_matching_count
  FROM public.chapters c
  WHERE c.story_id = p_story_id
    AND c.id = ANY(COALESCE(p_ordered_chapter_ids, ARRAY[]::uuid[]));

  IF v_input_count <> v_expected_count OR v_distinct_count <> v_expected_count OR v_matching_count <> v_expected_count THEN
    RAISE EXCEPTION 'Ordered chapter IDs must be an exact permutation of all % chapters in story %.', v_expected_count, p_story_id
      USING ERRCODE = '22023';
  END IF;

  IF v_expected_count = 0 THEN
    RETURN jsonb_build_object(
      'ok', true,
      'moved_count', 0,
      'renumbered_count', 0,
      'new_state_fingerprint', v_live_fp,
      'reading_order_gaps', '[]'::jsonb,
      'unpublished_draft_gaps', '[]'::jsonb,
      'schedule_warnings', '[]'::jsonb
    );
  END IF;

  -- Find first affected index and moved count BEFORE updating
  WITH desired AS (
    SELECT id, ord::integer AS new_pos
    FROM unnest(p_ordered_chapter_ids) WITH ORDINALITY AS t(id, ord)
  )
  SELECT
    count(*) FILTER (WHERE c.reading_position <> d.new_pos),
    min(d.new_pos) FILTER (WHERE c.reading_position <> d.new_pos)
  INTO v_moved_count, v_first_affected
  FROM public.chapters c
  JOIN desired d ON d.id = c.id
  WHERE c.story_id = p_story_id;

  SET CONSTRAINTS chapters_story_reading_position_uniq DEFERRED;
  PERFORM set_config('app.allow_chapter_access_write', 'on', true);
  PERFORM set_config('app.suppress_chapter_notifications', 'on', true);

  -- Atomically update reading_position (and sync legacy chapter_order); NEVER touches title/access/publish/NSFW/behavior
  WITH desired AS (
    SELECT id, ord::integer AS new_pos
    FROM unnest(p_ordered_chapter_ids) WITH ORDINALITY AS t(id, ord)
  )
  UPDATE public.chapters c
  SET
    reading_position = d.new_pos,
    chapter_order = d.new_pos,
    updated_at = NOW()
  FROM desired d
  WHERE c.id = d.id
    AND c.story_id = p_story_id
    AND (c.reading_position IS DISTINCT FROM d.new_pos OR c.chapter_order IS DISTINCT FROM d.new_pos);

  -- Optional display_number renumbering (NEVER rewrites chapters.title!)
  IF v_mode = 'from_first_affected' AND v_first_affected IS NOT NULL THEN
    UPDATE public.chapters
    SET display_number = (v_start_number + reading_position - 1)::text,
        updated_at = NOW()
    WHERE story_id = p_story_id
      AND reading_position >= v_first_affected
      AND (v_include_published = TRUE OR is_published = FALSE OR display_number IS NULL);
    GET DIAGNOSTICS v_renumbered_count = ROW_COUNT;
  ELSIF v_mode = 'entire_story' THEN
    UPDATE public.chapters
    SET display_number = (v_start_number + reading_position - 1)::text,
        updated_at = NOW()
    WHERE story_id = p_story_id
      AND (v_include_published = TRUE OR is_published = FALSE OR display_number IS NULL);
    GET DIAGNOSTICS v_renumbered_count = ROW_COUNT;
  END IF;

  -- Detect post-reorder reading-continuity tier gaps among published standard chapters
  WITH std AS (
    SELECT
      c.id,
      c.reading_position,
      c.display_number,
      c.title,
      CASE
        WHEN c.required_tier_id IS NULL OR COALESCE(t.tier_rank, 0) < 10 THEN 0
        ELSE t.tier_rank
      END AS eff_rank,
      COALESCE(t.name, 'Public') AS tier_name
    FROM public.chapters c
    LEFT JOIN public.reader_access_tiers t ON t.id = c.required_tier_id
    WHERE c.story_id = p_story_id
      AND c.is_published = TRUE
      AND c.release_behavior = 'standard'
  ),
  ordered AS (
    SELECT
      s.*,
      LEAD(s.id) OVER (ORDER BY s.reading_position ASC) AS next_id,
      LEAD(s.reading_position) OVER (ORDER BY s.reading_position ASC) AS next_pos,
      LEAD(s.title) OVER (ORDER BY s.reading_position ASC) AS next_title,
      LEAD(s.eff_rank) OVER (ORDER BY s.reading_position ASC) AS next_rank,
      LEAD(s.tier_name) OVER (ORDER BY s.reading_position ASC) AS next_tier_name
    FROM std s
  )
  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'code', 'reading_order_gap',
      'earlier_chapter_id', id,
      'earlier_position', reading_position,
      'earlier_title', title,
      'earlier_tier', tier_name,
      'later_chapter_id', next_id,
      'later_position', next_pos,
      'later_title', next_title,
      'later_tier', next_tier_name,
      'message', format('Chapter at position %s (%s) is stricter than position %s (%s).', reading_position, tier_name, next_pos, next_tier_name)
    ) ORDER BY reading_position ASC
  ), '[]'::jsonb)
  INTO v_reading_gaps
  FROM ordered
  WHERE next_id IS NOT NULL
    AND eff_rank > next_rank;

  -- Detect mid-story unpublished draft gaps
  WITH max_pub AS (
    SELECT COALESCE(MAX(reading_position), 0) AS mp
    FROM public.chapters WHERE story_id = p_story_id AND is_published = TRUE
  )
  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'code', 'unpublished_draft_gap',
      'chapter_id', c.id,
      'reading_position', c.reading_position,
      'title', c.title
    ) ORDER BY c.reading_position ASC
  ), '[]'::jsonb)
  INTO v_draft_gaps
  FROM public.chapters c, max_pub
  WHERE c.story_id = p_story_id
    AND c.is_published = FALSE
    AND c.reading_position < max_pub.mp;

  -- Revalidate pending schedules: chapter_id binding NEVER changes; flag needs_review if order drift causes continuity inversion
  FOR v_sched IN
    SELECT * FROM public.chapter_release_schedules
    WHERE story_id = p_story_id
      AND status = 'pending'
    FOR UPDATE
  LOOP
    SELECT * INTO v_sched_ch FROM public.chapters WHERE id = v_sched.chapter_id;
    IF NOT FOUND THEN
      CONTINUE;
    END IF;

    IF v_sched.target_tier_id IS NULL THEN
      v_sched_target_rank := 0;
    ELSE
      SELECT COALESCE(tier_rank, 0) INTO v_sched_target_rank
      FROM public.reader_access_tiers WHERE id = v_sched.target_tier_id;
      IF v_sched_target_rank < 10 THEN v_sched_target_rank := 0; END IF;
    END IF;

    v_sched_conflict := FALSE;
    IF v_sched_ch.release_behavior = 'standard' THEN
      -- Check if an earlier published standard chapter is strictly stricter than the schedule's target
      -- OR a later published standard chapter is strictly looser than the schedule's target
      IF EXISTS (
        SELECT 1
        FROM public.chapters other
        LEFT JOIN public.reader_access_tiers ot ON ot.id = other.required_tier_id
        WHERE other.story_id = p_story_id
          AND other.id <> v_sched_ch.id
          AND other.is_published = TRUE
          AND other.release_behavior = 'standard'
          AND (
            (other.reading_position < v_sched_ch.reading_position AND (CASE WHEN other.required_tier_id IS NULL OR COALESCE(ot.tier_rank, 0) < 10 THEN 0 ELSE ot.tier_rank END) > v_sched_target_rank)
            OR
            (other.reading_position > v_sched_ch.reading_position AND (CASE WHEN other.required_tier_id IS NULL OR COALESCE(ot.tier_rank, 0) < 10 THEN 0 ELSE ot.tier_rank END) < v_sched_target_rank)
          )
      ) THEN
        v_sched_conflict := TRUE;
      END IF;
    END IF;

    IF v_sched_conflict THEN
      UPDATE public.chapter_release_schedules
      SET status = 'needs_review',
          conflict_reason = 'Chapter rearrangement created a reading-order continuity conflict for this scheduled chapter.',
          updated_at = NOW()
      WHERE id = v_sched.id;

      v_sched_warnings := v_sched_warnings || jsonb_build_array(jsonb_build_object(
        'schedule_id', v_sched.id,
        'chapter_id', v_sched.chapter_id,
        'status', 'needs_review',
        'reason', 'Chapter rearrangement created a reading-order continuity conflict for this scheduled chapter.'
      ));
    END IF;
  END LOOP;

  v_new_fp := public.compute_story_release_fingerprint(p_story_id);

  RETURN jsonb_build_object(
    'ok', true,
    'moved_count', v_moved_count,
    'renumbered_count', v_renumbered_count,
    'renumber_mode', v_mode,
    'new_state_fingerprint', v_new_fp,
    'reading_order_gaps', v_reading_gaps,
    'unpublished_draft_gaps', v_draft_gaps,
    'schedule_warnings', v_sched_warnings
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.reorder_story_chapters(uuid, uuid[], text, jsonb, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reorder_story_chapters(uuid, uuid[], text, jsonb, text) TO authenticated, service_role;

-- Insert a new draft at an exact position relative to an anchor chapter without disturbing existing published labels/titles
CREATE OR REPLACE FUNCTION public.insert_chapter_at_position(
  p_story_id uuid,
  p_anchor_chapter_id uuid,
  p_placement text,
  p_title text,
  p_expected_fingerprint text DEFAULT NULL,
  p_display_number text DEFAULT NULL,
  p_options jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_place text := lower(btrim(COALESCE(p_placement, 'after')));
  v_opts jsonb := COALESCE(p_options, '{}'::jsonb);
  v_live_fp text;
  v_anchor_pos integer;
  v_target_pos integer;
  v_new_id uuid;
  v_is_nsfw boolean := COALESCE((v_opts->>'is_nsfw')::boolean, FALSE);
  v_behavior text := COALESCE(NULLIF(btrim(v_opts->>'release_behavior'), ''), 'standard');
  v_req_tier_id uuid := NULLIF(btrim(COALESCE(v_opts->>'required_tier_id', '')), '')::uuid;
  v_new_fp text;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin privileges required.' USING ERRCODE = '42501';
  END IF;

  IF v_place NOT IN ('before', 'after', 'start', 'end') THEN
    RAISE EXCEPTION 'Invalid placement "%". Expected before, after, start, or end.', v_place USING ERRCODE = '22023';
  END IF;

  PERFORM 1 FROM public.stories WHERE id = p_story_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Story % not found.', p_story_id USING ERRCODE = 'P0002';
  END IF;

  v_live_fp := public.compute_story_release_fingerprint(p_story_id);
  IF p_expected_fingerprint IS NOT NULL AND p_expected_fingerprint <> v_live_fp THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error', 'stale_preview',
      'message', 'Story chapter state changed since this view loaded. Refresh before inserting.',
      'expected_fingerprint', p_expected_fingerprint,
      'current_fingerprint', v_live_fp
    );
  END IF;

  IF v_place = 'start' THEN
    v_target_pos := 1;
  ELSIF v_place = 'end' THEN
    SELECT COALESCE(MAX(reading_position), 0) + 1 INTO v_target_pos
    FROM public.chapters WHERE story_id = p_story_id;
  ELSE
    SELECT reading_position INTO v_anchor_pos
    FROM public.chapters
    WHERE id = p_anchor_chapter_id AND story_id = p_story_id;
    IF v_anchor_pos IS NULL THEN
      RAISE EXCEPTION 'Anchor chapter % not found in story %.', p_anchor_chapter_id, p_story_id USING ERRCODE = 'P0002';
    END IF;
    v_target_pos := CASE WHEN v_place = 'before' THEN v_anchor_pos ELSE v_anchor_pos + 1 END;
  END IF;

  IF v_is_nsfw AND v_req_tier_id IS NULL THEN
    SELECT id INTO v_req_tier_id FROM public.reader_access_tiers WHERE slug = 'webnovel-pass' AND is_active = TRUE LIMIT 1;
  END IF;

  SET CONSTRAINTS chapters_story_reading_position_uniq DEFERRED;
  PERFORM set_config('app.allow_chapter_access_write', 'on', true);
  PERFORM set_config('app.suppress_chapter_notifications', 'on', true);
  PERFORM set_config('app.explicit_display_number', 'on', true);

  -- Shift existing chapters atomically; NEVER changes their display_number, title, access, or publication state
  UPDATE public.chapters
  SET
    reading_position = reading_position + 1,
    chapter_order = reading_position + 1,
    updated_at = NOW()
  WHERE story_id = p_story_id
    AND reading_position >= v_target_pos;

  INSERT INTO public.chapters (
    story_id, title, content, chapter_order, reading_position, display_number,
    is_published, is_nsfw, release_behavior, required_tier_id, word_count
  )
  VALUES (
    p_story_id,
    COALESCE(NULLIF(btrim(p_title), ''), 'Untitled Chapter'),
    COALESCE(v_opts->>'content', ''),
    v_target_pos,
    v_target_pos,
    NULLIF(btrim(COALESCE(p_display_number, '')), ''),
    FALSE,
    v_is_nsfw,
    v_behavior,
    v_req_tier_id,
    0
  )
  RETURNING id INTO v_new_id;

  v_new_fp := public.compute_story_release_fingerprint(p_story_id);

  RETURN jsonb_build_object(
    'ok', true,
    'chapter_id', v_new_id,
    'reading_position', v_target_pos,
    'display_number', NULLIF(btrim(COALESCE(p_display_number, '')), ''),
    'new_state_fingerprint', v_new_fp
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.insert_chapter_at_position(uuid, uuid, text, text, text, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.insert_chapter_at_position(uuid, uuid, text, text, text, text, jsonb) TO authenticated, service_role;

-- ============================================================================
-- 12. Phase 3 Scheduling RPCs: upsert, cancel, run_due_chapter_schedules
-- ============================================================================
CREATE OR REPLACE FUNCTION public.upsert_chapter_release_schedule(
  p_story_id uuid,
  p_chapter_id uuid,
  p_schedule_kind text,
  p_target_tier_id uuid,
  p_release_at timestamptz,
  p_advance_mode text DEFAULT 'none',
  p_show_reader_timer boolean DEFAULT TRUE,
  p_announce_discord boolean DEFAULT TRUE,
  p_schedule_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_kind text := lower(btrim(COALESCE(p_schedule_kind, '')));
  v_adv text := lower(btrim(COALESCE(p_advance_mode, 'none')));
  v_ch public.chapters%ROWTYPE;
  v_cur_rank integer := 0;
  v_tgt_rank integer := 0;
  v_tgt_active boolean := TRUE;
  v_existing_id uuid;
  v_row public.chapter_release_schedules%ROWTYPE;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin privileges required.' USING ERRCODE = '42501';
  END IF;

  IF v_kind NOT IN ('publish_draft', 'tier_drop') THEN
    RAISE EXCEPTION 'Invalid schedule_kind "%". Expected publish_draft or tier_drop.', v_kind USING ERRCODE = '22023';
  END IF;

  IF v_adv NOT IN ('none', 'paid_only', 'all') THEN
    RAISE EXCEPTION 'Invalid advance_mode "%". Expected none, paid_only, or all.', v_adv USING ERRCODE = '22023';
  END IF;

  IF p_release_at IS NULL THEN
    RAISE EXCEPTION 'release_at is required.' USING ERRCODE = '22023';
  END IF;

  PERFORM 1 FROM public.stories WHERE id = p_story_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Story % not found.', p_story_id USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_ch
  FROM public.chapters
  WHERE id = p_chapter_id AND story_id = p_story_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Chapter % not found in story %.', p_chapter_id, p_story_id USING ERRCODE = 'P0002';
  END IF;

  IF v_kind = 'publish_draft' AND v_ch.is_published = TRUE THEN
    RAISE EXCEPTION 'publish_draft schedule requires an unpublished draft chapter.' USING ERRCODE = '22023';
  END IF;

  IF v_kind = 'tier_drop' AND v_ch.is_published IS NOT TRUE THEN
    RAISE EXCEPTION 'tier_drop schedule requires an already published chapter.' USING ERRCODE = '22023';
  END IF;

  -- Validate target tier & NSFW floor
  IF p_target_tier_id IS NULL THEN
    IF COALESCE(v_ch.is_nsfw, FALSE) = TRUE THEN
      RAISE EXCEPTION 'Mature (18+) chapters cannot be scheduled to Public (NULL). Minimum is Mature Access Pass (rank >= 5).' USING ERRCODE = '23514';
    END IF;
    v_tgt_rank := 0;
  ELSE
    SELECT tier_rank, is_active INTO v_tgt_rank, v_tgt_active
    FROM public.reader_access_tiers WHERE id = p_target_tier_id;
    IF NOT FOUND OR v_tgt_active IS NOT TRUE THEN
      RAISE EXCEPTION 'Target tier does not exist or is inactive.' USING ERRCODE = '23514';
    END IF;
    IF COALESCE(v_ch.is_nsfw, FALSE) = TRUE AND v_tgt_rank < 5 THEN
      RAISE EXCEPTION 'Mature (18+) chapters require an active tier with tier_rank >= 5.' USING ERRCODE = '23514';
    END IF;
  END IF;

  IF v_kind = 'tier_drop' THEN
    IF v_ch.required_tier_id IS NOT NULL THEN
      SELECT COALESCE(tier_rank, 0) INTO v_cur_rank FROM public.reader_access_tiers WHERE id = v_ch.required_tier_id;
    ELSE
      v_cur_rank := 0;
    END IF;
    IF v_tgt_rank >= v_cur_rank THEN
      RAISE EXCEPTION 'tier_drop target tier rank (%) must be strictly lower than current tier rank (%).', v_tgt_rank, v_cur_rank
        USING ERRCODE = '22023';
    END IF;
  END IF;

  -- Upsert existing schedule (by explicit id or existing pending schedule on same chapter)
  v_existing_id := p_schedule_id;
  IF v_existing_id IS NULL THEN
    SELECT id INTO v_existing_id
    FROM public.chapter_release_schedules
    WHERE chapter_id = p_chapter_id
      AND status = 'pending'
    LIMIT 1;
  END IF;

  IF v_existing_id IS NOT NULL THEN
    UPDATE public.chapter_release_schedules
    SET
      schedule_kind = v_kind,
      expected_from_published = v_ch.is_published,
      expected_from_tier_id = v_ch.required_tier_id,
      target_tier_id = p_target_tier_id,
      advance_mode = v_adv,
      release_at = p_release_at,
      show_reader_timer = COALESCE(p_show_reader_timer, TRUE),
      announce_discord = COALESCE(p_announce_discord, TRUE),
      status = 'pending',
      conflict_reason = NULL,
      updated_at = NOW()
    WHERE id = v_existing_id
      AND story_id = p_story_id
      AND status IN ('pending', 'needs_review', 'failed')
    RETURNING * INTO v_row;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Schedule % cannot be updated (not found or already completed/processing).', v_existing_id USING ERRCODE = '22023';
    END IF;
  ELSE
    INSERT INTO public.chapter_release_schedules (
      story_id, chapter_id, schedule_kind, expected_from_published, expected_from_tier_id,
      target_tier_id, advance_mode, release_at, show_reader_timer, announce_discord,
      status, created_by
    )
    VALUES (
      p_story_id, p_chapter_id, v_kind, v_ch.is_published, v_ch.required_tier_id,
      p_target_tier_id, v_adv, p_release_at, COALESCE(p_show_reader_timer, TRUE),
      COALESCE(p_announce_discord, TRUE), 'pending', auth.uid()
    )
    RETURNING * INTO v_row;
  END IF;

  RETURN jsonb_build_object('ok', true, 'schedule', row_to_json(v_row)::jsonb);
END;
$function$;

REVOKE ALL ON FUNCTION public.upsert_chapter_release_schedule(uuid, uuid, text, uuid, timestamptz, text, boolean, boolean, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.upsert_chapter_release_schedule(uuid, uuid, text, uuid, timestamptz, text, boolean, boolean, uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.cancel_chapter_release_schedule(p_schedule_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_row public.chapter_release_schedules%ROWTYPE;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin privileges required.' USING ERRCODE = '42501';
  END IF;

  UPDATE public.chapter_release_schedules
  SET status = 'canceled',
      updated_at = NOW()
  WHERE id = p_schedule_id
    AND status IN ('pending', 'needs_review', 'failed')
  RETURNING * INTO v_row;

  RETURN jsonb_build_object(
    'ok', true,
    'schedule_id', p_schedule_id,
    'canceled', FOUND,
    'schedule', CASE WHEN FOUND THEN row_to_json(v_row)::jsonb ELSE NULL END
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.cancel_chapter_release_schedule(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_chapter_release_schedule(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.run_due_chapter_schedules(p_limit integer DEFAULT 20)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_cap integer := LEAST(GREATEST(COALESCE(p_limit, 20), 1), 100);
  v_count integer := 0;
  v_completed integer := 0;
  v_needs_review integer := 0;
  v_failed integer := 0;
  v_results jsonb := '[]'::jsonb;
  v_sched public.chapter_release_schedules%ROWTYPE;
  v_ch public.chapters%ROWTYPE;
  v_req jsonb;
  v_apply_res jsonb;
BEGIN
  IF NOT public.is_release_engine_worker() THEN
    RAISE EXCEPTION 'Admin or release worker privileges required.' USING ERRCODE = '42501';
  END IF;

  WHILE v_count < v_cap LOOP
    SELECT * INTO v_sched
    FROM public.chapter_release_schedules
    WHERE status = 'pending'
      AND release_at <= NOW()
    ORDER BY release_at ASC, created_at ASC
    FOR UPDATE SKIP LOCKED
    LIMIT 1;

    EXIT WHEN NOT FOUND;
    v_count := v_count + 1;

    -- Lock owning story to serialize against manual Studio releases & reorders
    PERFORM 1 FROM public.stories WHERE id = v_sched.story_id FOR UPDATE;

    SELECT * INTO v_ch FROM public.chapters WHERE id = v_sched.chapter_id;
    IF NOT FOUND THEN
      UPDATE public.chapter_release_schedules
      SET status = 'failed',
          conflict_reason = 'Scheduled chapter no longer exists.',
          updated_at = NOW()
      WHERE id = v_sched.id;
      v_failed := v_failed + 1;
      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'schedule_id', v_sched.id, 'chapter_id', v_sched.chapter_id, 'status', 'failed', 'reason', 'chapter_missing'
      ));
      CONTINUE;
    END IF;

    -- Strict expected-starting-state drift check (zero silent substitution!)
    IF v_ch.is_published IS DISTINCT FROM v_sched.expected_from_published
       OR v_ch.required_tier_id IS DISTINCT FROM v_sched.expected_from_tier_id THEN
      UPDATE public.chapter_release_schedules
      SET status = 'needs_review',
          conflict_reason = format(
            'Chapter state drifted from expected starting state (expected published=%s tier=%s, live published=%s tier=%s).',
            v_sched.expected_from_published, COALESCE(v_sched.expected_from_tier_id::text, 'NULL'),
            v_ch.is_published, COALESCE(v_ch.required_tier_id::text, 'NULL')
          ),
          updated_at = NOW()
      WHERE id = v_sched.id;
      v_needs_review := v_needs_review + 1;
      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'schedule_id', v_sched.id, 'chapter_id', v_sched.chapter_id, 'status', 'needs_review', 'reason', 'state_drift'
      ));
      CONTINUE;
    END IF;

    UPDATE public.chapter_release_schedules
    SET status = 'processing', updated_at = NOW()
    WHERE id = v_sched.id;

    v_req := jsonb_build_object(
      'mode', 'scheduled',
      'schedule_id', v_sched.id,
      'schedule_kind', v_sched.schedule_kind,
      'chapter_id', v_sched.chapter_id,
      'target_tier_id', v_sched.target_tier_id,
      'cascade_mode', v_sched.advance_mode,
      'shortfall_policy', 'strict',
      'allow_reading_gap', false,
      'announce_discord', v_sched.announce_discord
    );

    v_apply_res := public.apply_chapter_release_batch(
      v_sched.story_id,
      v_req,
      NULL,
      'schedule:' || v_sched.id::text
    );

    IF COALESCE((v_apply_res->>'ok')::boolean, FALSE) = TRUE THEN
      UPDATE public.chapter_release_schedules
      SET status = 'completed',
          executed_batch_id = NULLIF(v_apply_res->>'batch_id', '')::uuid,
          conflict_reason = NULL,
          updated_at = NOW()
      WHERE id = v_sched.id;
      v_completed := v_completed + 1;
      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'schedule_id', v_sched.id,
        'chapter_id', v_sched.chapter_id,
        'status', 'completed',
        'batch_id', v_apply_res->>'batch_id'
      ));
    ELSE
      UPDATE public.chapter_release_schedules
      SET status = 'needs_review',
          conflict_reason = COALESCE(v_apply_res->>'error', 'blocked') || ': ' || COALESCE(v_apply_res->>'message', 'Scheduled release blocked.'),
          updated_at = NOW()
      WHERE id = v_sched.id;
      v_needs_review := v_needs_review + 1;
      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'schedule_id', v_sched.id,
        'chapter_id', v_sched.chapter_id,
        'status', 'needs_review',
        'reason', v_apply_res->>'error',
        'message', v_apply_res->>'message'
      ));
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'ok', true,
    'processed_count', v_count,
    'completed_count', v_completed,
    'needs_review_count', v_needs_review,
    'failed_count', v_failed,
    'results', v_results
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.run_due_chapter_schedules(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.run_due_chapter_schedules(integer) TO authenticated, service_role;

-- ============================================================================
-- 13. Phase 4 Discord Announcement Worker & Admin Control RPCs
-- ============================================================================
CREATE OR REPLACE FUNCTION public.claim_due_discord_announcements(p_limit integer DEFAULT 20)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_cap integer := LEAST(GREATEST(COALESCE(p_limit, 20), 1), 100);
  v_jobs jsonb := '[]'::jsonb;
  v_ann public.discord_announcements%ROWTYPE;
  v_paused boolean;
  v_is_reverted boolean;
  v_live_ids jsonb;
  v_live_count integer;
  v_new_status text;
  v_count integer := 0;
BEGIN
  IF NOT public.is_release_engine_worker() THEN
    RAISE EXCEPTION 'Admin or release worker privileges required.' USING ERRCODE = '42501';
  END IF;

  FOR v_ann IN
    SELECT *
    FROM public.discord_announcements
    WHERE (
      (status = 'pending_grace' AND send_after <= NOW())
      OR (status = 'retry_wait' AND COALESCE(next_retry_at, NOW()) <= NOW())
      OR (status = 'retract_pending')
    )
    ORDER BY
      CASE WHEN status = 'retract_pending' THEN 0 ELSE 1 END,
      COALESCE(next_retry_at, send_after, updated_at) ASC
    FOR UPDATE SKIP LOCKED
    LIMIT v_cap
  LOOP
    -- Check story-level announcements_paused kill switch for outbound sends (retractions still execute!)
    SELECT COALESCE((rules->>'announcements_paused')::boolean, FALSE) INTO v_paused
    FROM public.story_access_policies
    WHERE story_id = v_ann.story_id
    LIMIT 1;

    IF v_ann.status IN ('pending_grace', 'retry_wait') AND COALESCE(v_paused, FALSE) = TRUE THEN
      UPDATE public.discord_announcements
      SET status = 'paused', updated_at = NOW()
      WHERE id = v_ann.id;
      CONTINUE;
    END IF;

    SELECT (reverted_at IS NOT NULL) INTO v_is_reverted
    FROM public.chapter_release_batches
    WHERE id = v_ann.release_batch_id;

    SELECT
      COALESCE(jsonb_agg(DISTINCT c.id), '[]'::jsonb),
      count(DISTINCT c.id)
    INTO v_live_ids, v_live_count
    FROM public.chapter_release_batch_items bi
    JOIN public.chapters c ON c.id = bi.chapter_id
    WHERE bi.batch_id = v_ann.release_batch_id
      AND bi.to_published = TRUE
      AND c.is_published = TRUE;

    -- If pending_grace/retry_wait and batch was already reverted or 0 live chapters remain, cancel without HTTP call!
    IF v_ann.status IN ('pending_grace', 'retry_wait') AND (COALESCE(v_is_reverted, FALSE) OR v_live_count = 0) THEN
      UPDATE public.discord_announcements
      SET status = 'canceled', updated_at = NOW()
      WHERE id = v_ann.id;
      CONTINUE;
    END IF;

    v_new_status := CASE
      WHEN v_ann.status = 'retract_pending' THEN 'retracting'
      ELSE 'sending'
    END;

    UPDATE public.discord_announcements
    SET status = v_new_status,
        attempt_count = attempt_count + 1,
        updated_at = NOW()
    WHERE id = v_ann.id
    RETURNING * INTO v_ann;

    v_jobs := v_jobs || jsonb_build_array(jsonb_build_object(
      'id', v_ann.id,
      'story_id', v_ann.story_id,
      'release_batch_id', v_ann.release_batch_id,
      'status', v_ann.status,
      'job_kind', CASE WHEN v_new_status = 'retracting' THEN 'retract' ELSE 'send' END,
      'discord_message_id', v_ann.discord_message_id,
      'attempt_count', v_ann.attempt_count,
      'retract_requested_at', v_ann.retract_requested_at,
      'is_batch_reverted', COALESCE(v_is_reverted, FALSE),
      'live_chapter_ids', v_live_ids,
      'live_chapter_count', v_live_count,
      'payload_snapshot', v_ann.payload_snapshot
    ));
    v_count := v_count + 1;
  END LOOP;

  RETURN jsonb_build_object('ok', true, 'claimed_count', v_count, 'jobs', v_jobs);
END;
$function$;

REVOKE ALL ON FUNCTION public.claim_due_discord_announcements(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_due_discord_announcements(integer) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.complete_discord_announcement(
  p_announcement_id uuid,
  p_result text,
  p_discord_message_id text DEFAULT NULL,
  p_error_code text DEFAULT NULL,
  p_retry_after_seconds integer DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_res text := lower(btrim(COALESCE(p_result, '')));
  v_ann public.discord_announcements%ROWTYPE;
  v_needs_retract boolean := FALSE;
BEGIN
  IF NOT public.is_release_engine_worker() THEN
    RAISE EXCEPTION 'Admin or release worker privileges required.' USING ERRCODE = '42501';
  END IF;

  IF v_res NOT IN ('sent', 'edited', 'deleted', 'retry_wait', 'failed', 'canceled', 'paused') THEN
    RAISE EXCEPTION 'Invalid completion result "%".', v_res USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_ann
  FROM public.discord_announcements
  WHERE id = p_announcement_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Discord announcement % not found.', p_announcement_id USING ERRCODE = 'P0002';
  END IF;

  IF v_res = 'sent' THEN
    -- In-flight race check: if unpublish/undo requested retraction during sending, mark retract_pending immediately
    v_needs_retract := (v_ann.retract_requested_at IS NOT NULL);
    UPDATE public.discord_announcements
    SET
      discord_message_id = COALESCE(NULLIF(btrim(p_discord_message_id), ''), discord_message_id),
      sent_at = COALESCE(sent_at, NOW()),
      status = CASE WHEN v_needs_retract THEN 'retract_pending' ELSE 'sent' END,
      last_error_code = NULL,
      next_retry_at = NULL,
      updated_at = NOW()
    WHERE id = p_announcement_id
    RETURNING * INTO v_ann;
  ELSIF v_res = 'edited' THEN
    UPDATE public.discord_announcements
    SET status = 'edited',
        retract_requested_at = NULL,
        last_error_code = NULL,
        next_retry_at = NULL,
        updated_at = NOW()
    WHERE id = p_announcement_id
    RETURNING * INTO v_ann;
  ELSIF v_res = 'deleted' THEN
    UPDATE public.discord_announcements
    SET status = 'deleted',
        retract_requested_at = NULL,
        last_error_code = NULL,
        next_retry_at = NULL,
        updated_at = NOW()
    WHERE id = p_announcement_id
    RETURNING * INTO v_ann;
  ELSIF v_res = 'retry_wait' THEN
    IF v_ann.attempt_count >= 4 THEN
      UPDATE public.discord_announcements
      SET status = 'failed',
          last_error_code = COALESCE(p_error_code, 'max_retries_exceeded'),
          next_retry_at = NULL,
          updated_at = NOW()
      WHERE id = p_announcement_id
      RETURNING * INTO v_ann;
    ELSE
      UPDATE public.discord_announcements
      SET status = 'retry_wait',
          last_error_code = p_error_code,
          next_retry_at = NOW() + make_interval(secs => GREATEST(5, COALESCE(p_retry_after_seconds, 30 * GREATEST(1, v_ann.attempt_count)))),
          updated_at = NOW()
      WHERE id = p_announcement_id
      RETURNING * INTO v_ann;
    END IF;
  ELSE
    UPDATE public.discord_announcements
    SET status = v_res,
        last_error_code = p_error_code,
        next_retry_at = NULL,
        updated_at = NOW()
    WHERE id = p_announcement_id
    RETURNING * INTO v_ann;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'needs_immediate_retract', v_needs_retract,
    'announcement', row_to_json(v_ann)::jsonb
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.complete_discord_announcement(uuid, text, text, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.complete_discord_announcement(uuid, text, text, text, integer) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.request_discord_announcement_action(
  p_announcement_id uuid,
  p_action text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_act text := lower(btrim(COALESCE(p_action, '')));
  v_ann public.discord_announcements%ROWTYPE;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin privileges required.' USING ERRCODE = '42501';
  END IF;

  IF v_act NOT IN ('send_now', 'cancel', 'retry', 'retract') THEN
    RAISE EXCEPTION 'Invalid action "%". Expected send_now, cancel, retry, or retract.', v_act USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_ann
  FROM public.discord_announcements
  WHERE id = p_announcement_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Discord announcement % not found.', p_announcement_id USING ERRCODE = 'P0002';
  END IF;

  IF v_act = 'send_now' THEN
    IF v_ann.status NOT IN ('pending_grace', 'paused', 'retry_wait') THEN
      RETURN jsonb_build_object('ok', false, 'error', 'invalid_state_transition', 'current_status', v_ann.status);
    END IF;
    UPDATE public.discord_announcements
    SET status = 'pending_grace',
        send_after = NOW(),
        next_retry_at = NULL,
        updated_at = NOW()
    WHERE id = p_announcement_id
    RETURNING * INTO v_ann;
  ELSIF v_act = 'cancel' THEN
    IF v_ann.status NOT IN ('pending_grace', 'paused', 'retry_wait', 'failed') THEN
      RETURN jsonb_build_object('ok', false, 'error', 'invalid_state_transition', 'current_status', v_ann.status);
    END IF;
    UPDATE public.discord_announcements
    SET status = 'canceled',
        next_retry_at = NULL,
        updated_at = NOW()
    WHERE id = p_announcement_id
    RETURNING * INTO v_ann;
  ELSIF v_act = 'retry' THEN
    IF v_ann.status NOT IN ('failed', 'paused', 'retry_wait') THEN
      RETURN jsonb_build_object('ok', false, 'error', 'invalid_state_transition', 'current_status', v_ann.status);
    END IF;
    UPDATE public.discord_announcements
    SET attempt_count = 0,
        last_error_code = NULL,
        next_retry_at = NULL,
        status = CASE
          WHEN v_ann.discord_message_id IS NOT NULL AND v_ann.retract_requested_at IS NOT NULL THEN 'retract_pending'
          ELSE 'pending_grace'
        END,
        send_after = NOW(),
        updated_at = NOW()
    WHERE id = p_announcement_id
    RETURNING * INTO v_ann;
  ELSIF v_act = 'retract' THEN
    IF v_ann.status NOT IN ('sending', 'sent', 'edited') THEN
      RETURN jsonb_build_object('ok', false, 'error', 'invalid_state_transition', 'current_status', v_ann.status);
    END IF;
    UPDATE public.discord_announcements
    SET retract_requested_at = NOW(),
        status = CASE WHEN v_ann.status = 'sending' THEN 'sending' ELSE 'retract_pending' END,
        updated_at = NOW()
    WHERE id = p_announcement_id
    RETURNING * INTO v_ann;
  END IF;

  RETURN jsonb_build_object('ok', true, 'announcement', row_to_json(v_ann)::jsonb);
END;
$function$;

REVOKE ALL ON FUNCTION public.request_discord_announcement_action(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_discord_announcement_action(uuid, text) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
