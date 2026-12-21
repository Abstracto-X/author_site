import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';

import {
  REPO_ROOT,
  STAGING_PROJECT_REF,
  EXPECTED_STAGING_URL,
  FORBIDDEN_PROD_REF,
  STAGING_SITE_KEY,
  STAGING_BANNER_LABEL,
  STAGING_FAIL_CLOSED_MESSAGE,
  resolveStagingConfig,
  startStagingServer
} from '../scripts/serve-staging.mjs';

function makeFakeJwt(payloadObj) {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify(payloadObj)).toString('base64url');
  const sig = 'synthetic_test_signature_0123456789abcdef';
  return `${header}.${payload}.${sig}`;
}

function makeTempEnvFile(lines) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'staging-web-test-'));
  const filePath = path.join(dir, '.env.staging.test');
  fs.writeFileSync(filePath, lines.join('\n') + '\n', 'utf8');
  return { dir, filePath };
}

function rawHttpGet(port, rawPath, method = 'GET') {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: '127.0.0.1', port, path: rawPath, method },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          resolve({
            status: res.statusCode,
            headers: res.headers,
            body: Buffer.concat(chunks).toString('utf8')
          });
        });
      }
    );
    req.on('error', reject);
    req.end();
  });
}

function createMinimalDomSandbox(pageHref) {
  const domListeners = [];
  const winListeners = [];
  const headChildren = [];
  const storageMap = new Map();

  function makeElement(tagName) {
    const attrs = new Map();
    const children = [];
    const el = {
      tagName: String(tagName || 'div').toUpperCase(),
      id: '',
      className: '',
      children,
      childNodes: children,
      _text: '',
      style: {
        _props: new Map(),
        setProperty(k, v) { this._props.set(k, String(v)); },
        getPropertyValue(k) { return this._props.get(k) || ''; }
      },
      setAttribute(k, v) {
        attrs.set(k, String(v));
        if (k === 'id') this.id = String(v);
        if (k === 'class') this.className = String(v);
      },
      getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
      hasAttribute(k) { return attrs.has(k); },
      append(...nodes) {
        for (const n of nodes) children.push(n);
      },
      appendChild(node) {
        children.push(node);
        return node;
      },
      prepend(...nodes) {
        for (let i = nodes.length - 1; i >= 0; i--) children.unshift(nodes[i]);
      },
      replaceChildren(...nodes) {
        children.length = 0;
        for (const n of nodes) children.push(n);
      },
      remove() {},
      getBoundingClientRect() { return { height: 32, width: 1280 }; },
      get firstElementChild() { return children.find((c) => c && typeof c === 'object') || null; },
      get textContent() {
        if (children.length === 0) return this._text;
        return children.map((c) => (typeof c === 'string' ? c : c.textContent)).join('');
      },
      set textContent(v) {
        children.length = 0;
        this._text = String(v);
      }
    };
    return el;
  }

  const documentElement = makeElement('html');
  const head = makeElement('head');
  head.appendChild = (node) => { headChildren.push(node); head.children.push(node); return node; };
  const body = makeElement('body');

  function findInTree(root, predicate) {
    if (!root || typeof root !== 'object') return null;
    if (predicate(root)) return root;
    for (const c of root.children || []) {
      const hit = findInTree(c, predicate);
      if (hit) return hit;
    }
    return null;
  }

  const document = {
    readyState: 'interactive',
    title: '',
    documentElement,
    head,
    body,
    createElement: makeElement,
    getElementById(id) {
      return findInTree(body, (n) => n.id === id);
    },
    querySelector(sel) {
      if (sel === '[data-staging-banner]') {
        return findInTree(body, (n) => n.hasAttribute && n.hasAttribute('data-staging-banner'));
      }
      if (sel === '[data-staging-fail-closed]') {
        return findInTree(body, (n) => n.hasAttribute && n.hasAttribute('data-staging-fail-closed'));
      }
      if (sel === 'meta[name="description"]') return null;
      return null;
    },
    addEventListener(type, fn) {
      if (type === 'DOMContentLoaded') domListeners.push(fn);
    }
  };

  const localStorage = {
    get length() { return storageMap.size; },
    key(i) { return Array.from(storageMap.keys())[i] ?? null; },
    getItem(k) { return storageMap.has(String(k)) ? storageMap.get(String(k)) : null; },
    setItem(k, v) { storageMap.set(String(k), String(v)); },
    removeItem(k) { storageMap.delete(String(k)); }
  };

  const timers = [];
  const sandbox = {
    URL,
    atob: (b64) => Buffer.from(b64, 'base64').toString('binary'),
    console: { log() {}, warn() {}, error() {} },
    document,
    localStorage,
    setTimeout(fn) { timers.push(fn); return timers.length; },
    clearTimeout() {},
    addEventListener(type, fn) { winListeners.push({ type, fn }); },
    location: { href: pageHref }
  };
  sandbox.window = sandbox;

  return {
    context: vm.createContext(sandbox),
    sandbox,
    headChildren,
    storageMap,
    flushDomLifecycle() {
      for (const fn of domListeners) fn();
      while (timers.length) {
        const fn = timers.shift();
        fn();
      }
    }
  };
}

