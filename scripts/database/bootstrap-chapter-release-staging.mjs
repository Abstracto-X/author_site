#!/usr/bin/env node
/**
 * Phase 0 Chapter Release Staging Bootstrap Runner
 *
 * Strictly targets isolated staging project: hrhoaodazzctmzuhsicp.
 * Hard-refuses production project ref: cqgrulawpwkrdvxagzez.
 *
 * Actions:
 *   1. Loads .env.staging and validates exact staging URL & DB target.
 *   2. Applies scripts/database/chapter-release-staging-bootstrap.sql (idempotent).
 *   3. Provisions 8 synthetic @staging.invalid GoTrue users via Staging Admin API
 *      using STAGING_TEST_USER_PASSWORD from .env.staging (generating and saving
 *      a local-only value into .env.staging if missing; NEVER printed to stdout).
 *   4. Upserts public.profiles (staging-admin = role 'admin', others = 'reader')
 *      and registers all fixture-owned user & story UUIDs in public.staging_fixture_registry.
 *   5. Binds writer_test_account_tier_override constraint & RPCs
 *      (get_writer_test_account_tier, set_writer_test_account_tier) to staging-test-override.
 *   6. Verifies Phase 4 Patreon staging controls & @example.invalid fixtures remain untouched.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..', '..');

const ALLOWED_STAGING_REF = 'hrhoaodazzctmzuhsicp';
const ALLOWED_STAGING_ORIGIN = `https://${ALLOWED_STAGING_REF}.supabase.co`;
const FORBIDDEN_PROD_REF = 'cqgrulawpwkrdvxagzez';

const PRIMARY_FIXTURE_STORY_ID = '22222222-2222-4222-8222-222222222201';

const SYNTHETIC_ACCOUNTS = [
  { handle: 'staging-admin', email: 'staging-admin@staging.invalid', role: 'admin', displayName: 'Staging Admin' },
  { handle: 'staging-free', email: 'staging-free@staging.invalid', role: 'reader', displayName: 'Staging Free Reader' },
  { handle: 'staging-pass', email: 'staging-pass@staging.invalid', role: 'reader', displayName: 'Staging Mature Pass' },
  { handle: 'staging-licker', email: 'staging-licker@staging.invalid', role: 'reader', displayName: 'Staging Licker' },
  { handle: 'staging-tyrant', email: 'staging-tyrant@staging.invalid', role: 'reader', displayName: 'Staging Tyrant' },
  { handle: 'staging-nemesis', email: 'staging-nemesis@staging.invalid', role: 'reader', displayName: 'Staging Nemesis' },
  { handle: 'staging-evil', email: 'staging-evil@staging.invalid', role: 'reader', displayName: 'Staging Evil' },
  { handle: 'staging-test-override', email: 'staging-test-override@staging.invalid', role: 'reader', displayName: 'Staging Test Override' },
];

function redactSecrets(text) {
  return String(text || '')
    .replace(/postgres(?:ql)?:\/\/[^\s'"]+/gi, 'postgresql://[redacted]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [redacted]')
    .replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[jwt-redacted]');
}

function loadDotEnvFile(filePath) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Missing required staging env file: ${path.basename(filePath)}`);
  }
  const env = {};
  for (const line of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    env[key] = val;
  }
  return env;
}

function ensureStagingTestPassword(envFilePath, env) {
  const existing = String(process.env.STAGING_TEST_USER_PASSWORD || env.STAGING_TEST_USER_PASSWORD || '').trim();
  if (existing.length >= 12) return existing;

  const generated = `StagingTest!${crypto.randomBytes(12).toString('hex')}`;
  const currentContent = fs.readFileSync(envFilePath, 'utf8');
  const needsNewline = currentContent.length > 0 && !currentContent.endsWith('\n');
  const addition = `${needsNewline ? '\n' : ''}# Local-only password for synthetic @staging.invalid accounts (gitignored)\nSTAGING_TEST_USER_PASSWORD=${generated}\n`;
  fs.appendFileSync(envFilePath, addition, 'utf8');
  env.STAGING_TEST_USER_PASSWORD = generated;
  return generated;
}

function assertStagingTarget(baseUrl, dbUrl) {
  const normalizedUrl = String(baseUrl || '').trim().replace(/\/+$/, '');
  if (!normalizedUrl || normalizedUrl.includes(FORBIDDEN_PROD_REF)) {
    throw new Error('REFUSED: production project ref detected or missing STAGING_SUPABASE_URL.');
  }
  if (normalizedUrl !== ALLOWED_STAGING_ORIGIN) {
    throw new Error(`REFUSED: STAGING_SUPABASE_URL (${normalizedUrl}) does not match ${ALLOWED_STAGING_ORIGIN}.`);
  }

  let parsed;
  try {
    parsed = new URL(String(dbUrl || '').trim());
  } catch {
    throw new Error('REFUSED: STAGING_DB_URL is not a valid postgres URL.');
  }
  if (parsed.protocol !== 'postgres:' && parsed.protocol !== 'postgresql:') {
    throw new Error('REFUSED: STAGING_DB_URL must use postgres:// or postgresql://.');
  }
  if (String(dbUrl).includes(FORBIDDEN_PROD_REF) || `${parsed.username}@${parsed.hostname}`.includes(FORBIDDEN_PROD_REF)) {
    throw new Error('REFUSED: production project ref detected in STAGING_DB_URL.');
  }
  const validHost =
    parsed.hostname === `db.${ALLOWED_STAGING_REF}.supabase.co` ||
    (parsed.hostname.endsWith('.pooler.supabase.com') && parsed.username.endsWith(`.${ALLOWED_STAGING_REF}`));
  if (!validHost) {
    throw new Error(`REFUSED: STAGING_DB_URL target (${parsed.hostname}) does not strictly match ${ALLOWED_STAGING_REF}.`);
  }
}

function runPsqlFile(dbUrl, sqlFilePath) {
  try {
    return execFileSync('psql', [dbUrl, '-v', 'ON_ERROR_STOP=1', '-f', sqlFilePath], {
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe'],
    });
  } catch (err) {
    throw new Error(`psql file execution failed: ${redactSecrets(err?.stderr || err?.message)}`);
  }
}

function runPsqlSql(dbUrl, sql) {
  try {
    return execFileSync('psql', [dbUrl, '-v', 'ON_ERROR_STOP=1', '-q', '-t', '-A', '-c', sql], {
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe'],
    }).trim();
  } catch (err) {
    throw new Error(`psql query failed: ${redactSecrets(err?.stderr || err?.message)}`);
  }
}

function sqlLiteral(val) {
  if (val === null || val === undefined) return 'NULL';
  return `'${String(val).replace(/'/g, "''")}'`;
}

async function listAllGoTrueUsers(baseUrl, serviceKey) {
  const users = [];
  let page = 1;
  while (page <= 20) {
    const res = await fetch(`${baseUrl}/auth/v1/admin/users?page=${page}&per_page=100`, {
      method: 'GET',
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
      },
    });
    if (!res.ok) {
      throw new Error(`GoTrue list users failed (HTTP ${res.status})`);
    }
    const body = await res.json();
    const batch = Array.isArray(body?.users) ? body.users : [];
    users.push(...batch);
    if (batch.length < 100) break;
    page += 1;
  }
  return users;
}

async function provisionSyntheticUsers(baseUrl, serviceKey, password) {
  const existing = await listAllGoTrueUsers(baseUrl, serviceKey);
  const byEmail = new Map(existing.map((u) => [String(u.email || '').toLowerCase(), u]));
  const provisioned = [];

  for (const acct of SYNTHETIC_ACCOUNTS) {
    const emailLower = acct.email.toLowerCase();
    const found = byEmail.get(emailLower);

    if (found?.id) {
      const updateRes = await fetch(`${baseUrl}/auth/v1/admin/users/${found.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          apikey: serviceKey,
          Authorization: `Bearer ${serviceKey}`,
        },
        body: JSON.stringify({
          password,
          email_confirm: true,
          user_metadata: {
            full_name: acct.displayName,
            user_name: acct.handle,
            staging_synthetic: true,
          },
        }),
      });
      if (!updateRes.ok) {
        throw new Error(`Failed updating synthetic user ${acct.email} (HTTP ${updateRes.status})`);
      }
      provisioned.push({ ...acct, id: found.id, status: 'existing_updated' });
    } else {
      const createRes = await fetch(`${baseUrl}/auth/v1/admin/users`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: serviceKey,
          Authorization: `Bearer ${serviceKey}`,
        },
        body: JSON.stringify({
          email: acct.email,
          password,
          email_confirm: true,
          user_metadata: {
            full_name: acct.displayName,
            user_name: acct.handle,
            staging_synthetic: true,
          },
        }),
      });
      const createdBody = await createRes.json().catch(() => ({}));
      if (!createRes.ok || !createdBody?.id) {
        throw new Error(`Failed creating synthetic user ${acct.email} (HTTP ${createRes.status})`);
      }
      provisioned.push({ ...acct, id: createdBody.id, status: 'created' });
    }
  }

  return provisioned;
}

function buildPostProvisionSql(provisionedUsers) {
  const overrideUser = provisionedUsers.find((u) => u.handle === 'staging-test-override');
  if (!overrideUser) throw new Error('Missing staging-test-override user.');

  const profileStatements = provisionedUsers
    .map(
      (u) => `
INSERT INTO public.profiles (id, username, display_name, role, updated_at)
VALUES (${sqlLiteral(u.id)}::uuid, ${sqlLiteral(u.handle)}, ${sqlLiteral(u.displayName)}, ${sqlLiteral(u.role)}, now())
ON CONFLICT (id) DO UPDATE
  SET username = EXCLUDED.username,
      display_name = EXCLUDED.display_name,
      role = EXCLUDED.role,
      updated_at = now();

INSERT INTO public.staging_fixture_registry (entity_type, entity_id, fixture_key, notes)
VALUES ('user', ${sqlLiteral(u.id)}::uuid, ${sqlLiteral(`user:${u.handle}`)}, ${sqlLiteral(`Synthetic ${u.email}`)})
ON CONFLICT (fixture_key) DO UPDATE
  SET entity_id = EXCLUDED.entity_id,
      notes = EXCLUDED.notes,
      updated_at = now();`,
    )
    .join('\n');

  const overrideId = overrideUser.id;

  return `
BEGIN;

-- Guard: confirm staging_environment_marker is present
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.staging_environment_marker WHERE project_ref = '${ALLOWED_STAGING_REF}'
  ) THEN
    RAISE EXCEPTION 'REFUSED: staging_environment_marker missing for ${ALLOWED_STAGING_REF}.';
  END IF;
END;
$$;

${profileStatements}

INSERT INTO public.staging_fixture_registry (entity_type, entity_id, fixture_key, notes)
VALUES ('story', '${PRIMARY_FIXTURE_STORY_ID}'::uuid, 'story:primary', 'Primary synthetic chapter-release staging story')
ON CONFLICT (fixture_key) DO UPDATE
  SET entity_id = EXCLUDED.entity_id,
      updated_at = now();

-- Bind writer_test_account_tier_override constraint & RPCs to staging-test-override@staging.invalid
DELETE FROM public.writer_test_account_tier_override
WHERE user_id <> '${overrideId}'::uuid;

ALTER TABLE public.writer_test_account_tier_override
  DROP CONSTRAINT IF EXISTS writer_test_account_only_divine_devil;
ALTER TABLE public.writer_test_account_tier_override
  DROP CONSTRAINT IF EXISTS writer_test_account_only_staging_test_override;
ALTER TABLE public.writer_test_account_tier_override
  ADD CONSTRAINT writer_test_account_only_staging_test_override
  CHECK (user_id = '${overrideId}'::uuid);

CREATE OR REPLACE FUNCTION public.get_writer_test_account_tier()
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  test_user_id constant uuid := '${overrideId}'::uuid;
  override_row public.writer_test_account_tier_override%ROWTYPE;
  normal_slug text;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin privileges required.' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = test_user_id) THEN
    RAISE EXCEPTION 'Testing account not found.';
  END IF;

  SELECT t.slug INTO normal_slug
  FROM public.user_entitlements ue
  JOIN public.reader_access_tiers t ON t.id = ue.tier_id
  WHERE ue.user_id = test_user_id
    AND ue.status = 'active'
    AND (ue.valid_from IS NULL OR ue.valid_from <= now())
    AND (ue.valid_until IS NULL OR ue.valid_until > now())
    AND t.is_active = true
  ORDER BY t.tier_rank DESC, ue.created_at DESC
  LIMIT 1;

  SELECT * INTO override_row
  FROM public.writer_test_account_tier_override o
  WHERE o.user_id = test_user_id;

  RETURN jsonb_build_object(
    'account_email', 'staging-test-override@staging.invalid',
    'override_active', FOUND,
    'override_slug', CASE WHEN FOUND THEN COALESCE(
      (SELECT t.slug FROM public.reader_access_tiers t WHERE t.id = override_row.tier_id), 'free'
    ) ELSE NULL END,
    'normal_slug', COALESCE(normal_slug, 'free'),
    'effective_slug', CASE WHEN FOUND THEN COALESCE(
      (SELECT t.slug FROM public.reader_access_tiers t WHERE t.id = override_row.tier_id), 'free'
    ) ELSE COALESCE(normal_slug, 'free') END,
    'updated_at', CASE WHEN FOUND THEN override_row.updated_at ELSE NULL END
  );
END;
$fn$;

CREATE OR REPLACE FUNCTION public.set_writer_test_account_tier(selected_slug text)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  test_user_id constant uuid := '${overrideId}'::uuid;
  normalized_slug text := lower(btrim(selected_slug));
  selected_tier_id uuid;
  previous_slug text;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin privileges required.' USING ERRCODE = '42501';
  END IF;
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
      SELECT t.id INTO selected_tier_id
      FROM public.reader_access_tiers t
      WHERE t.slug = normalized_slug AND t.is_active = true;
      IF selected_tier_id IS NULL THEN
        RAISE EXCEPTION 'Selected tier is unavailable.';
      END IF;
    END IF;
    INSERT INTO public.writer_test_account_tier_override (user_id, tier_id, updated_by, updated_at)
    VALUES (test_user_id, selected_tier_id, auth.uid(), now())
    ON CONFLICT (user_id) DO UPDATE
      SET tier_id = EXCLUDED.tier_id,
          updated_by = EXCLUDED.updated_by,
          updated_at = EXCLUDED.updated_at;
  END IF;

  INSERT INTO public.entitlement_audit_log (user_id, actor_user_id, action, source, details)
  VALUES (
    test_user_id,
    auth.uid(),
    CASE WHEN selected_slug IS NULL THEN 'test_tier_override_restored' ELSE 'test_tier_override_set' END,
    'manual',
    jsonb_build_object('previous_override_slug', previous_slug, 'selected_slug', normalized_slug)
  );

  RETURN public.get_writer_test_account_tier();
END;
$fn$;

REVOKE ALL ON FUNCTION public.get_writer_test_account_tier() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_writer_test_account_tier(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_writer_test_account_tier() TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_writer_test_account_tier(text) TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
`;
}

async function main() {
  const envFilePath = path.resolve(REPO_ROOT, '.env.staging');
  const env = loadDotEnvFile(envFilePath);

  const baseUrl = String(env.STAGING_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const serviceKey = String(env.STAGING_SERVICE_ROLE_KEY || '').trim();
  const dbUrl = String(env.STAGING_DB_URL || '').trim();

  assertStagingTarget(baseUrl, dbUrl);
  if (!serviceKey) {
    throw new Error('Missing STAGING_SERVICE_ROLE_KEY in .env.staging.');
  }

  console.log(`\n=== Phase 0 Staging Bootstrap (${ALLOWED_STAGING_REF}) ===`);
  console.log('[1/4] Applying chapter-release-staging-bootstrap.sql...');
  const sqlFilePath = path.resolve(__dirname, 'chapter-release-staging-bootstrap.sql');
  runPsqlFile(dbUrl, sqlFilePath);
  console.log('  OK: staging parity tables, RLS policies, RPCs, marker, and registry applied.');

  console.log('[2/4] Provisioning 8 synthetic @staging.invalid GoTrue accounts...');
  const testPassword = ensureStagingTestPassword(envFilePath, env);
  const provisionedUsers = await provisionSyntheticUsers(baseUrl, serviceKey, testPassword);
  for (const u of provisionedUsers) {
    console.log(`  - ${u.email} (${u.id}) [${u.role}] (${u.status})`);
  }

  console.log('[3/4] Syncing profiles, fixture registry, and writer_test_account_tier_override...');
  const postSql = buildPostProvisionSql(provisionedUsers);
  runPsqlSql(dbUrl, postSql);
  console.log('  OK: profiles updated, fixture registry populated, and Test Account RPC bound to staging-test-override.');

  console.log('[4/4] Verifying staging marker, tiers, and untouched Patreon safeguards...');
  const summaryRaw = runPsqlSql(
    dbUrl,
    `
SELECT jsonb_build_object(
  'marker', (SELECT project_ref FROM public.staging_environment_marker LIMIT 1),
  'patreon_control', (SELECT jsonb_build_object('fence_enabled', fence_enabled, 'is_paused', is_paused, 'current_generation', current_generation) FROM public.patreon_reconciler_control WHERE id = 1),
  'example_invalid_users', (SELECT count(*) FROM auth.users WHERE email LIKE '%@example.invalid'),
  'staging_invalid_users', (SELECT count(*) FROM auth.users WHERE email LIKE '%@staging.invalid'),
  'tiers', (SELECT jsonb_agg(jsonb_build_object('id', id, 'slug', slug, 'name', name, 'tier_rank', tier_rank, 'is_active', is_active) ORDER BY tier_rank, slug) FROM public.reader_access_tiers)
)::text;
`,
  );
  const summary = JSON.parse(summaryRaw);
  if (summary.marker !== ALLOWED_STAGING_REF) {
    throw new Error(`Unexpected staging marker: ${summary.marker}`);
  }
  if (!summary.patreon_control?.fence_enabled || !summary.patreon_control?.is_paused) {
    throw new Error(`Patreon control drift detected: ${JSON.stringify(summary.patreon_control)}`);
  }

  console.log('  Staging Marker:', summary.marker);
  console.log('  Patreon Control:', JSON.stringify(summary.patreon_control));
  console.log(`  Users: ${summary.example_invalid_users} @example.invalid (preserved) + ${summary.staging_invalid_users} @staging.invalid (fixture-owned)`);
  console.log('  Staging Tiers:');
  for (const t of summary.tiers || []) {
    console.log(`    - ${t.slug.padEnd(18)} rank=${String(t.tier_rank).padStart(2)} active=${t.is_active} id=${t.id}`);
  }
  console.log('\nBootstrap complete. Next: node scripts/database/reset-chapter-release-staging.mjs --scenario current-prod-baseline\n');
}

main().catch((err) => {
  console.error('ERROR:', redactSecrets(err?.message || err));
  process.exit(1);
});
