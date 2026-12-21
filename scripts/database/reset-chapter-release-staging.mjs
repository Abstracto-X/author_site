#!/usr/bin/env node
/**
 * Phase 0 Chapter Release Staging Scenario Reset Runner
 *
 * TRIPLE HARD-GUARD:
 *   1. Hard-refuses production project ref (cqgrulawpwkrdvxagzez) and requires exact hrhoaodazzctmzuhsicp.
 *   2. Verifies public.staging_environment_marker (project_ref = 'hrhoaodazzctmzuhsicp') inside the transaction.
 *   3. Scopes ALL deletes strictly via public.staging_fixture_registry so ONLY fixture-owned
 *      synthetic stories, chapters, policies, keys, notifications, email-queue rows, and
 *      @staging.invalid non-Patreon entitlements are touched.
 *      NEVER touches @example.invalid Patreon users, Patreon entitlements, provider_connections,
 *      provider_tier_mappings, or patreon_reconciler_*.
 *
 * Usage:
 *   node scripts/database/reset-chapter-release-staging.mjs --list
 *   node scripts/database/reset-chapter-release-staging.mjs --scenario current-prod-baseline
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

const PRIMARY_STORY_ID = '22222222-2222-4222-8222-222222222201';
const LEGACY_MEMBER_KEY_ID = '44444444-4444-4444-8444-444444444401';
const DEMO_PASS_KEY_ID = '44444444-4444-4444-8444-444444444402';

// Exact production chapter_order gaps (13 missing integers from combined multi-chapters)
const PROD_MISSING_ORDERS = new Set([19, 20, 30, 33, 39, 41, 45, 46, 61, 63, 70, 71, 78]);
// Exact 21 Licker-stored NSFW chapters <= 93 on production
const PROD_LICKER_NSFW_LTE_93 = new Set([
  24, 26, 27, 28, 29, 34, 38, 40, 42, 43, 44, 52, 58, 64, 68, 69, 73, 75, 79, 80, 81,
]);

function deterministicChapterId(scenarioCode, order, tieIdx = 0) {
  const sc = String(scenarioCode).padStart(4, '0').slice(-4);
  const ord = String(order).padStart(6, '0').slice(-6);
  const tie = String(tieIdx).padStart(2, '0').slice(-2);
  return `33333333-${sc}-4000-8000-0000${ord}${tie}`;
}

function makeChapter(scenarioCode, opts) {
  const {
    order,
    tieIdx = 0,
    title = `Chapter ${order}: Synthetic Fixture`,
    isNsfw = false,
    tierSlug = null,
    isPublished = true,
    releaseBehavior = 'standard',
    displayNumber = undefined,
    createdOffsetMinutes = order * 10 + tieIdx,
  } = opts;
  const label = isNsfw ? 'Mature (18+) synthetic fixture prose.' : 'Regular synthetic fixture prose.';
  return {
    id: deterministicChapterId(scenarioCode, order, tieIdx),
    order,
    displayNumber: displayNumber === undefined ? String(order) : displayNumber,
    releaseBehavior,
    title,
    isNsfw,
    tierSlug,
    isPublished,
    wordCount: 1200 + (order % 17) * 50,
    previewText: isNsfw ? null : `Synthetic preview for ${title}.`,
    content: `<p>${title}</p><p>${label} Deterministic staging row for order ${order} (tie ${tieIdx}).</p>`,
    createdOffsetMinutes,
  };
}

function buildCurrentProdBaseline() {
  const chapters = [];
  const sc = 1;
  for (let ord = 1; ord <= 107; ord++) {
    if (PROD_MISSING_ORDERS.has(ord)) continue;

    if (ord === 31) {
      // Duplicate chapter_order = 31 (two distinct published SFW rows)
      chapters.push(
        makeChapter(sc, {
          order: 31,
          tieIdx: 0,
          title: 'Chapter 31: Synthetic Revelations (Duplicate A)',
          isNsfw: false,
          tierSlug: null,
          createdOffsetMinutes: 310,
        }),
      );
      chapters.push(
        makeChapter(sc, {
          order: 31,
          tieIdx: 1,
          title: 'Chapter 32: Synthetic Order-31 Tie (Duplicate B)',
          isNsfw: false,
          tierSlug: null,
          createdOffsetMinutes: 315,
        }),
      );
      continue;
    }

    if (ord === 74) {
      chapters.push(
        makeChapter(sc, {
          order: 74,
          title: '[NON CANON] Chapter 74: Synthetic Nemesis Bonus',
          isNsfw: true,
          tierSlug: 'resident-nemesis',
        }),
      );
      continue;
    }

    if (ord === 93) {
      chapters.push(
        makeChapter(sc, {
          order: 93,
          title: 'Chapter 93: Synthetic Cutoff Boundary (NULL-stored NSFW)',
          isNsfw: true,
          tierSlug: null,
        }),
      );
      continue;
    }

    if (PROD_LICKER_NSFW_LTE_93.has(ord)) {
      chapters.push(
        makeChapter(sc, {
          order: ord,
          title: `Chapter ${ord}: Synthetic Mature (Licker-stored <= 93)`,
          isNsfw: true,
          tierSlug: 'resident-licker',
        }),
      );
      continue;
    }

    if (ord <= 94) {
      chapters.push(
        makeChapter(sc, {
          order: ord,
          title: `Chapter ${ord}: Synthetic Public Story Chapter`,
          isNsfw: false,
          tierSlug: null,
        }),
      );
      continue;
    }

    if (ord >= 95 && ord <= 100) {
      // Prod parity: 95-96 SFW, 97-100 NSFW (all Licker)
      const isNsfw = ord >= 97;
      chapters.push(
        makeChapter(sc, {
          order: ord,
          title: `Chapter ${ord}: Synthetic Licker ${isNsfw ? 'Mature' : 'Regular'}`,
          isNsfw,
          tierSlug: 'resident-licker',
        }),
      );
      continue;
    }

    if (ord >= 101 && ord <= 103) {
      // Prod parity: 101-102 NSFW, 103 SFW (all Tyrant)
      const isNsfw = ord <= 102;
      chapters.push(
        makeChapter(sc, {
          order: ord,
          title: `Chapter ${ord}: Synthetic Tyrant ${isNsfw ? 'Mature' : 'Regular'}`,
          isNsfw,
          tierSlug: 'resident-tyrant',
        }),
      );
      continue;
    }

    if (ord >= 104 && ord <= 106) {
      chapters.push(
        makeChapter(sc, {
          order: ord,
          title: `Chapter ${ord}: Synthetic Nemesis Chapter`,
          isNsfw: false,
          tierSlug: 'resident-nemesis',
        }),
      );
      continue;
    }

    if (ord === 107) {
      chapters.push(
        makeChapter(sc, {
          order: 107,
          title: 'Chapter 107: Synthetic Evil Surplus',
          isNsfw: false,
          tierSlug: 'resident-evil',
        }),
      );
    }
  }

  // Plus 1 draft Ch 108
  chapters.push(
    makeChapter(sc, {
      order: 108,
      title: 'Chapter 108: Synthetic Next Draft',
      isNsfw: false,
      tierSlug: 'resident-evil',
      isPublished: false,
    }),
  );

  return {
    matureCodeMaxChapter: 93,
    storyTitle: '[STAGING] Resident Evil: Prod-Baseline Fixture',
    policyWindows: [
      { tierSlug: 'resident-nemesis', count: 3 },
      { tierSlug: 'resident-tyrant', count: 3 },
      { tierSlug: 'resident-licker', count: 6 },
    ],
    chapters,
    seedNotifications: false,
  };
}

function buildVariableWidths() {
  const sc = 2;
  const chapters = [];
  for (let ord = 1; ord <= 108; ord++) {
    let tierSlug = null;
    if (ord >= 96 && ord <= 101) tierSlug = 'resident-licker';
    else if (ord >= 102 && ord <= 103) tierSlug = 'resident-tyrant';
    else if (ord >= 104 && ord <= 105) tierSlug = 'resident-nemesis';
    else if (ord >= 106 && ord <= 108) tierSlug = 'resident-evil';
    chapters.push(makeChapter(sc, { order: ord, tierSlug, isNsfw: false }));
  }
  chapters.push(makeChapter(sc, { order: 109, title: 'Chapter 109: Variable-Width Draft', tierSlug: 'resident-evil', isPublished: false }));
  return {
    matureCodeMaxChapter: 0,
    storyTitle: '[STAGING] Variable Widths (6/2/2/3)',
    policyWindows: [
      { tierSlug: 'resident-nemesis', count: 3 },
      { tierSlug: 'resident-tyrant', count: 3 },
      { tierSlug: 'resident-licker', count: 6 },
    ],
    chapters,
    seedNotifications: false,
  };
}

function buildOverlappingMulti() {
  const sc = 3;
  const chapters = [];
  for (let ord = 1; ord <= 108; ord++) {
    let tierSlug = null;
    let isNsfw = false;
    if (ord >= 96 && ord <= 101) {
      tierSlug = 'resident-licker';
      isNsfw = ord === 98;
    } else if (ord >= 102 && ord <= 103) {
      tierSlug = 'resident-tyrant';
    } else if (ord >= 104 && ord <= 105) {
      tierSlug = 'resident-nemesis';
      isNsfw = ord === 104;
    } else if (ord >= 106 && ord <= 108) {
      tierSlug = 'resident-evil';
    }
    chapters.push(
      makeChapter(sc, {
        order: ord,
        tierSlug,
        isNsfw,
        title: `Chapter ${ord}: Overlap ${tierSlug || 'Public'}${isNsfw ? ' (18+)' : ''}`,
      }),
    );
  }
  return {
    matureCodeMaxChapter: 0,
    storyTitle: '[STAGING] Overlapping Multi-Release (6/2/2/3 for +3 === 3x+1)',
    policyWindows: [
      { tierSlug: 'resident-nemesis', count: 3 },
      { tierSlug: 'resident-tyrant', count: 3 },
      { tierSlug: 'resident-licker', count: 6 },
    ],
    chapters,
    seedNotifications: false,
  };
}

function buildEmptyIntermediate() {
  const sc = 4;
  const chapters = [];
  for (let ord = 1; ord <= 108; ord++) {
    let tierSlug = null;
    if (ord >= 96 && ord <= 101) tierSlug = 'resident-licker';
    else if (ord >= 102 && ord <= 105) tierSlug = 'resident-tyrant';
    // Zero chapters exclusively at resident-nemesis (Tyrant === Nemesis = 105)
    else if (ord >= 106 && ord <= 108) tierSlug = 'resident-evil';
    chapters.push(makeChapter(sc, { order: ord, tierSlug, isNsfw: false }));
  }
  chapters.push(makeChapter(sc, { order: 109, title: 'Chapter 109: Zero-Width Draft', tierSlug: 'resident-evil', isPublished: false }));
  return {
    matureCodeMaxChapter: 0,
    storyTitle: '[STAGING] Empty Intermediate Tier (Tyrant === Nemesis)',
    policyWindows: [
      { tierSlug: 'resident-nemesis', count: 3 },
      { tierSlug: 'resident-tyrant', count: 3 },
      { tierSlug: 'resident-licker', count: 6 },
    ],
    chapters,
    seedNotifications: false,
  };
}

function buildInsufficientSurplus() {
  const sc = 5;
  const chapters = [];
  for (let ord = 1; ord <= 108; ord++) {
    let tierSlug = null;
    if (ord >= 95 && ord <= 100) tierSlug = 'resident-licker';
    else if (ord >= 101 && ord <= 103) tierSlug = 'resident-tyrant';
    else if (ord >= 104 && ord <= 107) tierSlug = 'resident-nemesis';
    else if (ord === 108) tierSlug = 'resident-evil';
    chapters.push(makeChapter(sc, { order: ord, tierSlug, isNsfw: false }));
  }
  chapters.push(makeChapter(sc, { order: 109, title: 'Chapter 109: Surplus-1 Draft', tierSlug: 'resident-evil', isPublished: false }));
  return {
    matureCodeMaxChapter: 0,
    storyTitle: '[STAGING] Insufficient Surplus (Evil = 1)',
    policyWindows: [
      { tierSlug: 'resident-nemesis', count: 3 },
      { tierSlug: 'resident-tyrant', count: 3 },
      { tierSlug: 'resident-licker', count: 6 },
    ],
    chapters,
    seedNotifications: false,
  };
}

function buildMatureProgression() {
  const sc = 6;
  const chapters = [];
  const matureUnderCutoff = new Set([20, 40, 60, 80, 90]);
  const matureAboveCutoff = new Set([95, 97, 99, 102, 103, 104, 106, 107, 109]);

  for (let ord = 1; ord <= 109; ord++) {
    let tierSlug = null;
    let isNsfw = false;
    if (matureUnderCutoff.has(ord)) {
      isNsfw = true;
      tierSlug = 'resident-licker';
    } else if (ord >= 95 && ord <= 100) {
      tierSlug = 'resident-licker';
      isNsfw = matureAboveCutoff.has(ord);
    } else if (ord >= 101 && ord <= 103) {
      tierSlug = 'resident-tyrant';
      isNsfw = matureAboveCutoff.has(ord);
    } else if (ord >= 104 && ord <= 106) {
      tierSlug = 'resident-nemesis';
      isNsfw = matureAboveCutoff.has(ord);
    } else if (ord >= 107 && ord <= 109) {
      tierSlug = 'resident-evil';
      isNsfw = matureAboveCutoff.has(ord);
    }
    chapters.push(
      makeChapter(sc, {
        order: ord,
        tierSlug,
        isNsfw,
        title: `Chapter ${ord}: ${isNsfw ? 'Mature (18+)' : 'Regular'} Progression`,
      }),
    );
  }
  chapters.push(
    makeChapter(sc, {
      order: 110,
      title: 'Chapter 110: Mature Draft (Evil)',
      isNsfw: true,
      tierSlug: 'resident-evil',
      isPublished: false,
    }),
  );
  return {
    matureCodeMaxChapter: 90,
    storyTitle: '[STAGING] Mature Progression Across All Paid Tiers',
    policyWindows: [
      { tierSlug: 'resident-nemesis', count: 3 },
      { tierSlug: 'resident-tyrant', count: 3 },
      { tierSlug: 'resident-licker', count: 6 },
    ],
    chapters,
    seedNotifications: false,
  };
}

function buildFixedExceptions() {
  const sc = 7;
  const chapters = [];
  for (let ord = 1; ord <= 108; ord++) {
    if (ord === 74) {
      chapters.push(
        makeChapter(sc, {
          order: 74,
          title: '[NON CANON] Chapter 74: Fixed Nemesis Bonus Exception',
          isNsfw: true,
          tierSlug: 'resident-nemesis',
          releaseBehavior: 'fixed_audience',
        }),
      );
      continue;
    }
    if (ord === 85) {
      chapters.push(
        makeChapter(sc, {
          order: 85,
          title: 'Chapter 85: Mid-Story Unpublished Draft Gap',
          isNsfw: false,
          tierSlug: null,
          isPublished: false,
        }),
      );
      continue;
    }
    let tierSlug = null;
    if (ord >= 95 && ord <= 100) tierSlug = 'resident-licker';
    else if (ord >= 101 && ord <= 103) tierSlug = 'resident-tyrant';
    else if (ord >= 104 && ord <= 106) tierSlug = 'resident-nemesis';
    else if (ord >= 107 && ord <= 108) tierSlug = 'resident-evil';
    chapters.push(makeChapter(sc, { order: ord, tierSlug, isNsfw: false }));
  }
  chapters.push(makeChapter(sc, { order: 109, title: 'Chapter 109: Tail Draft', tierSlug: 'resident-evil', isPublished: false }));
  return {
    matureCodeMaxChapter: 93,
    storyTitle: '[STAGING] Fixed Exceptions (Ch 74 Bonus + Ch 85 Mid-Story Draft Gap)',
    policyWindows: [
      { tierSlug: 'resident-nemesis', count: 3 },
      { tierSlug: 'resident-tyrant', count: 3 },
      { tierSlug: 'resident-licker', count: 6 },
    ],
    chapters,
    seedNotifications: false,
  };
}

function buildDuplicateAndArrangement() {
  const sc = 8;
  const chapters = [];
  // Orders 1..30 public SFW
  for (let ord = 1; ord <= 30; ord++) {
    chapters.push(makeChapter(sc, { order: ord, title: `Chapter ${ord}: Arrangement Baseline`, tierSlug: null, isNsfw: false }));
  }
  // Duplicate order 31 (two distinct published rows)
  chapters.push(
    makeChapter(sc, {
      order: 31,
      tieIdx: 0,
      title: 'Chapter 31: Duplicate Alpha (Earlier)',
      tierSlug: null,
      isNsfw: false,
      createdOffsetMinutes: 310,
    }),
  );
  chapters.push(
    makeChapter(sc, {
      order: 31,
      tieIdx: 1,
      title: 'Chapter 31: Duplicate Beta (Later)',
      tierSlug: null,
      isNsfw: false,
      createdOffsetMinutes: 315,
    }),
  );
  // Interlude insertion target neighbors 32..35
  for (let ord = 32; ord <= 35; ord++) {
    chapters.push(makeChapter(sc, { order: ord, title: `Chapter ${ord}: Interlude Neighbor`, tierSlug: null, isNsfw: false }));
  }
  // Consecutive draft group 40..42 for multi-select Move Together
  for (let ord = 40; ord <= 42; ord++) {
    chapters.push(
      makeChapter(sc, {
        order: ord,
        title: `Draft ${ord}: Multi-Select Group Member`,
        tierSlug: 'resident-evil',
        isNsfw: false,
        isPublished: false,
      }),
    );
  }
  // Cross-tier reorder setup 50..60 (3 per tier + 2 Evil, with 1 NSFW per tier)
  const crossTierSpecs = [
    [50, 'resident-licker', false],
    [51, 'resident-licker', true],
    [52, 'resident-licker', false],
    [53, 'resident-tyrant', false],
    [54, 'resident-tyrant', true],
    [55, 'resident-tyrant', false],
    [56, 'resident-nemesis', false],
    [57, 'resident-nemesis', true],
    [58, 'resident-nemesis', false],
    [59, 'resident-evil', false],
    [60, 'resident-evil', true],
  ];
  for (const [ord, tierSlug, isNsfw] of crossTierSpecs) {
    chapters.push(
      makeChapter(sc, {
        order: ord,
        title: `Chapter ${ord}: Cross-Tier ${tierSlug}${isNsfw ? ' (18+)' : ''}`,
        tierSlug,
        isNsfw,
      }),
    );
  }
  return {
    matureCodeMaxChapter: 0,
    storyTitle: '[STAGING] Duplicate Order 31 & Arrangement Fixture',
    policyWindows: [
      { tierSlug: 'resident-nemesis', count: 3 },
      { tierSlug: 'resident-tyrant', count: 3 },
      { tierSlug: 'resident-licker', count: 6 },
    ],
    chapters,
    seedNotifications: false,
  };
}

function buildScheduledConflicts() {
  const sc = 9;
  const chapters = [];
  for (let ord = 1; ord <= 110; ord++) {
    let tierSlug = null;
    if (ord >= 95 && ord <= 100) tierSlug = 'resident-licker';
    else if (ord >= 101 && ord <= 103) tierSlug = 'resident-tyrant';
    else if (ord >= 104 && ord <= 106) tierSlug = 'resident-nemesis';
    else if (ord >= 107 && ord <= 110) tierSlug = 'resident-evil';
    chapters.push(makeChapter(sc, { order: ord, tierSlug, isNsfw: ord === 108 }));
  }
  for (let ord = 111; ord <= 113; ord++) {
    chapters.push(
      makeChapter(sc, {
        order: ord,
        title: `Chapter ${ord}: Scheduled Draft Candidate`,
        tierSlug: 'resident-evil',
        isNsfw: false,
        isPublished: false,
      }),
    );
  }
  return {
    matureCodeMaxChapter: 0,
    storyTitle: '[STAGING] Scheduled Releases & Conflict Fixture',
    policyWindows: [
      { tierSlug: 'resident-nemesis', count: 3 },
      { tierSlug: 'resident-tyrant', count: 3 },
      { tierSlug: 'resident-licker', count: 6 },
    ],
    chapters,
    seedNotifications: false,
  };
}

function buildUnpublishAndNotifications() {
  const sc = 10;
  const chapters = [];
  for (let ord = 1; ord <= 108; ord++) {
    let tierSlug = null;
    if (ord >= 95 && ord <= 100) tierSlug = 'resident-licker';
    else if (ord >= 101 && ord <= 103) tierSlug = 'resident-tyrant';
    else if (ord >= 104 && ord <= 106) tierSlug = 'resident-nemesis';
    else if (ord >= 107 && ord <= 108) tierSlug = 'resident-evil';
    chapters.push(makeChapter(sc, { order: ord, tierSlug, isNsfw: ord === 104 || ord === 107 }));
  }
  return {
    matureCodeMaxChapter: 0,
    storyTitle: '[STAGING] Unpublish & Notification Retraction Fixture',
    policyWindows: [
      { tierSlug: 'resident-nemesis', count: 3 },
      { tierSlug: 'resident-tyrant', count: 3 },
      { tierSlug: 'resident-licker', count: 6 },
    ],
    chapters,
    seedNotifications: true,
    notificationChapterOrders: [106, 107, 108],
  };
}

const SCENARIOS = {
  'current-prod-baseline': {
    description: 'DEFAULT: mirrors live prod (cutoff 93, 95 published across 1-107, 13 gaps, duplicate order 31, 21 Licker NSFW + Ch 74 Nemesis NSFW + Ch 93 NULL NSFW <= 93, Licker 6 / Tyrant 3 / Nemesis 3 / Evil 1 + Draft 108)',
    build: buildCurrentProdBaseline,
  },
  'variable-widths': {
    description: 'Non-uniform tier widths 6/2/2/3 (frontiers [95, 101, 103, 105, 108]) vs 6/3/3 target policy',
    build: buildVariableWidths,
  },
  'overlapping-multi': {
    description: '6/2/2/3 layout with mixed SFW/NSFW ready for +3 === 3x(+1) multi-boundary overlap verification',
    build: buildOverlappingMulti,
  },
  'empty-intermediate': {
    description: 'Zero-width intermediate tier (Tyrant === Nemesis = 105) with 3 Evil surplus chapters',
    build: buildEmptyIntermediate,
  },
  'insufficient-surplus': {
    description: 'Evil surplus = 1 (frontiers [94, 100, 103, 107, 108]) for preserve_gaps vs max_available shortfall tests',
    build: buildInsufficientSurplus,
  },
  'mature-progression': {
    description: 'Mixed SFW/NSFW chapters across Evil/Nemesis/Tyrant/Licker plus cutoff 90 mature chapters',
    build: buildMatureProgression,
  },
  'fixed-exceptions': {
    description: 'Ch 74 Nemesis bonus exception + mid-story unpublished draft gap at Ch 85',
    build: buildFixedExceptions,
  },
  'duplicate-and-arrangement': {
    description: 'Duplicate chapter_order = 31, interlude insertion neighbors, 3-draft multi-select group, cross-tier reorder rows',
    build: buildDuplicateAndArrangement,
  },
  'scheduled-conflicts': {
    description: '4 Evil surplus chapters (107-110) + 3 drafts (111-113) ready for Phase 3 schedule & conflict tests',
    build: buildScheduledConflicts,
  },
  'unpublish-and-notifications': {
    description: 'Published chapters + synthetic @staging.invalid reader_notifications & reader_email_queue rows for unpublish/retraction tests',
    build: buildUnpublishAndNotifications,
  },
};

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

function runPsql(dbUrl, sql) {
  try {
    return execFileSync('psql', [dbUrl, '-v', 'ON_ERROR_STOP=1', '-q', '-t', '-A'], {
      input: sql,
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe'],
      maxBuffer: 16 * 1024 * 1024,
    }).trim();
  } catch (err) {
    throw new Error(`psql execution failed: ${redactSecrets(err?.stderr || err?.message)}`);
  }
}

function sqlLiteral(val) {
  if (val === null || val === undefined) return 'NULL';
  return `'${String(val).replace(/'/g, "''")}'`;
}

function sha256Hex(code) {
  const normalized = String(code).trim().replace(/\s+/g, '').toUpperCase();
  return crypto.createHash('sha256').update(normalized).digest('hex');
}

function parseArgs(argv) {
  const args = { list: false, scenario: 'current-prod-baseline' };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--list' || argv[i] === '-l') {
      args.list = true;
    } else if (argv[i] === '--scenario' || argv[i] === '-s') {
      const next = argv[i + 1];
      if (!next || next.startsWith('-')) {
        throw new Error('Missing value for --scenario.');
      }
      args.scenario = next.trim();
      i += 1;
    } else if (argv[i].startsWith('--scenario=')) {
      args.scenario = argv[i].slice('--scenario='.length).trim();
    } else {
      throw new Error(`Unknown argument: ${argv[i]}`);
    }
  }
  return args;
}

function buildResetSql(scenarioName, spec, tiersBySlug, usersByKey, schemaCaps = {}) {
  const isPostPhase1 = Boolean(schemaCaps.hasReadingPosition && schemaCaps.hasReleaseBehavior && schemaCaps.hasDisplayNumber);
  const isPostPhase2 = Boolean(schemaCaps.hasReleaseBatches && schemaCaps.hasReleaseSchedules && schemaCaps.hasDiscordAnnouncements);

  const tierId = (slug) => {
    if (!slug) return null;
    const t = tiersBySlug.get(slug);
    if (!t) throw new Error(`Required staging tier missing: ${slug}`);
    return t.id;
  };
  const userId = (handle) => {
    const u = usersByKey.get(`user:${handle}`);
    if (!u) throw new Error(`Required synthetic user missing in staging_fixture_registry: user:${handle}. Run bootstrap first.`);
    return u;
  };

  // Normalize chapters for post-Phase-1 single-source required_tier_id (zero mature_code_max_chapter cutoff)
  const normalizedChapters = spec.chapters.map((rawCh, idx) => {
    const ch = { ...rawCh, readingPosition: idx + 1 };
    if (isPostPhase1) {
      if (spec.matureCodeMaxChapter > 0 && ch.isPublished && ch.isNsfw && ch.order <= spec.matureCodeMaxChapter) {
        if (scenarioName === 'current-prod-baseline' && ch.order === 74) {
          ch.releaseBehavior = 'fixed_audience';
          ch.tierSlug = 'webnovel-pass';
        } else if (scenarioName === 'fixed-exceptions' && ch.order === 74) {
          ch.releaseBehavior = 'fixed_audience';
          // Preserve Nemesis-exclusive bonus in fixed-exceptions scenario
        } else {
          ch.tierSlug = 'webnovel-pass';
        }
      }
      if (ch.isNsfw && !ch.tierSlug) {
        ch.tierSlug = 'webnovel-pass';
      }
    }
    return ch;
  });

  const baseEpoch = Date.parse('2026-01-01T00:00:00.000Z');
  const chapterValues = normalizedChapters
    .map((ch) => {
      const createdAt = new Date(baseEpoch + ch.createdOffsetMinutes * 60_000).toISOString();
      const reqTier = tierId(ch.tierSlug);
      const baseCols = `(
        ${sqlLiteral(ch.id)}::uuid,
        '${PRIMARY_STORY_ID}'::uuid,
        ${sqlLiteral(ch.title)},
        ${sqlLiteral(ch.content)},
        ${ch.order},
        ${ch.wordCount},
        ${ch.isPublished ? 'TRUE' : 'FALSE'},
        ${sqlLiteral(createdAt)}::timestamptz,
        ${sqlLiteral(createdAt)}::timestamptz,
        ${reqTier ? `${sqlLiteral(reqTier)}::uuid` : 'NULL'},
        NULL,
        ${sqlLiteral(ch.previewText)},
        ${ch.isNsfw ? 'TRUE' : 'FALSE'},
        NULL,
        0`;
      if (!isPostPhase1) return `${baseCols}\n      )`;
      return `${baseCols},
        ${ch.readingPosition},
        ${sqlLiteral(ch.displayNumber)},
        ${sqlLiteral(ch.releaseBehavior || 'standard')}
      )`;
    })
    .join(',\n      ');

  const policyRules = {
    windows: spec.policyWindows.map((w) => ({
      tier_id: tierId(w.tierSlug),
      count: w.count,
    })),
    grace_seconds: 180,
    announcements_paused: false,
    discord_role_id: null,
    hide_mature_titles_in_discord: false,
  };

  const entitlementRows = [
    { handle: 'staging-pass', tierSlug: 'webnovel-pass', source: 'access_key' },
    { handle: 'staging-licker', tierSlug: 'resident-licker', source: 'manual' },
    { handle: 'staging-tyrant', tierSlug: 'resident-tyrant', source: 'manual' },
    { handle: 'staging-nemesis', tierSlug: 'resident-nemesis', source: 'manual' },
    { handle: 'staging-evil', tierSlug: 'resident-evil', source: 'manual' },
    { handle: 'staging-test-override', tierSlug: 'resident-licker', source: 'manual' },
  ]
    .map(
      (e) => `(
        ${sqlLiteral(userId(e.handle))}::uuid,
        ${sqlLiteral(tierId(e.tierSlug))}::uuid,
        ${sqlLiteral(e.source)},
        NULL,
        'active',
        now() - interval '1 day',
        NULL,
        jsonb_build_object('staging_fixture', true, 'scenario', ${sqlLiteral(scenarioName)})
      )`,
    )
    .join(',\n      ');

  const legacyKeyHash = sha256Hex('STAGING-LEGACY-MEMBER');
  const demoPassKeyHash = sha256Hex('STAGING-PASS-DEMO');
  const adminUid = userId('staging-admin');

  let notificationSeedSql = '';
  if (spec.seedNotifications) {
    const notifChIds = normalizedChapters
      .filter((ch) => (spec.notificationChapterOrders || []).includes(ch.order))
      .map((ch) => ({
        ch,
        tierId: tierId(ch.tierSlug),
        rank: ch.tierSlug ? tiersBySlug.get(ch.tierSlug).tier_rank : 0,
      }));

    const notifTargets = [
      { handle: 'staging-admin', email: 'staging-admin@staging.invalid', rank: 999 },
      { handle: 'staging-evil', email: 'staging-evil@staging.invalid', rank: 40 },
      { handle: 'staging-nemesis', email: 'staging-nemesis@staging.invalid', rank: 30 },
    ];

    const notifStmts = [];
    let idx = 0;
    for (const item of notifChIds) {
      for (const target of notifTargets) {
        if (target.rank < item.rank) continue;
        idx += 1;
        const nId = `55555555-5555-4555-8555-${String(idx).padStart(12, '0')}`;
        const uid = userId(target.handle);
        const isRead = idx % 3 === 0;
        const emailStatus = idx % 4 === 0 ? 'sent' : 'queued';
        notifStmts.push(`
INSERT INTO public.reader_notifications (
  id, user_id, story_id, chapter_id, notification_type, title, body, url,
  required_tier_id, required_tier_rank, read_at, metadata
) VALUES (
  ${sqlLiteral(nId)}::uuid,
  ${sqlLiteral(uid)}::uuid,
  '${PRIMARY_STORY_ID}'::uuid,
  ${sqlLiteral(item.ch.id)}::uuid,
  'chapter',
  ${sqlLiteral('New chapter: ' + item.ch.title)},
  ${sqlLiteral(spec.storyTitle + ' has a new chapter ready for your access tier.')},
  ${sqlLiteral('#/read/' + item.ch.id)},
  ${item.tierId ? `${sqlLiteral(item.tierId)}::uuid` : 'NULL'},
  ${item.rank},
  ${isRead ? 'now() - interval \'10 minutes\'' : 'NULL'},
  jsonb_build_object('story_slug', 'staging-zombie-tale', 'chapter_order', ${item.ch.order}, 'staging_fixture', true)
);

INSERT INTO public.reader_email_queue (
  notification_id, user_id, to_email, subject, body, status, sent_at
) VALUES (
  ${sqlLiteral(nId)}::uuid,
  ${sqlLiteral(uid)}::uuid,
  ${sqlLiteral(target.email)},
  ${sqlLiteral('New chapter: ' + item.ch.title)},
  ${sqlLiteral('Synthetic staging email row for ' + item.ch.title)},
  ${sqlLiteral(emailStatus)},
  ${emailStatus === 'sent' ? 'now() - interval \'5 minutes\'' : 'NULL'}
);`);
      }
    }
    notificationSeedSql = notifStmts.join('\n');
  }

  let phase2FixtureSql = '';
  if (isPostPhase2 && scenarioName === 'scheduled-conflicts') {
    const ch107 = normalizedChapters.find((c) => c.order === 107);
    const ch111 = normalizedChapters.find((c) => c.order === 111);
    if (ch107 && ch111) {
      phase2FixtureSql = `
-- Seed sample Phase 3 schedules for scheduled-conflicts scenario
INSERT INTO public.chapter_release_schedules (
  id, story_id, chapter_id, schedule_kind, expected_from_published, expected_from_tier_id,
  target_tier_id, advance_mode, release_at, show_reader_timer, announce_discord, status, created_by
) VALUES (
  '66666666-6666-4666-8666-000000000001'::uuid,
  '${PRIMARY_STORY_ID}'::uuid,
  ${sqlLiteral(ch107.id)}::uuid,
  'tier_drop',
  TRUE,
  ${sqlLiteral(tierId('resident-evil'))}::uuid,
  ${sqlLiteral(tierId('resident-nemesis'))}::uuid,
  'all',
  now() + interval '2 days',
  TRUE,
  TRUE,
  'pending',
  ${sqlLiteral(adminUid)}::uuid
), (
  '66666666-6666-4666-8666-000000000002'::uuid,
  '${PRIMARY_STORY_ID}'::uuid,
  ${sqlLiteral(ch111.id)}::uuid,
  'publish_draft',
  FALSE,
  ${sqlLiteral(tierId('resident-evil'))}::uuid,
  ${sqlLiteral(tierId('resident-evil'))}::uuid,
  'none',
  now() + interval '3 days',
  FALSE,
  TRUE,
  'pending',
  ${sqlLiteral(adminUid)}::uuid
);`;
    }
  } else if (isPostPhase2 && scenarioName === 'unpublish-and-notifications') {
    const ch108 = normalizedChapters.find((c) => c.order === 108);
    if (ch108) {
      phase2FixtureSql = `
-- Seed sample Phase 2/4 batch + pending_grace Discord announcement for unpublish-and-notifications
INSERT INTO public.chapter_release_batches (
  id, story_id, batch_type, summary_label, patreon_status, created_by
) VALUES (
  '77777777-7777-4777-8777-000000000001'::uuid,
  '${PRIMARY_STORY_ID}'::uuid,
  'publish',
  'Seeded sample release for Ch 108',
  'not_posted',
  ${sqlLiteral(adminUid)}::uuid
);

INSERT INTO public.chapter_release_batch_items (
  batch_id, chapter_id, reading_position_snapshot, display_number_snapshot,
  chapter_order_snapshot, chapter_title_snapshot, is_nsfw_snapshot, release_behavior_snapshot,
  action, from_published, to_published, from_tier_id, to_tier_id, from_tier_rank, to_tier_rank,
  from_is_nsfw, to_is_nsfw, from_release_behavior, to_release_behavior
) VALUES (
  '77777777-7777-4777-8777-000000000001'::uuid,
  ${sqlLiteral(ch108.id)}::uuid,
  ${ch108.readingPosition},
  ${sqlLiteral(ch108.displayNumber)},
  ${ch108.order},
  ${sqlLiteral(ch108.title)},
  ${ch108.isNsfw ? 'TRUE' : 'FALSE'},
  'standard',
  'published',
  FALSE,
  TRUE,
  ${sqlLiteral(tierId('resident-evil'))}::uuid,
  ${sqlLiteral(tierId('resident-evil'))}::uuid,
  NULL,
  40,
  FALSE,
  ${ch108.isNsfw ? 'TRUE' : 'FALSE'},
  'standard',
  'standard'
);

INSERT INTO public.discord_announcements (
  id, story_id, release_batch_id, status, send_after, payload_snapshot
) VALUES (
  '88888888-8888-4888-8888-000000000001'::uuid,
  '${PRIMARY_STORY_ID}'::uuid,
  '77777777-7777-4777-8777-000000000001'::uuid,
  'pending_grace',
  now() + interval '10 minutes',
  jsonb_build_object(
    'batch_id', '77777777-7777-4777-8777-000000000001',
    'story_id', '${PRIMARY_STORY_ID}',
    'story_title', ${sqlLiteral(spec.storyTitle)},
    'summary_label', 'Seeded sample release for Ch 108',
    'reader_gains', jsonb_build_array(
      jsonb_build_object(
        'audience_slug', 'resident-evil',
        'audience_name', 'Resident Evil',
        'audience_rank', 40,
        'chapter_count', 1,
        'chapters', jsonb_build_array(jsonb_build_object('chapter_id', ${sqlLiteral(ch108.id)}, 'title', ${sqlLiteral(ch108.title)}, 'reading_position', ${ch108.readingPosition}, 'display_number', ${sqlLiteral(ch108.displayNumber)}))
      )
    )
  )
);`;
    }
  }

  const effectiveMatureCutoff = isPostPhase1 ? 0 : spec.matureCodeMaxChapter;
  const tierReactivationSql = isPostPhase1
    ? `UPDATE public.reader_access_tiers
SET is_active = TRUE, updated_at = now()
WHERE slug IN ('webnovel-pass', 'resident-licker', 'resident-tyrant', 'resident-nemesis', 'resident-evil');
UPDATE public.reader_access_tiers
SET is_active = FALSE, updated_at = now()
WHERE slug = 'member';`
    : `UPDATE public.reader_access_tiers
SET is_active = TRUE, updated_at = now()
WHERE slug IN ('webnovel-pass', 'member', 'resident-licker', 'resident-tyrant', 'resident-nemesis', 'resident-evil');`;

  const chapterInsertCols = isPostPhase1
    ? `id, story_id, title, content, chapter_order, word_count, is_published,
  created_at, updated_at, required_tier_id, public_release_at, preview_text,
  is_nsfw, external_url, views, reading_position, display_number, release_behavior`
    : `id, story_id, title, content, chapter_order, word_count, is_published,
  created_at, updated_at, required_tier_id, public_release_at, preview_text,
  is_nsfw, external_url, views`;

  return `
BEGIN;

SET LOCAL app.suppress_chapter_notifications = 'on';
SET LOCAL app.allow_chapter_access_write = 'on';
SET LOCAL app.explicit_display_number = 'on';

-- Guard 2 (inside txn): assert staging_environment_marker exists for hrhoaodazzctmzuhsicp
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.staging_environment_marker WHERE project_ref = '${ALLOWED_STAGING_REF}'
  ) THEN
    RAISE EXCEPTION 'REFUSED: staging_environment_marker missing for ${ALLOWED_STAGING_REF}.';
  END IF;
END;
$$;

-- Suppress publish notification fan-out during synthetic fixture seeding ONLY
ALTER TABLE public.chapters DISABLE TRIGGER chapter_publish_notifications;

-- Guard 3: STRICTLY delete ONLY fixture-owned rows registered in public.staging_fixture_registry
-- Never touch @example.invalid users, Patreon entitlements, provider_connections, mappings, or patreon_reconciler_*
DO $$
BEGIN
  IF to_regclass('public.chapter_release_batches') IS NOT NULL
     AND EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'reader_email_queue' AND column_name = 'release_batch_id'
     ) THEN
    EXECUTE '
      DELETE FROM public.reader_email_queue
      WHERE release_batch_id IN (
              SELECT id FROM public.chapter_release_batches
              WHERE story_id IN (SELECT entity_id FROM public.staging_fixture_registry WHERE entity_type = ''story'')
            )
         OR (
              status = ''canceled''
              AND release_batch_id IS NULL
              AND notification_id IS NULL
              AND error IN (''Release batch undone'', ''Chapter unpublished'')
            )';
  END IF;
END;
$$;

DELETE FROM public.reader_email_queue
WHERE user_id IN (SELECT entity_id FROM public.staging_fixture_registry WHERE entity_type = 'user')
   OR notification_id IN (
        SELECT id FROM public.reader_notifications
        WHERE story_id IN (SELECT entity_id FROM public.staging_fixture_registry WHERE entity_type = 'story')
      );

DELETE FROM public.reader_notifications
WHERE user_id IN (SELECT entity_id FROM public.staging_fixture_registry WHERE entity_type = 'user')
   OR story_id IN (SELECT entity_id FROM public.staging_fixture_registry WHERE entity_type = 'story');

DELETE FROM public.reader_notification_preferences
WHERE user_id IN (SELECT entity_id FROM public.staging_fixture_registry WHERE entity_type = 'user');

DELETE FROM public.access_key_redemptions
WHERE user_id IN (SELECT entity_id FROM public.staging_fixture_registry WHERE entity_type = 'user')
   OR key_id IN (SELECT entity_id FROM public.staging_fixture_registry WHERE entity_type = 'access_key');

DELETE FROM public.access_keys
WHERE id IN (SELECT entity_id FROM public.staging_fixture_registry WHERE entity_type = 'access_key');

DELETE FROM public.writer_test_account_tier_override
WHERE user_id IN (SELECT entity_id FROM public.staging_fixture_registry WHERE entity_type = 'user');

DELETE FROM public.user_entitlements
WHERE user_id IN (SELECT entity_id FROM public.staging_fixture_registry WHERE entity_type = 'user')
  AND provider IS DISTINCT FROM 'patreon';

DELETE FROM public.comments
WHERE user_id IN (SELECT entity_id FROM public.staging_fixture_registry WHERE entity_type = 'user');

-- Clean optional Phase 1-4 & story_systems fixture tables if installed
DO $$
BEGIN
  IF to_regclass('public.reader_system_progress') IS NOT NULL THEN
    EXECUTE 'DELETE FROM public.reader_system_progress WHERE user_id IN (SELECT entity_id FROM public.staging_fixture_registry WHERE entity_type = ''user'')';
  END IF;
  IF to_regclass('public.discord_announcements') IS NOT NULL THEN
    EXECUTE 'DELETE FROM public.discord_announcements WHERE story_id IN (SELECT entity_id FROM public.staging_fixture_registry WHERE entity_type = ''story'')';
  END IF;
  IF to_regclass('public.chapter_release_schedules') IS NOT NULL THEN
    EXECUTE 'DELETE FROM public.chapter_release_schedules WHERE story_id IN (SELECT entity_id FROM public.staging_fixture_registry WHERE entity_type = ''story'')';
  END IF;
  IF to_regclass('public.chapter_release_batches') IS NOT NULL THEN
    EXECUTE 'DELETE FROM public.chapter_release_batches WHERE story_id IN (SELECT entity_id FROM public.staging_fixture_registry WHERE entity_type = ''story'')';
  END IF;
END;
$$;

-- Cascades cleanly to fixture chapters, story_access_policies, chapter_feed_images, scratchpads, chapter_reactions, characters, story_wallpapers, media_posts, story_systems
DELETE FROM public.stories
WHERE id IN (SELECT entity_id FROM public.staging_fixture_registry WHERE entity_type = 'story');

-- Maintain tier active flags (preserves member=false post-Phase-1)
${tierReactivationSql}

-- Seed fixture story
INSERT INTO public.stories (
  id, slug, title, author, author_name, short_description, synopsis, description,
  genre, category, status, tags, sort_order, is_published, loader_theme, world_title, mature_code_max_chapter
) VALUES (
  '${PRIMARY_STORY_ID}'::uuid,
  'staging-zombie-tale',
  ${sqlLiteral(spec.storyTitle)},
  'Staging Author',
  'Staging Author',
  ${sqlLiteral('Synthetic staging fixture for scenario: ' + scenarioName)},
  ${sqlLiteral('Deterministic synthetic story used for Phase 0-4 staging verification. Scenario: ' + scenarioName)},
  ${sqlLiteral('Synthetic data only — zero production prose or reader PII.')},
  'Sci-Fi / Horror',
  'Serial Fiction',
  'ongoing',
  jsonb_build_array('staging', ${sqlLiteral(scenarioName)}),
  1,
  TRUE,
  'lightsaber',
  'Staging Test World',
  ${effectiveMatureCutoff}
);

INSERT INTO public.staging_fixture_registry (entity_type, entity_id, fixture_key, notes)
VALUES ('story', '${PRIMARY_STORY_ID}'::uuid, 'story:primary', ${sqlLiteral('Active scenario: ' + scenarioName)})
ON CONFLICT (fixture_key) DO UPDATE
  SET entity_id = EXCLUDED.entity_id,
      notes = EXCLUDED.notes,
      updated_at = now();

-- Seed story access policy
INSERT INTO public.story_access_policies (story_id, enabled, rules)
VALUES (
  '${PRIMARY_STORY_ID}'::uuid,
  TRUE,
  ${sqlLiteral(JSON.stringify(policyRules))}::jsonb
);

-- Seed deterministic scenario chapters
INSERT INTO public.chapters (
  ${chapterInsertCols}
) VALUES
      ${chapterValues};

-- Seed synthetic @staging.invalid non-Patreon entitlements
INSERT INTO public.user_entitlements (
  user_id, tier_id, source, provider, status, valid_from, valid_until, metadata
) VALUES
      ${entitlementRows};

-- Seed synthetic access keys (1 revoked legacy member key + 1 active webnovel-pass demo key)
INSERT INTO public.access_keys (
  id, key_hash, key_prefix, tier_id, label, campaign, status, max_uses, uses_count, created_by, metadata
) VALUES (
  '${LEGACY_MEMBER_KEY_ID}'::uuid,
  ${sqlLiteral(legacyKeyHash)},
  'STAG-MEM',
  ${sqlLiteral(tierId('member'))}::uuid,
  'Synthetic Revoked Legacy Member Key (Phase 1 FK Rehearsal)',
  'staging-rehearsal',
  'revoked',
  1,
  0,
  ${sqlLiteral(adminUid)}::uuid,
  jsonb_build_object('staging_fixture', true)
), (
  '${DEMO_PASS_KEY_ID}'::uuid,
  ${sqlLiteral(demoPassKeyHash)},
  'STAG-PAS',
  ${sqlLiteral(tierId('webnovel-pass'))}::uuid,
  'Synthetic Active Mature Access Pass Demo Key',
  'staging-rehearsal',
  'active',
  50,
  0,
  ${sqlLiteral(adminUid)}::uuid,
  jsonb_build_object('staging_fixture', true)
);

INSERT INTO public.staging_fixture_registry (entity_type, entity_id, fixture_key, notes)
VALUES
  ('access_key', '${LEGACY_MEMBER_KEY_ID}'::uuid, 'access_key:legacy-member-revoked', 'Mirrors prod revoked member access key for Phase 1 FK test'),
  ('access_key', '${DEMO_PASS_KEY_ID}'::uuid, 'access_key:webnovel-pass-demo', 'Synthetic active webnovel-pass key')
ON CONFLICT (fixture_key) DO UPDATE
  SET entity_id = EXCLUDED.entity_id,
      updated_at = now();

${notificationSeedSql}
${phase2FixtureSql}

-- Re-enable live publish notification trigger before committing
ALTER TABLE public.chapters ENABLE TRIGGER chapter_publish_notifications;

COMMIT;
`;
}

function main() {
  const args = parseArgs(process.argv.slice(2));

  if (args.list) {
    console.log('\nAvailable staging scenarios (--scenario <name>):\n');
    for (const [name, entry] of Object.entries(SCENARIOS)) {
      const defTag = name === 'current-prod-baseline' ? ' [DEFAULT]' : '';
      console.log(`  - ${name}${defTag}`);
      console.log(`      ${entry.description}`);
    }
    console.log('');
    return;
  }

  const scenarioEntry = SCENARIOS[args.scenario];
  if (!scenarioEntry) {
    console.error(`Unknown scenario: "${args.scenario}". Run with --list to see valid scenarios.`);
    process.exit(1);
  }

  const envFilePath = path.resolve(REPO_ROOT, '.env.staging');
  const env = loadDotEnvFile(envFilePath);
  const baseUrl = String(env.STAGING_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const dbUrl = String(env.STAGING_DB_URL || '').trim();

  // Guard 1: hard-refuse prod & enforce exact staging ref
  assertStagingTarget(baseUrl, dbUrl);

  // Guard 2 (pre-flight): read marker, tiers, fixture registry, and installed schema capabilities
  const preflightRaw = runPsql(
    dbUrl,
    `
BEGIN TRANSACTION READ ONLY;
SELECT jsonb_build_object(
  'marker', (SELECT project_ref FROM public.staging_environment_marker WHERE project_ref = '${ALLOWED_STAGING_REF}'),
  'tiers', (SELECT jsonb_agg(jsonb_build_object('id', id, 'slug', slug, 'tier_rank', tier_rank)) FROM public.reader_access_tiers),
  'users', (SELECT jsonb_agg(jsonb_build_object('fixture_key', fixture_key, 'entity_id', entity_id)) FROM public.staging_fixture_registry WHERE entity_type = 'user'),
  'schema_caps', jsonb_build_object(
    'hasReadingPosition', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='chapters' AND column_name='reading_position'),
    'hasReleaseBehavior', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='chapters' AND column_name='release_behavior'),
    'hasDisplayNumber', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='chapters' AND column_name='display_number'),
    'hasReleaseBatches', to_regclass('public.chapter_release_batches') IS NOT NULL,
    'hasReleaseSchedules', to_regclass('public.chapter_release_schedules') IS NOT NULL,
    'hasDiscordAnnouncements', to_regclass('public.discord_announcements') IS NOT NULL
  )
)::text;
COMMIT;
`,
  );
  const preflight = JSON.parse(preflightRaw);
  if (preflight.marker !== ALLOWED_STAGING_REF) {
    throw new Error('REFUSED: public.staging_environment_marker missing. Run bootstrap-chapter-release-staging.mjs first.');
  }

  const tiersBySlug = new Map((preflight.tiers || []).map((t) => [t.slug, t]));
  const usersByKey = new Map((preflight.users || []).map((u) => [u.fixture_key, u.entity_id]));

  const spec = scenarioEntry.build();
  const resetSql = buildResetSql(args.scenario, spec, tiersBySlug, usersByKey, preflight.schema_caps || {});
  runPsql(dbUrl, resetSql);

  const verifyRaw = runPsql(
    dbUrl,
    `
BEGIN TRANSACTION READ ONLY;
SELECT jsonb_build_object(
  'story_id', (SELECT id FROM public.stories WHERE id = '${PRIMARY_STORY_ID}'::uuid),
  'mature_code_max_chapter', (SELECT mature_code_max_chapter FROM public.stories WHERE id = '${PRIMARY_STORY_ID}'::uuid),
  'chapters_total', (SELECT count(*) FROM public.chapters WHERE story_id = '${PRIMARY_STORY_ID}'::uuid),
  'chapters_published', (SELECT count(*) FROM public.chapters WHERE story_id = '${PRIMARY_STORY_ID}'::uuid AND is_published = TRUE),
  'chapters_draft', (SELECT count(*) FROM public.chapters WHERE story_id = '${PRIMARY_STORY_ID}'::uuid AND is_published = FALSE),
  'chapters_nsfw_pub', (SELECT count(*) FROM public.chapters WHERE story_id = '${PRIMARY_STORY_ID}'::uuid AND is_published = TRUE AND is_nsfw = TRUE),
  'notifications_fixture', (SELECT count(*) FROM public.reader_notifications WHERE story_id = '${PRIMARY_STORY_ID}'::uuid),
  'email_queue_total', (SELECT count(*) FROM public.reader_email_queue),
  'patreon_control', (SELECT jsonb_build_object('fence_enabled', fence_enabled, 'is_paused', is_paused, 'current_generation', current_generation) FROM public.patreon_reconciler_control WHERE id = 1),
  'example_invalid_users', (SELECT count(*) FROM auth.users WHERE email LIKE '%@example.invalid'),
  'example_invalid_entitlements', (SELECT count(*) FROM public.user_entitlements ue JOIN auth.users u ON u.id = ue.user_id WHERE u.email LIKE '%@example.invalid')
)::text;
COMMIT;
`,
  );
  const v = JSON.parse(verifyRaw);

  console.log(`\n=== Staging Reset Complete: ${args.scenario} (${ALLOWED_STAGING_REF}) ===`);
  console.log(`  Story ID: ${v.story_id} | mature_code_max_chapter=${v.mature_code_max_chapter}`);
  console.log(`  Chapters: total=${v.chapters_total} (published=${v.chapters_published}, draft=${v.chapters_draft}, published_nsfw=${v.chapters_nsfw_pub})`);
  console.log(`  Notifications: fixture_notifications=${v.notifications_fixture}, email_queue=${v.email_queue_total}`);
  console.log(`  Patreon Control (untouched): ${JSON.stringify(v.patreon_control)}`);
  console.log(`  @example.invalid (untouched): users=${v.example_invalid_users}, entitlements=${v.example_invalid_entitlements}\n`);
}

try {
  main();
} catch (err) {
  console.error('ERROR:', redactSecrets(err?.message || err));
  process.exit(1);
}
