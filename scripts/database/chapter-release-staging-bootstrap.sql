-- Phase 0 Chapter Release Staging Parity Bootstrap SQL
-- TARGET ONLY: Isolated staging project (hrhoaodazzctmzuhsicp).
-- NEVER run on production (cqgrulawpwkrdvxagzez).
--
-- Purpose:
--   1. Establish staging_environment_marker + staging_fixture_registry safety guards.
--   2. Strictly preserve all existing Phase 4 Patreon staging tables, policies, triggers,
--      control flags (fence_enabled = true, is_paused = true), and @example.invalid rows.
--   3. Upgrade existing staging tables and create access-critical + minimal Studio/Reader
--      boot parity tables with EXISTING production chapter-access semantics
--      (mature_code_max_chapter cutoff, current can_user_read_chapter, chapter_is_public,
--      get_chapter_catalog, get_reader_chapter, enqueue_chapter_publish_notifications, etc.).
--   4. Do NOT implement Phase 1 replacement rules yet; Phase 1 will be tested as a real
--      migration against this production-parity baseline.

BEGIN;

-- ---------------------------------------------------------------------------
-- 0. SQL-level defense-in-depth guard against accidental execution on production
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  v_prod_story_exists boolean := false;
BEGIN
  IF to_regclass('public.stories') IS NOT NULL THEN
    EXECUTE 'SELECT EXISTS (SELECT 1 FROM public.stories WHERE id = ''d8c87bf8-94c9-4c6e-8826-d6f3be25d419''::uuid)'
      INTO v_prod_story_exists;
    IF v_prod_story_exists THEN
      RAISE EXCEPTION 'REFUSED: live production story UUID detected in public.stories. Aborting staging bootstrap.';
    END IF;
  END IF;
END;
$$;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ---------------------------------------------------------------------------
-- 1. Staging environment marker & strict fixture ownership registry
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.staging_environment_marker (
  project_ref text PRIMARY KEY CHECK (project_ref = 'hrhoaodazzctmzuhsicp'),
  environment_name text NOT NULL DEFAULT 'chapter-release-staging',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.staging_environment_marker ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.staging_environment_marker FROM PUBLIC, anon, authenticated;

INSERT INTO public.staging_environment_marker (project_ref, environment_name)
VALUES ('hrhoaodazzctmzuhsicp', 'chapter-release-staging')
ON CONFLICT (project_ref) DO UPDATE
  SET environment_name = EXCLUDED.environment_name,
      updated_at = now();

CREATE TABLE IF NOT EXISTS public.staging_fixture_registry (
  entity_type text NOT NULL CHECK (entity_type IN ('user', 'story', 'tier', 'access_key', 'media_post', 'character')),
  entity_id uuid NOT NULL,
  fixture_key text NOT NULL UNIQUE,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (entity_type, entity_id)
);

ALTER TABLE public.staging_fixture_registry ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.staging_fixture_registry FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Upgrade existing staging base tables (strictly additive; preserve Patreon rows)
-- ---------------------------------------------------------------------------

-- 2a. profiles
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS username text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS display_name text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS avatar_url text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS bio text;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

-- Production-parity column-level write containment (20261129024500)
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
  ON TABLE public.profiles FROM PUBLIC, anon, authenticated;

DO $$
DECLARE
  cols text;
BEGIN
  SELECT string_agg(format('%I', attname), ', ' ORDER BY attnum)
    INTO cols
  FROM pg_catalog.pg_attribute
  WHERE attrelid = 'public.profiles'::regclass AND attnum > 0 AND NOT attisdropped;
  EXECUTE format(
    'REVOKE INSERT (%1$s), UPDATE (%1$s), REFERENCES (%1$s) ON TABLE public.profiles FROM PUBLIC, anon, authenticated',
    cols
  );
END;
$$;

GRANT SELECT ON TABLE public.profiles TO anon, authenticated;
GRANT UPDATE (username, display_name, avatar_url, bio, updated_at)
  ON TABLE public.profiles TO authenticated;

DROP POLICY IF EXISTS profiles_own_read ON public.profiles;
CREATE POLICY profiles_own_read ON public.profiles
  FOR SELECT TO public
  USING ((id = auth.uid()) OR public.is_admin());

DROP POLICY IF EXISTS profiles_own_update ON public.profiles;
CREATE POLICY profiles_own_update ON public.profiles
  FOR UPDATE TO public
  USING ((id = auth.uid()) OR public.is_admin())
  WITH CHECK ((id = auth.uid()) OR public.is_admin());

-- Auto-profile provisioning trigger function
CREATE OR REPLACE FUNCTION public.handle_new_user_profile()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  INSERT INTO public.profiles (id, username, display_name, avatar_url)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'user_name', NEW.raw_user_meta_data->>'preferred_username'),
    COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name', split_part(NEW.email, '@', 1)),
    NEW.raw_user_meta_data->>'avatar_url'
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$function$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid = 'auth.users'::regclass
      AND tgname = 'on_auth_user_created'
      AND NOT tgisinternal
  ) THEN
    CREATE TRIGGER on_auth_user_created
      AFTER INSERT ON auth.users
      FOR EACH ROW EXECUTE FUNCTION public.handle_new_user_profile();
  END IF;
EXCEPTION
  WHEN insufficient_privilege THEN
    RAISE NOTICE 'Skipping auth.users trigger creation (insufficient privilege); bootstrap script maintains profiles explicitly.';
END;
$$;

-- 2b. reader_access_tiers (keep existing 4 Resident tiers; seed webnovel-pass + legacy member)
ALTER TABLE public.reader_access_tiers ADD COLUMN IF NOT EXISTS description text;
ALTER TABLE public.reader_access_tiers ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE public.reader_access_tiers ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

INSERT INTO public.reader_access_tiers (id, slug, name, description, tier_rank, is_active)
VALUES (
  '11111111-1111-4111-8111-111111111105',
  'webnovel-pass',
  'Mature Access Pass',
  'Lifetime access-code pass for hosted mature chapters up to each story''s Webnovel threshold.',
  5,
  TRUE
)
ON CONFLICT (slug) DO UPDATE
  SET name = EXCLUDED.name,
      description = EXCLUDED.description,
      tier_rank = EXCLUDED.tier_rank,
      is_active = EXCLUDED.is_active,
      updated_at = now();

-- Seed active legacy `member` tier (rank 10) for Phase 1 deactivation rehearsal
INSERT INTO public.reader_access_tiers (id, slug, name, description, tier_rank, is_active)
VALUES (
  '11111111-1111-4111-8111-111111111109',
  'member',
  'Member',
  'Legacy tier mirrored on staging for Phase 1 deactivation rehearsal.',
  10,
  TRUE
)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.staging_fixture_registry (entity_type, entity_id, fixture_key, notes)
SELECT 'tier', id, 'tier:' || slug, 'Seeded by chapter-release staging bootstrap'
FROM public.reader_access_tiers
WHERE slug IN ('webnovel-pass', 'member')
ON CONFLICT (fixture_key) DO UPDATE SET updated_at = now();

ALTER TABLE public.reader_access_tiers ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON TABLE public.reader_access_tiers TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.reader_access_tiers TO authenticated;

DROP POLICY IF EXISTS reader_access_tiers_public_read ON public.reader_access_tiers;
CREATE POLICY reader_access_tiers_public_read ON public.reader_access_tiers
  FOR SELECT TO public
  USING (is_active = true);

DROP POLICY IF EXISTS reader_access_tiers_admin_all ON public.reader_access_tiers;
CREATE POLICY reader_access_tiers_admin_all ON public.reader_access_tiers
  FOR ALL TO public
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 2c. Browser RLS policies on existing Patreon-era tables (preserve patreon_reconciler_internal_* policies!)
DROP POLICY IF EXISTS user_entitlements_own_read ON public.user_entitlements;
CREATE POLICY user_entitlements_own_read ON public.user_entitlements
  FOR SELECT TO public
  USING ((user_id = auth.uid()) OR public.is_admin());

DROP POLICY IF EXISTS user_entitlements_admin_all ON public.user_entitlements;
CREATE POLICY user_entitlements_admin_all ON public.user_entitlements
  FOR ALL TO public
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS provider_connections_own_read ON public.provider_connections;
CREATE POLICY provider_connections_own_read ON public.provider_connections
  FOR SELECT TO public
  USING ((user_id = auth.uid()) OR public.is_admin());

DROP POLICY IF EXISTS provider_connections_admin_all ON public.provider_connections;
CREATE POLICY provider_connections_admin_all ON public.provider_connections
  FOR ALL TO public
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS provider_tier_mappings_admin_all ON public.provider_tier_mappings;
CREATE POLICY provider_tier_mappings_admin_all ON public.provider_tier_mappings
  FOR ALL TO public
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 2d. entitlement_audit_log
ALTER TABLE public.entitlement_audit_log ADD COLUMN IF NOT EXISTS access_key_id uuid;

DROP POLICY IF EXISTS entitlement_audit_admin_read ON public.entitlement_audit_log;
CREATE POLICY entitlement_audit_admin_read ON public.entitlement_audit_log
  FOR SELECT TO public
  USING (public.is_admin());

DROP POLICY IF EXISTS entitlement_audit_admin_insert ON public.entitlement_audit_log;
CREATE POLICY entitlement_audit_admin_insert ON public.entitlement_audit_log
  FOR INSERT TO public
  WITH CHECK (public.is_admin());

-- 2e. writer_test_account_tier_override
ALTER TABLE public.writer_test_account_tier_override
  ADD COLUMN IF NOT EXISTS id uuid NOT NULL DEFAULT gen_random_uuid();
CREATE UNIQUE INDEX IF NOT EXISTS writer_test_account_tier_override_id_key
  ON public.writer_test_account_tier_override (id);
ALTER TABLE public.writer_test_account_tier_override
  ADD COLUMN IF NOT EXISTS updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL;

