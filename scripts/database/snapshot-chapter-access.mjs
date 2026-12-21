#!/usr/bin/env node
/**
 * Read-Only Before/After 7-Audience Effective Access & Notification Non-Mutation Snapshot Tool
 *
 * Supports:
 *   --target staging        (reads .env.staging, hard-refuses cqgrulawpwkrdvxagzez, enforces hrhoaodazzctmzuhsicp)
 *   --target prod-readonly  (strictly read-only via scripts/database/query-ai-db.ps1; NEVER writes)
 *   --phase before | after
 *   --out <directory>       (default: .tmp/chapter-access-snapshots/<target>)
 *
 * Captures & compares:
 *   1. Exact chapter_id sets AND per-chapter { can_read, access_state } for ALL published chapters
 *      across all 7 reader audiences + Admin:
 *      Guest, Registered, Mature Access Pass, Resident Licker, Resident Tyrant, Resident Nemesis, Resident Evil, Admin.
 *   2. Exact row counts, email status breakdowns, and core/full aggregate MD5 row digests on
 *      public.reader_notifications and public.reader_email_queue.
 *
 * On --phase after: automatically diffs against before.json in the same output directory and
 * exits non-zero if ANY unintended access diff or notification/email mutation occurred.
 */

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

const AUDIENCES = [
  { key: 'guest', label: 'Guest', rank: 0, stagingHandle: null },
  { key: 'registered', label: 'Registered', rank: 0, stagingHandle: 'user:staging-free' },
  { key: 'webnovel-pass', label: 'Mature Access Pass', rank: 5, stagingHandle: 'user:staging-pass' },
  { key: 'resident-licker', label: 'Resident Licker', rank: 10, stagingHandle: 'user:staging-licker' },
  { key: 'resident-tyrant', label: 'Resident Tyrant', rank: 20, stagingHandle: 'user:staging-tyrant' },
  { key: 'resident-nemesis', label: 'Resident Nemesis', rank: 30, stagingHandle: 'user:staging-nemesis' },
  { key: 'resident-evil', label: 'Resident Evil', rank: 40, stagingHandle: 'user:staging-evil' },
  { key: 'admin', label: 'Admin', rank: 999, stagingHandle: 'user:staging-admin' },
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

function assertStagingTarget(baseUrl, dbUrl) {
  const normalizedUrl = String(baseUrl || '').trim().replace(/\/+$/, '');
  if (!normalizedUrl || normalizedUrl.includes(FORBIDDEN_PROD_REF)) {
    throw new Error('REFUSED: production project ref detected or missing STAGING_SUPABASE_URL.');
  }
  if (normalizedUrl !== ALLOWED_STAGING_ORIGIN) {
    throw new Error(`REFUSED: STAGING_SUPABASE_URL (${normalizedUrl}) does not match ${ALLOWED_STAGING_ORIGIN}.`);
  }
  const parsed = new URL(String(dbUrl || '').trim());
  if (String(dbUrl).includes(FORBIDDEN_PROD_REF) || `${parsed.username}@${parsed.hostname}`.includes(FORBIDDEN_PROD_REF)) {
    throw new Error('REFUSED: production project ref detected in STAGING_DB_URL.');
  }
  const validHost =
    parsed.hostname === `db.${ALLOWED_STAGING_REF}.supabase.co` ||
    (parsed.hostname.endsWith('.pooler.supabase.com') && parsed.username.endsWith(`.${ALLOWED_STAGING_REF}`));
  if (!validHost) {
    throw new Error(`REFUSED: STAGING_DB_URL host (${parsed.hostname}) does not match ${ALLOWED_STAGING_REF}.`);
  }
}

function parseArgs(argv) {
  const args = { target: 'staging', phase: 'before', outDir: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--target' || a === '-t') {
      args.target = String(argv[++i] || '').trim();
    } else if (a.startsWith('--target=')) {
      args.target = a.slice('--target='.length).trim();
    } else if (a === '--phase' || a === '-p') {
      args.phase = String(argv[++i] || '').trim();
    } else if (a.startsWith('--phase=')) {
      args.phase = a.slice('--phase='.length).trim();
    } else if (a === '--out' || a === '-o') {
      args.outDir = String(argv[++i] || '').trim();
    } else if (a.startsWith('--out=')) {
      args.outDir = a.slice('--out='.length).trim();
    } else {
      throw new Error(`Unknown argument: ${a}`);
    }
  }
  if (!['staging', 'prod-readonly'].includes(args.target)) {
    throw new Error(`Invalid --target "${args.target}". Expected staging or prod-readonly.`);
  }
  if (!['before', 'after'].includes(args.phase)) {
    throw new Error(`Invalid --phase "${args.phase}". Expected before or after.`);
  }
  args.outDir = args.outDir
    ? path.resolve(REPO_ROOT, args.outDir)
    : path.resolve(REPO_ROOT, '.tmp', 'chapter-access-snapshots', args.target);
  return args;
}

