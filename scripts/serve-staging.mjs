#!/usr/bin/env node
/**
 * Fail-Closed Staging Frontend Server (Phase 0)
 *
 * Serves ONLY an explicit browser-asset allowlist on 127.0.0.1 and intercepts
 * `/js/subscription/site-config.js` in memory to bind Studio (`studio.html`)
 * and Reader (`index.html`) exclusively to staging `hrhoaodazzctmzuhsicp`.
 *
 * Guardrails:
 * - NEVER modifies committed `js/subscription/site-config.js`.
 * - NEVER falls back to production `cqgrulawpwkrdvxagzez` under any failure.
 * - NEVER serves `.env*`, secrets, scripts, migrations, docs, tests, or `.git`.
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const REPO_ROOT = path.resolve(__dirname, '..');

export const STAGING_PROJECT_REF = 'hrhoaodazzctmzuhsicp';
export const EXPECTED_STAGING_URL = `https://${STAGING_PROJECT_REF}.supabase.co`;
export const FORBIDDEN_PROD_REF = 'cqgrulawpwkrdvxagzez';
export const STAGING_SITE_KEY = 'evilarchives-staging';
export const STAGING_BANNER_LABEL = `STAGING · ${STAGING_PROJECT_REF} · SYNTHETIC DATA`;
export const STAGING_FAIL_CLOSED_MESSAGE =
  'STAGING CONFIGURATION ERROR — The staging backend could not be verified. Application startup blocked. No production connection attempted.';

const DEFAULT_HOST = '127.0.0.1';
const DEFAULT_PORT = 4173;
const SITE_CONFIG_WEB_PATH = '/js/subscription/site-config.js';
const SITE_CONFIG_DISK_PATH = path.resolve(REPO_ROOT, 'js', 'subscription', 'site-config.js');

const PROFILE_FRAMES = [
  { id: 'licker', label: 'Bronze Crest', src: 'assets/profile-frames/member-tiers.png', slice: 0 },
  { id: 'tyrant', label: 'Violet Crest', src: 'assets/profile-frames/member-tiers.png', slice: 1 },
  { id: 'nemesis', label: 'Crimson Crest', src: 'assets/profile-frames/member-tiers.png', slice: 2 },
  { id: 'evil-crimson', label: 'Crimson Estate', src: 'assets/profile-frames/resident-evil-crimson.png' },
  { id: 'evil-haunting', label: 'Haunted Estate', src: 'assets/profile-frames/resident-evil-haunting.png' }
];

const TIER_VISUAL_BY_SLUG = {
  'resident-licker': {
    frameIds: ['licker'],
    defaultFrameId: 'licker',
    className: 'licker',
    banner: 'assets/profile-frames/tier-banner-licker.png',
    topbarBanner: 'assets/profile-frames/topbar-banner-licker.png',
    accent: '#facc15',
    lockClass: 'tier-licker'
  },
  'resident-tyrant': {
    frameIds: ['licker', 'tyrant'],
    defaultFrameId: 'tyrant',
    className: 'tyrant',
    banner: 'assets/profile-frames/tier-banner-tyrant.png',
    topbarBanner: 'assets/profile-frames/topbar-banner-tyrant.png',
    accent: '#ef4444',
    lockClass: 'tier-tyrant'
  },
  'resident-nemesis': {
    frameIds: ['licker', 'tyrant', 'nemesis'],
    defaultFrameId: 'nemesis',
    className: 'nemesis',
    banner: 'assets/profile-frames/tier-banner-nemesis.png',
    topbarBanner: 'assets/profile-frames/topbar-banner-nemesis.png',
    accent: '#3b82f6'
  },
  'resident-evil': {
    frameIds: ['licker', 'tyrant', 'nemesis', 'evil-crimson', 'evil-haunting'],
    defaultFrameId: 'evil-crimson',
    siteTheme: 'evil',
    className: 'evil',
    banner: 'assets/profile-frames/tier-banner-evil.png',
    topbarBanner: 'assets/profile-frames/topbar-banner-evil.png',
    accent: '#a855f7'
  }
};

const TIER_SLUG_BY_RANK = {
  10: 'resident-licker',
  20: 'resident-tyrant',
  30: 'resident-nemesis',
  40: 'resident-evil'
};

const FORBIDDEN_EXTENSIONS = new Set([
  '.sql', '.mjs', '.cjs', '.ps1', '.md', '.env', '.toml', '.yml', '.yaml',
  '.ts', '.tsx', '.py', '.sh', '.bat', '.cmd', '.bak', '.log', '.lock', '.txt'
]);

const FORBIDDEN_PREFIXES = [
  '/scripts/',
  '/supabase/',
  '/database/',
  '/workers/',
  '/tests/',
  '/docs/',
  '/.git/',
  '/deleted/',
  '/design/',
  '/reference/',
  '/.tmp/',
  '/.agents/',
  '/.codex/',
  '/.vscode/',
  '/.wrangler/'
];

const EXACT_ALLOWED_FILES = new Map([
  ['/', 'index.html'],
  ['/index.html', 'index.html'],
  ['/studio.html', 'studio.html'],
  ['/styles.css', 'styles.css'],
  ['/favicon.ico', 'favicon.ico']
]);

const PREFIX_ALLOWED_EXTENSIONS = [
  { prefix: '/styles/', extensions: new Set(['.css']) },
  { prefix: '/js/', extensions: new Set(['.js']) },
  { prefix: '/vendor/', extensions: new Set(['.js', '.css', '.woff', '.woff2', '.svg', '.png', '.webp', '.jpg', '.jpeg']) },
  { prefix: '/assets/', extensions: new Set(['.png', '.webp', '.jpg', '.jpeg', '.gif', '.svg', '.ico', '.avif', '.woff', '.woff2', '.mp4', '.webm']) }
];

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.avif': 'image/avif',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm'
};

const SECURITY_HEADERS = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'X-Staging-Server': STAGING_SITE_KEY
};

export function parseEnvFileContent(content) {
  const env = Object.create(null);
  for (const rawLine of String(content || '').split(/\r?\n/)) {
    let line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    if (line.startsWith('export ')) line = line.slice(7).trim();
    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
    let value = line.slice(eqIdx + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
      (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
    ) {
      value = value.slice(1, -1);
    }
    env[key] = value;
  }
  return env;
}

export function validateStagingAnonKey(anonKey, env = {}) {
  if (typeof anonKey !== 'string' || !anonKey.trim()) {
    return { ok: false, error: 'missing_anon_key', detail: 'STAGING_ANON_KEY is missing or empty.' };
  }
  const key = anonKey.trim();
  if (key.toLowerCase().includes(FORBIDDEN_PROD_REF)) {
    return { ok: false, error: 'prod_ref_detected', detail: 'Production project reference detected in anon key.' };
  }
  if (typeof env.STAGING_SERVICE_ROLE_KEY === 'string' && env.STAGING_SERVICE_ROLE_KEY.trim() === key) {
    return { ok: false, error: 'service_role_key_rejected', detail: 'STAGING_ANON_KEY matches STAGING_SERVICE_ROLE_KEY.' };
  }
  if (/^sb_secret_/i.test(key)) {
    return { ok: false, error: 'service_role_key_rejected', detail: 'Secret key format is never allowed in browser config.' };
  }

  // Accept Supabase publishable key format (also accepted by SiteSettings.publicKeyAllowed)
  if (/^sb_publishable_[A-Za-z0-9_-]{12,}$/.test(key)) {
    return { ok: true, format: 'publishable', key };
  }

  // Accept JWT anon key format and strictly verify role === 'anon' and staging project ref
  const parts = key.split('.');
  if (parts.length !== 3 || !parts[0] || !parts[1] || parts[2].length < 16) {
    return { ok: false, error: 'invalid_anon_key', detail: 'STAGING_ANON_KEY is not a valid JWT or publishable anon key.' };
  }
  try {
    const headerJson = Buffer.from(parts[0].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
    const payloadJson = Buffer.from(parts[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
    const header = JSON.parse(headerJson);
    const payload = JSON.parse(payloadJson);
    if (!header || typeof header !== 'object' || !payload || typeof payload !== 'object') {
      return { ok: false, error: 'invalid_anon_key', detail: 'STAGING_ANON_KEY JWT structure is invalid.' };
    }
    if (String(payloadJson).toLowerCase().includes(FORBIDDEN_PROD_REF)) {
      return { ok: false, error: 'prod_ref_detected', detail: 'Production project reference detected inside JWT payload.' };
    }
    if (payload.role !== 'anon') {
      return {
        ok: false,
        error: 'service_role_key_rejected',
        detail: `STAGING_ANON_KEY JWT role must be "anon" (received "${String(payload.role || 'unknown')}").`
      };
    }
    if (payload.ref && payload.ref !== STAGING_PROJECT_REF) {
      return {
        ok: false,
        error: payload.ref === FORBIDDEN_PROD_REF ? 'prod_ref_detected' : 'wrong_project_ref',
        detail: `STAGING_ANON_KEY JWT ref must be "${STAGING_PROJECT_REF}".`
      };
    }
    return { ok: true, format: 'jwt', key };
  } catch {
    return { ok: false, error: 'invalid_anon_key', detail: 'STAGING_ANON_KEY JWT could not be decoded.' };
  }
}

export function buildTierPresentationFromRows(rows) {
  const presentation = {};
  if (!Array.isArray(rows)) return presentation;
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    if (row.is_active === false) continue;
    const id = typeof row.id === 'string' ? row.id.trim() : '';
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) continue;
    const slug = typeof row.slug === 'string' ? row.slug.trim().toLowerCase() : '';
    if (slug === 'member' || slug === 'webnovel-pass') continue;
    const templateKey = Object.prototype.hasOwnProperty.call(TIER_VISUAL_BY_SLUG, slug)
      ? slug
      : (!slug ? TIER_SLUG_BY_RANK[Number(row.tier_rank)] : null);
    if (!templateKey) continue;
    const template = TIER_VISUAL_BY_SLUG[templateKey];
    presentation[id] = {
      ...template,
      frameIds: template.frameIds.slice()
    };
  }
  return presentation;
}

function collectForbiddenSecretValues(env) {
  const secrets = [];
  for (const [k, v] of Object.entries(env || {})) {
    if (k === 'STAGING_SUPABASE_URL' || k === 'STAGING_ANON_KEY') continue;
    if (typeof v !== 'string') continue;
    const trimmed = v.trim();
    if (trimmed.length >= 8) secrets.push(trimmed);
  }
  return secrets;
}

export async function resolveStagingConfig({
  envPath = path.resolve(REPO_ROOT, '.env.staging'),
  skipLiveCheck = false,
  fetchImpl = globalThis.fetch,
  liveCheckTimeoutMs = 10000
} = {}) {
  const resolvedEnvPath = path.resolve(envPath);
  if (!fs.existsSync(resolvedEnvPath)) {
    return {
      ok: false,
      error: 'missing_env_file',
      detail: 'Staging environment file (.env.staging) was not found.'
    };
  }

  let rawEnvContent;
  try {
    rawEnvContent = fs.readFileSync(resolvedEnvPath, 'utf8');
  } catch {
    return {
      ok: false,
      error: 'unreadable_env_file',
      detail: 'Staging environment file could not be read.'
    };
  }

  const env = parseEnvFileContent(rawEnvContent);
  const rawUrl = typeof env.STAGING_SUPABASE_URL === 'string' ? env.STAGING_SUPABASE_URL.trim().replace(/\/+$/, '') : '';
  if (!rawUrl) {
    return {
      ok: false,
      error: 'missing_staging_url',
      detail: 'STAGING_SUPABASE_URL is missing from .env.staging.'
    };
  }
  if (rawUrl.toLowerCase().includes(FORBIDDEN_PROD_REF)) {
    return {
      ok: false,
      error: 'prod_ref_detected',
      detail: 'Production project reference detected in STAGING_SUPABASE_URL.'
    };
  }
  if (rawUrl !== EXPECTED_STAGING_URL) {
    return {
      ok: false,
      error: 'invalid_staging_url',
      detail: `STAGING_SUPABASE_URL must strictly equal ${EXPECTED_STAGING_URL}.`
    };
  }

  const keyCheck = validateStagingAnonKey(env.STAGING_ANON_KEY, env);
  if (!keyCheck.ok) {
    return keyCheck;
  }

  let liveTiers = [];
  if (!skipLiveCheck) {
    if (typeof fetchImpl !== 'function') {
      return {
        ok: false,
        error: 'live_check_unavailable',
        detail: 'Global fetch is unavailable for live staging verification.'
      };
    }
    const tiersEndpoint = `${EXPECTED_STAGING_URL}/rest/v1/reader_access_tiers?select=id,slug,name,tier_rank,is_active`;
    try {
      const response = await fetchImpl(tiersEndpoint, {
        method: 'GET',
        headers: {
          apikey: keyCheck.key,
          Authorization: `Bearer ${keyCheck.key}`,
          Accept: 'application/json'
        },
        signal: typeof AbortSignal?.timeout === 'function' ? AbortSignal.timeout(liveCheckTimeoutMs) : undefined
      });
      if (!response.ok) {
        return {
          ok: false,
          error: 'live_check_http_error',
          detail: `Staging REST verification failed with HTTP ${response.status}.`
        };
      }
      const parsed = await response.json();
      if (!Array.isArray(parsed)) {
        return {
          ok: false,
          error: 'live_check_invalid_payload',
          detail: 'Staging reader_access_tiers verification did not return a JSON array.'
        };
      }
      liveTiers = parsed;
    } catch {
      return {
        ok: false,
        error: 'live_check_network_error',
        detail: 'Could not reach staging backend for live verification.'
      };
    }
  }

  const tierPresentation = buildTierPresentationFromRows(liveTiers);
  const configObject = {
    siteKey: STAGING_SITE_KEY,
    siteProfiles: {
      [STAGING_SITE_KEY]: {
        backendUrl: EXPECTED_STAGING_URL,
        identity: {
          siteName: '[STAGING] EvilArchives',
          siteTagline: 'Isolated staging archive — synthetic test data only'
        },
        stylesheets: ['styles/sites/staging-banner.css'],
        storyPresentation: {},
        library: { primaryStoryId: '' },
        writerTestAccount: {
          enabled: true,
          label: 'Staging Test Reader',
          accountEmail: 'staging-test-override@staging.invalid',
          tiers: {
            'free': 'Free',
            'webnovel-pass': 'Mature Access Pass',
            'resident-licker': 'Resident Licker',
            'resident-tyrant': 'Resident Tyrant',
            'resident-nemesis': 'Resident Nemesis',
            'resident-evil': 'Resident Evil'
          }
        },
        profileFrames: PROFILE_FRAMES,
        tierPresentation,
        appearance: {
          ornateStoryIds: [],
          enableAppBackground: true,
          appBackgroundUrl: '',
          enableOrnateSystemDialog: true,
          ornateSystemDialogAfterChapter: 70
        },
        links: {}
      }
    },
    publicBaseUrl: './',
    supabase: {
      url: EXPECTED_STAGING_URL,
      anonKey: keyCheck.key
    },
    auth: {
      googleEnabled: false,
      emailPasswordEnabled: true,
      oauthReturnRoute: 'vault'
    },
    providers: {
      patreon: false,
      boosty: false,
      kofi: false,
      paypal: false,
      discord: false
    },
    features: {
      enableMainArchiveLinks: false,
      enableStudioPreview: false,
      enableFixtureFallbackInProduction: false,
      enableLocalDemoReaderFeatures: false,
      enablePatreonConnect: false,
      enableBoostyDiscordConnect: false,
      enableAccessKeys: true,
      enableGoogleOAuth: false,
      enableReaderGuides: false
    },
    stagingMode: {
      enabled: true,
      projectRef: STAGING_PROJECT_REF,
      label: STAGING_BANNER_LABEL
    }
  };

  const script = buildStagingSiteConfigScript(configObject);
  const lowered = script.toLowerCase();
  if (lowered.includes(FORBIDDEN_PROD_REF)) {
    return {
      ok: false,
      error: 'prod_ref_detected',
      detail: 'Resolved staging config unexpectedly referenced production.'
    };
  }
  if (lowered.includes('service_role')) {
    return {
      ok: false,
      error: 'service_role_key_rejected',
      detail: 'Resolved staging config unexpectedly contained a service_role marker.'
    };
  }
  for (const secretVal of collectForbiddenSecretValues(env)) {
    if (script.includes(secretVal)) {
      return {
        ok: false,
        error: 'secret_leak_prevented',
        detail: 'Blocked unexpected non-public secret value from entering browser config.'
      };
    }
  }

  return {
    ok: true,
    config: configObject,
    script,
    liveTierCount: liveTiers.length,
    mappedTierCount: Object.keys(tierPresentation).length
  };
}

export function buildStagingSiteConfigScript(configObject) {
  const serializedConfig = JSON.stringify(configObject, null, 2);
  const stagingMeta = JSON.stringify(configObject.stagingMode);

  return `/* In-memory STAGING site-config override served by scripts/serve-staging.mjs. */