ALTER TABLE public.writer_test_account_tier_override ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.writer_test_account_tier_override FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Access-critical parity tables
-- ---------------------------------------------------------------------------

-- 3a. stories
CREATE TABLE IF NOT EXISTS public.stories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  title text NOT NULL,
  author text,
  author_name text,
  short_description text,
  synopsis text,
  description text,
  genre text,
  category text,
  status text DEFAULT 'ongoing'::text,
  cover_image_url text,
  cover_url text,
  background_image_url text,
  theme_color text,
  secondary_color text,
  accent_color text,
  tags jsonb NOT NULL DEFAULT '[]'::jsonb,
  sort_order integer NOT NULL DEFAULT 0,
  is_published boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  loader_theme text NOT NULL DEFAULT 'lightsaber'::text,
  world_title text,
  mature_code_max_chapter integer NOT NULL DEFAULT 0
);

ALTER TABLE public.stories
  ADD COLUMN IF NOT EXISTS mature_code_max_chapter integer NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'stories_mature_code_max_chapter_check'
      AND conrelid = 'public.stories'::regclass
  ) THEN
    ALTER TABLE public.stories
      ADD CONSTRAINT stories_mature_code_max_chapter_check
      CHECK (mature_code_max_chapter >= 0);
  END IF;
END;
$$;

CREATE INDEX IF NOT EXISTS idx_stories_published ON public.stories (is_published, created_at);
CREATE INDEX IF NOT EXISTS idx_stories_published_sort ON public.stories (is_published, sort_order);
CREATE INDEX IF NOT EXISTS idx_stories_slug ON public.stories (slug);

ALTER TABLE public.stories ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON TABLE public.stories TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.stories TO authenticated;

DROP POLICY IF EXISTS stories_public_published_select ON public.stories;
CREATE POLICY stories_public_published_select ON public.stories
  FOR SELECT TO public
  USING ((is_published = true) OR public.is_admin());

DROP POLICY IF EXISTS stories_admin_all ON public.stories;
CREATE POLICY stories_admin_all ON public.stories
  FOR ALL TO public
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 3b. chapters (mirrors current production columns + ON DELETE SET NULL FK parity)
CREATE TABLE IF NOT EXISTS public.chapters (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  story_id uuid NOT NULL REFERENCES public.stories(id) ON DELETE CASCADE,
  title text NOT NULL,
  content text,
  chapter_order integer NOT NULL DEFAULT 0,
  word_count integer,
  is_published boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  required_tier_id uuid REFERENCES public.reader_access_tiers(id) ON DELETE SET NULL,
  public_release_at timestamptz,
  preview_text text,
  cover_image_url text,
  background_image_url text,
  referenced_image_urls text[] NOT NULL DEFAULT '{}'::text[],
  media jsonb NOT NULL DEFAULT '[]'::jsonb,
  is_nsfw boolean NOT NULL DEFAULT false,
  external_url text,
  views integer DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_chapters_story_order ON public.chapters (story_id, chapter_order);
CREATE INDEX IF NOT EXISTS idx_chapters_required_tier ON public.chapters (required_tier_id);

ALTER TABLE public.chapters ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON TABLE public.chapters TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.chapters TO authenticated;

-- 3c. story_access_policies
CREATE TABLE IF NOT EXISTS public.story_access_policies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  story_id uuid NOT NULL UNIQUE REFERENCES public.stories(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT true,
  rules jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.story_access_policies ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON TABLE public.story_access_policies TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.story_access_policies TO authenticated;

DROP POLICY IF EXISTS story_access_policies_admin_all ON public.story_access_policies;
CREATE POLICY story_access_policies_admin_all ON public.story_access_policies
  FOR ALL TO public
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS story_access_policies_public_read ON public.story_access_policies;
CREATE POLICY story_access_policies_public_read ON public.story_access_policies
  FOR SELECT TO public
  USING (
    enabled = true
    AND EXISTS (
      SELECT 1 FROM public.stories s
      WHERE s.id = story_access_policies.story_id
        AND s.is_published = true
    )
  );

-- 3d. reader_notification_preferences
CREATE TABLE IF NOT EXISTS public.reader_notification_preferences (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  browser_enabled boolean NOT NULL DEFAULT true,
  email_enabled boolean NOT NULL DEFAULT true,
  new_chapters_enabled boolean NOT NULL DEFAULT true,
  minimum_tier_rank integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.reader_notification_preferences ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.reader_notification_preferences TO authenticated;

DROP POLICY IF EXISTS reader_notification_preferences_admin_all ON public.reader_notification_preferences;
CREATE POLICY reader_notification_preferences_admin_all ON public.reader_notification_preferences
  FOR ALL TO public
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS reader_notification_preferences_own_read ON public.reader_notification_preferences;
CREATE POLICY reader_notification_preferences_own_read ON public.reader_notification_preferences
  FOR SELECT TO public
  USING ((auth.uid() = user_id) OR public.is_admin());

DROP POLICY IF EXISTS reader_notification_preferences_own_upsert ON public.reader_notification_preferences;
CREATE POLICY reader_notification_preferences_own_upsert ON public.reader_notification_preferences
  FOR ALL TO public
  USING ((auth.uid() = user_id) OR public.is_admin())
  WITH CHECK ((auth.uid() = user_id) OR public.is_admin());

-- 3e. reader_notifications
CREATE TABLE IF NOT EXISTS public.reader_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  story_id uuid REFERENCES public.stories(id) ON DELETE CASCADE,
  chapter_id uuid REFERENCES public.chapters(id) ON DELETE CASCADE,
  notification_type text NOT NULL DEFAULT 'chapter'::text,
  title text NOT NULL,
  body text NOT NULL DEFAULT ''::text,
  url text,
  required_tier_id uuid REFERENCES public.reader_access_tiers(id) ON DELETE SET NULL,
  required_tier_rank integer NOT NULL DEFAULT 0,
  read_at timestamptz,
  dismissed_at timestamptz,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, chapter_id, notification_type)
);

CREATE INDEX IF NOT EXISTS reader_notifications_user_created_idx
  ON public.reader_notifications (user_id, created_at DESC);

ALTER TABLE public.reader_notifications ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.reader_notifications TO authenticated;

DROP POLICY IF EXISTS reader_notifications_admin_all ON public.reader_notifications;
CREATE POLICY reader_notifications_admin_all ON public.reader_notifications
  FOR ALL TO public
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS reader_notifications_own_read ON public.reader_notifications;
CREATE POLICY reader_notifications_own_read ON public.reader_notifications
  FOR SELECT TO public
  USING ((auth.uid() = user_id) OR public.is_admin());

DROP POLICY IF EXISTS reader_notifications_own_update ON public.reader_notifications;
CREATE POLICY reader_notifications_own_update ON public.reader_notifications
  FOR UPDATE TO public
  USING ((auth.uid() = user_id) OR public.is_admin())
  WITH CHECK ((auth.uid() = user_id) OR public.is_admin());

-- 3f. Upgrade existing reader_email_queue stub to full production schema
ALTER TABLE public.reader_email_queue ADD COLUMN IF NOT EXISTS notification_id uuid;
ALTER TABLE public.reader_email_queue ADD COLUMN IF NOT EXISTS user_id uuid;
ALTER TABLE public.reader_email_queue ADD COLUMN IF NOT EXISTS to_email text;
ALTER TABLE public.reader_email_queue ADD COLUMN IF NOT EXISTS subject text;
ALTER TABLE public.reader_email_queue ADD COLUMN IF NOT EXISTS body text;
ALTER TABLE public.reader_email_queue ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'queued'::text;
ALTER TABLE public.reader_email_queue ADD COLUMN IF NOT EXISTS error text;
ALTER TABLE public.reader_email_queue ADD COLUMN IF NOT EXISTS sent_at timestamptz;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'reader_email_queue_notification_id_fkey'
      AND conrelid = 'public.reader_email_queue'::regclass
  ) THEN
    ALTER TABLE public.reader_email_queue
      ADD CONSTRAINT reader_email_queue_notification_id_fkey
      FOREIGN KEY (notification_id) REFERENCES public.reader_notifications(id) ON DELETE CASCADE;
  END IF;
END;
$$;

CREATE UNIQUE INDEX IF NOT EXISTS reader_email_queue_notification_id_user_id_key
  ON public.reader_email_queue (notification_id, user_id);
CREATE INDEX IF NOT EXISTS reader_email_queue_status_created_idx
  ON public.reader_email_queue (status, created_at);

ALTER TABLE public.reader_email_queue ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.reader_email_queue TO authenticated;

DROP POLICY IF EXISTS reader_email_queue_admin_all ON public.reader_email_queue;
CREATE POLICY reader_email_queue_admin_all ON public.reader_email_queue
  FOR ALL TO public
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 3g. site_settings
CREATE TABLE IF NOT EXISTS public.site_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  setting_key text NOT NULL UNIQUE,
  setting_value jsonb NOT NULL DEFAULT '{}'::jsonb
);

ALTER TABLE public.site_settings ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON TABLE public.site_settings TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.site_settings TO authenticated;

DROP POLICY IF EXISTS parent_compat_site_settings_public_read ON public.site_settings;
CREATE POLICY parent_compat_site_settings_public_read ON public.site_settings
  FOR SELECT TO public
  USING (true);

DROP POLICY IF EXISTS parent_compat_site_settings_admin_all ON public.site_settings;
CREATE POLICY parent_compat_site_settings_admin_all ON public.site_settings
  FOR ALL TO public
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

INSERT INTO public.site_settings (setting_key, setting_value)
VALUES (
  'site_identity',
  jsonb_build_object(
    'siteName', '[STAGING] EvilArchives',
    'pageTitle', '[STAGING] EvilArchives',
    'siteTagline', 'Isolated Staging Environment (Synthetic Data)',
    'metaDescription', 'Isolated staging environment for EvilArchives chapter release verification.'
  )
)
ON CONFLICT (setting_key) DO NOTHING;