test('1. Committed js/subscription/site-config.js targets production and NEVER mentions staging', () => {
  const committedPath = path.join(REPO_ROOT, 'js', 'subscription', 'site-config.js');
  const content = fs.readFileSync(committedPath, 'utf8');
  assert.ok(content.includes(FORBIDDEN_PROD_REF), 'committed site-config.js must still target production ref');
  assert.ok(!content.includes(STAGING_PROJECT_REF), 'committed site-config.js must NEVER mention staging ref');
  assert.ok(!content.includes(STAGING_SITE_KEY), 'committed site-config.js must NEVER mention staging siteKey');
});

test('2. Strict static asset allowlist rejects secrets, scripts, migrations, docs, .git, and traversal', async (t) => {
  const stagingAnonJwt = makeFakeJwt({ role: 'anon', ref: STAGING_PROJECT_REF, iss: 'supabase' });
  const { dir, filePath } = makeTempEnvFile([
    `STAGING_SUPABASE_URL=${EXPECTED_STAGING_URL}`,
    `STAGING_ANON_KEY=${stagingAnonJwt}`
  ]);
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const started = await startStagingServer({
    port: 0,
    envPath: filePath,
    skipLiveCheck: true
  });
  t.after(() => started.close());

  assert.equal(started.host, '127.0.0.1');

  const blockedPaths = [
    '/.env.staging',
    '/.ENV.STAGING',
    '/.env',
    '/scripts/serve-staging.mjs',
    '/Scripts/serve-staging.mjs',
    '/scripts/database/phase4-staging-bootstrap.sql',
    '/supabase/config.toml',
    '/docs/DATABASE_CONTEXT.md',
    '/Docs/DATABASE_CONTEXT.md',
    '/.git/HEAD',
    '/../.env.staging',
    '/%2e%2e/.env.staging',
    '/js/%2e%2e/%2e%2e/.env.staging',
    '/styles/sites/README.md',
    '/workers/patreon-reconciler-cron/wrangler.toml',
    '/tests/staging-frontend-isolation.test.mjs',
    '/database/sql/01_schema.sql',
    '/admin.html',
    '/writer.html',
    '/index.html%00.css',
    '/js/subscription//site-config.js',
    '/..\\..\\.env.staging'
  ];

  for (const blocked of blockedPaths) {
    const res = await rawHttpGet(started.port, blocked);
    assert.ok(
      res.status === 403 || res.status === 404,
      `Expected 403/404 for ${blocked}, got ${res.status}`
    );
    assert.ok(!res.body.includes(FORBIDDEN_PROD_REF), `Blocked response for ${blocked} must not leak prod ref`);
    assert.ok(!res.body.includes(stagingAnonJwt), `Blocked response for ${blocked} must not leak env values`);
  }

  const postRes = await rawHttpGet(started.port, '/index.html', 'POST');
  assert.equal(postRes.status, 405, 'Non-GET/HEAD methods must return 405');

  const allowedAssets = [
    { path: '/', type: 'text/html' },
    { path: '/index.html', type: 'text/html' },
    { path: '/studio.html', type: 'text/html' },
    { path: '/styles.css?v=20261214.4', type: 'text/css' },
    { path: '/styles/studio.css?v=6', type: 'text/css' },
    { path: '/styles/sites/staging-banner.css', type: 'text/css' },
    { path: '/js/subscription/site-bootstrap.js?v=20261109.28', type: 'application/javascript' },
    { path: '/vendor/supabase/supabase-2.111.0.min.js', type: 'application/javascript' },
    { path: '/assets/profile-frames/tier-banner-licker.png', type: 'image/png' }
  ];

  for (const asset of allowedAssets) {
    const res = await rawHttpGet(started.port, asset.path);
    assert.equal(res.status, 200, `Expected 200 for allowed asset ${asset.path}, got ${res.status}`);
    assert.ok(
      String(res.headers['content-type'] || '').startsWith(asset.type),
      `Expected Content-Type ${asset.type} for ${asset.path}, got ${res.headers['content-type']}`
    );
    assert.equal(res.headers['cache-control'], 'no-store');
  }
});