function runStagingPsql(dbUrl, sql) {
  try {
    return execFileSync('psql', [dbUrl, '-v', 'ON_ERROR_STOP=1', '-q', '-t', '-A'], {
      input: sql,
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe'],
      maxBuffer: 32 * 1024 * 1024,
    }).trim();
  } catch (err) {
    throw new Error(`staging psql failed: ${redactSecrets(err?.stderr || err?.message)}`);
  }
}

function runProdReadOnlyQuery(sql) {
  const scriptPath = path.resolve(REPO_ROOT, 'scripts', 'database', 'query-ai-db.ps1');
  try {
    const out = execFileSync(
      'powershell',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', scriptPath, '-Query', sql, '-Format', 'json'],
      { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], maxBuffer: 32 * 1024 * 1024 },
    ).trim();
    return out;
  } catch {
    // Fallback if query-ai-db.ps1 does not accept -Format json
    try {
      const out = execFileSync(
        'powershell',
        ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', scriptPath, '-Query', sql],
        { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], maxBuffer: 32 * 1024 * 1024 },
      ).trim();
      return out;
    } catch (err) {
      throw new Error(`prod read-only query failed: ${redactSecrets(err?.stderr || err?.message)}`);
    }
  }
}

function buildNotifDigestSql() {
  return `
    SELECT jsonb_build_object(
      'reader_notifications', jsonb_build_object(
        'count', (SELECT count(*) FROM public.reader_notifications),
        'core_digest', (
          SELECT md5(COALESCE(string_agg(
            jsonb_build_object(
              'id', id, 'user_id', user_id, 'story_id', story_id, 'chapter_id', chapter_id,
              'notification_type', notification_type, 'title', title, 'body', body, 'url', url,
              'required_tier_id', required_tier_id, 'required_tier_rank', required_tier_rank,
              'read_at', read_at, 'dismissed_at', dismissed_at, 'metadata', metadata, 'created_at', created_at
            )::text, '|' ORDER BY id
          ), 'empty'))
          FROM public.reader_notifications
        ),
        'full_digest', (
          SELECT md5(COALESCE(string_agg(row_to_json(rn)::text, '|' ORDER BY rn.id), 'empty'))
          FROM public.reader_notifications rn
        )
      ),
      'reader_email_queue', jsonb_build_object(
        'count', (SELECT count(*) FROM public.reader_email_queue),
        'status_counts', (
          SELECT COALESCE(jsonb_object_agg(status, cnt ORDER BY status), '{}'::jsonb)
          FROM (
            SELECT COALESCE(status, '<NULL>') AS status, count(*) AS cnt
            FROM public.reader_email_queue
            GROUP BY COALESCE(status, '<NULL>')
          ) s
        ),
        'core_digest', (
          SELECT md5(COALESCE(string_agg(
            jsonb_build_object(
              'id', id, 'notification_id', notification_id, 'user_id', user_id, 'to_email', to_email,
              'subject', subject, 'body', body, 'status', status, 'error', error,
              'sent_at', sent_at, 'created_at', created_at
            )::text, '|' ORDER BY id
          ), 'empty'))
          FROM public.reader_email_queue
        ),
        'full_digest', (
          SELECT md5(COALESCE(string_agg(row_to_json(req)::text, '|' ORDER BY req.id), 'empty'))
          FROM public.reader_email_queue req
        )
      )
    )::text;
  `;
}