window.SUBSCRIPTION_SITE_CONFIG = ${serializedConfig};
window.STAGING_MODE = Object.freeze(${stagingMeta});
(function () {
  'use strict';
  if (typeof document === 'undefined') return;
  var meta = window.STAGING_MODE;

  function syncStagingModeProperty() {
    if (window.SUBSCRIPTION_SITE_CONFIG && typeof window.SUBSCRIPTION_SITE_CONFIG === 'object' && !window.SUBSCRIPTION_SITE_CONFIG.stagingMode) {
      window.SUBSCRIPTION_SITE_CONFIG.stagingMode = meta;
    }
  }

  function syncHeight(banner) {
    if (!banner || !document.documentElement) return;
    var h = 32;
    try {
      var rect = banner.getBoundingClientRect();
      if (rect && rect.height > 0) h = Math.max(32, Math.ceil(rect.height));
    } catch (_) {}
    document.documentElement.style.setProperty('--staging-banner-h', h + 'px');
  }

  function mountBanner() {
    syncStagingModeProperty();
    if (!document.documentElement) return;
    document.documentElement.setAttribute('data-staging-env', 'true');
    if (!document.body) return;

    var existing = document.querySelector('[data-staging-banner]');
    if (existing) {
      syncHeight(existing);
      return;
    }

    var banner = document.createElement('div');
    banner.id = 'staging-environment-banner';
    banner.className = 'staging-env-banner';
    banner.setAttribute('role', 'status');
    banner.setAttribute('aria-live', 'polite');
    banner.setAttribute('data-staging-banner', 'true');
    banner.setAttribute('data-staging-project', meta.projectRef);

    var dot = document.createElement('span');
    dot.className = 'staging-env-dot';
    dot.setAttribute('aria-hidden', 'true');

    var badge = document.createElement('span');
    badge.className = 'staging-env-badge';
    badge.textContent = 'STAGING';

    var sep1 = document.createElement('span');
    sep1.className = 'staging-env-sep';
    sep1.setAttribute('aria-hidden', 'true');
    sep1.textContent = '·';

    var ref = document.createElement('code');
    ref.className = 'staging-env-ref';
    ref.textContent = meta.projectRef;

    var sep2 = document.createElement('span');
    sep2.className = 'staging-env-sep';
    sep2.setAttribute('aria-hidden', 'true');
    sep2.textContent = '·';

    var note = document.createElement('span');
    note.className = 'staging-env-note';
    note.textContent = 'SYNTHETIC DATA';

    banner.append(dot, badge, ' ', sep1, ' ', ref, ' ', sep2, ' ', note);
    document.body.prepend(banner);
    syncHeight(banner);

    if (typeof MutationObserver === 'function' && !document.body.__stagingBannerGuard) {
      document.body.__stagingBannerGuard = true;
      var observer = new MutationObserver(function () {
        if (document.body && !document.querySelector('[data-staging-banner]')) {
          mountBanner();
        }
      });
      observer.observe(document.body, { childList: true });
    }
  }

  mountBanner();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      mountBanner();
      setTimeout(mountBanner, 0);
    });
  } else {
    setTimeout(mountBanner, 0);
  }
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('resize', function () {
      syncHeight(document.querySelector('[data-staging-banner]'));
    });
  }
}());
`;
}

export function buildFailClosedSiteConfigScript(errorCode = 'staging_verification_failed') {
  const safeCode = String(errorCode || 'staging_verification_failed').replace(/[^a-z0-9_-]/gi, '_');
  const messageJson = JSON.stringify(STAGING_FAIL_CLOSED_MESSAGE);
  const codeJson = JSON.stringify(safeCode);

  return `/* FAIL-CLOSED STAGING BLOCKER served by scripts/serve-staging.mjs. No production fallback. */