test('3. Invalid/missing env, prod ref, service-role key, or failed live check trigger fail-closed (never prod)', async (t) => {
  const missingEnvPath = path.join(os.tmpdir(), `nonexistent-${Date.now()}-${Math.random()}.env.staging`);

  // 3a. Missing .env.staging fails closed on programmatic startup & CLI
  await assert.rejects(
    () => startStagingServer({ port: 0, envPath: missingEnvPath, skipLiveCheck: true }),
    (err) => err.code === 'missing_env_file'
  );

  let cliFailed = false;
  try {
    execFileSync(process.execPath, [
      path.join(REPO_ROOT, 'scripts', 'serve-staging.mjs'),
      '--env', missingEnvPath,
      '--port', '0',
      '--skip-live-check'
    ], { stdio: 'pipe' });
  } catch (err) {
    cliFailed = err.status !== 0;
  }
  assert.equal(cliFailed, true, 'CLI must exit non-zero when .env.staging is missing');

  // 3b. Production URL ref rejected
  const prodUrlEnv = makeTempEnvFile([
    `STAGING_SUPABASE_URL=https://${FORBIDDEN_PROD_REF}.supabase.co`,
    `STAGING_ANON_KEY=${makeFakeJwt({ role: 'anon', ref: STAGING_PROJECT_REF })}`
  ]);
  t.after(() => fs.rmSync(prodUrlEnv.dir, { recursive: true, force: true }));
  const prodUrlRes = await resolveStagingConfig({ envPath: prodUrlEnv.filePath, skipLiveCheck: true });
  assert.equal(prodUrlRes.ok, false);
  assert.equal(prodUrlRes.error, 'prod_ref_detected');

  // 3c. JWT with prod ref rejected
  const prodJwtEnv = makeTempEnvFile([
    `STAGING_SUPABASE_URL=${EXPECTED_STAGING_URL}`,
    `STAGING_ANON_KEY=${makeFakeJwt({ role: 'anon', ref: FORBIDDEN_PROD_REF })}`
  ]);
  t.after(() => fs.rmSync(prodJwtEnv.dir, { recursive: true, force: true }));
  const prodJwtRes = await resolveStagingConfig({ envPath: prodJwtEnv.filePath, skipLiveCheck: true });
  assert.equal(prodJwtRes.ok, false);
  assert.equal(prodJwtRes.error, 'prod_ref_detected');

  // 3d. service_role JWT rejected
  const serviceRoleEnv = makeTempEnvFile([
    `STAGING_SUPABASE_URL=${EXPECTED_STAGING_URL}`,
    `STAGING_ANON_KEY=${makeFakeJwt({ role: 'service_role', ref: STAGING_PROJECT_REF })}`
  ]);
  t.after(() => fs.rmSync(serviceRoleEnv.dir, { recursive: true, force: true }));
  const serviceRoleRes = await resolveStagingConfig({ envPath: serviceRoleEnv.filePath, skipLiveCheck: true });
  assert.equal(serviceRoleRes.ok, false);
  assert.equal(serviceRoleRes.error, 'service_role_key_rejected');

  // 3e. Failed live REST verification fails closed
  const validEnv = makeTempEnvFile([
    `STAGING_SUPABASE_URL=${EXPECTED_STAGING_URL}`,
    `STAGING_ANON_KEY=${makeFakeJwt({ role: 'anon', ref: STAGING_PROJECT_REF })}`
  ]);
  t.after(() => fs.rmSync(validEnv.dir, { recursive: true, force: true }));
  const failedLive = await resolveStagingConfig({
    envPath: validEnv.filePath,
    skipLiveCheck: false,
    fetchImpl: async () => ({ ok: false, status: 503, json: async () => [] })
  });
  assert.equal(failedLive.ok, false);
  assert.equal(failedLive.error, 'live_check_http_error');

  // 3f. Degraded --fail-closed-preview mode blocks app startup & renders fail-closed UI
  const degraded = await startStagingServer({
    port: 0,
    envPath: prodUrlEnv.filePath,
    skipLiveCheck: true,
    failClosedPreview: true
  });
  t.after(() => degraded.close());

  assert.equal(degraded.failClosed, true);
  const cfgRes = await rawHttpGet(degraded.port, '/js/subscription/site-config.js?v=20261109.28');
  assert.equal(cfgRes.status, 200);
  assert.equal(cfgRes.headers['x-staging-mode'], 'fail-closed');
  assert.ok(!cfgRes.body.toLowerCase().includes(FORBIDDEN_PROD_REF), 'Fail-closed script must never mention prod ref');
  assert.ok(cfgRes.body.includes(STAGING_FAIL_CLOSED_MESSAGE), 'Fail-closed script must include exact error copy');

  // Evaluate with real site-settings.js and site-bootstrap.js to prove startup is blocked on BOTH studio.html and index.html
  for (const page of ['studio.html', 'index.html']) {
    const dom = createMinimalDomSandbox(`http://127.0.0.1:${degraded.port}/${page}`);
    dom.sandbox.document.readyState = 'loading';
    vm.runInContext(cfgRes.body, dom.context);
    vm.runInContext(fs.readFileSync(path.join(REPO_ROOT, 'js', 'subscription', 'site-settings.js'), 'utf8'), dom.context);
    vm.runInContext(fs.readFileSync(path.join(REPO_ROOT, 'js', 'subscription', 'site-bootstrap.js'), 'utf8'), dom.context);
    if (page === 'index.html') {
      // Simulate index.html's inline fallback listener that tries to replace body with generic "Site setup required"
      dom.sandbox.document.addEventListener('DOMContentLoaded', () => {
        if (dom.sandbox.SITE_CONFIGURATION_STATUS?.ok === true && dom.sandbox.SiteStorage) return;
        const generic = dom.sandbox.document.createElement('main');
        generic.textContent = 'Site setup required';
        dom.sandbox.document.body.replaceChildren(generic);
      });
    }
    dom.flushDomLifecycle();

    assert.equal(dom.sandbox.SITE_CONFIGURATION_STATUS.ok, false, `${page}: SITE_CONFIGURATION_STATUS.ok must be false in fail-closed mode`);
    assert.equal(dom.sandbox.SUBSCRIPTION_SITE_CONFIG.supabase.url, undefined, `${page}: No Supabase URL may be configured in fail-closed mode`);
    const overlay = dom.sandbox.document.querySelector('[data-staging-fail-closed]');
    assert.ok(overlay, `${page}: Fail-closed overlay must remain mounted in document.body`);
    assert.equal(overlay.getAttribute('role'), 'alert');
    assert.ok(overlay.textContent.includes(STAGING_FAIL_CLOSED_MESSAGE));
  }
});