-- 3h. access_keys & access_key_redemptions
CREATE TABLE IF NOT EXISTS public.access_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key_hash text NOT NULL UNIQUE,
  key_prefix text,
  tier_id uuid NOT NULL REFERENCES public.reader_access_tiers(id) ON DELETE CASCADE,
  label text,
  campaign text,
  status text NOT NULL DEFAULT 'active'::text,
  max_uses integer NOT NULL DEFAULT 1,
  uses_count integer NOT NULL DEFAULT 0,
  valid_from timestamptz NOT NULL DEFAULT now(),
  valid_until timestamptz,
  entitlement_duration_days integer,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_access_keys_hash ON public.access_keys (key_hash);

ALTER TABLE public.access_keys ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.access_keys TO authenticated;

DROP POLICY IF EXISTS access_keys_admin_all ON public.access_keys;
CREATE POLICY access_keys_admin_all ON public.access_keys
  FOR ALL TO public
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE TABLE IF NOT EXISTS public.access_key_redemptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key_id uuid NOT NULL REFERENCES public.access_keys(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  entitlement_id uuid REFERENCES public.user_entitlements(id) ON DELETE SET NULL,
  redeemed_at timestamptz NOT NULL DEFAULT now(),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  UNIQUE (key_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_access_key_redemptions_user ON public.access_key_redemptions (user_id);

ALTER TABLE public.access_key_redemptions ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.access_key_redemptions TO authenticated;

DROP POLICY IF EXISTS access_key_redemptions_admin_all ON public.access_key_redemptions;
CREATE POLICY access_key_redemptions_admin_all ON public.access_key_redemptions
  FOR ALL TO public
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS access_key_redemptions_own_read ON public.access_key_redemptions;
CREATE POLICY access_key_redemptions_own_read ON public.access_key_redemptions
  FOR SELECT TO public
  USING ((user_id = auth.uid()) OR public.is_admin());

-- 3i. chapter_feed_images
CREATE TABLE IF NOT EXISTS public.chapter_feed_images (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  story_id uuid NOT NULL REFERENCES public.stories(id) ON DELETE CASCADE,
  chapter_id uuid NOT NULL REFERENCES public.chapters(id) ON DELETE CASCADE,
  image_url text NOT NULL,
  source_kind text NOT NULL DEFAULT 'content'::text CHECK (source_kind IN ('content', 'reference')),
  caption text,
  sort_order integer NOT NULL DEFAULT 0,
  is_published boolean NOT NULL DEFAULT true,
  blur_for_guests boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (chapter_id, image_url)
);

CREATE INDEX IF NOT EXISTS idx_chapter_feed_images_story
  ON public.chapter_feed_images (story_id, is_published, sort_order);
CREATE INDEX IF NOT EXISTS idx_chapter_feed_images_chapter
  ON public.chapter_feed_images (chapter_id, is_published, sort_order);

ALTER TABLE public.chapter_feed_images ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON TABLE public.chapter_feed_images TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.chapter_feed_images TO authenticated;

DROP POLICY IF EXISTS chapter_feed_images_public_read ON public.chapter_feed_images;
CREATE POLICY chapter_feed_images_public_read ON public.chapter_feed_images
  FOR SELECT TO public
  USING (is_published);

DROP POLICY IF EXISTS chapter_feed_images_admin_all ON public.chapter_feed_images;
CREATE POLICY chapter_feed_images_admin_all ON public.chapter_feed_images
  FOR ALL TO public
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 3j. scratchpads (chapter notes)
CREATE TABLE IF NOT EXISTS public.scratchpads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  chapter_id uuid NOT NULL REFERENCES public.chapters(id) ON DELETE CASCADE,
  title text NOT NULL,
  content text DEFAULT ''::text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.scratchpads ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.scratchpads TO authenticated;

DROP POLICY IF EXISTS scratchpads_admin_all ON public.scratchpads;
CREATE POLICY scratchpads_admin_all ON public.scratchpads
  FOR ALL TO public
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 3k. comments
CREATE TABLE IF NOT EXISTS public.comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  target_id uuid,
  target_type text,
  content text NOT NULL DEFAULT ''::text,
  referenced_image_url text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS comments_media_post_user_created_idx
  ON public.comments (user_id, created_at DESC) WHERE target_type = 'media_post';
CREATE INDEX IF NOT EXISTS comments_media_post_target_created_idx
  ON public.comments (target_id, created_at DESC) WHERE target_type = 'media_post';

ALTER TABLE public.comments ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON TABLE public.comments TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.comments TO authenticated;

DROP POLICY IF EXISTS parent_compat_comments_public_read ON public.comments;
CREATE POLICY parent_compat_comments_public_read ON public.comments
  FOR SELECT TO public USING (true);

DROP POLICY IF EXISTS parent_compat_comments_own_insert ON public.comments;
CREATE POLICY parent_compat_comments_own_insert ON public.comments
  FOR INSERT TO public WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS parent_compat_comments_own_update ON public.comments;
CREATE POLICY parent_compat_comments_own_update ON public.comments
  FOR UPDATE TO public
  USING ((auth.uid() = user_id) OR public.is_admin())
  WITH CHECK ((auth.uid() = user_id) OR public.is_admin());

DROP POLICY IF EXISTS parent_compat_comments_own_delete ON public.comments;
CREATE POLICY parent_compat_comments_own_delete ON public.comments
  FOR DELETE TO public
  USING ((auth.uid() = user_id) OR public.is_admin());

DROP POLICY IF EXISTS comments_media_post_restrictive_select ON public.comments;
CREATE POLICY comments_media_post_restrictive_select ON public.comments
  AS RESTRICTIVE FOR SELECT TO public
  USING (target_type IS DISTINCT FROM 'media_post' OR public.is_admin());

DROP POLICY IF EXISTS comments_media_post_restrictive_insert ON public.comments;
CREATE POLICY comments_media_post_restrictive_insert ON public.comments
  AS RESTRICTIVE FOR INSERT TO public
  WITH CHECK (
    target_type IS DISTINCT FROM 'media_post'
    AND (auth.jwt()->'is_anonymous') IS DISTINCT FROM 'true'::jsonb
  );

DROP POLICY IF EXISTS comments_media_post_restrictive_update ON public.comments;
CREATE POLICY comments_media_post_restrictive_update ON public.comments
  AS RESTRICTIVE FOR UPDATE TO public
  USING (
    public.is_admin() OR (
      target_type IS DISTINCT FROM 'media_post'
      AND (auth.jwt()->'is_anonymous') IS DISTINCT FROM 'true'::jsonb
    )
  )
  WITH CHECK (
    public.is_admin() OR (
      target_type IS DISTINCT FROM 'media_post'
      AND (auth.jwt()->'is_anonymous') IS DISTINCT FROM 'true'::jsonb
    )
  );

-- 3l. chapter_reactions
CREATE TABLE IF NOT EXISTS public.chapter_reactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  chapter_id uuid NOT NULL REFERENCES public.chapters(id) ON DELETE CASCADE,
  reaction text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, chapter_id)
);

ALTER TABLE public.chapter_reactions ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON TABLE public.chapter_reactions TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.chapter_reactions TO authenticated;

DROP POLICY IF EXISTS chapter_reactions_public_read ON public.chapter_reactions;
CREATE POLICY chapter_reactions_public_read ON public.chapter_reactions
  FOR SELECT TO public USING (true);

DROP POLICY IF EXISTS chapter_reactions_own_insert ON public.chapter_reactions;
CREATE POLICY chapter_reactions_own_insert ON public.chapter_reactions
  FOR INSERT TO public WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS chapter_reactions_own_update ON public.chapter_reactions;
CREATE POLICY chapter_reactions_own_update ON public.chapter_reactions
  FOR UPDATE TO public
  USING ((auth.uid() = user_id) OR public.is_admin())
  WITH CHECK ((auth.uid() = user_id) OR public.is_admin());

DROP POLICY IF EXISTS chapter_reactions_own_delete ON public.chapter_reactions;
CREATE POLICY chapter_reactions_own_delete ON public.chapter_reactions
  FOR DELETE TO public
  USING ((auth.uid() = user_id) OR public.is_admin());

-- ---------------------------------------------------------------------------
-- 4. Minimal empty Studio/Reader boot tables (no dead tables: no maps/lore/timeline/writer_nodes)
-- ---------------------------------------------------------------------------