window.SUBSCRIPTION_SITE_CONFIG = {
  siteKey: '',
  siteProfiles: {},
  publicBaseUrl: './',
  supabase: {},
  auth: { googleEnabled: false, emailPasswordEnabled: false },
  providers: { patreon: false, boosty: false, kofi: false, paypal: false, discord: false },
  features: {
    enableMainArchiveLinks: false,
    enableStudioPreview: false,
    enableFixtureFallbackInProduction: false,
    enableLocalDemoReaderFeatures: false,
    enablePatreonConnect: false,
    enableBoostyDiscordConnect: false,
    enableAccessKeys: false,
    enableGoogleOAuth: false,
    enableReaderGuides: false
  },
  stagingMode: {
    enabled: true,
    failClosed: true,
    projectRef: ${JSON.stringify(STAGING_PROJECT_REF)},
    error: ${codeJson}
  }
};
window.STAGING_MODE = Object.freeze({
  enabled: true,
  failClosed: true,
  projectRef: ${JSON.stringify(STAGING_PROJECT_REF)},
  error: ${codeJson}
});
(function () {
  'use strict';
  if (typeof document === 'undefined') return;
  var MSG = ${messageJson};
  var CODE = ${codeJson};

  function renderFailClosed() {
    if (!document.body) return;
    if (document.documentElement) {
      document.documentElement.setAttribute('data-staging-fail-closed', 'true');
    }
    document.title = 'STAGING CONFIGURATION ERROR';

    var existing = document.getElementById('staging-fail-closed-screen');
    if (existing && document.body.children.length === 1 && document.body.firstElementChild === existing) {
      return;
    }

    var overlay = document.createElement('main');
    overlay.id = 'staging-fail-closed-screen';
    overlay.setAttribute('role', 'alert');
    overlay.setAttribute('aria-live', 'assertive');
    overlay.setAttribute('data-staging-fail-closed', 'true');
    overlay.setAttribute('style', [
      'position:fixed',
      'inset:0',
      'z-index:2147483647',
      'display:flex',
      'align-items:center',
      'justify-content:center',
      'padding:24px',
      'background:#1a0709',
      'color:#fff7ed',
      'font-family:system-ui,-apple-system,Segoe UI,sans-serif',
      'box-sizing:border-box'
    ].join(';'));

    var card = document.createElement('div');
    card.setAttribute('style', [
      'max-width:680px',
      'width:100%',
      'padding:32px',
      'border-radius:12px',
      'background:#2a0b0f',
      'border:3px solid #f59e0b',
      'box-shadow:0 24px 64px rgba(0,0,0,0.75)'
    ].join(';'));

    var badge = document.createElement('div');
    badge.textContent = 'FAIL-CLOSED SAFETY BLOCK';
    badge.setAttribute('style', [
      'display:inline-block',
      'padding:4px 10px',
      'border-radius:4px',
      'background:#f59e0b',
      'color:#1a0709',
      'font-size:12px',
      'font-weight:800',
      'letter-spacing:0.1em',
      'margin-bottom:16px'
    ].join(';'));

    var heading = document.createElement('h1');
    heading.textContent = MSG;
    heading.setAttribute('style', [
      'margin:0 0 14px',
      'font-size:22px',
      'line-height:1.35',
      'font-weight:800',
      'color:#ffffff'
    ].join(';'));

    var detail = document.createElement('p');
    detail.textContent = 'Reason code: ' + CODE + '. Fix .env.staging and restart scripts/serve-staging.mjs.';
    detail.setAttribute('style', [
      'margin:0',
      'font-size:14px',
      'line-height:1.6',
      'color:#fde68a',
      'font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace'
    ].join(';'));

    card.append(badge, heading, detail);
    overlay.append(card);
    document.body.replaceChildren(overlay);
  }

  renderFailClosed();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      renderFailClosed();
      setTimeout(renderFailClosed, 0);
    });
  } else {
    setTimeout(renderFailClosed, 0);
  }
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('load', renderFailClosed);
  }
}());
`;
}

export function classifyRequestPath(rawUrl, repoRoot = REPO_ROOT) {
  if (typeof rawUrl !== 'string' || !rawUrl.startsWith('/')) {
    return { allowed: false, status: 403, reason: 'invalid_url' };
  }

  // Strip query string and fragment before path checks (raw check still inspects path portion)
  const rawPath = rawUrl.split('?')[0].split('#')[0];

  // Reject null bytes, backslashes, double slashes, or raw/encoded traversal immediately
  if (
    rawPath.includes('\0') ||
    /%00/i.test(rawPath) ||
    rawPath.includes('\\') ||
    /%5c/i.test(rawPath) ||
    rawPath.includes('//') ||
    /(^|\/)\.\.(\/|$)/.test(rawPath) ||
    /%2e%2e/i.test(rawPath) ||
    /%252e/i.test(rawPath)
  ) {
    return { allowed: false, status: 403, reason: 'traversal_or_malformed' };
  }

  let decodedPath;
  try {
    decodedPath = decodeURIComponent(rawPath);
  } catch {
    return { allowed: false, status: 403, reason: 'malformed_encoding' };
  }

  // Re-check decoded path for null bytes, backslashes, double slashes, traversal, or control chars
  if (
    decodedPath.includes('\0') ||
    decodedPath.includes('\\') ||
    decodedPath.includes('//') ||
    /[\x00-\x1f\x7f]/.test(decodedPath) ||
    decodedPath.split('/').some((seg) => seg === '..' || seg === '.')
  ) {
    return { allowed: false, status: 403, reason: 'decoded_traversal' };
  }

  const lowerPath = decodedPath.toLowerCase();

  // Block any dot-file or dot-directory segment anywhere (e.g. /.env, /.env.staging, /.git/HEAD)
  const segments = decodedPath.split('/').filter(Boolean);
  if (segments.some((seg) => seg.startsWith('.'))) {
    return { allowed: false, status: 403, reason: 'dotfile_blocked' };
  }

  // Block explicitly forbidden directories/prefixes
  for (const prefix of FORBIDDEN_PREFIXES) {
    if (lowerPath === prefix.slice(0, -1) || lowerPath.startsWith(prefix)) {
      return { allowed: false, status: 403, reason: 'forbidden_prefix' };
    }
  }

  // Block explicitly forbidden extensions anywhere
  const ext = path.extname(lowerPath);
  if (ext && FORBIDDEN_EXTENSIONS.has(ext)) {
    return { allowed: false, status: 403, reason: 'forbidden_extension' };
  }
  if (lowerPath.endsWith('.env') || segments.some((seg) => seg.toLowerCase().startsWith('.env'))) {
    return { allowed: false, status: 403, reason: 'env_blocked' };
  }

  // In-memory site-config.js override (ALWAYS intercepted, NEVER served from disk)
  if (lowerPath === SITE_CONFIG_WEB_PATH) {
    return { allowed: true, kind: 'site-config' };
  }

  // Exact allowlisted root files
  if (EXACT_ALLOWED_FILES.has(decodedPath)) {
    const rel = EXACT_ALLOWED_FILES.get(decodedPath);
    return resolveSafeStaticFile(repoRoot, rel);
  }

  // Prefix-allowlisted directories with strict per-prefix extension checks
  for (const rule of PREFIX_ALLOWED_EXTENSIONS) {
    if (decodedPath.startsWith(rule.prefix) && decodedPath.length > rule.prefix.length && !decodedPath.endsWith('/')) {
      if (!ext || !rule.extensions.has(ext)) {
        return { allowed: false, status: 403, reason: 'extension_not_allowed' };
      }
      const rel = decodedPath.slice(1);
      return resolveSafeStaticFile(repoRoot, rel);
    }
  }

  return { allowed: false, status: 403, reason: 'not_in_allowlist' };
}

function resolveSafeStaticFile(repoRoot, relPath) {
  const normalizedRoot = path.resolve(repoRoot);
  const fullPath = path.resolve(normalizedRoot, relPath);
  const rootPrefix = normalizedRoot.endsWith(path.sep) ? normalizedRoot : normalizedRoot + path.sep;

  if (!fullPath.startsWith(rootPrefix)) {
    return { allowed: false, status: 403, reason: 'outside_repo_root' };
  }
  // Defense-in-depth: NEVER allow reading committed site-config.js from disk
  if (path.resolve(fullPath).toLowerCase() === SITE_CONFIG_DISK_PATH.toLowerCase()) {
    return { allowed: false, status: 403, reason: 'site_config_disk_blocked' };
  }

  return {
    allowed: true,
    kind: 'static',
    filePath: fullPath,
    ext: path.extname(fullPath).toLowerCase()
  };
}

export function createStagingRequestHandler({
  siteConfigScript,
  failClosed = false,
  repoRoot = REPO_ROOT
}) {
  const realRepoRoot = fs.realpathSync(repoRoot);
  const realRootPrefix = realRepoRoot.endsWith(path.sep) ? realRepoRoot : realRepoRoot + path.sep;
  const effectiveScript = typeof siteConfigScript === 'string' && siteConfigScript.trim()
    ? siteConfigScript
    : buildFailClosedSiteConfigScript('missing_staging_script');

  return function handleRequest(req, res) {
    const method = (req.method || 'GET').toUpperCase();
    if (method !== 'GET' && method !== 'HEAD') {
      res.writeHead(405, {
        ...SECURITY_HEADERS,
        Allow: 'GET, HEAD',
        'Content-Type': 'text/plain; charset=utf-8'
      });
      res.end(method === 'HEAD' ? undefined : '405 Method Not Allowed');
      return;
    }

    const match = classifyRequestPath(req.url || '/', repoRoot);
    if (!match.allowed) {
      res.writeHead(match.status || 403, {
        ...SECURITY_HEADERS,
        'Content-Type': 'text/plain; charset=utf-8'
      });
      res.end(method === 'HEAD' ? undefined : '403 Forbidden');
      return;
    }

    if (match.kind === 'site-config') {
      const body = Buffer.from(effectiveScript, 'utf8');
      res.writeHead(200, {
        ...SECURITY_HEADERS,
        'Content-Type': 'application/javascript; charset=utf-8',
        'Content-Length': String(body.byteLength),
        'X-Staging-Mode': failClosed ? 'fail-closed' : 'active'
      });
      res.end(method === 'HEAD' ? undefined : body);
      return;
    }

    let realFilePath;
    let stat;
    try {
      realFilePath = fs.realpathSync(match.filePath);
      if (!realFilePath.startsWith(realRootPrefix)) {
        res.writeHead(403, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
        res.end(method === 'HEAD' ? undefined : '403 Forbidden');
        return;
      }
      stat = fs.statSync(realFilePath);
    } catch {
      res.writeHead(404, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(method === 'HEAD' ? undefined : '404 Not Found');
      return;
    }

    if (!stat.isFile()) {
      res.writeHead(403, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(method === 'HEAD' ? undefined : '403 Forbidden');
      return;
    }

    const contentType = MIME_TYPES[match.ext] || 'application/octet-stream';
    res.writeHead(200, {
      ...SECURITY_HEADERS,
      'Content-Type': contentType,
      'Content-Length': String(stat.size)
    });
    if (method === 'HEAD') {
      res.end();
      return;
    }
    const stream = fs.createReadStream(realFilePath);
    stream.on('error', () => {
      if (!res.headersSent) {
        res.writeHead(500, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
      }
      res.end();
    });
    stream.pipe(res);
  };
}

export async function startStagingServer({
  port = DEFAULT_PORT,
  envPath = path.resolve(REPO_ROOT, '.env.staging'),
  skipLiveCheck = false,
  failClosedPreview = false,
  fetchImpl = globalThis.fetch,
  repoRoot = REPO_ROOT
} = {}) {
  const resolved = await resolveStagingConfig({ envPath, skipLiveCheck, fetchImpl });

  if (!resolved.ok && !failClosedPreview) {
    const err = new Error(`[STAGING FAIL-CLOSED] ${resolved.error}: ${resolved.detail}`);
    err.code = resolved.error;
    err.resolved = resolved;
    throw err;
  }

  const isFailClosed = !resolved.ok;
  const siteConfigScript = isFailClosed
    ? buildFailClosedSiteConfigScript(resolved.error)
    : resolved.script;

  const handler = createStagingRequestHandler({
    siteConfigScript,
    failClosed: isFailClosed,
    repoRoot
  });

  const server = http.createServer(handler);

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, DEFAULT_HOST, () => {
      server.removeListener('error', reject);
      resolve();
    });
  });

  const address = server.address();
  const actualPort = typeof address === 'object' && address ? address.port : port;
  const baseUrl = `http://${DEFAULT_HOST}:${actualPort}`;

  return {
    server,
    host: DEFAULT_HOST,
    port: actualPort,
    baseUrl,
    failClosed: isFailClosed,
    resolved,
    close: () => new Promise((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
      if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
    })
  };
}