test('4. Valid staging config serves isolated site-config.js with dynamic tiers, banner, and zero secrets', async (t) => {
  const stagingAnonJwt = makeFakeJwt({ role: 'anon', ref: STAGING_PROJECT_REF, iss: 'supabase' });
  const fakeServiceRole = makeFakeJwt({ role: 'service_role', ref: STAGING_PROJECT_REF, iss: 'supabase' });
  const fakeDbUrl = 'postgresql://postgres:super_secret_db_pw_12345@db.hrhoaodazzctmzuhsicp.supabase.co:5432/postgres';
  const fakeResendKey = 're_super_secret_resend_token_987654321';

  const { dir, filePath } = makeTempEnvFile([
    `STAGING_SUPABASE_URL=${EXPECTED_STAGING_URL}`,
    `STAGING_ANON_KEY=${stagingAnonJwt}`,
    `STAGING_SERVICE_ROLE_KEY=${fakeServiceRole}`,
    `STAGING_DB_URL=${fakeDbUrl}`,
    `STAGING_RESEND_API_KEY=${fakeResendKey}`
  ]);
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const mockLiveTiers = [
    { id: '11111111-1111-4111-8111-111111111105', slug: 'webnovel-pass', name: 'Mature Access Pass', tier_rank: 5, is_active: true },
    { id: '11111111-1111-4111-8111-111111111109', slug: 'member', name: 'Member', tier_rank: 10, is_active: true },
    { id: '22222222-2222-4222-8222-222222222222', slug: 'resident-licker', name: 'Resident Licker', tier_rank: 10, is_active: true },
    { id: '33333333-3333-4333-8333-333333333333', slug: 'resident-tyrant', name: 'Resident Tyrant', tier_rank: 20, is_active: true },
    { id: '44444444-4444-4444-8444-444444444444', slug: 'resident-nemesis', name: 'Resident Nemesis', tier_rank: 30, is_active: true },
    { id: '55555555-5555-4555-8555-555555555555', slug: 'resident-evil', name: 'Resident Evil', tier_rank: 40, is_active: true }
  ];

  let requestedEndpoint = '';
  const started = await startStagingServer({
    port: 0,
    envPath: filePath,
    skipLiveCheck: false,
    fetchImpl: async (url, init) => {
      requestedEndpoint = String(url);
      assert.equal(init.headers.apikey, stagingAnonJwt);
      return { ok: true, status: 200, json: async () => mockLiveTiers };
    }
  });
  t.after(() => started.close());

  assert.equal(
    requestedEndpoint,
    `${EXPECTED_STAGING_URL}/rest/v1/reader_access_tiers?select=id,slug,name,tier_rank,is_active`
  );

  const cfgRes = await rawHttpGet(started.port, '/js/subscription/site-config.js?v=20261109.28');
  assert.equal(cfgRes.status, 200);
  assert.equal(cfgRes.headers['x-staging-mode'], 'active');

  // Case-variation bypass check (Windows case-insensitive FS must still serve in-memory staging config, never disk)
  const upperCfgRes = await rawHttpGet(started.port, '/JS/SUBSCRIPTION/SITE-CONFIG.JS');
  assert.equal(upperCfgRes.status, 200);
  assert.equal(upperCfgRes.headers['x-staging-mode'], 'active');
  assert.ok(!upperCfgRes.body.toLowerCase().includes(FORBIDDEN_PROD_REF));

  // Strict secret & prod isolation checks on raw emitted JS
  assert.ok(cfgRes.body.includes(EXPECTED_STAGING_URL));
  assert.ok(cfgRes.body.includes(STAGING_SITE_KEY));
  assert.ok(cfgRes.body.includes('styles/sites/staging-banner.css'));
  assert.ok(!cfgRes.body.toLowerCase().includes(FORBIDDEN_PROD_REF), 'Must never mention production project ref');
  assert.ok(!cfgRes.body.toLowerCase().includes('service_role'), 'Must never contain service_role');
  assert.ok(!cfgRes.body.includes(fakeServiceRole), 'Must never leak STAGING_SERVICE_ROLE_KEY');
  assert.ok(!cfgRes.body.includes(fakeDbUrl), 'Must never leak STAGING_DB_URL');
  assert.ok(!cfgRes.body.includes(fakeResendKey), 'Must never leak STAGING_RESEND_API_KEY');

  // Evaluate with real site-settings.js, site-bootstrap.js, and site-storage.js for BOTH surfaces
  for (const page of ['index.html', 'studio.html']) {
    const dom = createMinimalDomSandbox(`http://127.0.0.1:${started.port}/${page}`);
    vm.runInContext(cfgRes.body, dom.context);
    vm.runInContext(fs.readFileSync(path.join(REPO_ROOT, 'js', 'subscription', 'site-settings.js'), 'utf8'), dom.context);
    vm.runInContext(fs.readFileSync(path.join(REPO_ROOT, 'js', 'subscription', 'site-bootstrap.js'), 'utf8'), dom.context);
    vm.runInContext(fs.readFileSync(path.join(REPO_ROOT, 'js', 'subscription', 'site-storage.js'), 'utf8'), dom.context);
    dom.flushDomLifecycle();

    assert.equal(dom.sandbox.SITE_CONFIGURATION_STATUS.ok, true, `${page} bootstrap must succeed`);
    const resolved = dom.sandbox.SUBSCRIPTION_SITE_CONFIG;
    assert.equal(resolved.siteKey, STAGING_SITE_KEY);
    assert.equal(resolved.siteName, '[STAGING] EvilArchives');
    assert.equal(resolved.supabase.url, EXPECTED_STAGING_URL);
    assert.equal(resolved.supabase.anonKey, stagingAnonJwt);
    assert.deepEqual(Array.from(resolved.stylesheets), ['styles/sites/staging-banner.css']);
    assert.equal(resolved.providers.patreon, false);
    assert.equal(resolved.providers.boosty, false);
    assert.equal(resolved.auth.googleEnabled, false);
    assert.equal(resolved.auth.emailPasswordEnabled, true);
    assert.equal(resolved.writerTestAccount.enabled, true);
    assert.equal(resolved.writerTestAccount.accountEmail, 'staging-test-override@staging.invalid');
    assert.equal(resolved.stagingMode.enabled, true);
    assert.equal(resolved.stagingMode.projectRef, STAGING_PROJECT_REF);
    assert.equal(resolved.stagingMode.label, STAGING_BANNER_LABEL);

    // Verify dynamic tierPresentation UUIDs resolved cleanly through SiteSettings (and excludes legacy member & webnovel-pass)
    assert.equal(resolved.tierPresentation['11111111-1111-4111-8111-111111111105'], undefined);
    assert.equal(resolved.tierPresentation['11111111-1111-4111-8111-111111111109'], undefined);
    assert.equal(resolved.tierPresentation['22222222-2222-4222-8222-222222222222'].className, 'licker');
    assert.equal(resolved.tierPresentation['33333333-3333-4333-8333-333333333333'].className, 'tyrant');
    assert.equal(resolved.tierPresentation['44444444-4444-4444-8444-444444444444'].className, 'nemesis');
    assert.equal(resolved.tierPresentation['55555555-5555-4555-8555-555555555555'].siteTheme, 'evil');

    // Verify staging-banner.css stylesheet injected by site-bootstrap.js
    const styleLink = dom.headChildren.find((n) => n.href === 'styles/sites/staging-banner.css');
    assert.ok(styleLink, `${page} must load styles/sites/staging-banner.css`);

    // Verify immediate non-dismissible top banner mounted before auth
    const banner = dom.sandbox.document.querySelector('[data-staging-banner]');
    assert.ok(banner, `${page} must immediately mount [data-staging-banner]`);
    assert.equal(banner.getAttribute('role'), 'status');
    assert.ok(banner.textContent.includes('STAGING'));
    assert.ok(banner.textContent.includes(STAGING_PROJECT_REF));
    assert.ok(banner.textContent.includes('SYNTHETIC DATA'));
    assert.equal(dom.sandbox.document.documentElement.getAttribute('data-staging-env'), 'true');

    // Verify SiteStorage namespaces strictly to evilarchives-staging + staging URL
    dom.sandbox.SiteStorage.local.setItem('probe', '1');
    const keys = Array.from(dom.storageMap.keys());
    assert.ok(
      keys.some((k) => k.startsWith(`author-site:v1:${STAGING_SITE_KEY}:${encodeURIComponent(EXPECTED_STAGING_URL)}:`)),
      `${page} SiteStorage must namespace to staging siteKey + URL`
    );
    assert.ok(!keys.some((k) => k.includes(FORBIDDEN_PROD_REF)), 'SiteStorage must never touch production namespace');
  }
});

test('5. Live local .env.staging resolves cleanly against staging hrhoaodazzctmzuhsicp without leaking secrets', async (t) => {
  const realEnvPath = path.join(REPO_ROOT, '.env.staging');
  if (!fs.existsSync(realEnvPath)) {
    t.skip('.env.staging not present in this checkout');
    return;
  }

  const res = await resolveStagingConfig({ envPath: realEnvPath, skipLiveCheck: false });
  assert.equal(res.ok, true, `Expected live staging resolution to succeed, got: ${res.error} (${res.detail || ''})`);
  assert.equal(res.config.siteKey, STAGING_SITE_KEY);
  assert.equal(res.config.supabase.url, EXPECTED_STAGING_URL);
  assert.ok(!res.script.toLowerCase().includes(FORBIDDEN_PROD_REF));
  assert.ok(!res.script.toLowerCase().includes('service_role'));
});
