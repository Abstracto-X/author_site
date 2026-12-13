/**
 * Disposable local PostgreSQL integration test suite for:
 *   supabase/migrations/20261213211500_webnovel_mature_threshold_access_code.sql
 *
 * Verifies all Section 5 requirements with RLS enabled on public.chapters:
 *   1. Anonymous visitor: locked_mature_code below threshold, locked_tier above, NULL content, 0 direct SELECT rows.
 *   2. Registered user with no code/subscription: same fail-closed behavior.
 *   3. Registered user redeeming lifetime rank-5 webnovel-pass code:
 *      - Unlocks is_nsfw <= mature_code_max_chapter (with prose returned).
 *      - Stays locked for is_nsfw > mature_code_max_chapter (both with required_tier_id and with required_tier_id IS NULL).
 *      - has_active_gallery_subscription() remains false (mature gallery stays paid-only).
 *      - Bumping stories.mature_code_max_chapter by +1 immediately unlocks the next is_nsfw chapter.
 *   4. Paid subscriber (Resident Licker rank 10+): reads is_nsfw below and above threshold + gallery remains true.
 *   5. Writer test-account tier override: respects rank 5 vs free vs resident-licker across chapters and gallery.
 *   6. Patreon non-interference: redeem_access_key writes source='access_key', provider=NULL, valid_until=NULL.
 *   7. Notification trigger: is_nsfw chapters with required_tier_id IS NULL do not notify unentitled users.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { execFileSync } from 'node:child_process';

const MIGRATION_PATH = path.resolve('supabase/migrations/20261213211500_webnovel_mature_threshold_access_code.sql');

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

function runPsql(port, sql, { role = null, userId = null } = {}) {
  const prefix = [];
  if (userId !== undefined) {
    prefix.push(`SELECT set_config('request.jwt.claim.sub', '${userId || ''}', false);`);
  }
  if (role) prefix.push(`SET ROLE ${role};`);
  const fullSql = [...prefix, sql].join('\n');
  try {
    const out = execFileSync(
      'psql',
      ['-h', '127.0.0.1', '-p', String(port), '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-t', '-A', '-c', fullSql],
      { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] },
    );
    const lines = out
      .trim()
      .split(/\r?\n/)
      .filter((l) => l !== 'SET' && l !== '' && l !== (userId || ''));
    return lines.join('\n').trim();
  } catch (err) {
    throw new Error(`psql failed:\nSTDOUT: ${err.stdout}\nSTDERR: ${err.stderr}`);
  }
}

function runPsqlFile(port, filePath) {
  try {
    return execFileSync(
      'psql',
      ['-h', '127.0.0.1', '-p', String(port), '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-f', filePath],
      { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] },
    );
  } catch (err) {
    throw new Error(`psql -f ${filePath} failed:\nSTDOUT: ${err.stdout}\nSTDERR: ${err.stderr}`);
  }
}

test('Webnovel mature-threshold migration: RLS, RPCs, lifetime code, gallery guard, test override, and notifications', async () => {
  const pgDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ea-pg-webnovel-'));
  const dataDir = path.join(pgDir, 'data');
  const logFile = path.join(pgDir, 'pg.log');
  const port = await getFreePort();

  const IDS = {
    admin: '00000000-0000-4000-8000-000000000001',
    freeUser: '00000000-0000-4000-8000-000000000002',
    codeUser: '00000000-0000-4000-8000-000000000003',
    paidUser: '00000000-0000-4000-8000-000000000004',
    overrideUser: '56ea0e7f-b744-4b5f-af6f-134eb167625f',
    story: '10000000-0000-4000-8000-000000000001',
    chFreeNormal: '20000000-0000-4000-8000-000000000001',
    chNsfwBelow: '20000000-0000-4000-8000-000000000002',
    chNsfwNext: '20000000-0000-4000-8000-000000000003',
    chNsfwAboveNull: '20000000-0000-4000-8000-000000000004',
    chNsfwAbovePaid: '20000000-0000-4000-8000-000000000005',
  };

  try {
    execFileSync('initdb', ['-D', dataDir, '-U', 'postgres', '--auth=trust', '--encoding=UTF8', '--no-locale'], { stdio: 'pipe', timeout: 30000 });
    execFileSync('pg_ctl', ['-D', dataDir, '-l', logFile, '-w', '-t', '20', '-o', `-h 127.0.0.1 -p ${port}`, 'start'], { stdio: 'ignore', timeout: 30000 });

    // 1. Bootstrap realistic pre-migration Supabase + Evil Archive schema
    runPsql(port, `
      CREATE EXTENSION IF NOT EXISTS pgcrypto;
      CREATE SCHEMA IF NOT EXISTS auth;
      CREATE SCHEMA IF NOT EXISTS extensions;

      CREATE ROLE anon NOLOGIN;
      CREATE ROLE authenticated NOLOGIN;
      GRANT USAGE ON SCHEMA public, auth TO anon, authenticated;

      CREATE TABLE auth.users (
        id uuid PRIMARY KEY,
        email text
      );

      CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid
      LANGUAGE sql STABLE AS $$
        SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid;
      $$;

      CREATE TABLE public.profiles (
        id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
        role text NOT NULL DEFAULT 'reader'
      );

      CREATE OR REPLACE FUNCTION public.is_admin() RETURNS boolean
      LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
        SELECT EXISTS (
          SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role = 'admin'
        );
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
        is_published boolean NOT NULL DEFAULT true
      );

      CREATE TABLE public.chapters (
        id uuid PRIMARY KEY,
        story_id uuid NOT NULL REFERENCES public.stories(id) ON DELETE CASCADE,
        title text NOT NULL,
        content text,
        chapter_order integer NOT NULL,
        word_count integer DEFAULT 1000,
        is_published boolean NOT NULL DEFAULT false,
        required_tier_id uuid REFERENCES public.reader_access_tiers(id),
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
        updated_at timestamptz DEFAULT now(), updated_by uuid,
        tier_id uuid REFERENCES public.reader_access_tiers(id)
      );

      CREATE TABLE public.access_keys (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        key_hash text NOT NULL UNIQUE,
        key_prefix text,
        tier_id uuid NOT NULL REFERENCES public.reader_access_tiers(id),
        label text,
        campaign text,
        status text NOT NULL DEFAULT 'active',
        max_uses integer NOT NULL DEFAULT 1,
        uses_count integer NOT NULL DEFAULT 0,
        valid_from timestamptz NOT NULL DEFAULT now(),
        valid_until timestamptz,
        entitlement_duration_days integer,
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_by uuid,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      );

      CREATE TABLE public.access_key_redemptions (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        key_id uuid NOT NULL REFERENCES public.access_keys(id) ON DELETE CASCADE,
        user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
        entitlement_id uuid REFERENCES public.user_entitlements(id) ON DELETE SET NULL,
        redeemed_at timestamptz NOT NULL DEFAULT now(),
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        UNIQUE (key_id, user_id)
      );

      CREATE TABLE public.entitlement_audit_log (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id uuid,
        actor_user_id uuid,
        action text NOT NULL,
        source text NOT NULL,
        provider text,
        entitlement_id uuid,
        access_key_id uuid,
        details jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now()
      );

      CREATE TABLE public.reader_notification_preferences (
        user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
        browser_enabled boolean NOT NULL DEFAULT true,
        email_enabled boolean NOT NULL DEFAULT true,
        new_chapters_enabled boolean NOT NULL DEFAULT true,
        minimum_tier_rank integer NOT NULL DEFAULT 0
      );

      CREATE TABLE public.reader_notifications (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
        story_id uuid NOT NULL,
        chapter_id uuid NOT NULL,
        notification_type text NOT NULL,
        title text NOT NULL,
        body text NOT NULL,
        url text NOT NULL,
        required_tier_id uuid,
        required_tier_rank integer NOT NULL DEFAULT 0,
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        UNIQUE (user_id, chapter_id, notification_type)
      );

      CREATE TABLE public.reader_email_queue (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        notification_id uuid NOT NULL REFERENCES public.reader_notifications(id) ON DELETE CASCADE,
        user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
        to_email text NOT NULL,
        subject text NOT NULL,
        body text NOT NULL,
        status text NOT NULL DEFAULT 'queued',
        error text,
        UNIQUE (notification_id, user_id)
      );

      -- Pre-migration has_active_entitlement (matching production)
      CREATE OR REPLACE FUNCTION public.has_active_entitlement(target_user_id uuid, target_tier_id uuid)
      RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
      DECLARE override_tier_id uuid;
      BEGIN
        IF target_tier_id IS NULL THEN RETURN true; END IF;
        SELECT o.tier_id INTO override_tier_id FROM public.writer_test_account_tier_override o WHERE o.user_id = target_user_id;
        IF FOUND THEN
          RETURN EXISTS (
            SELECT 1 FROM public.reader_access_tiers held
            JOIN public.reader_access_tiers required ON required.id = target_tier_id
            WHERE held.id = override_tier_id AND held.is_active = true AND held.tier_rank >= required.tier_rank
          );
        END IF;
        RETURN EXISTS (
          SELECT 1 FROM public.user_entitlements ue
          JOIN public.reader_access_tiers held ON held.id = ue.tier_id
          JOIN public.reader_access_tiers required ON required.id = target_tier_id
          WHERE ue.user_id = target_user_id AND ue.status = 'active'
            AND (ue.valid_from IS NULL OR ue.valid_from <= now())
            AND (ue.valid_until IS NULL OR ue.valid_until > now())
            AND held.is_active = true AND held.tier_rank >= required.tier_rank
        );
      END;
      $$;

      -- Existing redeem_access_key (unchanged from production)
      CREATE OR REPLACE FUNCTION public.redeem_access_key(submitted_code text)
      RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'extensions' AS $$
      DECLARE
        normalized TEXT;
        hashed TEXT;
        key_row public.access_keys%ROWTYPE;
        new_entitlement_id UUID;
        expiry TIMESTAMPTZ;
      BEGIN
        IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in before redeeming an access key.'; END IF;
        normalized := upper(regexp_replace(trim(submitted_code), '\\s+', '', 'g'));
        hashed := encode(digest(normalized, 'sha256'), 'hex');
        SELECT * INTO key_row FROM public.access_keys WHERE key_hash = hashed FOR UPDATE;
        IF NOT FOUND THEN RAISE EXCEPTION 'Access key not found.'; END IF;
        IF key_row.status <> 'active' THEN RAISE EXCEPTION 'Access key is not active.'; END IF;
        IF key_row.valid_until IS NOT NULL AND key_row.valid_until <= NOW() THEN RAISE EXCEPTION 'Access key expired.'; END IF;
        IF key_row.uses_count >= key_row.max_uses THEN RAISE EXCEPTION 'Access key maxed out.'; END IF;
        IF EXISTS (SELECT 1 FROM public.access_key_redemptions WHERE key_id = key_row.id AND user_id = auth.uid()) THEN
          RAISE EXCEPTION 'Already redeemed.';
        END IF;
        expiry := CASE WHEN key_row.entitlement_duration_days IS NULL THEN NULL ELSE NOW() + make_interval(days => key_row.entitlement_duration_days) END;
        INSERT INTO public.user_entitlements(user_id, tier_id, source, status, valid_from, valid_until, metadata)
        VALUES (auth.uid(), key_row.tier_id, 'access_key', 'active', NOW(), expiry, jsonb_build_object('key_id', key_row.id))
        RETURNING id INTO new_entitlement_id;
        INSERT INTO public.access_key_redemptions(key_id, user_id, entitlement_id) VALUES (key_row.id, auth.uid(), new_entitlement_id);
        UPDATE public.access_keys SET uses_count = uses_count + 1, updated_at = NOW() WHERE id = key_row.id;
        INSERT INTO public.entitlement_audit_log(user_id, action, source, entitlement_id, access_key_id, details)
        VALUES (auth.uid(), 'redeem_access_key', 'access_key', new_entitlement_id, key_row.id, jsonb_build_object('key_prefix', key_row.key_prefix));
        RETURN jsonb_build_object('ok', TRUE, 'entitlement_id', new_entitlement_id, 'valid_until', expiry);
      END;
      $$;

      -- Enable RLS on chapters & grant SELECT to anon/authenticated
      ALTER TABLE public.chapters ENABLE ROW LEVEL SECURITY;
      CREATE POLICY chapters_admin_all ON public.chapters FOR ALL TO public USING (public.is_admin()) WITH CHECK (public.is_admin());
      GRANT SELECT ON public.stories, public.chapters, public.reader_access_tiers TO anon, authenticated;

      -- Seed existing production tiers
      INSERT INTO public.reader_access_tiers (slug, name, tier_rank, is_active) VALUES
        ('member', 'Member', 10, true),
        ('resident-licker', 'Resident Licker', 10, true),
        ('resident-tyrant', 'Resident Tyrant', 20, true),
        ('resident-nemesis', 'Resident Nemesis', 30, true),
        ('resident-evil', 'Resident Evil', 40, true);
    `);

    const overrideSql = fs.readFileSync('supabase/migrations/20261103043000_writer_test_account_tier_override.sql', 'utf8');
    runPsql(port, overrideSql.slice(overrideSql.indexOf('CREATE OR REPLACE FUNCTION public.get_writer_test_account_tier'), overrideSql.indexOf('-- selected_slug NULL')));
    // 2. Apply migration TWICE to verify idempotency
    runPsqlFile(port, MIGRATION_PATH);
    runPsqlFile(port, MIGRATION_PATH);

    // Attach notification trigger after migration created/updated the function
    runPsql(port, `
      CREATE TRIGGER chapter_publish_notifications
        AFTER INSERT OR UPDATE ON public.chapters
        FOR EACH ROW EXECUTE FUNCTION public.enqueue_chapter_publish_notifications();
    `);

    // Verify rank-5 tier seeded
    const tierCheck = runPsql(port, `SELECT slug || ':' || tier_rank || ':' || is_active FROM public.reader_access_tiers WHERE slug = 'webnovel-pass';`);
    assert.equal(tierCheck, 'webnovel-pass:5:true');

    // Seed users, story (threshold = 10), chapters, paid entitlement, and Webnovel access key
    runPsql(port, `
      INSERT INTO auth.users (id, email) VALUES
        ('${IDS.admin}', 'admin@example.com'),
        ('${IDS.freeUser}', 'free@example.com'),
        ('${IDS.codeUser}', 'code@example.com'),
        ('${IDS.paidUser}', 'paid@example.com'),
        ('${IDS.overrideUser}', 'override@example.com');
      INSERT INTO public.profiles (id, role) VALUES
        ('${IDS.admin}', 'admin'),
        ('${IDS.freeUser}', 'reader'),
        ('${IDS.codeUser}', 'reader'),
        ('${IDS.paidUser}', 'reader'),
        ('${IDS.overrideUser}', 'reader');

      INSERT INTO public.stories (id, slug, title, is_published, mature_code_max_chapter)
      VALUES ('${IDS.story}', 'test-story', 'Test Story', true, 10);

      -- Give paidUser Resident Licker (rank 10)
      INSERT INTO public.user_entitlements (user_id, tier_id, source, provider, status)
      VALUES (
        '${IDS.paidUser}',
        (SELECT id FROM public.reader_access_tiers WHERE slug = 'resident-licker'),
        'provider',
        'patreon',
        'active'
      );

      -- Create lifetime multi-use Webnovel access code 'BLUEMOON' for webnovel-pass
      INSERT INTO public.access_keys (key_hash, key_prefix, tier_id, label, max_uses, entitlement_duration_days)
      VALUES (
        encode(digest('BLUEMOON', 'sha256'), 'hex'),
        'BLUE',
        (SELECT id FROM public.reader_access_tiers WHERE slug = 'webnovel-pass'),
        'Webnovel Lifetime Mature Pass',
        10000,
        NULL
      );

      -- Seed chapters:
      -- #5: normal free chapter
      -- #10: is_nsfw <= threshold (required_tier_id = NULL)
      -- #11: is_nsfw just above threshold (required_tier_id = NULL -> fail closed until threshold bumped to 11!)
      -- #15: is_nsfw above threshold with required_tier_id = NULL (fail closed)
      -- #16: is_nsfw above threshold with required_tier_id = resident-licker (paid only)
      INSERT INTO public.chapters (id, story_id, title, content, chapter_order, is_published, required_tier_id, is_nsfw) VALUES
        ('${IDS.chFreeNormal}', '${IDS.story}', 'Ch 5 Free', '<p>Public prose</p>', 5, true, NULL, false),
        ('${IDS.chNsfwBelow}', '${IDS.story}', 'Ch 10 Mature', '<p>Secret mature prose 10</p>', 10, true, NULL, true),
        ('${IDS.chNsfwNext}', '${IDS.story}', 'Ch 11 Mature Next', '<p>Secret mature prose 11</p>', 11, true, NULL, true),
        ('${IDS.chNsfwAboveNull}', '${IDS.story}', 'Ch 15 Mature FailClosed', '<p>Secret mature prose 15</p>', 15, true, NULL, true),
        ('${IDS.chNsfwAbovePaid}', '${IDS.story}', 'Ch 16 Mature Paid', '<p>Secret mature prose 16</p>', 16, true, (SELECT id FROM public.reader_access_tiers WHERE slug = 'resident-licker'), true);
    `);

    // ---- TEST 7 (early check): Notification trigger did NOT notify freeUser for is_nsfw chapters ----
    const freeNotifs = runPsql(port, `
      SELECT string_agg(chapter_id::text, ',' ORDER BY chapter_id)
      FROM public.reader_notifications
      WHERE user_id = '${IDS.freeUser}';
    `);
    assert.equal(freeNotifs, IDS.chFreeNormal, 'freeUser should only be notified for non-NSFW free chapter');

    const paidNotifs = runPsql(port, `
      SELECT count(*)
      FROM public.reader_notifications
      WHERE user_id = '${IDS.paidUser}' AND chapter_id = '${IDS.chNsfwAboveNull}';
    `);
    assert.equal(paidNotifs, '0', 'paidUser must not be notified for fail-closed above-threshold NULL-tier NSFW chapter');

    // ---- TEST 1: Anonymous visitor ----
    const anonCatalog = runPsql(port, `
      SELECT chapter_order || '|' || access_state || '|' || can_read
      FROM public.get_chapter_catalog('${IDS.story}')
      ORDER BY chapter_order;
    `, { role: 'anon', userId: '' });
    assert.equal(anonCatalog, [
      '5|free|true',
      '10|locked_mature_code|false',
      '11|locked_tier|false',
      '15|locked_tier|false',
      '16|locked_tier|false',
    ].join('\n'));

    const anonReader10 = runPsql(port, `
      SELECT COALESCE(content, '<NULL>') || '|' || access_state || '|' || can_read
      FROM public.get_reader_chapter('${IDS.chNsfwBelow}');
    `, { role: 'anon', userId: '' });
    assert.equal(anonReader10, '<NULL>|locked_mature_code|false');

    const anonDirectNsfwCount = runPsql(port, `
      SELECT count(*) FROM public.chapters WHERE is_nsfw = true;
    `, { role: 'anon', userId: '' });
    assert.equal(anonDirectNsfwCount, '0', 'anon direct SELECT on is_nsfw chapters must return 0 rows');

    // ---- TEST 2: Registered user with NO code and NO subscription ----
    const freeReader10 = runPsql(port, `
      SELECT COALESCE(content, '<NULL>') || '|' || access_state || '|' || can_read
      FROM public.get_reader_chapter('${IDS.chNsfwBelow}');
    `, { role: 'authenticated', userId: IDS.freeUser });
    assert.equal(freeReader10, '<NULL>|locked_mature_code|false');

    const freeDirectNsfwCount = runPsql(port, `
      SELECT count(*) FROM public.chapters WHERE is_nsfw = true;
    `, { role: 'authenticated', userId: IDS.freeUser });
    assert.equal(freeDirectNsfwCount, '0', 'unentitled authenticated direct SELECT on is_nsfw chapters must return 0 rows');

    // ---- TEST 3 & 6: Registered user redeems lifetime rank-5 webnovel-pass code ----
    const redeemRes = runPsql(port, `
      SELECT public.redeem_access_key(' Blue Moon ')::text;
    `, { role: 'authenticated', userId: IDS.codeUser });
    assert.match(redeemRes, /"ok":\s*true/);
    assert.match(redeemRes, /"valid_until":\s*null/);

    // Verify Patreon non-interference on user_entitlements row
    const entRow = runPsql(port, `
      SELECT source || '|' || COALESCE(provider, '<NULL>') || '|' || COALESCE(valid_until::text, '<NULL>') || '|' || status
      FROM public.user_entitlements
      WHERE user_id = '${IDS.codeUser}';
    `);
    assert.equal(entRow, 'access_key|<NULL>|<NULL>|active');

    // codeUser catalog & reader checks
    const codeCatalog = runPsql(port, `
      SELECT chapter_order || '|' || access_state || '|' || can_read
      FROM public.get_chapter_catalog('${IDS.story}')
      ORDER BY chapter_order;
    `, { role: 'authenticated', userId: IDS.codeUser });
    assert.equal(codeCatalog, [
      '5|free|true',
      '10|unlocked|true',
      '11|locked_tier|false',
      '15|locked_tier|false',
      '16|locked_tier|false',
    ].join('\n'));

    const codeReader10 = runPsql(port, `
      SELECT COALESCE(content, '<NULL>') || '|' || can_read
      FROM public.get_reader_chapter('${IDS.chNsfwBelow}');
    `, { role: 'authenticated', userId: IDS.codeUser });
    assert.equal(codeReader10, '<p>Secret mature prose 10</p>|true');

    const codeReader15 = runPsql(port, `
      SELECT COALESCE(content, '<NULL>') || '|' || can_read
      FROM public.get_reader_chapter('${IDS.chNsfwAboveNull}');
    `, { role: 'authenticated', userId: IDS.codeUser });
    assert.equal(codeReader15, '<NULL>|false');

    const codeReader16 = runPsql(port, `
      SELECT COALESCE(content, '<NULL>') || '|' || can_read
      FROM public.get_reader_chapter('${IDS.chNsfwAbovePaid}');
    `, { role: 'authenticated', userId: IDS.codeUser });
    assert.equal(codeReader16, '<NULL>|false');

    // Gallery must stay paid-only (false for rank-5 code holder)
    const codeGallery = runPsql(port, `SELECT public.has_active_gallery_subscription();`, { role: 'authenticated', userId: IDS.codeUser });
    assert.equal(codeGallery, 'f', 'rank-5 webnovel-pass must NOT unlock paid mature gallery');

    // Bumping stories.mature_code_max_chapter by +1 immediately unlocks ch 11 with zero chapter edits
    runPsql(port, `UPDATE public.stories SET mature_code_max_chapter = 11 WHERE id = '${IDS.story}';`);
    const codeReader11AfterBump = runPsql(port, `
      SELECT COALESCE(content, '<NULL>') || '|' || access_state || '|' || can_read
      FROM public.get_reader_chapter('${IDS.chNsfwNext}');
    `, { role: 'authenticated', userId: IDS.codeUser });
    assert.equal(codeReader11AfterBump, '<p>Secret mature prose 11</p>|unlocked|true');

    // ---- TEST 4: Paid subscriber (Resident Licker rank 10) ----
    const paidReader10 = runPsql(port, `SELECT COALESCE(content, '<NULL>') || '|' || can_read FROM public.get_reader_chapter('${IDS.chNsfwBelow}');`, { role: 'authenticated', userId: IDS.paidUser });
    assert.equal(paidReader10, '<p>Secret mature prose 10</p>|true');

    const paidReader16 = runPsql(port, `SELECT COALESCE(content, '<NULL>') || '|' || can_read FROM public.get_reader_chapter('${IDS.chNsfwAbovePaid}');`, { role: 'authenticated', userId: IDS.paidUser });
    assert.equal(paidReader16, '<p>Secret mature prose 16</p>|true');

    const paidReader15FailClosed = runPsql(port, `SELECT COALESCE(content, '<NULL>') || '|' || can_read FROM public.get_reader_chapter('${IDS.chNsfwAboveNull}');`, { role: 'authenticated', userId: IDS.paidUser });
    assert.equal(paidReader15FailClosed, '<NULL>|false', 'above threshold with required_tier_id IS NULL must fail closed even for paid users');

    const paidGallery = runPsql(port, `SELECT public.has_active_gallery_subscription();`, { role: 'authenticated', userId: IDS.paidUser });
    assert.equal(paidGallery, 't', 'paid rank-10 subscriber must still unlock mature gallery');

    // ---- TEST 5: Writer test-account tier override ----
    // 5a. Explicit Free override (tier_id = NULL) masks real paid grant
    runPsql(port, `
      INSERT INTO public.user_entitlements (user_id, tier_id, source, status)
      VALUES ('${IDS.overrideUser}', (SELECT id FROM public.reader_access_tiers WHERE slug = 'resident-licker'), 'manual', 'active');
      INSERT INTO public.writer_test_account_tier_override (user_id, tier_id) VALUES ('${IDS.overrideUser}', NULL);
    `);
    assert.equal(
      runPsql(port, `SELECT can_read || '|' || public.has_active_gallery_subscription() FROM public.get_reader_chapter('${IDS.chNsfwBelow}');`, { role: 'authenticated', userId: IDS.overrideUser }),
      'false|false',
      'Free test override must deny both mature threshold chapter and gallery',
    );

    // 5b. Override to rank-5 webnovel-pass
    assert.equal(runPsql(port, "SELECT public.set_writer_test_account_tier('webnovel-pass')->>'effective_slug';",
      { role:'authenticated', userId:IDS.admin }), 'webnovel-pass');
    assert.equal(
      runPsql(port, `SELECT can_read || '|' || public.has_active_gallery_subscription() FROM public.get_reader_chapter('${IDS.chNsfwBelow}');`, { role: 'authenticated', userId: IDS.overrideUser }),
      'true|false',
      'Rank-5 test override must unlock mature threshold chapter but keep gallery false',
    );
    assert.equal(
      runPsql(port, `SELECT can_read FROM public.get_reader_chapter('${IDS.chNsfwAbovePaid}');`, { role: 'authenticated', userId: IDS.overrideUser }),
      'f',
      'Rank-5 test override must NOT unlock paid above-threshold chapter',
    );

    // 5c. Override to resident-licker (rank 10)
    runPsql(port, `
      UPDATE public.writer_test_account_tier_override
      SET tier_id = (SELECT id FROM public.reader_access_tiers WHERE slug = 'resident-licker')
      WHERE user_id = '${IDS.overrideUser}';
    `);
    assert.equal(
      runPsql(port, `SELECT can_read || '|' || public.has_active_gallery_subscription() FROM public.get_reader_chapter('${IDS.chNsfwAbovePaid}');`, { role: 'authenticated', userId: IDS.overrideUser }),
      'true|true',
      'Resident Licker test override must unlock both above-threshold chapter and gallery',
    );
    runPsql(port, `
      UPDATE chapters SET preview_text=content, external_url='https://example.org/old' WHERE is_nsfw;
      UPDATE chapters SET required_tier_id=(SELECT id FROM reader_access_tiers WHERE slug='webnovel-pass')
      WHERE id='${IDS.chNsfwAboveNull}';
    `);
    for (const userId of [null, IDS.freeUser, IDS.codeUser]) {
      const who = {role:userId ? 'authenticated':'anon', userId};
      assert.equal(runPsql(port, `SELECT count(*) FROM get_chapter_catalog('${IDS.story}')
        WHERE is_nsfw AND (preview_text IS NOT NULL OR external_url IS NOT NULL);`, who), '0');
      assert.equal(runPsql(port, `SELECT count(*) FROM get_reader_chapter('${IDS.chNsfwAboveNull}')
        WHERE can_read OR content IS NOT NULL OR preview_text IS NOT NULL OR external_url IS NOT NULL;`, who), '0');
      assert.equal(runPsql(port, `SELECT count(*) FROM chapters WHERE id='${IDS.chNsfwAboveNull}';`, who), '0');
    }
    runPsql(port, `INSERT INTO chapters (id, story_id, title, chapter_order, is_published, required_tier_id, is_nsfw, public_release_at, content)
      SELECT gen_random_uuid(), '${IDS.story}', 'Conversion', n, n<>88, t.id, false, CASE WHEN n=89 THEN now() END, 'preserve'
      FROM generate_series(88,91) n CROSS JOIN reader_access_tiers t WHERE t.slug='resident-licker';`);
    for (let i=0;i<2;i++) runPsqlFile(port, 'supabase/migrations/20261213214000_webnovel_convert_before_91.sql');
    assert.equal(runPsql(port, `SELECT string_agg(chapter_order::text, ',') FROM chapters WHERE title='Conversion' AND is_nsfw AND required_tier_id IS NOT NULL AND content='preserve';`), '90');
    assert.equal(runPsql(port, `SELECT string_agg(chapter_order::text, ',') FROM get_chapter_catalog('${IDS.story}') WHERE title='Conversion' AND can_read AND is_nsfw;`, {role:'authenticated',userId:IDS.codeUser}), '90');
  } finally {
    try { execFileSync('pg_ctl', ['-D', dataDir, '-m', 'immediate', 'stop'], { stdio: 'ignore', timeout: 15000 }); } catch {}
    try { fs.rmSync(pgDir, { recursive: true, force: true }); } catch {}
  }
});