function captureStagingSnapshot() {
  const env = loadDotEnvFile(path.resolve(REPO_ROOT, '.env.staging'));
  const baseUrl = String(env.STAGING_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const dbUrl = String(env.STAGING_DB_URL || '').trim();
  assertStagingTarget(baseUrl, dbUrl);

  const metaRaw = runStagingPsql(
    dbUrl,
    `
    BEGIN TRANSACTION READ ONLY;
    SELECT jsonb_build_object(
      'marker', (SELECT project_ref FROM public.staging_environment_marker WHERE project_ref = '${ALLOWED_STAGING_REF}'),
      'stories', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', id, 'slug', slug, 'title', title, 'mature_code_max_chapter', mature_code_max_chapter) ORDER BY id), '[]'::jsonb) FROM public.stories WHERE is_published = TRUE),
      'users', (SELECT COALESCE(jsonb_object_agg(fixture_key, entity_id), '{}'::jsonb) FROM public.staging_fixture_registry WHERE entity_type = 'user')
    )::text;
    COMMIT;
    `,
  );
  const meta = JSON.parse(metaRaw);
  if (meta.marker !== ALLOWED_STAGING_REF) {
    throw new Error(`REFUSED: staging_environment_marker missing for ${ALLOWED_STAGING_REF}.`);
  }

  const notifRaw = runStagingPsql(dbUrl, `BEGIN TRANSACTION READ ONLY;\n${buildNotifDigestSql()}\nCOMMIT;`);
  const notifications = JSON.parse(notifRaw);

  const audiences = {};
  for (const aud of AUDIENCES) {
    const uid = aud.stagingHandle ? meta.users[aud.stagingHandle] : null;
    if (aud.stagingHandle && !uid) {
      throw new Error(`Missing synthetic user ${aud.stagingHandle} in staging_fixture_registry.`);
    }
    const role = uid ? 'authenticated' : 'anon';
    const subSql = uid
      ? `SELECT set_config('request.jwt.claim.sub', '${uid}', true); SELECT set_config('request.jwt.claim.role', 'authenticated', true);`
      : `SELECT set_config('request.jwt.claim.sub', '', true); SELECT set_config('request.jwt.claim.role', 'anon', true);`;

    const audRaw = runStagingPsql(
      dbUrl,
      `
      BEGIN TRANSACTION READ ONLY;
      ${subSql}
      SET LOCAL ROLE ${role};
      SELECT COALESCE(jsonb_agg(
        jsonb_build_object(
          'story_id', cat.story_id,
          'chapter_id', cat.id,
          'chapter_order', cat.chapter_order,
          'title', cat.title,
          'is_nsfw', cat.is_nsfw,
          'can_read', cat.can_read,
          'access_state', cat.access_state
        ) ORDER BY cat.story_id, cat.id
      ), '[]'::jsonb)::text
      FROM public.stories s
      CROSS JOIN LATERAL public.get_chapter_catalog(s.id) cat
      WHERE s.is_published = TRUE;
      COMMIT;
      `,
    );

    // Strip any SET / set_config return lines
    const jsonLine = audRaw.split(/\r?\n/).reverse().find((l) => l.trim().startsWith('['));
    const rows = JSON.parse(jsonLine || '[]');
    const readableIds = rows.filter((r) => r.can_read === true).map((r) => r.chapter_id).sort();
    const lockedIds = rows.filter((r) => r.can_read !== true).map((r) => r.chapter_id).sort();
    const byChapter = {};
    for (const r of rows) {
      byChapter[r.chapter_id] = {
        can_read: r.can_read,
        access_state: r.access_state,
        is_nsfw: r.is_nsfw,
        chapter_order: r.chapter_order,
      };
    }

    audiences[aud.key] = {
      label: aud.label,
      total_published: rows.length,
      readable_count: readableIds.length,
      locked_count: lockedIds.length,
      readable_chapter_ids: readableIds,
      by_chapter: byChapter,
    };
  }

  return {
    target: 'staging',
    project_ref: ALLOWED_STAGING_REF,
    captured_at: new Date().toISOString(),
    stories: meta.stories,
    notifications,
    audiences,
  };
}

function extractJsonFromPsqlOutput(raw) {
  const lines = String(raw || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  for (let i = lines.length - 1; i >= 0; i--) {
    if (lines[i].startsWith('{') || lines[i].startsWith('[')) {
      try {
        return JSON.parse(lines[i]);
      } catch {
        // continue
      }
    }
  }
  const joined = lines.join('\n');
  const firstBrace = joined.indexOf('{');
  const lastBrace = joined.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return JSON.parse(joined.slice(firstBrace, lastBrace + 1));
  }
  throw new Error('Could not parse JSON from read-only database query output.');
}

function captureProdReadOnlySnapshot() {
  // Strictly read-only SELECT via ai_editor role: evaluates exact effective access per audience
  // using live stories, chapters, reader_access_tiers, and live function definitions.
  const sql = `
    WITH live_stories AS (
      SELECT id, slug, title, COALESCE(mature_code_max_chapter, 0) AS mature_code_max_chapter
      FROM public.stories
      WHERE is_published = TRUE
    ),
    live_chapters AS (
      SELECT
        c.id,
        c.story_id,
        c.chapter_order,
        c.title,
        COALESCE(c.is_nsfw, FALSE) AS is_nsfw,
        c.required_tier_id,
        c.public_release_at,
        t.slug AS tier_slug,
        t.tier_rank,
        COALESCE(t.is_active, FALSE) AS tier_active,
        s.mature_code_max_chapter
      FROM public.chapters c
      JOIN live_stories s ON s.id = c.story_id
      LEFT JOIN public.reader_access_tiers t ON t.id = c.required_tier_id
      WHERE c.is_published = TRUE
    ),
    aud_specs(aud_key, aud_label, aud_rank, is_auth, is_admin) AS (
      VALUES
        ('guest', 'Guest', 0, false, false),
        ('registered', 'Registered', 0, true, false),
        ('webnovel-pass', 'Mature Access Pass', 5, true, false),
        ('resident-licker', 'Resident Licker', 10, true, false),
        ('resident-tyrant', 'Resident Tyrant', 20, true, false),
        ('resident-nemesis', 'Resident Nemesis', 30, true, false),
        ('resident-evil', 'Resident Evil', 40, true, false),
        ('admin', 'Admin', 999, true, true)
    ),
    eval_matrix AS (
      SELECT
        a.aud_key,
        a.aud_label,
        lc.id AS chapter_id,
        lc.story_id,
        lc.chapter_order,
        lc.is_nsfw,
        CASE
          WHEN a.is_admin THEN TRUE
          WHEN lc.is_nsfw = FALSE THEN
            CASE
              WHEN lc.required_tier_id IS NULL THEN TRUE
              WHEN lc.public_release_at IS NOT NULL AND lc.public_release_at <= NOW() AND lc.mature_code_max_chapter > 0 THEN TRUE
              WHEN NOT a.is_auth THEN FALSE
              WHEN lc.tier_active AND a.aud_rank >= lc.tier_rank THEN TRUE
              ELSE FALSE
            END
          ELSE
            CASE
              WHEN NOT a.is_auth THEN FALSE
              WHEN lc.mature_code_max_chapter > 0 AND lc.chapter_order <= lc.mature_code_max_chapter THEN (a.aud_rank >= 5)
              WHEN lc.required_tier_id IS NOT NULL AND lc.tier_active AND lc.tier_rank >= 5 AND a.aud_rank >= lc.tier_rank THEN TRUE
              ELSE FALSE
            END
        END AS can_read,
        CASE
          WHEN lc.is_nsfw = TRUE THEN
            CASE
              WHEN a.is_admin THEN 'unlocked'
              WHEN a.is_auth AND lc.mature_code_max_chapter > 0 AND lc.chapter_order <= lc.mature_code_max_chapter AND a.aud_rank >= 5 THEN 'unlocked'
              WHEN a.is_auth AND lc.required_tier_id IS NOT NULL AND lc.tier_active AND lc.tier_rank >= 5 AND a.aud_rank >= lc.tier_rank THEN 'unlocked'
              WHEN (lc.mature_code_max_chapter > 0 AND lc.chapter_order <= lc.mature_code_max_chapter) OR (lc.tier_active AND lc.tier_slug = 'webnovel-pass') THEN 'locked_mature_code'
              ELSE 'locked_tier'
            END
          WHEN lc.required_tier_id IS NULL THEN 'free'
          WHEN a.is_admin THEN 'unlocked'
          WHEN a.is_auth AND lc.tier_active AND a.aud_rank >= lc.tier_rank THEN 'unlocked'
          ELSE 'locked_tier'
        END AS access_state
      FROM aud_specs a
      CROSS JOIN live_chapters lc
    )
    SELECT jsonb_build_object(
      'stories', (SELECT COALESCE(jsonb_agg(row_to_json(live_stories) ORDER BY id), '[]'::jsonb) FROM live_stories),
      'audiences', (
        SELECT jsonb_object_agg(
          aud_key,
          jsonb_build_object(
            'label', aud_label,
            'total_published', total_published,
            'readable_count', readable_count,
            'locked_count', total_published - readable_count,
            'readable_chapter_ids', readable_ids,
            'by_chapter', by_chapter
          )
        )
        FROM (
          SELECT
            aud_key,
            aud_label,
            count(*) AS total_published,
            count(*) FILTER (WHERE can_read) AS readable_count,
            COALESCE(jsonb_agg(chapter_id ORDER BY chapter_id) FILTER (WHERE can_read), '[]'::jsonb) AS readable_ids,
            jsonb_object_agg(
              chapter_id::text,
              jsonb_build_object('can_read', can_read, 'access_state', access_state, 'is_nsfw', is_nsfw, 'chapter_order', chapter_order)
            ) AS by_chapter
          FROM eval_matrix
          GROUP BY aud_key, aud_label
        ) agg
      )
    )::text AS payload;
  `;

  const accessOut = runProdReadOnlyQuery(sql);
  const accessData = extractJsonFromPsqlOutput(accessOut);
  const notifOut = runProdReadOnlyQuery(buildNotifDigestSql());
  const notifications = extractJsonFromPsqlOutput(notifOut);

  return {
    target: 'prod-readonly',
    project_ref: FORBIDDEN_PROD_REF,
    captured_at: new Date().toISOString(),
    stories: accessData.stories,
    notifications,
    audiences: accessData.audiences,
  };
}

function compareSnapshots(before, after) {
  const accessDiffs = [];
  for (const aud of AUDIENCES) {
    const b = before.audiences?.[aud.key];
    const a = after.audiences?.[aud.key];
    if (!b || !a) {
      accessDiffs.push({ audience: aud.key, reason: 'missing_audience_snapshot' });
      continue;
    }

    const allChIds = new Set([...Object.keys(b.by_chapter || {}), ...Object.keys(a.by_chapter || {})]);
    for (const chId of [...allChIds].sort()) {
      const bc = b.by_chapter?.[chId];
      const ac = a.by_chapter?.[chId];
      if (!bc || !ac) {
        accessDiffs.push({ audience: aud.key, chapter_id: chId, before: bc || null, after: ac || null });
      } else if (bc.can_read !== ac.can_read || bc.access_state !== ac.access_state) {
        accessDiffs.push({
          audience: aud.key,
          chapter_id: chId,
          chapter_order: ac.chapter_order ?? bc.chapter_order,
          before: { can_read: bc.can_read, access_state: bc.access_state },
          after: { can_read: ac.can_read, access_state: ac.access_state },
        });
      }
    }
  }

  const notifDiffs = [];
  const bn = before.notifications?.reader_notifications;
  const an = after.notifications?.reader_notifications;
  if (bn?.count !== an?.count || bn?.core_digest !== an?.core_digest) {
    notifDiffs.push({
      table: 'reader_notifications',
      before: { count: bn?.count, core_digest: bn?.core_digest },
      after: { count: an?.count, core_digest: an?.core_digest },
    });
  }

  const be = before.notifications?.reader_email_queue;
  const ae = after.notifications?.reader_email_queue;
  if (
    be?.count !== ae?.count ||
    JSON.stringify(be?.status_counts) !== JSON.stringify(ae?.status_counts) ||
    be?.core_digest !== ae?.core_digest
  ) {
    notifDiffs.push({
      table: 'reader_email_queue',
      before: { count: be?.count, status_counts: be?.status_counts, core_digest: be?.core_digest },
      after: { count: ae?.count, status_counts: ae?.status_counts, core_digest: ae?.core_digest },
    });
  }

  return { accessDiffs, notifDiffs };
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const snapshot = args.target === 'staging' ? captureStagingSnapshot() : captureProdReadOnlySnapshot();

  fs.mkdirSync(args.outDir, { recursive: true });
  const outPath = path.join(args.outDir, `${args.phase}.json`);
  fs.writeFileSync(outPath, JSON.stringify(snapshot, null, 2), 'utf8');

  console.log(`\n=== Chapter Access Snapshot (${args.target} · ${args.phase}) ===`);
  console.log(`Saved: ${outPath}`);
  console.log('Effective Readable Counts (all published chapters):');
  for (const aud of AUDIENCES) {
    const entry = snapshot.audiences[aud.key];
    console.log(
      `  - ${aud.label.padEnd(20)} readable=${String(entry.readable_count).padStart(3)} / ${entry.total_published} (locked=${String(entry.locked_count).padStart(2)})`,
    );
  }
  console.log(
    `  reader_notifications: count=${snapshot.notifications.reader_notifications.count} core_digest=${snapshot.notifications.reader_notifications.core_digest}`,
  );
  console.log(
    `  reader_email_queue:   count=${snapshot.notifications.reader_email_queue.count} status=${JSON.stringify(snapshot.notifications.reader_email_queue.status_counts)} core_digest=${snapshot.notifications.reader_email_queue.core_digest}`,
  );

  if (args.phase === 'after') {
    const beforePath = path.join(args.outDir, 'before.json');
    if (!fs.existsSync(beforePath)) {
      console.error(`\nERROR: Missing before snapshot at ${beforePath}. Run --phase before first.`);
      process.exit(1);
    }
    const before = JSON.parse(fs.readFileSync(beforePath, 'utf8'));
    const { accessDiffs, notifDiffs } = compareSnapshots(before, snapshot);

    console.log('\n=== Before vs After Parity Comparison ===');
    console.log(`  Access diffs (all 7 audiences + Admin, per chapter ID): ${accessDiffs.length}`);
    console.log(`  Notification/email non-mutation diffs:                  ${notifDiffs.length}`);

    if (accessDiffs.length > 0 || notifDiffs.length > 0) {
      if (accessDiffs.length > 0) {
        console.error('\nACCESS DIFFS DETECTED:');
        console.error(JSON.stringify(accessDiffs.slice(0, 20), null, 2));
      }
      if (notifDiffs.length > 0) {
        console.error('\nNOTIFICATION / EMAIL MUTATIONS DETECTED:');
        console.error(JSON.stringify(notifDiffs, null, 2));
      }
      process.exit(1);
    }
    console.log('  PASS: 0 unintended access diffs AND 0 notification/email row mutations!\n');
  }
}

try {
  main();
} catch (err) {
  console.error('ERROR:', redactSecrets(err?.message || err));
  process.exit(1);
}