-- 4a. characters
CREATE TABLE IF NOT EXISTS public.characters (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  story_id uuid REFERENCES public.stories(id) ON DELETE CASCADE,
  name text NOT NULL DEFAULT ''::text,
  role_title text,
  biography text,
  profile_image_url text,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.characters ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON TABLE public.characters TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.characters TO authenticated;

DROP POLICY IF EXISTS parent_compat_characters_public_read ON public.characters;
CREATE POLICY parent_compat_characters_public_read ON public.characters
  FOR SELECT TO public
  USING (
    EXISTS (
      SELECT 1 FROM public.stories s
      WHERE s.id = characters.story_id AND s.is_published = true
    )
  );

DROP POLICY IF EXISTS parent_compat_characters_admin_all ON public.characters;
CREATE POLICY parent_compat_characters_admin_all ON public.characters
  FOR ALL TO public
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 4b. character_gallery_images
CREATE TABLE IF NOT EXISTS public.character_gallery_images (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  character_id uuid REFERENCES public.characters(id) ON DELETE CASCADE,
  image_url text NOT NULL DEFAULT ''::text,
  caption text,
  image_tags text[] NOT NULL DEFAULT '{}'::text[],
  is_published boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.character_gallery_images ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON TABLE public.character_gallery_images TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.character_gallery_images TO authenticated;

DROP POLICY IF EXISTS parent_compat_gallery_admin_all ON public.character_gallery_images;
CREATE POLICY parent_compat_gallery_admin_all ON public.character_gallery_images
  FOR ALL TO public
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 4c. image_votes
CREATE TABLE IF NOT EXISTS public.image_votes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  image_id uuid REFERENCES public.character_gallery_images(id) ON DELETE CASCADE,
  vote_value integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.image_votes ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON TABLE public.image_votes TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.image_votes TO authenticated;

DROP POLICY IF EXISTS parent_compat_image_votes_public_read ON public.image_votes;
CREATE POLICY parent_compat_image_votes_public_read ON public.image_votes
  FOR SELECT TO public USING (true);

DROP POLICY IF EXISTS parent_compat_image_votes_own_insert ON public.image_votes;
CREATE POLICY parent_compat_image_votes_own_insert ON public.image_votes
  FOR INSERT TO public WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS parent_compat_image_votes_own_update ON public.image_votes;
CREATE POLICY parent_compat_image_votes_own_update ON public.image_votes
  FOR UPDATE TO public
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS parent_compat_image_votes_own_delete ON public.image_votes;
CREATE POLICY parent_compat_image_votes_own_delete ON public.image_votes
  FOR DELETE TO public
  USING ((auth.uid() = user_id) OR public.is_admin());

-- 4d. story_wallpapers
CREATE TABLE IF NOT EXISTS public.story_wallpapers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  story_id uuid REFERENCES public.stories(id) ON DELETE CASCADE,
  image_url text NOT NULL DEFAULT ''::text,
  label text,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.story_wallpapers ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON TABLE public.story_wallpapers TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.story_wallpapers TO authenticated;

DROP POLICY IF EXISTS parent_compat_wallpapers_public_read ON public.story_wallpapers;
CREATE POLICY parent_compat_wallpapers_public_read ON public.story_wallpapers
  FOR SELECT TO public
  USING (
    EXISTS (
      SELECT 1 FROM public.stories s
      WHERE s.id = story_wallpapers.story_id AND s.is_published = true
    )
  );

DROP POLICY IF EXISTS parent_compat_wallpapers_admin_all ON public.story_wallpapers;
CREATE POLICY parent_compat_wallpapers_admin_all ON public.story_wallpapers
  FOR ALL TO public
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 4d-ii. lore_entries (minimal empty Reader boot table; queried by js/subscription/backend.js on startup)
CREATE TABLE IF NOT EXISTS public.lore_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  story_id uuid REFERENCES public.stories(id) ON DELETE CASCADE,
  slug text,
  title text NOT NULL DEFAULT ''::text,
  category_id uuid,
  description text,
  image_url text,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.lore_entries ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON TABLE public.lore_entries TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.lore_entries TO authenticated;

DROP POLICY IF EXISTS parent_compat_lore_entries_public_read ON public.lore_entries;
CREATE POLICY parent_compat_lore_entries_public_read ON public.lore_entries
  FOR SELECT TO public
  USING (
    EXISTS (
      SELECT 1 FROM public.stories s
      WHERE s.id = lore_entries.story_id AND s.is_published = true
    )
  );

DROP POLICY IF EXISTS parent_compat_lore_entries_admin_all ON public.lore_entries;
CREATE POLICY parent_compat_lore_entries_admin_all ON public.lore_entries
  FOR ALL TO public
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 4e. media_posts, media_post_items, media_post_likes
CREATE TABLE IF NOT EXISTS public.media_posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  story_id uuid REFERENCES public.stories(id) ON DELETE CASCADE,
  slug text NOT NULL,
  title text NOT NULL,
  caption text NOT NULL DEFAULT '',
  required_tier_id uuid REFERENCES public.reader_access_tiers(id) ON DELETE SET NULL,
  is_nsfw boolean NOT NULL DEFAULT false,
  is_published boolean NOT NULL DEFAULT false,
  published_at timestamptz,
  tags text[] NOT NULL DEFAULT '{}'::text[],
  discord_thread_id text,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  studio_managed boolean NOT NULL DEFAULT false
);

CREATE UNIQUE INDEX IF NOT EXISTS media_posts_slug_key ON public.media_posts (slug);
CREATE INDEX IF NOT EXISTS media_posts_published_idx
  ON public.media_posts (is_published, published_at DESC NULLS LAST);

CREATE TABLE IF NOT EXISTS public.media_post_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES public.media_posts(id) ON DELETE CASCADE,
  media_type text NOT NULL CHECK (media_type IN ('image', 'video')),
  media_url text NOT NULL,
  poster_url text,
  blur_thumb_url text,
  access_mode text NOT NULL DEFAULT 'blur_teaser' CHECK (access_mode IN ('public', 'blur_teaser', 'hard_lock')),
  required_tier_id uuid REFERENCES public.reader_access_tiers(id) ON DELETE SET NULL,
  width integer,
  height integer,
  duration_seconds numeric(8,2),
  sort_order integer NOT NULL DEFAULT 0,
  show_in_strip boolean NOT NULL DEFAULT true,
  gallery_image_id uuid REFERENCES public.character_gallery_images(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  has_tier_override boolean NOT NULL DEFAULT false,
  content_label text CHECK (content_label IN ('sfw', 'nsfw', 'nsfw-extreme')),
  studio_audience text CHECK (studio_audience IN ('public', 'registered', 'paid'))
);

CREATE INDEX IF NOT EXISTS media_post_items_post_order_idx
  ON public.media_post_items (post_id, sort_order ASC, created_at ASC);
CREATE UNIQUE INDEX IF NOT EXISTS studio_media_original_unique
  ON public.media_post_items (media_url) WHERE studio_audience IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS studio_media_poster_unique
  ON public.media_post_items (poster_url) WHERE studio_audience IS NOT NULL AND poster_url IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS studio_media_teaser_unique
  ON public.media_post_items (blur_thumb_url) WHERE studio_audience IS NOT NULL AND blur_thumb_url IS NOT NULL;

CREATE OR REPLACE FUNCTION public.mark_media_item_tier_override()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.required_tier_id IS NOT NULL THEN
    NEW.has_tier_override := true;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_mark_media_item_tier_override ON public.media_post_items;
CREATE TRIGGER trg_mark_media_item_tier_override
  BEFORE INSERT OR UPDATE ON public.media_post_items
  FOR EACH ROW EXECUTE FUNCTION public.mark_media_item_tier_override();
REVOKE ALL ON FUNCTION public.mark_media_item_tier_override() FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS public.media_post_likes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES public.media_posts(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT media_post_likes_unique UNIQUE (post_id, user_id)
);

CREATE INDEX IF NOT EXISTS media_post_likes_post_idx ON public.media_post_likes (post_id);

ALTER TABLE public.media_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.media_post_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.media_post_likes ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.media_posts, public.media_post_items, public.media_post_likes FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.media_posts TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.media_posts, public.media_post_items TO authenticated;

-- ---------------------------------------------------------------------------
-- 5. Current production authorization helpers & RPCs (EXISTING prod behavior!)
-- ---------------------------------------------------------------------------

-- 5a. has_active_entitlement (honors writer_test_account_tier_override)
CREATE OR REPLACE FUNCTION public.has_active_entitlement(target_user_id uuid, target_tier_id uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  override_tier_id uuid;
BEGIN
  IF target_tier_id IS NULL THEN RETURN true; END IF;

  SELECT o.tier_id INTO override_tier_id
  FROM public.writer_test_account_tier_override o
  WHERE o.user_id = target_user_id;

  IF FOUND THEN
    RETURN EXISTS (
      SELECT 1
      FROM public.reader_access_tiers held
      JOIN public.reader_access_tiers required ON required.id = target_tier_id
      WHERE held.id = override_tier_id
        AND held.is_active = true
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
      AND (ue.valid_from IS NULL OR ue.valid_from <= now())
      AND (ue.valid_until IS NULL OR ue.valid_until > now())
      AND held.is_active = true
      AND held.tier_rank >= required.tier_rank
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.has_active_entitlement(uuid, uuid) TO anon, authenticated, service_role;

-- 5b. has_active_tier_rank (honors writer_test_account_tier_override)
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

GRANT EXECUTE ON FUNCTION public.has_active_tier_rank(uuid, integer) TO anon, authenticated, service_role;

-- 5c. has_active_gallery_subscription (paid-only tier_rank >= 10)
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

GRANT EXECUTE ON FUNCTION public.has_active_gallery_subscription() TO anon, authenticated, service_role;

DROP POLICY IF EXISTS gallery_published_subscription_read ON public.character_gallery_images;
CREATE POLICY gallery_published_subscription_read ON public.character_gallery_images
  FOR SELECT TO public
  USING (
    is_published = true
    AND EXISTS (
      SELECT 1
      FROM public.characters c
      JOIN public.stories s ON s.id = c.story_id
      WHERE c.id = character_gallery_images.character_id
        AND s.is_published = true
    )
    AND (
      NOT EXISTS (
        SELECT 1
        FROM unnest(character_gallery_images.image_tags) tag(value)
        WHERE lower(btrim(tag.value)) = ANY (ARRAY['r18'::text, 'mature'::text, 'nsfw'::text, '18+'::text])
      )
      OR public.is_admin()
      OR public.has_active_gallery_subscription()
    )
  );

-- 5d. chapter_is_public (existing prod: SFW only + required_tier_id IS NULL or elapsed public_release_at)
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

GRANT EXECUTE ON FUNCTION public.chapter_is_public(public.chapters) TO anon, authenticated, service_role;

-- 5e. can_user_read_chapter (EXACT existing production behavior with story_mature_max cutoff!)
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

GRANT EXECUTE ON FUNCTION public.can_user_read_chapter(uuid, public.chapters, integer) TO anon, authenticated, service_role;

-- Chapters RLS policies (exact production parity)
DROP POLICY IF EXISTS chapters_admin_all ON public.chapters;
CREATE POLICY chapters_admin_all ON public.chapters
  FOR ALL TO public
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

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

-- 5f. get_chapter_catalog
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
  public_release_at timestamptz,
  access_state text,
  can_read boolean,
  created_at timestamptz,
  updated_at timestamptz,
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

-- 5g. get_reader_chapter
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
  created_at timestamptz,
  updated_at timestamptz,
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

-- 5h. get_my_entitlements (override-aware)
CREATE OR REPLACE FUNCTION public.get_my_entitlements()
RETURNS TABLE (
  id uuid,
  tier_id uuid,
  tier_name text,
  tier_slug text,
  tier_rank integer,
  source text,
  provider text,
  status text,
  valid_from timestamptz,
  valid_until timestamptz,
  is_active boolean,
  created_at timestamptz
)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.writer_test_account_tier_override o
    WHERE o.user_id = auth.uid()
  ) THEN
    RETURN QUERY
      SELECT o.id, t.id, t.name, t.slug, t.tier_rank,
             'test_override'::text, NULL::text, 'active'::text,
             o.updated_at, NULL::timestamptz, true, o.updated_at
      FROM public.writer_test_account_tier_override o
      JOIN public.reader_access_tiers t ON t.id = o.tier_id
      WHERE o.user_id = auth.uid() AND t.is_active = true;
    RETURN QUERY
      SELECT o.id, NULL::uuid, 'Free access'::text, 'free'::text, 0,
             'test_override'::text, NULL::text, 'inactive'::text,
             o.updated_at, NULL::timestamptz, false, o.updated_at
      FROM public.writer_test_account_tier_override o
      WHERE o.user_id = auth.uid() AND o.tier_id IS NULL;
    RETURN;
  END IF;

  RETURN QUERY
    SELECT ue.id, ue.tier_id, t.name, t.slug, t.tier_rank,
           ue.source, ue.provider, ue.status, ue.valid_from, ue.valid_until,
           (t.is_active = true AND ue.status = 'active' AND ue.valid_from <= now()
             AND (ue.valid_until IS NULL OR ue.valid_until > now())), ue.created_at
    FROM public.user_entitlements ue
    JOIN public.reader_access_tiers t ON t.id = ue.tier_id
    WHERE ue.user_id = auth.uid()
    ORDER BY 11 DESC, t.tier_rank DESC, ue.created_at DESC;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_my_entitlements() TO anon, authenticated, service_role;

-- 5i. redeem_access_key
CREATE OR REPLACE FUNCTION public.redeem_access_key(submitted_code text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  normalized text;
  hashed text;
  key_row public.access_keys%ROWTYPE;
  new_entitlement_id uuid;
  expiry timestamptz;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sign in before redeeming an access key.';
  END IF;

  normalized := upper(regexp_replace(trim(submitted_code), '\s+', '', 'g'));
  hashed := encode(digest(normalized, 'sha256'), 'hex');

  SELECT * INTO key_row
  FROM public.access_keys
  WHERE key_hash = hashed
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Access key not found.';
  END IF;
  IF key_row.status <> 'active' THEN
    RAISE EXCEPTION 'Access key is not active.';
  END IF;
  IF key_row.valid_from IS NOT NULL AND key_row.valid_from > NOW() THEN
    RAISE EXCEPTION 'Access key is not active yet.';
  END IF;
  IF key_row.valid_until IS NOT NULL AND key_row.valid_until <= NOW() THEN
    RAISE EXCEPTION 'Access key has expired.';
  END IF;
  IF key_row.uses_count >= key_row.max_uses THEN
    RAISE EXCEPTION 'Access key has reached its redemption limit.';
  END IF;

  IF EXISTS (SELECT 1 FROM public.access_key_redemptions WHERE key_id = key_row.id AND user_id = auth.uid()) THEN
    RAISE EXCEPTION 'This access key has already been redeemed by your account.';
  END IF;

  expiry := CASE
    WHEN key_row.entitlement_duration_days IS NULL THEN NULL
    ELSE NOW() + make_interval(days => key_row.entitlement_duration_days)
  END;

  INSERT INTO public.user_entitlements(user_id, tier_id, source, status, valid_from, valid_until, metadata)
  VALUES (
    auth.uid(),
    key_row.tier_id,
    'access_key',
    'active',
    NOW(),
    expiry,
    jsonb_build_object('access_key_id', key_row.id, 'campaign', key_row.campaign)
  )
  RETURNING id INTO new_entitlement_id;

  INSERT INTO public.access_key_redemptions(key_id, user_id, entitlement_id)
  VALUES (key_row.id, auth.uid(), new_entitlement_id);

  UPDATE public.access_keys
  SET uses_count = uses_count + 1,
      updated_at = NOW()
  WHERE id = key_row.id;

  INSERT INTO public.entitlement_audit_log(user_id, action, source, entitlement_id, access_key_id, details)
  VALUES (
    auth.uid(),
    'redeem_access_key',
    'access_key',
    new_entitlement_id,
    key_row.id,
    jsonb_build_object('key_prefix', key_row.key_prefix)
  );

  RETURN jsonb_build_object('ok', TRUE, 'entitlement_id', new_entitlement_id, 'valid_until', expiry);
END;
$function$;

REVOKE ALL ON FUNCTION public.redeem_access_key(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.redeem_access_key(text) TO authenticated, service_role;

-- 5j. increment_chapter_views
CREATE OR REPLACE FUNCTION public.increment_chapter_views(target_chapter_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  UPDATE public.chapters
  SET views = COALESCE(views, 0) + 1
  WHERE id = target_chapter_id;
END;
$function$;

GRANT EXECUTE ON FUNCTION public.increment_chapter_views(uuid) TO anon, authenticated, service_role;

-- 5k. enqueue_chapter_publish_notifications & chapter_publish_notifications trigger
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

DROP TRIGGER IF EXISTS chapter_publish_notifications ON public.chapters;
CREATE TRIGGER chapter_publish_notifications
  AFTER INSERT OR UPDATE OF is_published, title, required_tier_id
  ON public.chapters
  FOR EACH ROW
  EXECUTE FUNCTION public.enqueue_chapter_publish_notifications();

-- 5l. sync_chapter_feed_images & trigger
CREATE OR REPLACE FUNCTION public.sync_chapter_feed_images()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
BEGIN
  DELETE FROM public.chapter_feed_images WHERE chapter_id = NEW.id;

  IF NEW.is_published THEN
    INSERT INTO public.chapter_feed_images (
      story_id, chapter_id, image_url, source_kind, sort_order, is_published, blur_for_guests
    )
    SELECT
      NEW.story_id, NEW.id, source.image_url, source.source_kind, source.sort_order, TRUE, TRUE
    FROM (
      SELECT DISTINCT ON (candidate.image_url)
        candidate.image_url, candidate.source_kind, candidate.sort_order
      FROM (
        SELECT
          BTRIM(ref.url) AS image_url,
          'reference'::text AS source_kind,
          ref.ordinality::integer AS sort_order
        FROM unnest(COALESCE(NEW.referenced_image_urls, '{}'::text[]))
          WITH ORDINALITY AS ref(url, ordinality)
        UNION ALL
        SELECT
          BTRIM(match.parts[1]) AS image_url,
          'content'::text AS source_kind,
          (1000 + ROW_NUMBER() OVER ())::integer AS sort_order
        FROM regexp_matches(
          COALESCE(NEW.content, ''),
          '<img[^>]+src=["'']([^"'']+)["'']',
          'gi'
        ) AS match(parts)
      ) AS candidate
      WHERE candidate.image_url ~* '^https?://'
      ORDER BY candidate.image_url, candidate.sort_order
    ) AS source
    ON CONFLICT (chapter_id, image_url) DO UPDATE
      SET story_id = EXCLUDED.story_id,
          source_kind = EXCLUDED.source_kind,
          sort_order = EXCLUDED.sort_order,
          is_published = EXCLUDED.is_published,
          updated_at = NOW();
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS chapters_sync_feed_images ON public.chapters;
CREATE TRIGGER chapters_sync_feed_images
  AFTER INSERT OR UPDATE OF content, referenced_image_urls, is_published, story_id
  ON public.chapters
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_chapter_feed_images();

-- ---------------------------------------------------------------------------
-- 6. Media Posts & Studio Media parity RPCs, RLS & Storage Buckets
-- ---------------------------------------------------------------------------

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('studio-media', 'studio-media', false, 104857600, ARRAY['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm']::text[]),
  ('media-posts', 'media-posts', true, 104857600, ARRAY['image/png','image/jpeg','image/gif','image/webp','image/avif','video/mp4','video/webm']::text[]),
  ('covers', 'covers', true, 10485760, ARRAY['image/png','image/jpeg','image/gif','image/webp','image/avif']::text[]),
  ('backgrounds', 'backgrounds', true, 15728640, ARRAY['image/png','image/jpeg','image/gif','image/webp','image/avif']::text[]),
  ('chapter-images', 'chapter-images', true, 15728640, ARRAY['image/png','image/jpeg','image/gif','image/webp','image/avif']::text[]),
  ('characters', 'characters', true, 10485760, ARRAY['image/png','image/jpeg','image/gif','image/webp','image/avif']::text[]),
  ('author', 'author', true, 5242880, ARRAY['image/png','image/jpeg','image/gif','image/webp','image/avif']::text[]),
  ('Reader', 'Reader', true, 5242880, ARRAY['image/png','image/jpeg','image/gif','image/webp']::text[])
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

CREATE OR REPLACE FUNCTION public.studio_media_audience_allows(audience text, tier uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT CASE audience
    WHEN 'public' THEN true
    WHEN 'registered' THEN auth.uid() IS NOT NULL AND NOT COALESCE((auth.jwt()->>'is_anonymous')::boolean, false)
    WHEN 'paid' THEN auth.uid() IS NOT NULL AND NOT COALESCE((auth.jwt()->>'is_anonymous')::boolean, false)
      AND EXISTS (SELECT 1 FROM public.reader_access_tiers t WHERE t.id = tier AND t.is_active AND t.slug <> 'free')
      AND COALESCE(public.has_active_entitlement(auth.uid(), tier), false)
    ELSE false
  END;
$$;
REVOKE ALL ON FUNCTION public.studio_media_audience_allows(text, uuid) FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.studio_media_story_published(story uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (SELECT 1 FROM public.stories WHERE id = story AND is_published);
$$;
REVOKE ALL ON FUNCTION public.studio_media_story_published(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.studio_media_story_published(uuid) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.studio_media_can_read(object_name text)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT (NOT COALESCE((auth.jwt()->>'is_anonymous')::boolean, false) AND public.is_admin())
    OR EXISTS (
      SELECT 1
      FROM public.media_post_items i
      JOIN public.media_posts p ON p.id = i.post_id
      WHERE p.studio_managed AND p.is_published AND public.studio_media_story_published(p.story_id)
        AND i.studio_audience IS NOT NULL
        AND (
          (i.content_label = 'nsfw' AND i.blur_thumb_url = object_name)
          OR (
            (i.media_url = object_name OR i.poster_url = object_name)
            AND public.studio_media_audience_allows(i.studio_audience, i.required_tier_id)
          )
        )
    );
$$;
REVOKE ALL ON FUNCTION public.studio_media_can_read(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.studio_media_can_read(text) TO anon, authenticated;

DROP POLICY IF EXISTS media_posts_public_select ON public.media_posts;
CREATE POLICY media_posts_public_select ON public.media_posts
  FOR SELECT TO public
  USING (is_published = true OR public.is_admin());

DROP POLICY IF EXISTS media_posts_admin_all ON public.media_posts;
CREATE POLICY media_posts_admin_all ON public.media_posts
  FOR ALL TO public
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS studio_media_visible_post ON public.media_posts;
CREATE POLICY studio_media_visible_post ON public.media_posts
  AS RESTRICTIVE FOR SELECT TO anon, authenticated
  USING (NOT studio_managed OR public.is_admin() OR (is_published AND public.studio_media_story_published(story_id)));

DROP POLICY IF EXISTS studio_media_legacy_post_insert ON public.media_posts;
CREATE POLICY studio_media_legacy_post_insert ON public.media_posts
  AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (NOT studio_managed);
DROP POLICY IF EXISTS studio_media_legacy_post_update ON public.media_posts;
CREATE POLICY studio_media_legacy_post_update ON public.media_posts
  AS RESTRICTIVE FOR UPDATE TO authenticated USING (NOT studio_managed) WITH CHECK (NOT studio_managed);
DROP POLICY IF EXISTS studio_media_legacy_post_delete ON public.media_posts;
CREATE POLICY studio_media_legacy_post_delete ON public.media_posts
  AS RESTRICTIVE FOR DELETE TO authenticated USING (NOT studio_managed);

DROP POLICY IF EXISTS media_post_items_admin_all ON public.media_post_items;
CREATE POLICY media_post_items_admin_all ON public.media_post_items
  FOR ALL TO public
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS studio_media_legacy_item_insert ON public.media_post_items;
CREATE POLICY studio_media_legacy_item_insert ON public.media_post_items
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (
    studio_audience IS NULL AND content_label IS NULL
    AND EXISTS (SELECT 1 FROM public.media_posts p WHERE p.id = post_id AND NOT p.studio_managed)
  );
DROP POLICY IF EXISTS studio_media_legacy_item_update ON public.media_post_items;
CREATE POLICY studio_media_legacy_item_update ON public.media_post_items
  AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (studio_audience IS NULL AND EXISTS (SELECT 1 FROM public.media_posts p WHERE p.id = post_id AND NOT p.studio_managed))
  WITH CHECK (
    studio_audience IS NULL AND content_label IS NULL
    AND EXISTS (SELECT 1 FROM public.media_posts p WHERE p.id = post_id AND NOT p.studio_managed)
  );
DROP POLICY IF EXISTS studio_media_legacy_item_delete ON public.media_post_items;
CREATE POLICY studio_media_legacy_item_delete ON public.media_post_items
  AS RESTRICTIVE FOR DELETE TO authenticated
  USING (studio_audience IS NULL AND EXISTS (SELECT 1 FROM public.media_posts p WHERE p.id = post_id AND NOT p.studio_managed));

CREATE OR REPLACE FUNCTION public.save_studio_media_post(
  p_id uuid,
  p_expected timestamptz,
  p_post jsonb,
  p_items jsonb
)
RETURNS timestamptz
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  old_post public.media_posts%ROWTYPE;
  item record;
  stamp timestamptz := clock_timestamp();
  live boolean := COALESCE((p_post->>'is_published')::boolean, false);
  pos integer := 0;
  prefix text := p_id::text || '/';
  post_title text := btrim(COALESCE(p_post->>'title', ''));
BEGIN
  IF auth.uid() IS NULL OR COALESCE((auth.jwt()->>'is_anonymous')::boolean, false) OR NOT COALESCE(public.is_admin(), false) THEN
    RAISE EXCEPTION 'Studio administrator required' USING ERRCODE = '42501';
  END IF;
  IF p_id IS NULL OR jsonb_typeof(p_items) IS DISTINCT FROM 'array' OR jsonb_array_length(p_items) > 60
     OR char_length(post_title) NOT BETWEEN 1 AND 180 OR char_length(COALESCE(p_post->>'caption', '')) > 10000
     OR (live AND (jsonb_array_length(p_items) = 0 OR NULLIF(p_post->>'story_id', '') IS NULL)) THEN
    RAISE EXCEPTION 'A title is required; live posts also need a story and 1–60 attachments';
  END IF;
  IF live AND NOT EXISTS (SELECT 1 FROM public.stories WHERE id = (p_post->>'story_id')::uuid AND is_published) THEN
    RAISE EXCEPTION 'A published story is required before publishing media';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_id::text, 0));
  SELECT * INTO old_post FROM public.media_posts WHERE id = p_id FOR UPDATE;
  IF FOUND THEN
    IF NOT old_post.studio_managed OR old_post.updated_at IS DISTINCT FROM p_expected THEN
      RAISE EXCEPTION 'This post changed elsewhere or belongs to the legacy editor. Reload before saving.';
    END IF;
  ELSIF p_expected IS NOT NULL THEN
    RAISE EXCEPTION 'This post no longer exists';
  END IF;
  INSERT INTO public.media_posts (id, slug, story_id, title, caption, is_published, published_at, is_nsfw, studio_managed, created_by, updated_at)
  VALUES (
    p_id,
    'media-' || p_id,
    NULLIF(p_post->>'story_id', '')::uuid,
    post_title,
    COALESCE(p_post->>'caption', ''),
    live,
    CASE WHEN live THEN COALESCE(old_post.published_at, stamp) END,
    EXISTS (SELECT 1 FROM jsonb_array_elements(p_items) a WHERE a->>'content_label' IN ('nsfw', 'nsfw-extreme')),
    true,
    auth.uid(),
    stamp
  )
  ON CONFLICT (id) DO UPDATE SET
    story_id = EXCLUDED.story_id,
    title = EXCLUDED.title,
    caption = EXCLUDED.caption,
    is_published = EXCLUDED.is_published,
    published_at = EXCLUDED.published_at,
    is_nsfw = EXCLUDED.is_nsfw,
    updated_at = stamp;
  DELETE FROM public.media_post_items WHERE post_id = p_id;
  FOR item IN SELECT * FROM jsonb_to_recordset(p_items) AS x(
    id uuid, media_type text, media_url text, poster_url text, blur_thumb_url text,
    content_label text, studio_audience text, required_tier_id uuid,
    width integer, height integer, duration_seconds numeric
  )
  LOOP
    IF item.id IS NULL OR item.media_type IS NULL OR item.media_type NOT IN ('image', 'video')
       OR item.content_label IS NULL OR item.content_label NOT IN ('sfw', 'nsfw', 'nsfw-extreme')
       OR item.studio_audience IS NULL OR item.studio_audience NOT IN ('public', 'registered', 'paid')
       OR (item.content_label <> 'sfw' AND item.studio_audience = 'public')
       OR (item.content_label = 'nsfw-extreme' AND item.studio_audience <> 'paid')
       OR (item.studio_audience = 'paid' AND live AND NOT EXISTS (
            SELECT 1 FROM public.reader_access_tiers t
            WHERE t.id = item.required_tier_id AND t.is_active AND t.slug <> 'free'
          ))
       OR (item.studio_audience <> 'paid' AND item.required_tier_id IS NOT NULL)
       OR (item.content_label <> 'nsfw' AND item.blur_thumb_url IS NOT NULL)
       OR (item.media_type <> 'video' AND item.poster_url IS NOT NULL)
       OR item.media_url IS NULL OR item.media_url !~ ('^' || prefix || 'original/[0-9a-f-]{36}[.](jpg|png|webp|gif|mp4|webm)$')
       OR (item.poster_url IS NOT NULL AND item.poster_url !~ ('^' || prefix || 'poster/[0-9a-f-]{36}[.]jpg$'))
       OR (item.blur_thumb_url IS NOT NULL AND item.blur_thumb_url !~ ('^' || prefix || 'teaser/[0-9a-f-]{36}[.]jpg$'))
       OR EXISTS (
            SELECT 1 FROM unnest(ARRAY[item.media_url, item.poster_url, item.blur_thumb_url]) path
            WHERE path IS NOT NULL AND NOT EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id = 'studio-media' AND o.name = path)
          )
    THEN
      RAISE EXCEPTION 'Invalid attachment or audience at position %', pos + 1;
    END IF;
    INSERT INTO public.media_post_items(
      id, post_id, media_type, media_url, poster_url, blur_thumb_url,
      access_mode, required_tier_id, has_tier_override, width, height, duration_seconds,
      sort_order, content_label, studio_audience
    )
    VALUES (
      item.id, p_id, item.media_type, item.media_url, item.poster_url, item.blur_thumb_url,
      CASE WHEN item.studio_audience = 'public' THEN 'public' WHEN item.content_label = 'nsfw' THEN 'blur_teaser' ELSE 'hard_lock' END,
      item.required_tier_id, item.studio_audience = 'paid', item.width, item.height, item.duration_seconds,
      pos, item.content_label, item.studio_audience
    );
    pos := pos + 1;
  END LOOP;
  RETURN stamp;
END;
$$;
REVOKE ALL ON FUNCTION public.save_studio_media_post(uuid, timestamptz, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_studio_media_post(uuid, timestamptz, jsonb, jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_media_post_feed(
  p_story_id uuid DEFAULT NULL,
  p_limit integer DEFAULT 24,
  p_offset integer DEFAULT 0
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
BEGIN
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
    AND (p_story_id IS NULL OR mp.story_id = p_story_id)
  ORDER BY COALESCE(mp.published_at, mp.created_at) DESC, mp.created_at DESC
  LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 24), 100))
  OFFSET GREATEST(0, COALESCE(p_offset, 0));
END;
$$;
REVOKE ALL ON FUNCTION public.get_media_post_feed(uuid, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_media_post_feed(uuid, integer, integer) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_media_posts_by_ids(p_ids uuid[])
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

CREATE OR REPLACE FUNCTION public.toggle_media_post_like(p_post_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_liked boolean;
  v_count bigint;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required to like posts';
  END IF;

  PERFORM 1 FROM public.media_posts WHERE id = p_post_id AND is_published = true FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Media post not found or not published';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext(p_post_id::text || ':' || v_uid::text));

  IF EXISTS (SELECT 1 FROM public.media_post_likes WHERE post_id = p_post_id AND user_id = v_uid) THEN
    DELETE FROM public.media_post_likes WHERE post_id = p_post_id AND user_id = v_uid;
    v_liked := false;
  ELSE
    INSERT INTO public.media_post_likes (post_id, user_id) VALUES (p_post_id, v_uid)
    ON CONFLICT (post_id, user_id) DO NOTHING;
    v_liked := true;
  END IF;

  SELECT count(*) INTO v_count FROM public.media_post_likes WHERE post_id = p_post_id;
  RETURN jsonb_build_object('liked', v_liked, 'like_count', v_count);
END;
$$;
REVOKE ALL ON FUNCTION public.toggle_media_post_like(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.toggle_media_post_like(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.validate_media_post_comment_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_recent_count integer;
  v_is_guest boolean;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD.target_type = 'media_post' THEN
      IF NEW.target_type IS DISTINCT FROM OLD.target_type
        OR NEW.target_id IS DISTINCT FROM OLD.target_id
        OR NEW.user_id IS DISTINCT FROM OLD.user_id
        OR NEW.created_at IS DISTINCT FROM OLD.created_at
        OR NEW.metadata IS DISTINCT FROM OLD.metadata THEN
        RAISE EXCEPTION 'Media comment identity, target, timestamp, and attribution cannot be changed';
      END IF;
    ELSIF NEW.target_type = 'media_post' THEN
      RAISE EXCEPTION 'Existing comments cannot be moved to a media post';
    END IF;
  END IF;

  IF NEW.target_type IS DISTINCT FROM 'media_post' THEN
    RETURN NEW;
  END IF;

  NEW.content := regexp_replace(COALESCE(NEW.content, ''), '^[[:space:]]+|[[:space:]]+$', '', 'g');
  IF char_length(NEW.content) < 1 OR char_length(NEW.content) > 1000 THEN
    RAISE EXCEPTION 'Comment must be between 1 and 1000 characters';
  END IF;

  IF NEW.user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to comment';
  END IF;

  PERFORM 1 FROM public.media_posts mp WHERE mp.id = NEW.target_id AND mp.is_published = true FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Media post not found or not published';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    RETURN NEW;
  END IF;

  PERFORM pg_advisory_xact_lock(11301999, hashtext(NEW.user_id::text));
  NEW.created_at := clock_timestamp();
  SELECT au.is_anonymous INTO v_is_guest FROM auth.users au WHERE au.id = NEW.user_id;
  NEW.metadata := jsonb_build_object('source', 'web', 'is_guest', COALESCE(v_is_guest, false));

  SELECT count(*) INTO v_recent_count
  FROM public.comments c
  WHERE c.target_type = 'media_post'
    AND c.user_id = NEW.user_id
    AND c.created_at > NEW.created_at - interval '60 seconds';

  IF v_recent_count >= 5 THEN
    RAISE EXCEPTION 'Too many comments in a short time. Please wait a moment.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validate_media_post_comment_insert ON public.comments;
CREATE TRIGGER trg_validate_media_post_comment_insert
  BEFORE INSERT OR UPDATE ON public.comments
  FOR EACH ROW EXECUTE FUNCTION public.validate_media_post_comment_insert();
REVOKE ALL ON FUNCTION public.validate_media_post_comment_insert() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_media_post_comments(p_post_id uuid)
RETURNS TABLE (
  id uuid,
  author_label text,
  is_guest boolean,
  source text,
  content text,
  created_at timestamptz
)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.media_posts WHERE media_posts.id = p_post_id AND is_published = true) THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    c.id,
    CASE
      WHEN c.metadata->'is_guest' = 'true'::jsonb OR au.is_anonymous = true THEN 'Guest'
      ELSE COALESCE(NULLIF(p.display_name, ''), NULLIF(p.username, ''), 'Reader')
    END AS author_label,
    (COALESCE(c.metadata->'is_guest' = 'true'::jsonb, false) OR COALESCE(au.is_anonymous, false)) AS is_guest,
    'web'::text AS source,
    c.content,
    c.created_at
  FROM public.comments c
  LEFT JOIN auth.users au ON au.id = c.user_id
  LEFT JOIN public.profiles p ON p.id = c.user_id
  WHERE c.target_type = 'media_post'
    AND c.target_id = p_post_id
  ORDER BY c.created_at DESC
  LIMIT 100;
END;
$$;
REVOKE ALL ON FUNCTION public.get_media_post_comments(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_media_post_comments(uuid) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.post_media_post_comment(p_post_id uuid, p_content text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_comment_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required to comment';
  END IF;

  INSERT INTO public.comments (user_id, target_type, target_id, content)
  VALUES (v_uid, 'media_post', p_post_id, p_content)
  RETURNING id INTO v_comment_id;

  RETURN v_comment_id;
END;
$$;
REVOKE ALL ON FUNCTION public.post_media_post_comment(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.post_media_post_comment(uuid, text) TO authenticated;

-- Storage RLS policies (best-effort if current role owns storage.objects)
DO $$
BEGIN
  DROP POLICY IF EXISTS studio_media_read ON storage.objects;
  CREATE POLICY studio_media_read ON storage.objects FOR SELECT TO anon, authenticated
    USING (bucket_id = 'studio-media' AND public.studio_media_can_read(name));
  DROP POLICY IF EXISTS studio_media_read_guard ON storage.objects;
  CREATE POLICY studio_media_read_guard ON storage.objects AS RESTRICTIVE FOR SELECT TO anon, authenticated
    USING (bucket_id <> 'studio-media' OR public.studio_media_can_read(name));
  DROP POLICY IF EXISTS studio_media_upload ON storage.objects;
  CREATE POLICY studio_media_upload ON storage.objects FOR INSERT TO authenticated
    WITH CHECK (bucket_id = 'studio-media' AND NOT COALESCE((auth.jwt()->>'is_anonymous')::boolean, false) AND public.is_admin());
  DROP POLICY IF EXISTS studio_media_upload_guard ON storage.objects;
  CREATE POLICY studio_media_upload_guard ON storage.objects AS RESTRICTIVE FOR INSERT TO authenticated, anon
    WITH CHECK (bucket_id <> 'studio-media' OR (NOT COALESCE((auth.jwt()->>'is_anonymous')::boolean, false) AND public.is_admin()));
  DROP POLICY IF EXISTS studio_media_update_guard ON storage.objects;
  CREATE POLICY studio_media_update_guard ON storage.objects AS RESTRICTIVE FOR UPDATE TO authenticated, anon
    USING (bucket_id <> 'studio-media') WITH CHECK (bucket_id <> 'studio-media');
  DROP POLICY IF EXISTS studio_media_delete_guard ON storage.objects;
  CREATE POLICY studio_media_delete_guard ON storage.objects AS RESTRICTIVE FOR DELETE TO authenticated, anon
    USING (bucket_id <> 'studio-media');

  DROP POLICY IF EXISTS storage_public_read_author_assets ON storage.objects;
  CREATE POLICY storage_public_read_author_assets ON storage.objects FOR SELECT TO public
    USING (bucket_id = ANY (ARRAY['covers'::text, 'backgrounds'::text, 'chapter-images'::text, 'characters'::text, 'author'::text]));
  DROP POLICY IF EXISTS storage_admin_insert_author_assets ON storage.objects;
  CREATE POLICY storage_admin_insert_author_assets ON storage.objects FOR INSERT TO public
    WITH CHECK (bucket_id = ANY (ARRAY['covers'::text, 'backgrounds'::text, 'chapter-images'::text, 'characters'::text, 'author'::text]) AND public.is_admin());
  DROP POLICY IF EXISTS storage_admin_update_author_assets ON storage.objects;
  CREATE POLICY storage_admin_update_author_assets ON storage.objects FOR UPDATE TO public
    USING (bucket_id = ANY (ARRAY['covers'::text, 'backgrounds'::text, 'chapter-images'::text, 'characters'::text, 'author'::text]) AND public.is_admin())
    WITH CHECK (bucket_id = ANY (ARRAY['covers'::text, 'backgrounds'::text, 'chapter-images'::text, 'characters'::text, 'author'::text]) AND public.is_admin());
  DROP POLICY IF EXISTS storage_admin_delete_author_assets ON storage.objects;
  CREATE POLICY storage_admin_delete_author_assets ON storage.objects FOR DELETE TO public
    USING (bucket_id = ANY (ARRAY['covers'::text, 'backgrounds'::text, 'chapter-images'::text, 'characters'::text, 'author'::text]) AND public.is_admin());

  DROP POLICY IF EXISTS storage_reader_public_read ON storage.objects;
  CREATE POLICY storage_reader_public_read ON storage.objects FOR SELECT TO public
    USING (bucket_id = 'Reader'::text);
  DROP POLICY IF EXISTS storage_reader_insert_own ON storage.objects;
  CREATE POLICY storage_reader_insert_own ON storage.objects FOR INSERT TO public
    WITH CHECK (bucket_id = 'Reader'::text AND auth.uid() IS NOT NULL AND split_part(name, '/', 1) = (auth.uid())::text);
  DROP POLICY IF EXISTS storage_reader_update_own ON storage.objects;
  CREATE POLICY storage_reader_update_own ON storage.objects FOR UPDATE TO public
    USING (bucket_id = 'Reader'::text AND auth.uid() IS NOT NULL AND split_part(name, '/', 1) = (auth.uid())::text)
    WITH CHECK (bucket_id = 'Reader'::text AND auth.uid() IS NOT NULL AND split_part(name, '/', 1) = (auth.uid())::text);
  DROP POLICY IF EXISTS storage_reader_delete_own ON storage.objects;
  CREATE POLICY storage_reader_delete_own ON storage.objects FOR DELETE TO public
    USING (bucket_id = 'Reader'::text AND auth.uid() IS NOT NULL AND split_part(name, '/', 1) = (auth.uid())::text);
EXCEPTION
  WHEN insufficient_privilege THEN
    RAISE NOTICE 'Skipping storage.objects policies (insufficient privilege for current DB role).';
END;
$$;

-- ---------------------------------------------------------------------------
-- 7. Story Systems parity tables & pre-Phase-1 RPCs (mirrors prod 20260717080000)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.story_systems (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  story_id uuid NOT NULL UNIQUE REFERENCES public.stories(id) ON DELETE CASCADE,
  name text NOT NULL DEFAULT 'System',
  is_enabled boolean NOT NULL DEFAULT true,
  appearance jsonb NOT NULL DEFAULT '{"default":{"preset":"circuit","accent":"#5ee7ff","font":"tech"},"pages":{}}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT story_systems_appearance_object CHECK (jsonb_typeof(appearance) = 'object')
);

CREATE TABLE IF NOT EXISTS public.story_system_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  system_id uuid NOT NULL REFERENCES public.story_systems(id) ON DELETE CASCADE,
  version_number integer NOT NULL,
  name text NOT NULL DEFAULT 'System version',
  activation_after_chapter_id uuid REFERENCES public.chapters(id) ON DELETE SET NULL,
  definition jsonb NOT NULL DEFAULT '{"startPageId":"status","pages":[]}'::jsonb,
  is_locked boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (system_id, version_number),
  CONSTRAINT story_system_versions_definition_object CHECK (jsonb_typeof(definition) = 'object')
);

CREATE TABLE IF NOT EXISTS public.story_system_checkpoints (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  system_id uuid NOT NULL REFERENCES public.story_systems(id) ON DELETE CASCADE,
  chapter_id uuid REFERENCES public.chapters(id) ON DELETE CASCADE,
  version_id uuid NOT NULL REFERENCES public.story_system_versions(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
  state jsonb NOT NULL DEFAULT '{"values":{}}'::jsonb,
  change_set jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz,
  CONSTRAINT story_system_checkpoints_state_object CHECK (jsonb_typeof(state) = 'object'),
  CONSTRAINT story_system_checkpoints_change_array CHECK (jsonb_typeof(change_set) = 'array')
);

CREATE UNIQUE INDEX IF NOT EXISTS story_system_checkpoints_one_draft
  ON public.story_system_checkpoints(system_id, COALESCE(chapter_id, '00000000-0000-0000-0000-000000000000'::uuid))
  WHERE status = 'draft';

CREATE UNIQUE INDEX IF NOT EXISTS story_system_checkpoints_one_published
  ON public.story_system_checkpoints(system_id, COALESCE(chapter_id, '00000000-0000-0000-0000-000000000000'::uuid))
  WHERE status = 'published';

CREATE TABLE IF NOT EXISTS public.reader_system_progress (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  story_id uuid NOT NULL REFERENCES public.stories(id) ON DELETE CASCADE,
  revealed_chapter_id uuid REFERENCES public.chapters(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, story_id)
);

ALTER TABLE public.story_systems ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.story_system_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.story_system_checkpoints ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reader_system_progress ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.story_systems, public.story_system_versions, public.story_system_checkpoints, public.reader_system_progress TO authenticated;

DROP POLICY IF EXISTS story_systems_admin_all ON public.story_systems;
CREATE POLICY story_systems_admin_all ON public.story_systems FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());
DROP POLICY IF EXISTS story_system_versions_admin_all ON public.story_system_versions;
CREATE POLICY story_system_versions_admin_all ON public.story_system_versions FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());
DROP POLICY IF EXISTS story_system_checkpoints_admin_all ON public.story_system_checkpoints;
CREATE POLICY story_system_checkpoints_admin_all ON public.story_system_checkpoints FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());
DROP POLICY IF EXISTS reader_system_progress_own_read ON public.reader_system_progress;
CREATE POLICY reader_system_progress_own_read ON public.reader_system_progress FOR SELECT USING (auth.uid() = user_id OR public.is_admin());
DROP POLICY IF EXISTS reader_system_progress_own_insert ON public.reader_system_progress;
CREATE POLICY reader_system_progress_own_insert ON public.reader_system_progress FOR INSERT WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS reader_system_progress_own_update ON public.reader_system_progress;
CREATE POLICY reader_system_progress_own_update ON public.reader_system_progress FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- Pre-Phase-1 prod-parity system functions (before Phase 1 closes the mature NULL bypass)
CREATE OR REPLACE FUNCTION public.get_reader_system_state(
  target_story_id uuid,
  context_chapter_id uuid DEFAULT NULL,
  include_context boolean DEFAULT true
) RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  system_row public.story_systems%ROWTYPE;
  checkpoint_row public.story_system_checkpoints%ROWTYPE;
  definition_row public.story_system_versions%ROWTYPE;
  context_order integer;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.stories s
    WHERE s.id = target_story_id AND (s.is_published = true OR public.is_admin())
  ) THEN
    RETURN NULL;
  END IF;

  SELECT * INTO system_row
  FROM public.story_systems ss
  WHERE ss.story_id = target_story_id AND ss.is_enabled = true;

  IF NOT FOUND THEN RETURN NULL; END IF;

  IF context_chapter_id IS NOT NULL THEN
    SELECT c.chapter_order INTO context_order
    FROM public.chapters c
    WHERE c.id = context_chapter_id
      AND c.story_id = target_story_id
      AND c.is_published = true
      AND (
        public.chapter_is_public(c)
        OR public.is_admin()
        OR public.has_active_entitlement(auth.uid(), c.required_tier_id)
      );
    IF context_order IS NULL THEN RETURN NULL; END IF;
  ELSIF auth.uid() IS NOT NULL THEN
    SELECT c.chapter_order INTO context_order
    FROM public.reader_system_progress rp
    JOIN public.chapters c ON c.id = rp.revealed_chapter_id
    WHERE rp.user_id = auth.uid()
      AND rp.story_id = target_story_id
      AND c.is_published = true
      AND (
        public.chapter_is_public(c)
        OR public.is_admin()
        OR public.has_active_entitlement(auth.uid(), c.required_tier_id)
      );
  END IF;

  SELECT cp.* INTO checkpoint_row
  FROM public.story_system_checkpoints cp
  LEFT JOIN public.chapters c ON c.id = cp.chapter_id
  WHERE cp.system_id = system_row.id
    AND cp.status = 'published'
    AND (
      cp.chapter_id IS NULL
      OR (
        context_order IS NOT NULL
        AND c.is_published = true
        AND (c.chapter_order < context_order OR (include_context AND c.chapter_order = context_order))
        AND (
          public.chapter_is_public(c)
          OR public.is_admin()
          OR public.has_active_entitlement(auth.uid(), c.required_tier_id)
        )
      )
    )
  ORDER BY c.chapter_order DESC NULLS LAST, cp.published_at DESC NULLS LAST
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
      'state', checkpoint_row.state,
      'changes', checkpoint_row.change_set
    )
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.advance_reader_system_progress(target_story_id uuid, target_chapter_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  next_order integer;
  current_order integer;
BEGIN
  IF auth.uid() IS NULL THEN RETURN false; END IF;

  SELECT c.chapter_order INTO next_order
  FROM public.chapters c
  JOIN public.stories s ON s.id = c.story_id
  WHERE c.id = target_chapter_id
    AND c.story_id = target_story_id
    AND c.is_published = true
    AND s.is_published = true
    AND (
      public.chapter_is_public(c)
      OR public.is_admin()
      OR public.has_active_entitlement(auth.uid(), c.required_tier_id)
    );
  IF next_order IS NULL THEN RETURN false; END IF;

  SELECT c.chapter_order INTO current_order
  FROM public.reader_system_progress rp
  LEFT JOIN public.chapters c ON c.id = rp.revealed_chapter_id
  WHERE rp.user_id = auth.uid() AND rp.story_id = target_story_id;

  IF current_order IS NULL OR next_order >= current_order THEN
    INSERT INTO public.reader_system_progress(user_id, story_id, revealed_chapter_id, updated_at)
    VALUES (auth.uid(), target_story_id, target_chapter_id, now())
    ON CONFLICT (user_id, story_id) DO UPDATE
      SET revealed_chapter_id = EXCLUDED.revealed_chapter_id, updated_at = now();
  END IF;
  RETURN true;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_reader_system_state(uuid, uuid, boolean) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.advance_reader_system_progress(uuid, uuid) TO authenticated, service_role;

COMMIT;

NOTIFY pgrst, 'reload schema';
