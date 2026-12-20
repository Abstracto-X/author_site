#!/usr/bin/env node
/**
 * Read-Only Step 7 Historical Cleanup Cohort Verifier & SQL Generator.
 *
 * Strictly READ-ONLY against production DB (via scripts/database/query-ai-db.ps1)
 * and Patreon V2 API (reusing audited fetchCampaignRoster + evaluatePatreonEligibility).
 *
 * Performs TWO fresh full live Patreon V2 API scans, reconciles EVERY current effective
 * active Patreon entitlement row against live Patreon evidence, preserves excluded
 * admin/test accounts and any currently entitled paying patrons, and writes the exact
 * owner-executed SQL statement outside Git & OneDrive:
 *   %LOCALAPPDATA%\EvilArchive\step7-historical-cleanup.sql
 *
 * Zero PII, zero tokens, zero production mutations.
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import {
  fetchCampaignRoster,
  evaluatePatreonEligibility,
} from '../../supabase/functions/patreon-reconcile-readonly/reconcile-core.mjs';

const CAMPAIGN_ID = '16299373';
const GRACE_DAYS = 14;

function queryAiDbJson(sql) {
  const wrapped = `SELECT COALESCE(json_agg(row_to_json(t)), '[]'::json)::text FROM (${sql}) t;`;
  const raw = execFileSync(
    'powershell',
    ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'scripts/database/query-ai-db.ps1', '-Query', wrapped],
    { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] },
  );
  // Extract the JSON array line from psql aligned table output
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const jsonLine = lines.find((l) => l.startsWith('[') && l.endsWith(']'));
  if (!jsonLine) {
    throw new Error('Failed to parse JSON array from query-ai-db.ps1 output');
  }
  return JSON.parse(jsonLine);
}

function assertSafeOutputPath(targetPath) {
  const full = path.resolve(targetPath);
  const norm = full.toLowerCase();
  const repoNorm = process.cwd().toLowerCase();
  if (norm.startsWith(repoNorm + path.sep) || norm === repoNorm) {
    throw new Error(`REFUSED: output path must be outside Git repository (${full})`);
  }
  if (/(^|\\)onedrive(\b|\\)/i.test(norm)) {
    throw new Error(`REFUSED: output path must be outside OneDrive (${full})`);
  }
  return full;
}

async function main() {
  const token = String(process.env.PATREON_CREATOR_TOKEN_TMP || '').trim();
  if (!token) {
    throw new Error('Missing PATREON_CREATOR_TOKEN_TMP in memory (run via deploy-phase4-prod-stage-a.ps1 -Action PrepareStep7)');
  }

  const defaultOut = path.join(process.env.LOCALAPPDATA || '', 'EvilArchive', 'step7-historical-cleanup.sql');
  const outPath = assertSafeOutputPath(process.argv[2] || defaultOut);

  console.log('1/4 Reading current active Patreon mappings and effective Patreon entitlements (read-only)...');
  const mappings = queryAiDbJson(`
    SELECT m.provider_tier_id, m.tier_id, t.slug AS tier_slug, t.name AS tier_name, t.tier_rank
    FROM public.provider_tier_mappings m
    JOIN public.reader_access_tiers t ON t.id = m.tier_id
    WHERE m.provider = 'patreon' AND m.is_active = true AND t.is_active = true
    ORDER BY t.tier_rank ASC
  `);
  if (!mappings.length) throw new Error('No active Patreon tier mappings found');

  const rows = queryAiDbJson(`
    SELECT
      e.id AS entitlement_id,
      e.user_id,
      e.tier_id,
      e.source,
      e.valid_until,
      e.updated_at::text AS updated_at_exact,
      pc.provider_user_id,
      (pc.id IS NOT NULL AND pc.status = 'active') AS has_active_link,
      (p.role = 'admin' OR o.user_id IS NOT NULL) AS is_excluded,
      (p.role = 'admin') AS is_admin,
      (o.user_id IS NOT NULL) AS has_override
    FROM public.user_entitlements e
    LEFT JOIN public.provider_connections pc
      ON pc.user_id = e.user_id AND pc.provider = 'patreon'
    LEFT JOIN public.profiles p ON p.id = e.user_id
    LEFT JOIN public.writer_test_account_tier_override o ON o.user_id = e.user_id
    WHERE e.provider = 'patreon'
      AND e.status = 'active'
      AND (e.valid_until IS NULL OR e.valid_until > now())
    ORDER BY e.user_id ASC
  `);

  console.log(`    Loaded ${mappings.length} active Patreon tier mappings and ${rows.length} effective active Patreon rows.`);

  console.log('2/4 Running fresh Patreon V2 API scan Pass 1...');
  const roster1 = await fetchCampaignRoster({ campaignId: CAMPAIGN_ID, creatorAccessToken: token, pageSize: 100 });
  if (!roster1.ok) {
    throw new Error(`Patreon Pass 1 failed: ${roster1.error?.code || 'unknown'}`);
  }
  console.log(`    Pass 1 complete: ${roster1.members.length} members across ${roster1.telemetry.pages} pages (${roster1.telemetry.duration_ms}ms).`);

  console.log('3/4 Running fresh Patreon V2 API scan Pass 2 (two-pass confirmation)...');
  const roster2 = await fetchCampaignRoster({ campaignId: CAMPAIGN_ID, creatorAccessToken: token, pageSize: 100 });
  if (!roster2.ok) {
    throw new Error(`Patreon Pass 2 failed: ${roster2.error?.code || 'unknown'}`);
  }
  console.log(`    Pass 2 complete: ${roster2.members.length} members across ${roster2.telemetry.pages} pages (${roster2.telemetry.duration_ms}ms).`);

  const byId1 = new Map(roster1.members.map((m) => [String(m.provider_user_id), m]));
  const byId2 = new Map(roster2.members.map((m) => [String(m.provider_user_id), m]));
  const freeSet1 = new Set(roster1.free_tier_ids || []);
  const freeSet2 = new Set(roster2.free_tier_ids || []);

  const graceCutoffIso = new Date(Date.now() + GRACE_DAYS * 86400_000).toISOString();

  const operations = [];
  const summary = {
    total_effective_active_patreon_rows: rows.length,
    excluded_preserved: 0,
    entitled_paying_preserved: 0,
    entitled_paying_with_null_cutoff_preserved: 0,
    two_pass_confirmed_revoke_total: 0,
    two_pass_confirmed_revoke_from_null: 0,
    two_pass_confirmed_revoke_from_finite: 0,
    two_pass_confirmed_revoke_unlinked: 0,
    bound_unknown_14d_total: 0,
    already_finite_unknown_preserved: 0,
    flipped_between_passes_held: 0,
    revoke_reasons: {},
    unknown_reasons: {},
  };

  for (const row of rows) {
    if (row.is_excluded) {
      summary.excluded_preserved += 1;
      continue;
    }

    const isNullCutoff = row.valid_until === null || row.valid_until === undefined;
    const pid = row.has_active_link && row.provider_user_id ? String(row.provider_user_id).trim() : null;

    const e1 = pid
      ? evaluatePatreonEligibility(byId1.get(pid) || null, mappings, freeSet1, roster1.finished_at)
      : { state: 'unknown', reason: 'unlinked_connection', observed_at: roster1.finished_at };
    const e2 = pid
      ? evaluatePatreonEligibility(byId2.get(pid) || null, mappings, freeSet2, roster2.finished_at)
      : { state: 'unknown', reason: 'unlinked_connection', observed_at: roster2.finished_at };

    // Never revoke or bound anyone currently entitled on either pass!
    if (e1.state === 'entitled' || e2.state === 'entitled') {
      summary.entitled_paying_preserved += 1;
      if (isNullCutoff) summary.entitled_paying_with_null_cutoff_preserved += 1;
      continue;
    }

    // Two-pass confirmed expired/not_entitled -> revoke
    if (e1.state === 'not_entitled' && e2.state === 'not_entitled') {
      summary.two_pass_confirmed_revoke_total += 1;
      if (isNullCutoff) summary.two_pass_confirmed_revoke_from_null += 1;
      else summary.two_pass_confirmed_revoke_from_finite += 1;
      if (!pid) summary.two_pass_confirmed_revoke_unlinked += 1;

      const rKey = `${e1.reason || 'not_entitled'}`;
      summary.revoke_reasons[rKey] = (summary.revoke_reasons[rKey] || 0) + 1;

      operations.push({
        action: 'revoke',
        user_id: row.user_id,
        ...(pid ? { provider_user_id: pid } : { allow_unlinked: true }),
        expected_updated_at: row.updated_at_exact,
      });
      continue;
    }

    // Disagreed between passes (e.g., not_entitled <-> unknown) -> hold safely, never revoke
    if (e1.state !== e2.state) {
      summary.flipped_between_passes_held += 1;
      continue;
    }

    // Both passes strictly 'unknown'
    const uKey = `${e1.reason || 'unknown'}`;
    summary.unknown_reasons[uKey] = (summary.unknown_reasons[uKey] || 0) + 1;

    if (isNullCutoff) {
      summary.bound_unknown_14d_total += 1;
      operations.push({
        action: 'bound_unknown',
        user_id: row.user_id,
        ...(pid ? { provider_user_id: pid } : { allow_unlinked: true }),
        expected_updated_at: row.updated_at_exact,
        valid_until: graceCutoffIso,
      });
    } else {
      summary.already_finite_unknown_preserved += 1;
    }
  }

  console.log('4/4 Writing ready-to-execute owner SQL file (outside Git & OneDrive)...');
  const opsJson = JSON.stringify(operations);
  const sqlContent = [
    '-- Owner-executed Step 7 Historical Cleanup Cohort',
    `-- Generated at: ${new Date().toISOString()}`,
    `-- Two-pass live Patreon V2 API verified against campaign ${CAMPAIGN_ID}`,
    `-- Operations: ${summary.two_pass_confirmed_revoke_total} revoke + ${summary.bound_unknown_14d_total} bound_unknown (${GRACE_DAYS}d grace cutoff ${graceCutoffIso})`,
    `-- Preserved: ${summary.entitled_paying_preserved} entitled paying, ${summary.excluded_preserved} excluded admin/test, ${summary.already_finite_unknown_preserved} already-finite unknown, ${summary.flipped_between_passes_held} flipped-held`,
    '',
    'SELECT public.patreon_reconciler_apply_historical_cleanup_cohort(',
    `  $cohort$${opsJson}$cohort$::jsonb,`,
    "  'owner_historical_cleanup_20261219'",
    ');',
    '',
  ].join('\n');

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, sqlContent, 'utf8');

  console.log('\n=== Step 7 Fresh Two-Pass Verification Summary (Zero PII) ===');
  console.log(JSON.stringify(summary, null, 2));
  console.log(`\nOwner SQL written to: ${outPath}`);
}

main().catch((err) => {
  console.error('PREPARE_STEP7_FAILED:', err?.message || err);
  process.exit(1);
});