export function parseCliArgs(argv) {
  const opts = {
    port: DEFAULT_PORT,
    envPath: path.resolve(REPO_ROOT, '.env.staging'),
    skipLiveCheck: false,
    failClosedPreview: false,
    help: false
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      opts.help = true;
    } else if (arg === '--skip-live-check') {
      opts.skipLiveCheck = true;
    } else if (arg === '--fail-closed-preview') {
      opts.failClosedPreview = true;
    } else if (arg === '--port') {
      const next = argv[++i];
      const parsed = Number(next);
      if (!Number.isInteger(parsed) || parsed < 0 || parsed > 65535) {
        throw new Error(`Invalid --port value: ${String(next)}`);
      }
      opts.port = parsed;
    } else if (arg.startsWith('--port=')) {
      const parsed = Number(arg.slice('--port='.length));
      if (!Number.isInteger(parsed) || parsed < 0 || parsed > 65535) {
        throw new Error(`Invalid --port value: ${arg}`);
      }
      opts.port = parsed;
    } else if (arg === '--env') {
      const next = argv[++i];
      if (!next) throw new Error('Missing value for --env');
      opts.envPath = path.resolve(process.cwd(), next);
    } else if (arg.startsWith('--env=')) {
      const val = arg.slice('--env='.length);
      if (!val) throw new Error('Missing value for --env');
      opts.envPath = path.resolve(process.cwd(), val);
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return opts;
}

const isDirectEntry = process.argv[1] && path.resolve(process.argv[1]) === __filename;

if (isDirectEntry) {
  (async () => {
    let opts;
    try {
      opts = parseCliArgs(process.argv.slice(2));
    } catch (err) {
      console.error(`[serve-staging] ${err.message}`);
      process.exit(1);
    }

    if (opts.help) {
      console.log(`Usage: node scripts/serve-staging.mjs [options]

Options:
  --port <number>         Bind port on 127.0.0.1 (default: ${DEFAULT_PORT})
  --env <path>            Path to staging env file (default: .env.staging)
  --skip-live-check       Skip live REST check against staging (offline tests only)
  --fail-closed-preview   Keep server running in fail-closed blocker mode on config failure
  -h, --help              Show this help`);
      process.exit(0);
    }

    try {
      const started = await startStagingServer(opts);
      if (started.failClosed) {
        console.warn(`[serve-staging] Running in FAIL-CLOSED PREVIEW mode at ${started.baseUrl} (error: ${started.resolved.error})`);
        console.warn('[serve-staging] Application startup is blocked; zero production connection possible.');
      } else {
        console.log(`[serve-staging] Staging server listening on ${started.baseUrl} (127.0.0.1 only)`);
        console.log(`[serve-staging] Target project: ${STAGING_PROJECT_REF} (${EXPECTED_STAGING_URL})`);
        console.log(`[serve-staging] Reader: ${started.baseUrl}/index.html`);
        console.log(`[serve-staging] Studio: ${started.baseUrl}/studio.html`);
        console.log(`[serve-staging] Live staging tiers discovered: ${started.resolved.liveTierCount} (mapped presentation: ${started.resolved.mappedTierCount})`);
      }

      const shutdown = async () => {
        try { await started.close(); } catch {}
        process.exit(0);
      };
      process.on('SIGINT', shutdown);
      process.on('SIGTERM', shutdown);
    } catch (err) {
      console.error(err.message);
      console.error('[serve-staging] Refusing to start. No production fallback will ever be attempted.');
      process.exit(1);
    }
  })();
}
