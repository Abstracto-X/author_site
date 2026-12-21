/**
 * Comprehensive Disposable Local PostgreSQL Integration Test Suite
 * for Phases 1–4 Chapter Access, Canonical Arrangement, Set-Containment Engine,
 * Scheduling, Unpublish/Undo, Release Notifications, and Discord Queue.
 *
 * Covers ALL 26 matrix items in docs/specs/2026-12-21-chapter-release-stage1-spec.md §10:
 *   - Phase 1 migration parity across all 7 audiences + Admin (strict 0 diffs)
 *   - Pre/post notification & email row-digest non-mutation assertions
 *   - NSFW DB floor, active-tier checks, ON DELETE RESTRICT, gallery rank-10 guard, story_systems bypass closure
 *   - Companion Phase 1 rollback & clean re-migration
 *   - Phase 2-4 schema, legacy DB write guard, standard 6/3/3+1 ladder, paid-only expansion
 *   - Overlapping +3 (6/2/2/3), 4-boundary crossing (1/1/1/5), zero-width intermediate tiers, insufficient surplus
 *   - +N === N x (+1) equivalence simulation (N=1..4) across scopes & layouts
 *   - Gapped set-containment count-trap regression (Worked Example #10: 101/102/103/104)
 *   - 100-run randomized non-revocation & cumulative-containment fuzz (ordered + gapped)
 *   - Reading continuity conflicts, mid-story draft gaps, fixed_audience exclusion
 *   - Idempotency (already_applied & idempotency_conflict BEFORE stale_preview), stale_preview, concurrency
 *   - Unpublish (prose-independent, temporarily_unavailable vs virgin draft, alert/email/Discord withdrawal)
 *   - Undo (latest + live-match preconditions, rejection on drift) & 3-state posting lifecycle
 *   - Schedules (tier_drop & publish_draft, personalized reader timers, drift -> needs_review, manual cancel)
 *   - Discord announcement state machine (grace, pause, send_now, cancel, in-flight retract, retry_wait -> failed)
 *   - All 8 Chapter Arrangement scenarios (insert interlude/bonus, move draft, cross-tier move, duplicate Ch 31 swap,
 *     multi-chapter move, stale preview, schedule binding/revalidation, optional renumbering never alters titles)
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { execFileSync } from 'node:child_process';

const MIGRATION_1 = path.resolve('supabase/migrations/20261221230000_chapter_access_canonical_ordering.sql');
const MIGRATION_2 = path.resolve('supabase/migrations/20261221231000_chapter_release_engine_and_arrangement.sql');
const ROLLBACK_1 = path.resolve('scripts/database/rollback-chapter-release-phase1.sql');

const IDS = {
  admin: '10000000-0000-4000-8000-000000000001',
  freeUser: '10000000-0000-4000-8000-000000000002',
  passUser: '10000000-0000-4000-8000-000000000003',
  lickerUser: '10000000-0000-4000-8000-000000000004',
  tyrantUser: '10000000-0000-4000-8000-000000000005',
  nemesisUser: '10000000-0000-4000-8000-000000000006',
  evilUser: '10000000-0000-4000-8000-000000000007',
  storyProd: '20000000-0000-4000-8000-000000000001',
  storyLab: '20000000-0000-4000-8000-000000000002',
  tierPass: '30000000-0000-4000-8000-000000000005',
  tierMember: '30000000-0000-4000-8000-000000000009',
  tierLicker: '30000000-0000-4000-8000-000000000010',
  tierTyrant: '30000000-0000-4000-8000-000000000020',
  tierNemesis: '30000000-0000-4000-8000-000000000030',
  tierEvil: '30000000-0000-4000-8000-000000000040',
};

const PROD_MISSING_ORDERS = new Set([19, 20, 30, 33, 39, 41, 45, 46, 61, 63, 70, 71, 78]);
const PROD_LICKER_NSFW_LTE_93 = new Set([
  24, 26, 27, 28, 29, 34, 38, 40, 42, 43, 44, 52, 58, 64, 68, 69, 73, 75, 79, 80, 81,
]);

function chUuid(storyNum, ord, tie = 0) {
  return `40000000-${String(storyNum).padStart(4, '0')}-4000-8000-0000${String(ord).padStart(6, '0')}${String(tie).padStart(2, '0')}`;
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
    srv.on('error', reject);
  });
}

function runPsql(port, sql, { role = null, userId = undefined, jwtRole = undefined } = {}) {
  const prefix = [];
  if (userId !== undefined) {
    prefix.push(`SELECT set_config('request.jwt.claim.sub', '${userId || ''}', false);`);
  }
  if (jwtRole !== undefined) {
    prefix.push(`SELECT set_config('request.jwt.claim.role', '${jwtRole || ''}', false);`);
  }
  if (role) prefix.push(`SET ROLE ${role};`);
  const fullSql = [...prefix, sql].join('\n');
  try {
    const out = execFileSync(
      'psql',
      ['-h', '127.0.0.1', '-p', String(port), '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-t', '-A'],
      { input: fullSql, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], maxBuffer: 32 * 1024 * 1024 },
    );
    const lines = out
      .trim()
      .split(/\r?\n/)
      .filter((l) => l !== 'SET' && l !== '' && l !== (userId || '') && l !== (jwtRole || ''));
    return lines.join('\n').trim();
  } catch (err) {
    throw new Error(`psql failed:\nSTDOUT: ${err.stdout}\nSTDERR: ${err.stderr}`);
  }
}

function runPsqlJson(port, sql, opts = {}) {
  const out = runPsql(port, sql, opts);
  const line = out.split(/\r?\n/).reverse().find((l) => l.trim().startsWith('{') || l.trim().startsWith('['));
  if (!line) throw new Error(`Expected JSON output, got:\n${out}`);
  return JSON.parse(line);
}

function runPsqlFile(port, filePath) {
  try {
    return execFileSync(
      'psql',
      ['-h', '127.0.0.1', '-p', String(port), '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-f', filePath],
      { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], maxBuffer: 32 * 1024 * 1024 },
    );
  } catch (err) {
    throw new Error(`psql -f ${filePath} failed:\nSTDOUT: ${err.stdout}\nSTDERR: ${err.stderr}`);
  }
}

function adminOpts() {
  return { role: 'authenticated', userId: IDS.admin, jwtRole: 'authenticated' };
}

function workerOpts() {
  return { role: 'service_role', userId: '', jwtRole: 'service_role' };
}

function seedStoryChapters(port, storyId, storyNum, chaptersSpec) {
  const values = chaptersSpec
    .map((c, idx) => {
      const id = c.id || chUuid(storyNum, c.order ?? idx + 1, c.tie ?? 0);
      const tier = c.tierId ? `'${c.tierId}'::uuid` : 'NULL';
      const disp = c.displayNumber === null ? 'NULL' : `'${String(c.displayNumber ?? (c.order ?? idx + 1)).replace(/'/g, "''")}'`;
      const pos = c.readingPosition ?? idx + 1;
      const beh = c.releaseBehavior || 'standard';
      const title = (c.title || `Chapter ${c.order ?? idx + 1}`).replace(/'/g, "''");
      return `('${id}'::uuid, '${storyId}'::uuid, '${title}', '<p>${title} prose</p>', ${c.order ?? idx + 1}, 1200, ${c.isPublished !== false}, ${tier}, ${Boolean(c.isNsfw)}, ${pos}, ${disp}, '${beh}')`;
    })
    .join(',\n');

  runPsql(port, `
    BEGIN;
    SET LOCAL app.allow_chapter_access_write = 'on';
    SET LOCAL app.suppress_chapter_notifications = 'on';
    SET LOCAL app.explicit_display_number = 'on';
    DELETE FROM public.discord_announcements WHERE story_id = '${storyId}';
    DELETE FROM public.chapter_release_schedules WHERE story_id = '${storyId}';
    DELETE FROM public.chapter_release_batches WHERE story_id = '${storyId}';
    DELETE FROM public.chapters WHERE story_id = '${storyId}';
    INSERT INTO public.chapters (id, story_id, title, content, chapter_order, word_count, is_published, required_tier_id, is_nsfw, reading_position, display_number, release_behavior)
    VALUES ${values};
    COMMIT;
  `);
}

function getTierMap(port, storyId) {
  const rows = runPsqlJson(port, `
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'id', c.id, 'pos', c.reading_position, 'tier', COALESCE(t.slug, 'public'), 'pub', c.is_published, 'nsfw', c.is_nsfw, 'beh', c.release_behavior
    ) ORDER BY c.reading_position), '[]'::jsonb)::text
    FROM public.chapters c
    LEFT JOIN public.reader_access_tiers t ON t.id = c.required_tier_id
    WHERE c.story_id = '${storyId}';
  `);
  return rows;
}

function captureAllAudiences(port, storyId) {
  const specs = [
    ['guest', { role: 'anon', userId: '', jwtRole: 'anon' }],
    ['registered', { role: 'authenticated', userId: IDS.freeUser, jwtRole: 'authenticated' }],
    ['webnovel-pass', { role: 'authenticated', userId: IDS.passUser, jwtRole: 'authenticated' }],
    ['resident-licker', { role: 'authenticated', userId: IDS.lickerUser, jwtRole: 'authenticated' }],
    ['resident-tyrant', { role: 'authenticated', userId: IDS.tyrantUser, jwtRole: 'authenticated' }],
    ['resident-nemesis', { role: 'authenticated', userId: IDS.nemesisUser, jwtRole: 'authenticated' }],
    ['resident-evil', { role: 'authenticated', userId: IDS.evilUser, jwtRole: 'authenticated' }],
    ['admin', adminOpts()],
  ];
  const res = {};
  for (const [key, opts] of specs) {
    const rows = runPsqlJson(port, `
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'id', id, 'can_read', can_read, 'access_state', access_state
      ) ORDER BY id), '[]'::jsonb)::text
      FROM public.get_chapter_catalog('${storyId}');
    `, opts);
    res[key] = {
      count: rows.filter((r) => r.can_read).length,
      map: Object.fromEntries(rows.map((r) => [r.id, `${r.can_read}|${r.access_state}`])),
    };
  }
  return res;
}

function captureNotifDigests(port) {
  return runPsqlJson(port, `
    SELECT jsonb_build_object(
      'notif_count', (SELECT count(*) FROM public.reader_notifications),
      'notif_digest', (SELECT md5(COALESCE(string_agg(row_to_json(rn)::text, '|' ORDER BY rn.id), 'empty')) FROM public.reader_notifications rn),
      'email_count', (SELECT count(*) FROM public.reader_email_queue),
      'email_status', (SELECT COALESCE(jsonb_object_agg(status, cnt ORDER BY status), '{}'::jsonb) FROM (SELECT status, count(*) AS cnt FROM public.reader_email_queue GROUP BY status) s),
      'email_digest', (SELECT md5(COALESCE(string_agg(row_to_json(req)::text, '|' ORDER BY req.id), 'empty')) FROM public.reader_email_queue req)
    )::text;
  `);
}

function buildPrePhase1BootstrapSql() {
  // Build exact 95 prod-baseline published chapters + 1 draft Ch 108
  const rows = [];
  const baseEpoch = Date.parse('2026-01-01T00:00:00.000Z');
  for (let ord = 1; ord <= 107; ord++) {
    if (PROD_MISSING_ORDERS.has(ord)) continue;
    if (ord === 31) {
      rows.push(`('${chUuid(1, 31, 0)}', '${IDS.storyProd}', 'Chapter 31: Revelations', '<p>31A</p>', 31, 1200, true, NULL, false, '${new Date(baseEpoch + 310 * 60000).toISOString()}')`);
      rows.push(`('${chUuid(1, 31, 1)}', '${IDS.storyProd}', 'Chapter 32', '<p>31B</p>', 31, 1200, true, NULL, false, '${new Date(baseEpoch + 315 * 60000).toISOString()}')`);
      continue;
    }
    let tier = 'NULL';
    let nsfw = false;
    let title = `Chapter ${ord}`;
    if (ord === 74) {
      tier = `'${IDS.tierNemesis}'`;
      nsfw = true;
      title = '[NON CANON] Chapter 74: Rookies Adventures';
    } else if (ord === 93) {
      tier = 'NULL';
      nsfw = true;
      title = 'Chapter 93: Cutoff Boundary';
    } else if (PROD_LICKER_NSFW_LTE_93.has(ord)) {
      tier = `'${IDS.tierLicker}'`;
      nsfw = true;
    } else if (ord >= 95 && ord <= 100) {
      tier = `'${IDS.tierLicker}'`;
      nsfw = ord >= 97;
    } else if (ord >= 101 && ord <= 103) {
      tier = `'${IDS.tierTyrant}'`;
      nsfw = ord <= 102;
    } else if (ord >= 104 && ord <= 106) {
      tier = `'${IDS.tierNemesis}'`;
    } else if (ord === 107) {
      tier = `'${IDS.tierEvil}'`;
    }
    rows.push(`('${chUuid(1, ord, 0)}', '${IDS.storyProd}', '${title}', '<p>Prose ${ord}</p>', ${ord}, 1200, true, ${tier}, ${nsfw}, '${new Date(baseEpoch + ord * 600000).toISOString()}')`);
  }
  rows.push(`('${chUuid(1, 108, 0)}', '${IDS.storyProd}', 'Chapter 108: Draft', '<p>Draft 108</p>', 108, 1200, false, '${IDS.tierEvil}', false, '${new Date(baseEpoch + 108 * 600000).toISOString()}')`);

  return `
    CREATE EXTENSION IF NOT EXISTS pgcrypto;
    CREATE SCHEMA IF NOT EXISTS auth;
    CREATE ROLE anon NOLOGIN;
    CREATE ROLE authenticated NOLOGIN;
    CREATE ROLE service_role NOLOGIN;
    GRANT USAGE ON SCHEMA public, auth TO anon, authenticated, service_role;

    CREATE TABLE auth.users (id uuid PRIMARY KEY, email text);
    CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
      SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid;
    $$;
    CREATE OR REPLACE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$
      SELECT COALESCE(NULLIF(current_setting('request.jwt.claim.role', true), ''), current_setting('role', true));
    $$;

    CREATE TABLE public.profiles (id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE, role text NOT NULL DEFAULT 'reader');
    CREATE OR REPLACE FUNCTION public.is_admin() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
      SELECT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role = 'admin');
    $$;

    CREATE TABLE public.reader_access_tiers (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      slug text NOT NULL UNIQUE,
      name text NOT NULL,
      description text,
      tier_rank integer NOT NULL DEFAULT 0,
      is_active boolean NOT NULL DEFAULT true,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    );

    CREATE TABLE public.stories (
      id uuid PRIMARY KEY,
      slug text NOT NULL UNIQUE,
      title text NOT NULL,
      is_published boolean NOT NULL DEFAULT true,
      mature_code_max_chapter integer NOT NULL DEFAULT 0 CHECK (mature_code_max_chapter >= 0)
    );

    CREATE TABLE public.story_access_policies (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      story_id uuid NOT NULL UNIQUE REFERENCES public.stories(id) ON DELETE CASCADE,
      enabled boolean NOT NULL DEFAULT true,
      rules jsonb NOT NULL DEFAULT '{}'::jsonb
    );

    CREATE TABLE public.chapters (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      story_id uuid NOT NULL REFERENCES public.stories(id) ON DELETE CASCADE,
      title text NOT NULL,
      content text,
      chapter_order integer NOT NULL DEFAULT 0,
      word_count integer DEFAULT 1000,
      is_published boolean NOT NULL DEFAULT false,
      required_tier_id uuid REFERENCES public.reader_access_tiers(id) ON DELETE SET NULL,
      public_release_at timestamptz,
      preview_text text,
      is_nsfw boolean NOT NULL DEFAULT false,
      external_url text,
      views integer DEFAULT 0,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    );

    CREATE TABLE public.user_entitlements (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
      tier_id uuid NOT NULL REFERENCES public.reader_access_tiers(id) ON DELETE CASCADE,
      source text NOT NULL DEFAULT 'manual',
      provider text,
      status text NOT NULL DEFAULT 'active',
      valid_from timestamptz NOT NULL DEFAULT now(),
      valid_until timestamptz,
      metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    );

    CREATE TABLE public.writer_test_account_tier_override (
      user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
      tier_id uuid REFERENCES public.reader_access_tiers(id),
      updated_at timestamptz DEFAULT now(),
      updated_by uuid
    );

    CREATE TABLE public.access_keys (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      key_hash text NOT NULL UNIQUE,
      key_prefix text,
      tier_id uuid NOT NULL REFERENCES public.reader_access_tiers(id) ON DELETE CASCADE,
      status text NOT NULL DEFAULT 'active'
    );

    CREATE TABLE public.reader_notification_preferences (
      user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
      browser_enabled boolean NOT NULL DEFAULT true,
      email_enabled boolean NOT NULL DEFAULT true,
      new_chapters_enabled boolean NOT NULL DEFAULT true,
      minimum_tier_rank integer NOT NULL DEFAULT 0
    );

    CREATE TABLE public.reader_notifications (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
      story_id uuid REFERENCES public.stories(id) ON DELETE CASCADE,
      chapter_id uuid REFERENCES public.chapters(id) ON DELETE CASCADE,
      notification_type text NOT NULL DEFAULT 'chapter',
      title text NOT NULL,
      body text NOT NULL DEFAULT '',
      url text,
      required_tier_id uuid,
      required_tier_rank integer NOT NULL DEFAULT 0,
      read_at timestamptz,
      dismissed_at timestamptz,
      metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
      created_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE (user_id, chapter_id, notification_type)
    );

    CREATE TABLE public.reader_email_queue (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      notification_id uuid REFERENCES public.reader_notifications(id) ON DELETE CASCADE,
      user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
      to_email text NOT NULL,
      subject text NOT NULL,
      body text NOT NULL,
      status text NOT NULL DEFAULT 'queued',
      error text,
      sent_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE (notification_id, user_id)
    );

    CREATE TABLE public.story_systems (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      story_id uuid NOT NULL UNIQUE REFERENCES public.stories(id) ON DELETE CASCADE,
      name text NOT NULL DEFAULT 'System',
      is_enabled boolean NOT NULL DEFAULT true,
      appearance jsonb NOT NULL DEFAULT '{}'::jsonb
    );
    CREATE TABLE public.story_system_versions (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      system_id uuid NOT NULL REFERENCES public.story_systems(id) ON DELETE CASCADE,
      version_number integer NOT NULL,
      definition jsonb NOT NULL DEFAULT '{}'::jsonb,
      UNIQUE (system_id, version_number)
    );
    CREATE TABLE public.story_system_checkpoints (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      system_id uuid NOT NULL REFERENCES public.story_systems(id) ON DELETE CASCADE,
      chapter_id uuid REFERENCES public.chapters(id) ON DELETE CASCADE,
      version_id uuid NOT NULL REFERENCES public.story_system_versions(id) ON DELETE RESTRICT,
      status text NOT NULL DEFAULT 'published',
      state jsonb NOT NULL DEFAULT '{}'::jsonb,
      change_set jsonb NOT NULL DEFAULT '[]'::jsonb,
      published_at timestamptz DEFAULT now()
    );
    CREATE TABLE public.reader_system_progress (
      user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
      story_id uuid NOT NULL REFERENCES public.stories(id) ON DELETE CASCADE,
      revealed_chapter_id uuid REFERENCES public.chapters(id) ON DELETE SET NULL,
      updated_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (user_id, story_id)
    );

    ALTER TABLE public.chapters ENABLE ROW LEVEL SECURITY;
    CREATE POLICY chapters_admin_all ON public.chapters FOR ALL TO public USING (public.is_admin()) WITH CHECK (public.is_admin());
    GRANT SELECT ON public.stories, public.chapters, public.reader_access_tiers, public.story_access_policies TO anon, authenticated, service_role;
    GRANT INSERT, UPDATE, DELETE ON public.chapters, public.stories, public.story_access_policies, public.reader_notifications, public.reader_email_queue, public.reader_notification_preferences TO authenticated, service_role;

    -- Pre-Phase-1 functions (matching live prod before Migration 1)
    CREATE OR REPLACE FUNCTION public.has_active_entitlement(target_user_id uuid, target_tier_id uuid)
    RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
    DECLARE override_tier_id uuid;
    BEGIN
      IF target_tier_id IS NULL THEN RETURN true; END IF;
      SELECT o.tier_id INTO override_tier_id FROM public.writer_test_account_tier_override o WHERE o.user_id = target_user_id;
      IF FOUND THEN
        RETURN EXISTS (SELECT 1 FROM public.reader_access_tiers held JOIN public.reader_access_tiers required ON required.id = target_tier_id WHERE held.id = override_tier_id AND held.is_active AND held.tier_rank >= required.tier_rank);
      END IF;
      RETURN EXISTS (
        SELECT 1 FROM public.user_entitlements ue
        JOIN public.reader_access_tiers held ON held.id = ue.tier_id
        JOIN public.reader_access_tiers required ON required.id = target_tier_id
        WHERE ue.user_id = target_user_id AND ue.status = 'active'
          AND (ue.valid_from IS NULL OR ue.valid_from <= now())
          AND (ue.valid_until IS NULL OR ue.valid_until > now())
          AND held.is_active AND held.tier_rank >= required.tier_rank
      );
    END;
    $$;

    CREATE OR REPLACE FUNCTION public.has_active_tier_rank(target_user_id uuid, min_rank integer)
    RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
    BEGIN
      IF target_user_id IS NULL THEN RETURN FALSE; END IF;
      RETURN EXISTS (
        SELECT 1 FROM public.user_entitlements ue JOIN public.reader_access_tiers held ON held.id = ue.tier_id
        WHERE ue.user_id = target_user_id AND ue.status = 'active' AND held.is_active AND held.tier_rank >= min_rank
      );
    END;
    $$;

    CREATE OR REPLACE FUNCTION public.has_active_gallery_subscription()
    RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
      SELECT EXISTS (
        SELECT 1 FROM public.user_entitlements ue JOIN public.reader_access_tiers t ON t.id = ue.tier_id
        WHERE ue.user_id = auth.uid() AND ue.status = 'active' AND t.is_active AND t.tier_rank >= 10
      );
    $$;

    CREATE OR REPLACE FUNCTION public.chapter_is_public(chapter_row public.chapters)
    RETURNS boolean LANGUAGE sql STABLE AS $$
      SELECT chapter_row.is_published = TRUE AND COALESCE(chapter_row.is_nsfw, FALSE) = FALSE
         AND (chapter_row.required_tier_id IS NULL OR (chapter_row.public_release_at IS NOT NULL AND chapter_row.public_release_at <= NOW()));
    $$;

    CREATE OR REPLACE FUNCTION public.can_user_read_chapter(target_user_id uuid, chapter_row public.chapters, story_mature_max integer)
    RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
    BEGIN
      IF target_user_id IS NOT NULL AND target_user_id = auth.uid() AND public.is_admin() THEN RETURN TRUE; END IF;
      IF chapter_row.is_published IS NOT TRUE THEN RETURN FALSE; END IF;
      IF COALESCE(chapter_row.is_nsfw, FALSE) = FALSE THEN
        RETURN public.chapter_is_public(chapter_row) OR (target_user_id IS NOT NULL AND public.has_active_entitlement(target_user_id, chapter_row.required_tier_id));
      END IF;
      IF target_user_id IS NULL THEN RETURN FALSE; END IF;
      IF COALESCE(story_mature_max, 0) > 0 AND chapter_row.chapter_order <= story_mature_max THEN
        RETURN public.has_active_tier_rank(target_user_id, 5);
      END IF;
      IF EXISTS (SELECT 1 FROM public.reader_access_tiers t WHERE t.id = chapter_row.required_tier_id AND t.is_active AND t.tier_rank >= 10) THEN
        RETURN public.has_active_entitlement(target_user_id, chapter_row.required_tier_id);
      END IF;
      RETURN FALSE;
    END;
    $$;

    CREATE OR REPLACE FUNCTION public.get_chapter_catalog(target_story_id uuid)
    RETURNS TABLE(id uuid, story_id uuid, title text, chapter_order integer, word_count integer, preview_text text,
      required_tier_id uuid, required_tier_name text, required_tier_slug text, required_tier_rank integer,
      public_release_at timestamptz, access_state text, can_read boolean, created_at timestamptz, updated_at timestamptz,
      is_nsfw boolean, external_url text, views integer)
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
      SELECT c.id, c.story_id, c.title, c.chapter_order, c.word_count,
        CASE WHEN c.is_nsfw THEN NULL ELSE c.preview_text END,
        c.required_tier_id, t.name, t.slug, t.tier_rank, c.public_release_at,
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
          ELSE 'locked_tier'
        END,
        public.can_user_read_chapter(auth.uid(), c, s.mature_code_max_chapter),
        c.created_at, c.updated_at, c.is_nsfw,
        CASE WHEN c.is_nsfw THEN NULL ELSE c.external_url END,
        COALESCE(c.views, 0)
      FROM public.chapters c
      LEFT JOIN public.reader_access_tiers t ON t.id = c.required_tier_id
      JOIN public.stories s ON s.id = c.story_id
      WHERE c.story_id = target_story_id AND c.is_published = TRUE AND s.is_published = TRUE
      ORDER BY c.chapter_order;
    $$;

    -- Pre-Phase-1 story_systems functions with the live Ch 93 NULL-tier bypass!
    CREATE OR REPLACE FUNCTION public.advance_reader_system_progress(target_story_id uuid, target_chapter_id uuid)
    RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
    DECLARE next_order integer;
    BEGIN
      IF auth.uid() IS NULL THEN RETURN false; END IF;
      SELECT c.chapter_order INTO next_order FROM public.chapters c JOIN public.stories s ON s.id = c.story_id
      WHERE c.id = target_chapter_id AND c.story_id = target_story_id AND c.is_published AND s.is_published
        AND (public.chapter_is_public(c) OR public.is_admin() OR public.has_active_entitlement(auth.uid(), c.required_tier_id));
      IF next_order IS NULL THEN RETURN false; END IF;
      INSERT INTO public.reader_system_progress(user_id, story_id, revealed_chapter_id) VALUES (auth.uid(), target_story_id, target_chapter_id)
      ON CONFLICT (user_id, story_id) DO UPDATE SET revealed_chapter_id = EXCLUDED.revealed_chapter_id;
      RETURN true;
    END;
    $$;

    CREATE OR REPLACE FUNCTION public.enqueue_chapter_publish_notifications()
    RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
    BEGIN
      INSERT INTO public.reader_notifications (user_id, story_id, chapter_id, notification_type, title, body, url)
      SELECT p.id, NEW.story_id, NEW.id, 'chapter', 'SPAM: ' || NEW.title, 'spam', '#/read/' || NEW.id
      FROM public.profiles p
      ON CONFLICT (user_id, chapter_id, notification_type) DO UPDATE SET title = EXCLUDED.title;
      RETURN NEW;
    END;
    $$;

    CREATE TRIGGER chapter_publish_notifications
      AFTER INSERT OR UPDATE OF is_published, title, required_tier_id
      ON public.chapters FOR EACH ROW EXECUTE FUNCTION public.enqueue_chapter_publish_notifications();

    -- Seed users, tiers, entitlements, prod-baseline story, legacy member key, and pre-existing notification/email rows
    INSERT INTO auth.users (id, email) VALUES
      ('${IDS.admin}', 'admin@test.invalid'),
      ('${IDS.freeUser}', 'free@test.invalid'),
      ('${IDS.passUser}', 'pass@test.invalid'),
      ('${IDS.lickerUser}', 'licker@test.invalid'),
      ('${IDS.tyrantUser}', 'tyrant@test.invalid'),
      ('${IDS.nemesisUser}', 'nemesis@test.invalid'),
      ('${IDS.evilUser}', 'evil@test.invalid');

    INSERT INTO public.profiles (id, role) VALUES
      ('${IDS.admin}', 'admin'),
      ('${IDS.freeUser}', 'reader'),
      ('${IDS.passUser}', 'reader'),
      ('${IDS.lickerUser}', 'reader'),
      ('${IDS.tyrantUser}', 'reader'),
      ('${IDS.nemesisUser}', 'reader'),
      ('${IDS.evilUser}', 'reader');

    INSERT INTO public.reader_access_tiers (id, slug, name, tier_rank, is_active) VALUES
      ('${IDS.tierPass}', 'webnovel-pass', 'Mature Access Pass', 5, true),
      ('${IDS.tierMember}', 'member', 'Member', 10, true),
      ('${IDS.tierLicker}', 'resident-licker', 'Resident Licker', 10, true),
      ('${IDS.tierTyrant}', 'resident-tyrant', 'Resident Tyrant', 20, true),
      ('${IDS.tierNemesis}', 'resident-nemesis', 'Resident Nemesis', 30, true),
      ('${IDS.tierEvil}', 'resident-evil', 'Resident Evil', 40, true);

    INSERT INTO public.user_entitlements (user_id, tier_id, source, status) VALUES
      ('${IDS.passUser}', '${IDS.tierPass}', 'access_key', 'active'),
      ('${IDS.lickerUser}', '${IDS.tierLicker}', 'manual', 'active'),
      ('${IDS.tyrantUser}', '${IDS.tierTyrant}', 'manual', 'active'),
      ('${IDS.nemesisUser}', '${IDS.tierNemesis}', 'manual', 'active'),
      ('${IDS.evilUser}', '${IDS.tierEvil}', 'manual', 'active');

    INSERT INTO public.access_keys (key_hash, key_prefix, tier_id, status)
    VALUES ('deadbeef', 'LOCAL-DE', '${IDS.tierMember}', 'revoked');

    INSERT INTO public.stories (id, slug, title, is_published, mature_code_max_chapter) VALUES
      ('${IDS.storyProd}', 'prod-baseline', 'Resident Evil Prod Baseline', true, 93),
      ('${IDS.storyLab}', 'release-lab', 'Release Engine Lab Story', true, 0);

    INSERT INTO public.story_access_policies (story_id, enabled, rules) VALUES
      ('${IDS.storyProd}', true, jsonb_build_object(
        'windows', jsonb_build_array(
          jsonb_build_object('tier_id', '${IDS.tierNemesis}', 'count', 3),
          jsonb_build_object('tier_id', '${IDS.tierTyrant}', 'count', 3),
          jsonb_build_object('tier_id', '${IDS.tierLicker}', 'count', 6)
        ),
        'grace_seconds', 180,
        'announcements_paused', false
      )),
      ('${IDS.storyLab}', true, jsonb_build_object(
        'windows', jsonb_build_array(
          jsonb_build_object('tier_id', '${IDS.tierNemesis}', 'count', 3),
          jsonb_build_object('tier_id', '${IDS.tierTyrant}', 'count', 3),
          jsonb_build_object('tier_id', '${IDS.tierLicker}', 'count', 6)
        ),
        'grace_seconds', 180,
        'announcements_paused', false
      ));

    ALTER TABLE public.chapters DISABLE TRIGGER chapter_publish_notifications;
    INSERT INTO public.chapters (id, story_id, title, content, chapter_order, word_count, is_published, required_tier_id, is_nsfw, created_at)
    VALUES ${rows.join(',\n')};
    ALTER TABLE public.chapters ENABLE TRIGGER chapter_publish_notifications;

    -- Seed pre-migration legacy notification & email queue rows (must remain 100% unmutated!)
    INSERT INTO public.reader_notifications (id, user_id, story_id, chapter_id, notification_type, title, body, url, required_tier_rank)
    VALUES
      ('50000000-0000-4000-8000-000000000001', '${IDS.lickerUser}', '${IDS.storyProd}', '${chUuid(1, 24, 0)}', 'chapter', 'Legacy Ch 24', 'Legacy body', '#/read/${chUuid(1, 24, 0)}', 10),
      ('50000000-0000-4000-8000-000000000002', '${IDS.nemesisUser}', '${IDS.storyProd}', '${chUuid(1, 74, 0)}', 'chapter', 'Legacy Ch 74', 'Legacy body', '#/read/${chUuid(1, 74, 0)}', 30);

    INSERT INTO public.reader_email_queue (id, notification_id, user_id, to_email, subject, body, status)
    VALUES
      ('60000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000001', '${IDS.lickerUser}', 'licker@test.invalid', 'Legacy Ch 24', 'Legacy body', 'queued'),
      ('60000000-0000-4000-8000-000000000002', '50000000-0000-4000-8000-000000000002', '${IDS.nemesisUser}', 'nemesis@test.invalid', 'Legacy Ch 74', 'Legacy body', 'sent');

    -- Seed story_system + checkpoint on Ch 93 to test bypass closure
    INSERT INTO public.story_systems (id, story_id, name, is_enabled) VALUES ('70000000-0000-4000-8000-000000000001', '${IDS.storyProd}', 'Bio System', true);
    INSERT INTO public.story_system_versions (id, system_id, version_number) VALUES ('70000000-0000-4000-8000-000000000002', '70000000-0000-4000-8000-000000000001', 1);
    INSERT INTO public.story_system_checkpoints (system_id, chapter_id, version_id, status, state)
    VALUES ('70000000-0000-4000-8000-000000000001', '${chUuid(1, 93, 0)}', '70000000-0000-4000-8000-000000000002', 'published', '{"hp":100}'::jsonb);

    GRANT EXECUTE ON FUNCTION public.get_chapter_catalog(uuid) TO anon, authenticated, service_role;
    GRANT EXECUTE ON FUNCTION public.advance_reader_system_progress(uuid, uuid) TO authenticated, service_role;
  `;
}

test('Phases 1–4 Chapter Release Engine, Canonical Ordering, Set-Containment, Scheduling, Discord & Arrangement (Disposable PostgreSQL)', async (t) => {
  const pgDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ea-pg-chrel-'));
  const dataDir = path.join(pgDir, 'data');
  const logFile = path.join(pgDir, 'pg.log');
  const port = await getFreePort();

  try {
    execFileSync('initdb', ['-D', dataDir, '-U', 'postgres', '--auth=trust', '--encoding=UTF8', '--no-locale'], { stdio: 'pipe', timeout: 30000 });
    execFileSync('pg_ctl', ['-D', dataDir, '-l', logFile, '-w', '-t', '20', '-o', `-h 127.0.0.1 -p ${port}`, 'start'], { stdio: 'ignore', timeout: 30000 });

    runPsql(port, buildPrePhase1BootstrapSql());

    // ------------------------------------------------------------------------
    // SUBTEST 1: Phase 1 Migration Parity, Non-Mutation Digests, Invariants & Rollback
    // ------------------------------------------------------------------------
    await t.test('1. Phase 1 migration: 7-audience parity, zero notification/email digest drift, DB invariants, story_systems fix & rollback', () => {
      const beforeAud = captureAllAudiences(port, IDS.storyProd);
      const beforeDigests = captureNotifDigests(port);

      assert.deepEqual(
        [
          beforeAud.guest.count,
          beforeAud.registered.count,
          beforeAud['webnovel-pass'].count,
          beforeAud['resident-licker'].count,
          beforeAud['resident-tyrant'].count,
          beforeAud['resident-nemesis'].count,
          beforeAud['resident-evil'].count,
          beforeAud.admin.count,
        ],
        [59, 59, 82, 88, 91, 94, 95, 95],
        'Pre-migration baseline counts must match live production 59/59/82/88/91/94/95/95',
      );

      // Confirm pre-migration story_systems Ch 93 bypass existed for free user
      const preBypass = runPsql(port, `SELECT public.advance_reader_system_progress('${IDS.storyProd}', '${chUuid(1, 93, 0)}');`, { role: 'authenticated', userId: IDS.freeUser });
      assert.equal(preBypass, 't', 'Pre-migration bypass should be reproduced before Phase 1');
      runPsql(port, `DELETE FROM public.reader_system_progress;`);

      // Apply Migration 1 TWICE (verifies idempotency + in-txn non-mutation assertions)
      runPsqlFile(port, MIGRATION_1);
      runPsqlFile(port, MIGRATION_1);

      const afterAud = captureAllAudiences(port, IDS.storyProd);
      const afterDigests = captureNotifDigests(port);

      // Exact chapter-by-chapter parity across all 7 reader audiences + Admin
      for (const audKey of Object.keys(beforeAud)) {
        assert.deepEqual(afterAud[audKey].map, beforeAud[audKey].map, `Strict 0 access diff violated for audience ${audKey}`);
      }

      // Exact notification & email queue non-mutation
      assert.deepEqual(afterDigests, beforeDigests, 'Pre/post reader_notifications & reader_email_queue counts/statuses/digests must match identically');

      // Verify Ch 74 = fixed_audience + webnovel-pass, Ch 93 = webnovel-pass, cutoff = 0, member inactive
      const stateCheck = runPsqlJson(port, `
        SELECT jsonb_build_object(
          'cutoff', (SELECT mature_code_max_chapter FROM public.stories WHERE id = '${IDS.storyProd}'),
          'member_active', (SELECT is_active FROM public.reader_access_tiers WHERE slug = 'member'),
          'member_key_exists', EXISTS (SELECT 1 FROM public.access_keys WHERE key_prefix = 'LOCAL-DE'),
          'ch74', (SELECT jsonb_build_object('beh', c.release_behavior, 'slug', t.slug) FROM public.chapters c LEFT JOIN public.reader_access_tiers t ON t.id = c.required_tier_id WHERE c.id = '${chUuid(1, 74, 0)}'),
          'ch93', (SELECT jsonb_build_object('beh', c.release_behavior, 'slug', t.slug) FROM public.chapters c LEFT JOIN public.reader_access_tiers t ON t.id = c.required_tier_id WHERE c.id = '${chUuid(1, 93, 0)}'),
          'dup31', (SELECT jsonb_agg(jsonb_build_object('pos', reading_position, 'disp', display_number) ORDER BY reading_position) FROM public.chapters WHERE story_id = '${IDS.storyProd}' AND chapter_order = 31)
        )::text;
      `);
      assert.equal(stateCheck.cutoff, 0);
      assert.equal(stateCheck.member_active, false);
      assert.equal(stateCheck.member_key_exists, true);
      assert.deepEqual(stateCheck.ch74, { beh: 'fixed_audience', slug: 'webnovel-pass' });
      assert.deepEqual(stateCheck.ch93, { beh: 'standard', slug: 'webnovel-pass' });
      assert.equal(stateCheck.dup31.length, 2);
      assert.equal(stateCheck.dup31[0].disp, '31');
      assert.equal(stateCheck.dup31[1].disp, '31');
      assert.equal(stateCheck.dup31[1].pos, stateCheck.dup31[0].pos + 1);

      // Verify story_systems Ch 93 bypass is CLOSED
      assert.equal(runPsql(port, `SELECT public.advance_reader_system_progress('${IDS.storyProd}', '${chUuid(1, 93, 0)}');`, { role: 'authenticated', userId: IDS.freeUser }), 'f');
      assert.equal(runPsql(port, `SELECT public.advance_reader_system_progress('${IDS.storyProd}', '${chUuid(1, 93, 0)}');`, { role: 'authenticated', userId: IDS.passUser }), 't');
      assert.equal(runPsql(port, `SELECT public.get_reader_system_state('${IDS.storyProd}', '${chUuid(1, 93, 0)}', true) IS NULL;`, { role: 'authenticated', userId: IDS.freeUser }), 't');
      assert.equal(runPsql(port, `SELECT (public.get_reader_system_state('${IDS.storyProd}', '${chUuid(1, 93, 0)}', true)->>'available')::boolean;`, { role: 'authenticated', userId: IDS.passUser }), 't');

      // Verify DB invariants: NSFW NULL rejected, inactive tier rejected, ON DELETE RESTRICT enforced, gallery rank-5 denied
      assert.throws(() => runPsql(port, `INSERT INTO public.chapters (story_id, title, chapter_order, is_nsfw, required_tier_id) VALUES ('${IDS.storyLab}', 'Bad NSFW', 1, true, NULL);`));
      assert.throws(() => runPsql(port, `INSERT INTO public.chapters (story_id, title, chapter_order, is_nsfw, required_tier_id) VALUES ('${IDS.storyLab}', 'Inactive Tier', 1, false, '${IDS.tierMember}');`));
      assert.throws(() => runPsql(port, `DELETE FROM public.reader_access_tiers WHERE id = '${IDS.tierPass}';`));
      assert.equal(runPsql(port, `SELECT public.has_active_gallery_subscription();`, { role: 'authenticated', userId: IDS.passUser }), 'f');

      // Verify Companion Rollback restores exact pre-migration state, then re-apply Migration 1
      runPsqlFile(port, ROLLBACK_1);
      assert.equal(runPsql(port, `SELECT mature_code_max_chapter FROM public.stories WHERE id = '${IDS.storyProd}';`), '93');
      assert.equal(runPsql(port, `SELECT is_active FROM public.reader_access_tiers WHERE slug = 'member';`), 't');
      const rolledBackAud = captureAllAudiences(port, IDS.storyProd);
      for (const audKey of Object.keys(beforeAud)) {
        assert.deepEqual(rolledBackAud[audKey].map, beforeAud[audKey].map, `Rollback parity mismatch for ${audKey}`);
      }
      // Re-apply Migration 1 cleanly
      runPsqlFile(port, MIGRATION_1);
    });

    // ------------------------------------------------------------------------
    // SUBTEST 2: Phase 2-4 Migration, Legacy Write Guard & Standard Ladder
    // ------------------------------------------------------------------------
    await t.test('2. Migration 2 idempotency, legacy DB write guard, standard 6/3/3+1 ladder & release notifications', () => {
      // Apply Migration 2 TWICE (idempotency)
      runPsqlFile(port, MIGRATION_2);
      runPsqlFile(port, MIGRATION_2);

      // Legacy write guard blocks direct UPDATE to is_published, required_tier_id, release_behavior, reading_position
      const ch95 = chUuid(1, 95, 0);
      assert.throws(() => runPsql(port, `UPDATE public.chapters SET required_tier_id = NULL WHERE id = '${ch95}';`, adminOpts()), /blocked/i);
      assert.throws(() => runPsql(port, `UPDATE public.chapters SET is_published = false WHERE id = '${ch95}';`, adminOpts()), /blocked/i);
      assert.throws(() => runPsql(port, `UPDATE public.chapters SET release_behavior = 'fixed_audience' WHERE id = '${ch95}';`, adminOpts()), /blocked/i);
      assert.throws(() => runPsql(port, `UPDATE public.chapters SET reading_position = 999 WHERE id = '${ch95}';`, adminOpts()), /blocked/i);

      // Direct UPDATE to prose/title/display_number IS allowed and creates ZERO notifications!
      const notifBeforeProse = runPsql(port, `SELECT count(*) FROM public.reader_notifications;`);
      runPsql(port, `UPDATE public.chapters SET title = 'Chapter 95: Typo Fixed', content = '<p>Fixed typo</p>' WHERE id = '${ch95}';`, adminOpts());
      assert.equal(runPsql(port, `SELECT count(*) FROM public.reader_notifications;`), notifBeforeProse, 'Prose/title edits must emit 0 notifications');

      // Standard Publish Ch 108 -> Evil + Advance All (+1)
      const ch108 = chUuid(1, 108, 0);
      const fp1 = runPsql(port, `SELECT public.compute_story_release_fingerprint('${IDS.storyProd}');`, adminOpts());
      const res1 = runPsqlJson(port, `
        SELECT public.apply_chapter_release_batch(
          '${IDS.storyProd}',
          jsonb_build_object('mode','publish','chapter_id','${ch108}','target_tier_id','${IDS.tierEvil}','cascade_mode','publish_and_advance_all'),
          '${fp1}',
          'pub-108-all'
        )::text;
      `, adminOpts());
      assert.equal(res1.ok, true);
      assert.equal(res1.moved_count, 5, '108->Evil, 107->Nemesis, 104->Tyrant, 101->Licker, 95->Public');

      // Verify release-oriented notifications strictly targeted can_read(after) AND NOT can_read(before)
      // Specifically: ch 107 moved Evil(40) -> Nemesis(30): Nemesis notified, Evil NOT notified (already had access)!
      const ch107 = chUuid(1, 107, 0);
      assert.equal(runPsql(port, `SELECT count(*) FROM public.reader_notifications WHERE chapter_id = '${ch107}' AND user_id = '${IDS.nemesisUser}' AND release_batch_id = '${res1.batch_id}';`), '1');
      assert.equal(runPsql(port, `SELECT count(*) FROM public.reader_notifications WHERE chapter_id = '${ch107}' AND user_id = '${IDS.evilUser}' AND release_batch_id = '${res1.batch_id}';`), '0');
      assert.equal(runPsql(port, `SELECT count(*) FROM public.reader_email_queue WHERE release_batch_id = '${res1.batch_id}' AND send_after IS NOT NULL;`) !== '0', true);
      // Pre-cutover legacy email rows remain untouched (release_batch_id IS NULL)
      assert.equal(runPsql(port, `SELECT count(*) FROM public.reader_email_queue WHERE id IN ('60000000-0000-4000-8000-000000000001','60000000-0000-4000-8000-000000000002') AND release_batch_id IS NULL;`), '2');

      // Paid-only standalone +1 expands Licker from 6 to 7 without auto-rebalance
      const fp2 = res1.new_state_fingerprint;
      const resPaid = runPsqlJson(port, `
        SELECT public.apply_chapter_release_batch(
          '${IDS.storyProd}',
          jsonb_build_object('mode','advance','advance_scope','paid_only','steps',1),
          '${fp2}',
          'paid-only-1'
        )::text;
      `, adminOpts());
      assert.equal(resPaid.ok, true);
      const lickerTally = resPaid.after_tally.tiers.find((x) => x.slug === 'resident-licker');
      assert.equal(lickerTally.count, 7, 'Paid-only advance must allow Licker count to expand to 7 without auto-rebalance');
    });

    // ------------------------------------------------------------------------
    // SUBTEST 3: Overlapping +3, 4-Boundary Cross, Zero-Width, Shortfall & Mature Progression
    // ------------------------------------------------------------------------
    await t.test('3. Overlapping +3, 4-boundary cross, zero-width intermediate tiers, insufficient surplus & mature progression', () => {
      // 3a. Overlapping +3 on 6/2/2/3 (chapters 95..108, where 95=Public, 96..101=Licker, 102..103=Tyrant, 104..105=Nemesis, 106..108=Evil)
      const overlapSpec = [];
      for (let o = 95; o <= 108; o++) {
        let tierId = null;
        if (o >= 96 && o <= 101) tierId = IDS.tierLicker;
        else if (o >= 102 && o <= 103) tierId = IDS.tierTyrant;
        else if (o >= 104 && o <= 105) tierId = IDS.tierNemesis;
        else if (o >= 106 && o <= 108) tierId = IDS.tierEvil;
        overlapSpec.push({ order: o, tierId, isNsfw: o === 98 }); // Ch 98 mature -> should land on webnovel-pass!
      }
      seedStoryChapters(port, IDS.storyLab, 2, overlapSpec);

      const prevOverlap = runPsqlJson(port, `
        SELECT public.preview_chapter_release('${IDS.storyLab}', jsonb_build_object('mode','advance','advance_scope','all','steps',3))::text;
      `, adminOpts());
      assert.equal(prevOverlap.ok, true);
      assert.equal(prevOverlap.chapter_movements.length, 10, 'Exactly 10 chapters move on +3 over 6/2/2/3');
      const totalUnlocks = prevOverlap.reader_gains.reduce((acc, g) => acc + g.chapter_count, 0);
      assert.equal(totalUnlocks, 12, 'Exactly 12 audience unlocks across all audiences (3 per rung)');
      const mov104 = prevOverlap.chapter_movements.find((m) => m.chapter_order === 104);
      const mov106 = prevOverlap.chapter_movements.find((m) => m.chapter_order === 106);
      const mov98 = prevOverlap.chapter_movements.find((m) => m.chapter_order === 98);
      assert.equal(mov104.to_tier_slug, 'resident-licker');
      assert.equal(mov104.boundaries_crossed, 2);
      assert.equal(mov106.to_tier_slug, 'resident-tyrant');
      assert.equal(mov106.boundaries_crossed, 2);
      assert.equal(mov98.to_tier_slug, 'webnovel-pass', 'Mature chapter reaching baseline must land on webnovel-pass, never NULL');
      // Verify announcements split Public (96, 97) and Mature Access Pass (98)
      const pubGain = prevOverlap.reader_gains.find((g) => g.audience_slug === 'public');
      const passGain = prevOverlap.reader_gains.find((g) => g.audience_slug === 'webnovel-pass');
      assert.deepEqual(pubGain.chapters.map((c) => c.chapter_order), [97, 96]);
      assert.deepEqual(passGain.chapters.map((c) => c.chapter_order), [98]);

      // 3b. 4-Boundary Crossing on 1/1/1/5 (100=Public, 101=Licker, 102=Tyrant, 103=Nemesis, 104..108=Evil) + Advance All +4
      const fourBoundSpec = [
        { order: 100, tierId: null },
        { order: 101, tierId: IDS.tierLicker },
        { order: 102, tierId: IDS.tierTyrant },
        { order: 103, tierId: IDS.tierNemesis },
        { order: 104, tierId: IDS.tierEvil },
        { order: 105, tierId: IDS.tierEvil },
        { order: 106, tierId: IDS.tierEvil },
        { order: 107, tierId: IDS.tierEvil },
        { order: 108, tierId: IDS.tierEvil },
      ];
      seedStoryChapters(port, IDS.storyLab, 3, fourBoundSpec);
      const prev4 = runPsqlJson(port, `
        SELECT public.preview_chapter_release('${IDS.storyLab}', jsonb_build_object('mode','advance','advance_scope','all','steps',4))::text;
      `, adminOpts());
      const m104 = prev4.chapter_movements.find((m) => m.chapter_order === 104);
      const m105 = prev4.chapter_movements.find((m) => m.chapter_order === 105);
      assert.equal(m104.to_tier_slug, 'public');
      assert.equal(m104.boundaries_crossed, 4);
      assert.equal(m105.to_tier_slug, 'resident-licker');
      assert.equal(m105.boundaries_crossed, 3);

      // 3c. Zero-Width Intermediate Tier (Tyrant === Nemesis)
      const zeroWidthSpec = [
        { order: 95, tierId: null },
        { order: 96, tierId: IDS.tierLicker },
        { order: 97, tierId: IDS.tierLicker },
        { order: 98, tierId: IDS.tierTyrant },
        { order: 99, tierId: IDS.tierTyrant },
        // 0 exclusive Nemesis chapters!
        { order: 100, tierId: IDS.tierEvil },
        { order: 101, tierId: IDS.tierEvil },
        { order: 102, tierId: IDS.tierEvil },
      ];
      seedStoryChapters(port, IDS.storyLab, 4, zeroWidthSpec);
      const prevZW = runPsqlJson(port, `
        SELECT public.preview_chapter_release('${IDS.storyLab}', jsonb_build_object('mode','advance','advance_scope','all','steps',2))::text;
      `, adminOpts());
      assert.equal(prevZW.ok, true);
      const zw100 = prevZW.chapter_movements.find((m) => m.chapter_order === 100);
      assert.equal(zw100.to_tier_slug, 'resident-tyrant', 'Evil->Tyrant crosses Nemesis & Tyrant cleanly on zero-width intermediate tier');
      assert.equal(zw100.boundaries_crossed, 2);

      // 3d. Insufficient Surplus (Evil = 1, Request +3): preserve_gaps vs max_available vs strict
      const shortSpec = [
        { order: 94, tierId: null },
        { order: 95, tierId: IDS.tierLicker },
        { order: 96, tierId: IDS.tierLicker },
        { order: 97, tierId: IDS.tierTyrant },
        { order: 98, tierId: IDS.tierTyrant },
        { order: 99, tierId: IDS.tierNemesis },
        { order: 100, tierId: IDS.tierNemesis },
        { order: 101, tierId: IDS.tierEvil }, // Only 1 surplus!
      ];
      seedStoryChapters(port, IDS.storyLab, 5, shortSpec);
      const pPreserve = runPsqlJson(port, `SELECT public.preview_chapter_release('${IDS.storyLab}', jsonb_build_object('mode','advance','advance_scope','all','steps',3,'shortfall_policy','preserve_gaps'))::text;`, adminOpts());
      const pMaxAvail = runPsqlJson(port, `SELECT public.preview_chapter_release('${IDS.storyLab}', jsonb_build_object('mode','advance','advance_scope','all','steps',3,'shortfall_policy','max_available'))::text;`, adminOpts());
      const pStrict = runPsqlJson(port, `SELECT public.preview_chapter_release('${IDS.storyLab}', jsonb_build_object('mode','advance','advance_scope','all','steps',3,'shortfall_policy','strict'))::text;`, adminOpts());

      assert.equal(pPreserve.ok, true);
      assert.equal(pPreserve.chapter_movements.length, 4, 'preserve_gaps caps uniform +3 to +1 (4 movements)');
      assert.ok(pPreserve.warnings.some((w) => w.code === 'shortfall_clamped_preserve_gaps'));

      assert.equal(pMaxAvail.ok, true);
      assert.ok(pMaxAvail.chapter_movements.length > 4, 'max_available advances lower tiers up to 3 while capping Nemesis to 1');
      assert.ok(pMaxAvail.warnings.some((w) => w.code === 'shortfall_clamped_max_available'));

      assert.equal(pStrict.ok, false);
      assert.ok(pStrict.blocking_conflicts.some((c) => c.code === 'insufficient_surplus'));
    });

    // ------------------------------------------------------------------------
    // SUBTEST 4: +N === N x (+1) Equivalence, Gapped Count-Trap (#10), & 100-Run Non-Revocation Fuzz
    // ------------------------------------------------------------------------
    await t.test('4. +N === N x (+1) equivalence, gapped set-containment count-trap (101/102/103/104) & 100-run non-revocation fuzz', () => {
      // 4a. +N === N x (+1) for N=1..4 on 6/2/2/4 & zero-width layouts, both all & paid_only
      const layouts = [
        {
          name: '6/2/2/4 mixed NSFW',
          spec: Array.from({ length: 15 }, (_, idx) => {
            const o = 95 + idx;
            const tierId = o === 95 ? null : o <= 101 ? IDS.tierLicker : o <= 103 ? IDS.tierTyrant : o <= 105 ? IDS.tierNemesis : IDS.tierEvil;
            return { order: o, tierId, isNsfw: o === 97 || o === 104 };
          }),
        },
        {
          name: 'zero-width Tyrant===Nemesis',
          spec: Array.from({ length: 13 }, (_, idx) => {
            const o = 95 + idx;
            const tierId = o === 95 ? null : o <= 99 ? IDS.tierLicker : o <= 102 ? IDS.tierTyrant : IDS.tierEvil;
            return { order: o, tierId, isNsfw: o === 98 };
          }),
        },
      ];

      for (const layout of layouts) {
        for (const scope of ['all', 'paid_only']) {
          for (const N of [1, 2, 3, 4]) {
            // Single +N batch
            seedStoryChapters(port, IDS.storyLab, 6, layout.spec);
            const batchRes = runPsqlJson(port, `
              SELECT public.apply_chapter_release_batch(
                '${IDS.storyLab}',
                jsonb_build_object('mode','advance','advance_scope','${scope}','steps',${N},'announce_discord',false),
                NULL, NULL
              )::text;
            `, adminOpts());
            assert.equal(batchRes.ok, true);
            const batchFinalMap = getTierMap(port, IDS.storyLab);
            const batchGainsByAud = Object.fromEntries(
              batchRes.reader_gains.map((g) => [g.audience_slug, g.chapters.map((c) => c.chapter_id).sort()]),
            );

            // N consecutive +1 batches
            seedStoryChapters(port, IDS.storyLab, 6, layout.spec);
            const steppedGains = {};
            for (let step = 0; step < N; step++) {
              const stepRes = runPsqlJson(port, `
                SELECT public.apply_chapter_release_batch(
                  '${IDS.storyLab}',
                  jsonb_build_object('mode','advance','advance_scope','${scope}','steps',1,'announce_discord',false),
                  NULL, NULL
                )::text;
              `, adminOpts());
              assert.equal(stepRes.ok, true);
              for (const g of stepRes.reader_gains) {
                if (!steppedGains[g.audience_slug]) steppedGains[g.audience_slug] = new Set();
                for (const ch of g.chapters) steppedGains[g.audience_slug].add(ch.chapter_id);
              }
            }
            const steppedFinalMap = getTierMap(port, IDS.storyLab);
            const steppedGainsByAud = Object.fromEntries(
              Object.entries(steppedGains).map(([k, s]) => [k, [...s].sort()]),
            );

            assert.deepEqual(batchFinalMap, steppedFinalMap, `+${N} vs ${N}x(+1) final tier map diverged on ${layout.name} (${scope})`);
            assert.deepEqual(batchGainsByAud, steppedGainsByAud, `+${N} vs ${N}x(+1) combined audience gains diverged on ${layout.name} (${scope})`);
          }
        }
      }

      // 4b. Worked Example #10 — Gapped Set-Containment Count-Trap (101/102/103/104)
      const trapSpec = [
        { order: 101, tierId: IDS.tierLicker },  // Licker ✓ / Tyrant ✓
        { order: 102, tierId: IDS.tierNemesis }, // Licker 🔒 / Tyrant 🔒
        { order: 103, tierId: IDS.tierTyrant },  // Licker 🔒 / Tyrant ✓
        { order: 104, tierId: IDS.tierTyrant },  // Licker 🔒 / Tyrant ✓
      ];
      seedStoryChapters(port, IDS.storyLab, 7, trapSpec);

      // Request Licker +1 (Tyrant +0): |R_raw(Licker)|=2 < |R_raw(Tyrant)|=3, YET 102 NOT IN R_raw(Tyrant)!
      const trapBlocked = runPsqlJson(port, `
        SELECT public.preview_chapter_release(
          '${IDS.storyLab}',
          jsonb_build_object('mode','advance','advance_scope','custom','custom_deltas',jsonb_build_object('resident-licker',1))
        )::text;
      `, adminOpts());
      assert.equal(trapBlocked.ok, false, 'Set-containment MUST block gapped count-trap even when |R_raw(Licker)|=2 < |R_raw(Tyrant)|=3');
      const invConflict = trapBlocked.blocking_conflicts.find((c) => c.code === 'hierarchy_inversion');
      assert.ok(invConflict, 'Must emit hierarchy_inversion');
      assert.equal(invConflict.details.tier_slug, 'resident-tyrant');
      assert.equal(invConflict.details.requested_delta, 0);
      assert.equal(invConflict.details.effective_delta, 1);
      assert.deepEqual(invConflict.details.inherited_chapter_ids, [chUuid(7, 102, 0)]);

      // With allow_hierarchy_expansion=true: Tyrant inherits 102, 102 -> Licker, zero revocations!
      const trapAllowed = runPsqlJson(port, `
        SELECT public.preview_chapter_release(
          '${IDS.storyLab}',
          jsonb_build_object('mode','advance','advance_scope','custom','custom_deltas',jsonb_build_object('resident-licker',1),'allow_hierarchy_expansion',true)
        )::text;
      `, adminOpts());
      assert.equal(trapAllowed.ok, true);
      assert.equal(trapAllowed.chapter_movements.length, 1);
      assert.equal(trapAllowed.chapter_movements[0].chapter_order, 102);
      assert.equal(trapAllowed.chapter_movements[0].to_tier_slug, 'resident-licker');
      assert.deepEqual(
        trapAllowed.chapter_movements[0].audiences_gaining.map((a) => a.slug),
        ['resident-tyrant', 'resident-licker'],
      );

      // 4c. 100-Run Randomized Fuzz (both well-ordered & irregular/gapped states)
      let seed = 424242;
      const rand = () => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 0x100000000;
      };
      const tierLadder = [null, IDS.tierLicker, IDS.tierTyrant, IDS.tierNemesis, IDS.tierEvil];
      const rankOf = { public: 0, 'webnovel-pass': 5, 'resident-licker': 10, 'resident-tyrant': 20, 'resident-nemesis': 30, 'resident-evil': 40 };

      for (let run = 0; run < 100; run++) {
        const isGapped = run % 2 === 1;
        const len = 10;
        const lvls = Array.from({ length: len }, () => Math.floor(rand() * 5));
        if (!isGapped) lvls.sort((a, b) => a - b);
        const spec = lvls.map((l, idx) => ({
          order: idx + 1,
          tierId: tierLadder[l],
          isNsfw: l > 0 && rand() < 0.25,
        }));
        seedStoryChapters(port, IDS.storyLab, 8, spec);

        const deltas = {
          baseline: Math.floor(rand() * 3),
          'resident-licker': Math.floor(rand() * 3),
          'resident-tyrant': Math.floor(rand() * 3),
          'resident-nemesis': Math.floor(rand() * 3),
        };
        const p = runPsqlJson(port, `
          SELECT public.preview_chapter_release(
            '${IDS.storyLab}',
            jsonb_build_object(
              'mode','advance','advance_scope','custom',
              'custom_deltas','${JSON.stringify(deltas)}'::jsonb,
              'shortfall_policy','max_available',
              'allow_hierarchy_expansion',true
            )
          )::text;
        `, adminOpts());
        assert.equal(p.ok, true, `Fuzz run ${run} failed`);
        for (const m of p.chapter_movements) {
          assert.ok(
            rankOf[m.to_tier_slug] <= rankOf[m.from_tier_slug],
            `Fuzz run ${run} revoked access on ch ${m.chapter_order}: ${m.from_tier_slug} -> ${m.to_tier_slug}`,
          );
        }
      }
    });

    // ------------------------------------------------------------------------
    // SUBTEST 5: Reading Continuity, Idempotency, Stale Preview, Unpublish, Undo & Posting Status
    // ------------------------------------------------------------------------
    await t.test('5. Reading continuity, idempotency-before-fingerprint, stale_preview, unpublish, undo & posting status', () => {
      const spec = [
        { order: 1, tierId: null },
        { order: 2, tierId: IDS.tierLicker },
        { order: 3, tierId: null, isPublished: false }, // mid-story draft gap!
        { order: 4, tierId: IDS.tierNemesis, releaseBehavior: 'fixed_audience', isNsfw: true }, // fixed_audience excluded from E
        { order: 5, tierId: IDS.tierEvil },
        { order: 6, tierId: IDS.tierEvil, isPublished: false }, // draft to test continuity conflict
      ];
      seedStoryChapters(port, IDS.storyLab, 9, spec);
      const ch5 = chUuid(9, 5, 0);
      const ch6 = chUuid(9, 6, 0);

      // Publishing Ch 6 -> Nemesis while Ch 5 is Evil triggers reading_order_inversion with 3 suggested resolutions
      const contPrev = runPsqlJson(port, `
        SELECT public.preview_chapter_release('${IDS.storyLab}', jsonb_build_object('mode','publish','chapter_id','${ch6}','target_tier_id','${IDS.tierNemesis}'))::text;
      `, adminOpts());
      assert.equal(contPrev.ok, false);
      const roi = contPrev.blocking_conflicts.find((c) => c.code === 'reading_order_inversion');
      assert.ok(roi);
      assert.equal(roi.suggested_resolutions.length, 3);
      assert.ok(contPrev.warnings.some((w) => w.code === 'unpublished_draft_gap'));

      // Publish Ch 6 -> Evil (clean) with idempotency_key
      const fpInit = contPrev.state_fingerprint;
      const pubPayload = { mode: 'publish', chapter_id: ch6, target_tier_id: IDS.tierEvil, cascade_mode: 'publish_only' };
      const apply1 = runPsqlJson(port, `
        SELECT public.apply_chapter_release_batch('${IDS.storyLab}', '${JSON.stringify(pubPayload)}'::jsonb, '${fpInit}', 'idem-ch6')::text;
      `, adminOpts());
      assert.equal(apply1.ok, true);
      assert.equal(apply1.already_applied, false);

      // Re-submit same idempotency_key with OLD (now-stale!) fingerprint -> MUST return already_applied (idempotency checked BEFORE fingerprint!)
      const applyDup = runPsqlJson(port, `
        SELECT public.apply_chapter_release_batch('${IDS.storyLab}', '${JSON.stringify(pubPayload)}'::jsonb, '${fpInit}', 'idem-ch6')::text;
      `, adminOpts());
      assert.equal(applyDup.ok, true);
      assert.equal(applyDup.already_applied, true);
      assert.equal(applyDup.batch_id, apply1.batch_id);

      // Re-submit same idempotency_key with MUTATED payload -> idempotency_conflict
      const applyConflict = runPsqlJson(port, `
        SELECT public.apply_chapter_release_batch('${IDS.storyLab}', jsonb_build_object('mode','advance','steps',1), '${fpInit}', 'idem-ch6')::text;
      `, adminOpts());
      assert.equal(applyConflict.ok, false);
      assert.equal(applyConflict.error, 'idempotency_conflict');

      // New idempotency_key with OLD fingerprint -> stale_preview + fresh_preview
      const applyStale = runPsqlJson(port, `
        SELECT public.apply_chapter_release_batch('${IDS.storyLab}', jsonb_build_object('mode','advance','steps',1), '${fpInit}', 'idem-stale')::text;
      `, adminOpts());
      assert.equal(applyStale.ok, false);
      assert.equal(applyStale.error, 'stale_preview');
      assert.equal(applyStale.current_fingerprint, apply1.new_state_fingerprint);
      assert.ok(applyStale.fresh_preview);

      // Fixed_audience chapter (order 4) is untouched by advance
      const advRes = runPsqlJson(port, `
        SELECT public.apply_chapter_release_batch('${IDS.storyLab}', jsonb_build_object('mode','advance','advance_scope','all','steps',1), '${apply1.new_state_fingerprint}', 'idem-adv1')::text;
      `, adminOpts());
      assert.equal(advRes.ok, true);
      assert.equal(runPsql(port, `SELECT required_tier_id FROM public.chapters WHERE id = '${chUuid(9, 4, 0)}';`), IDS.tierNemesis, 'fixed_audience chapter must be untouched by advance');

      // Posting status lifecycle: not_posted -> copied -> posted (never downgrades posted!)
      runPsqlJson(port, `SELECT public.update_release_batch_posting_status(ARRAY['${advRes.batch_id}'::uuid], 'copied')::text;`, adminOpts());
      assert.equal(runPsql(port, `SELECT patreon_status FROM public.chapter_release_batches WHERE id = '${advRes.batch_id}';`), 'copied');
      runPsqlJson(port, `SELECT public.update_release_batch_posting_status(ARRAY['${advRes.batch_id}'::uuid], 'posted')::text;`, adminOpts());
      assert.equal(runPsql(port, `SELECT patreon_status FROM public.chapter_release_batches WHERE id = '${advRes.batch_id}';`), 'posted');
      runPsqlJson(port, `SELECT public.update_release_batch_posting_status(ARRAY['${advRes.batch_id}'::uuid], 'copied')::text;`, adminOpts());
      assert.equal(runPsql(port, `SELECT patreon_status FROM public.chapter_release_batches WHERE id = '${advRes.batch_id}';`), 'posted', 'Re-copy must NEVER downgrade posted');

      // Undo non-latest batch (apply1) -> blocked (not_latest_batch)
      const undoOld = runPsqlJson(port, `SELECT public.undo_chapter_release_batch('${IDS.storyLab}', '${apply1.batch_id}')::text;`, adminOpts());
      assert.equal(undoOld.ok, false);
      assert.equal(undoOld.error, 'not_latest_batch');

      // Undo latest batch (advRes) -> succeeds, restores chapters, withdraws alerts, cancels emails & pending_grace Discord
      const undoLatest = runPsqlJson(port, `SELECT public.undo_chapter_release_batch('${IDS.storyLab}', '${advRes.batch_id}', 'undo-1')::text;`, adminOpts());
      assert.equal(undoLatest.ok, true);
      assert.equal(undoLatest.discord_action, 'canceled');
      assert.equal(runPsql(port, `SELECT reverted_at IS NOT NULL FROM public.chapter_release_batches WHERE id = '${advRes.batch_id}';`), 't');
      assert.equal(runPsql(port, `SELECT count(*) FROM public.reader_notifications WHERE release_batch_id = '${advRes.batch_id}';`), '0');
      assert.equal(runPsql(port, `SELECT count(*) FROM public.reader_email_queue WHERE release_batch_id = '${advRes.batch_id}' AND status = 'queued';`), '0');

      // Unpublish Ch 6: prose stays untouched, unread alerts removed, queued emails canceled,
      // get_reader_chapter returns temporarily_unavailable (while virgin draft Ch 3 returns 0 rows!)
      const unpubRes = runPsqlJson(port, `SELECT public.unpublish_chapters('${IDS.storyLab}', ARRAY['${ch6}'::uuid], 'unpub-ch6')::text;`, adminOpts());
      assert.equal(unpubRes.ok, true);
      assert.equal(unpubRes.unpublished_count, 1);
      assert.equal(runPsql(port, `SELECT content FROM public.chapters WHERE id = '${ch6}';`), '<p>Chapter 6 prose</p>');

      const withdrawnReader = runPsqlJson(port, `
        SELECT COALESCE(jsonb_agg(jsonb_build_object('access_state', access_state, 'can_read', can_read, 'title', title, 'content', content)), '[]'::jsonb)::text
        FROM public.get_reader_chapter('${ch6}');
      `, { role: 'anon', userId: '' });
      assert.equal(withdrawnReader.length, 1);
      assert.deepEqual(withdrawnReader[0], { access_state: 'temporarily_unavailable', can_read: false, title: null, content: null });

      const virginDraftReader = runPsqlJson(port, `
        SELECT COALESCE(jsonb_agg(id), '[]'::jsonb)::text FROM public.get_reader_chapter('${chUuid(9, 3, 0)}');
      `, { role: 'anon', userId: '' });
      assert.equal(virginDraftReader.length, 0, 'Never-published draft must NEVER leak via temporarily_unavailable');

      // Undo apply1 now fails with live_state_mismatch (or not_latest_batch since unpub is newer)
      const undoAfterUnpub = runPsqlJson(port, `SELECT public.undo_chapter_release_batch('${IDS.storyLab}', '${apply1.batch_id}')::text;`, adminOpts());
      assert.equal(undoAfterUnpub.ok, false);
    });

    // ------------------------------------------------------------------------
    // SUBTEST 6: Phase 3 Schedules, Personalized Timers & Phase 4 Discord State Machine
    // ------------------------------------------------------------------------
    await t.test('6. Phase 3 schedules (due execution, drift -> needs_review, reader timers) & Phase 4 Discord state machine', () => {
      const spec = [
        { order: 1, tierId: null },
        { order: 2, tierId: IDS.tierLicker },
        { order: 3, tierId: IDS.tierTyrant },
        { order: 4, tierId: IDS.tierNemesis },
        { order: 5, tierId: IDS.tierEvil },
        { order: 6, tierId: IDS.tierEvil, isNsfw: true },
        { order: 7, tierId: IDS.tierEvil, isPublished: false },
      ];
      seedStoryChapters(port, IDS.storyLab, 10, spec);
      const ch5 = chUuid(10, 5, 0);
      const ch6 = chUuid(10, 6, 0);
      const ch7 = chUuid(10, 7, 0);

      // NSFW schedule to NULL (Public) must be rejected!
      assert.throws(() => runPsqlJson(port, `
        SELECT public.upsert_chapter_release_schedule('${IDS.storyLab}', '${ch6}', 'tier_drop', NULL, now() + interval '1 day', 'none', true, true)::text;
      `, adminOpts()));

      // Schedule future tier_drop on Ch 5 (Evil -> Nemesis) with show_reader_timer=true
      const sFuture = runPsqlJson(port, `
        SELECT public.upsert_chapter_release_schedule('${IDS.storyLab}', '${ch5}', 'tier_drop', '${IDS.tierNemesis}', now() + interval '2 days', 'all', true, true)::text;
      `, adminOpts());
      assert.equal(sFuture.ok, true);

      // Reader catalog exposes pending tier_drop timer fields
      const catRow = runPsqlJson(port, `
        SELECT row_to_json(x)::text FROM public.get_chapter_catalog('${IDS.storyLab}') x WHERE x.id = '${ch5}';
      `, { role: 'authenticated', userId: IDS.nemesisUser });
      assert.equal(catRow.next_unlock_tier_id, IDS.tierNemesis);
      assert.equal(catRow.next_unlock_tier_name, 'Resident Nemesis');
      assert.equal(catRow.next_unlock_tier_rank, 30);
      assert.ok(catRow.next_unlock_at);

      // Make schedule due and run via worker role (service_role)
      runPsql(port, `UPDATE public.chapter_release_schedules SET release_at = now() - interval '1 minute' WHERE id = '${sFuture.schedule.id}';`);
      const run1 = runPsqlJson(port, `SELECT public.run_due_chapter_schedules(20)::text;`, workerOpts());
      assert.equal(run1.completed_count, 1);
      assert.equal(runPsql(port, `SELECT status FROM public.chapter_release_schedules WHERE id = '${sFuture.schedule.id}';`), 'completed');
      assert.equal(runPsql(port, `SELECT required_tier_id FROM public.chapters WHERE id = '${ch5}';`), IDS.tierNemesis);
      assert.equal(runPsql(port, `SELECT required_tier_id FROM public.chapters WHERE id = '${chUuid(10, 4, 0)}';`), IDS.tierTyrant, 'Cascade all moved Ch 4 Nemesis -> Tyrant');

      // Schedule Ch 6 (Evil -> Nemesis), then manually mutate Ch 6 first -> drift sets needs_review (zero silent substitution!)
      const sDrift = runPsqlJson(port, `
        SELECT public.upsert_chapter_release_schedule('${IDS.storyLab}', '${ch6}', 'tier_drop', '${IDS.tierNemesis}', now() - interval '1 minute', 'none', true, true)::text;
      `, adminOpts());
      runPsql(port, `BEGIN; SET LOCAL app.allow_chapter_access_write='on'; UPDATE public.chapters SET required_tier_id = '${IDS.tierTyrant}' WHERE id = '${ch6}'; COMMIT;`);
      const runDrift = runPsqlJson(port, `SELECT public.run_due_chapter_schedules(20)::text;`, workerOpts());
      assert.equal(runDrift.needs_review_count, 1);
      assert.equal(runPsql(port, `SELECT status FROM public.chapter_release_schedules WHERE id = '${sDrift.schedule.id}';`), 'needs_review');

      // Schedule publish_draft on Ch 7, then manual publish with cancel_conflicting_schedules=true cancels it
      const sPub = runPsqlJson(port, `
        SELECT public.upsert_chapter_release_schedule('${IDS.storyLab}', '${ch7}', 'publish_draft', '${IDS.tierEvil}', now() + interval '1 day', 'none', false, true)::text;
      `, adminOpts());
      const manPub = runPsqlJson(port, `
        SELECT public.apply_chapter_release_batch('${IDS.storyLab}', jsonb_build_object('mode','publish','chapter_id','${ch7}','target_tier_id','${IDS.tierEvil}','cancel_conflicting_schedules',true), NULL, 'early-ch7')::text;
      `, adminOpts());
      assert.equal(manPub.ok, true);
      assert.equal(runPsql(port, `SELECT status FROM public.chapter_release_schedules WHERE id = '${sPub.schedule.id}';`), 'canceled');

      // Discord state machine: send_now -> claim (sending) -> in-flight unpublish -> complete('sent') -> needs_immediate_retract -> claim (retracting) -> deleted!
      const annId = manPub.discord_announcement_id;
      assert.ok(annId);
      runPsqlJson(port, `SELECT public.request_discord_announcement_action('${annId}', 'send_now')::text;`, adminOpts());
      const claimed = runPsqlJson(port, `SELECT public.claim_due_discord_announcements(10)::text;`, workerOpts());
      const job = claimed.jobs.find((j) => j.id === annId);
      assert.ok(job);
      assert.equal(job.status, 'sending');

      // Unpublish Ch 7 WHILE announcement is in-flight ('sending')!
      runPsqlJson(port, `SELECT public.unpublish_chapters('${IDS.storyLab}', ARRAY['${ch7}'::uuid])::text;`, adminOpts());
      const completedSent = runPsqlJson(port, `
        SELECT public.complete_discord_announcement('${annId}', 'sent', 'discord-msg-999')::text;
      `, workerOpts());
      assert.equal(completedSent.needs_immediate_retract, true, 'In-flight unpublish must trigger immediate retraction upon send completion');
      assert.equal(completedSent.announcement.status, 'retract_pending');

      const claimedRetract = runPsqlJson(port, `SELECT public.claim_due_discord_announcements(10)::text;`, workerOpts());
      const retractJob = claimedRetract.jobs.find((j) => j.id === annId);
      assert.ok(retractJob);
      assert.equal(retractJob.job_kind, 'retract');
      assert.equal(retractJob.live_chapter_count, 0);

      const completedDel = runPsqlJson(port, `SELECT public.complete_discord_announcement('${annId}', 'deleted')::text;`, workerOpts());
      assert.equal(completedDel.announcement.status, 'deleted');

      // Retry exhaustion (4 attempts -> failed) & announcements_paused kill switch
      const schedBatchAnn = runPsql(port, `SELECT id FROM public.discord_announcements WHERE release_batch_id = '${run1.results[0].batch_id}';`);
      runPsql(port, `UPDATE public.story_access_policies SET rules = rules || '{"announcements_paused":true}'::jsonb WHERE story_id = '${IDS.storyLab}';`);
      runPsql(port, `UPDATE public.discord_announcements SET send_after = now() - interval '1 second' WHERE id = '${schedBatchAnn}';`);
      runPsqlJson(port, `SELECT public.claim_due_discord_announcements(10)::text;`, workerOpts());
      assert.equal(runPsql(port, `SELECT status FROM public.discord_announcements WHERE id = '${schedBatchAnn}';`), 'paused', 'announcements_paused must pause outbound sends');
      runPsql(port, `UPDATE public.story_access_policies SET rules = rules || '{"announcements_paused":false}'::jsonb WHERE story_id = '${IDS.storyLab}';`);
      runPsqlJson(port, `SELECT public.request_discord_announcement_action('${schedBatchAnn}', 'retry')::text;`, adminOpts());
      for (let attempt = 1; attempt <= 4; attempt++) {
        runPsql(port, `UPDATE public.discord_announcements SET send_after = now() - interval '1 second', next_retry_at = now() - interval '1 second' WHERE id = '${schedBatchAnn}';`);
        runPsqlJson(port, `SELECT public.claim_due_discord_announcements(10)::text;`, workerOpts());
        runPsqlJson(port, `SELECT public.complete_discord_announcement('${schedBatchAnn}', 'retry_wait', NULL, 'http_502', 5)::text;`, workerOpts());
      }
      assert.equal(runPsql(port, `SELECT status FROM public.discord_announcements WHERE id = '${schedBatchAnn}';`), 'failed', '4 failed attempts must transition to failed');
    });

    // ------------------------------------------------------------------------
    // SUBTEST 7: All 8 Chapter Arrangement Scenarios (§10 #19–#26)
    // ------------------------------------------------------------------------
    await t.test('7. All 8 chapter arrangement scenarios (insert interlude, move draft, cross-tier move, duplicate Ch 31 swap, stale preview, schedule safety, renumber title safety)', () => {
      const spec = [
        { order: 30, displayNumber: '30', title: 'Chapter 30: Before Dup', tierId: null },
        { order: 31, tie: 0, displayNumber: '31', title: 'Chapter 31: Duplicate Alpha', tierId: null },
        { order: 31, tie: 1, displayNumber: '31', title: 'Chapter 32: Duplicate Beta', tierId: null },
        { order: 32, displayNumber: '32', title: 'Draft Interlude Candidate', tierId: IDS.tierEvil, isPublished: false },
        { order: 33, displayNumber: '33', title: 'Chapter 33: Licker', tierId: IDS.tierLicker },
        { order: 34, displayNumber: '34', title: 'Chapter 34: Nemesis', tierId: IDS.tierNemesis },
        { order: 35, displayNumber: '35', title: 'Chapter 35: Evil Scheduled', tierId: IDS.tierEvil },
      ];
      seedStoryChapters(port, IDS.storyLab, 11, spec);
      const c30 = chUuid(11, 30, 0);
      const c31a = chUuid(11, 31, 0);
      const c31b = chUuid(11, 31, 1);
      const c32d = chUuid(11, 32, 0);
      const c33 = chUuid(11, 33, 0);
      const c34 = chUuid(11, 34, 0);
      const c35 = chUuid(11, 35, 0);

      const notifBefore = runPsql(port, `SELECT count(*) FROM public.reader_notifications;`);
      const batchBefore = runPsql(port, `SELECT count(*) FROM public.chapter_release_batches WHERE story_id = '${IDS.storyLab}';`);
      const fp0 = runPsql(port, `SELECT public.compute_story_release_fingerprint('${IDS.storyLab}');`, adminOpts());

      // Arr 1: Insert interlude (display_number='30.5') after c30 -> shifts reading_position atomically, preserves published display_number & title, 0 notifs/batches
      const insRes = runPsqlJson(port, `
        SELECT public.insert_chapter_at_position('${IDS.storyLab}', '${c30}', 'after', 'Interlude: Quiet Night', '${fp0}', '30.5')::text;
      `, adminOpts());
      assert.equal(insRes.ok, true);
      assert.equal(insRes.reading_position, 2);
      assert.equal(insRes.display_number, '30.5');
      const cInterlude = insRes.chapter_id;
      assert.equal(runPsql(port, `SELECT reading_position || '|' || display_number || '|' || title FROM public.chapters WHERE id = '${c31a}';`), '3|31|Chapter 31: Duplicate Alpha');

      // Schedule Ch 35 (Evil -> Nemesis) before rearranging to test Arr 7 (schedule binding + continuity check)
      const sArr = runPsqlJson(port, `
        SELECT public.upsert_chapter_release_schedule('${IDS.storyLab}', '${c35}', 'tier_drop', '${IDS.tierNemesis}', now() + interval '1 day', 'none', true, true)::text;
      `, adminOpts());

      // Arr 2, 3, 4 & 7 combined:
      // - Swap duplicate Ch 31 rows (c31b before c31a)
      // - Move draft c32d to end
      // - Move published c34 (Nemesis) BEFORE c33 (Licker) -> cross-tier gap detected, access untouched!
      // - Move c35 (scheduled Evil->Nemesis) BEFORE c33 (Licker) -> schedule stays bound to c35 AND flags needs_review!
      const newOrder = [c30, cInterlude, c31b, c31a, c35, c34, c33, c32d];
      const reorderRes = runPsqlJson(port, `
        SELECT public.reorder_story_chapters(
          '${IDS.storyLab}',
          ARRAY[${newOrder.map((id) => `'${id}'::uuid`).join(',')}],
          'preserve',
          '{}'::jsonb,
          '${insRes.new_state_fingerprint}'
        )::text;
      `, adminOpts());
      assert.equal(reorderRes.ok, true);
      assert.ok(reorderRes.reading_order_gaps.length >= 1, 'Cross-tier move must surface reading_order_gaps without mutating access');
      assert.equal(runPsql(port, `SELECT required_tier_id FROM public.chapters WHERE id = '${c34}';`), IDS.tierNemesis, 'Cross-tier move must NOT mutate required_tier_id');
      assert.equal(runPsql(port, `SELECT chapter_id || '|' || status FROM public.chapter_release_schedules WHERE id = '${sArr.schedule.id}';`), `${c35}|needs_review`, 'Schedule stays bound to original chapter_id and flags needs_review on continuity conflict');

      // Zero notifications & zero release batches created by insert + reorder!
      assert.equal(runPsql(port, `SELECT count(*) FROM public.reader_notifications;`), notifBefore);
      assert.equal(runPsql(port, `SELECT count(*) FROM public.chapter_release_batches WHERE story_id = '${IDS.storyLab}';`), batchBefore);

      // Arr 6: Concurrent stale-preview rejection on reorder & release using old fingerprint
      const staleReorder = runPsqlJson(port, `
        SELECT public.reorder_story_chapters('${IDS.storyLab}', ARRAY[${newOrder.map((id) => `'${id}'::uuid`).join(',')}], 'preserve', '{}'::jsonb, '${fp0}')::text;
      `, adminOpts());
      assert.equal(staleReorder.ok, false);
      assert.equal(staleReorder.error, 'stale_preview');

      // Arr 8: Optional renumbering ('entire_story' with include_published=true) updates display_number but NEVER rewrites chapters.title!
      const renumRes = runPsqlJson(port, `
        SELECT public.reorder_story_chapters(
          '${IDS.storyLab}',
          ARRAY[${newOrder.map((id) => `'${id}'::uuid`).join(',')}],
          'entire_story',
          '{"include_published":true,"start_number":1}'::jsonb,
          '${reorderRes.new_state_fingerprint}'
        )::text;
      `, adminOpts());
      assert.equal(renumRes.ok, true);
      assert.equal(renumRes.renumbered_count, 8);
      assert.equal(runPsql(port, `SELECT display_number || '|' || title FROM public.chapters WHERE id = '${c31b}';`), '3|Chapter 32: Duplicate Beta', 'Renumbering must NEVER alter chapters.title');
    });
  } finally {
    try { execFileSync('pg_ctl', ['-D', dataDir, '-m', 'immediate', 'stop'], { stdio: 'ignore', timeout: 15000 }); } catch {}
    try { fs.rmSync(pgDir, { recursive: true, force: true }); } catch {}
  }
});
