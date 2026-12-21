const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');

function walkJs(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkJs(full));
    else if (entry.name.endsWith('.js')) out.push(full);
  }
  return out.sort();
}

function makeFakeDom() {
  const elements = new Map();
  const makeEl = (tag) => {
    const el = {
      tagName: String(tag || 'DIV').toUpperCase(),
      nodeType: 1,
      className: '',
      hidden: false,
      style: {},
      dataset: {},
      attributes: {},
      children: [],
      childNodes: [],
      textContent: '',
      _html: '',
      classList: {
        _set: new Set(),
        add(c) { this._set.add(c); },
        remove(c) { this._set.delete(c); },
        contains(c) { return this._set.has(c); },
        toggle(c, f) { const next = f === undefined ? !this._set.has(c) : Boolean(f); if (next) this._set.add(c); else this._set.delete(c); return next; }
      },
      setAttribute(k, v) { this.attributes[k] = String(v); },
      getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attributes, k) ? this.attributes[k] : null; },
      appendChild(c) { this.children.push(c); this.childNodes.push(c); return c; },
      addEventListener() {},
      removeEventListener() {},
      querySelector() { return null; },
      querySelectorAll() { return []; },
      get innerHTML() { return this._html; },
      set innerHTML(v) { this._html = String(v || ''); this.children = []; this.childNodes = []; }
    };
    return el;
  };
  return {
    getElementById(id) {
      if (!elements.has(id)) elements.set(id, makeEl('div'));
      return elements.get(id);
    },
    createElement: makeEl,
    createTextNode(t) { return { nodeType: 3, nodeValue: String(t || '') }; },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    addEventListener() {}
  };
}

function loadStudioCore() {
  const doc = makeFakeDom();
  const sandbox = {
    console,
    setTimeout,
    clearTimeout,
    Promise,
    AbortController,
    Date,
    Math,
    JSON,
    Map,
    Set,
    Array,
    Object,
    String,
    Number,
    Boolean,
    RegExp,
    Error,
    Uint32Array,
    Uint8Array,
    TextEncoder,
    crypto: require('node:crypto').webcrypto,
    document: doc,
    window: null,
    location: { reload() {}, hash: '#/writer/chapters' },
    matchMedia: () => ({ matches: false })
  };
  sandbox.window = sandbox;
  const ctx = vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/studio/studio-state.js'), 'utf8'), ctx, { filename: 'studio-state.js' });
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/studio/studio-db.js'), 'utf8'), ctx, { filename: 'studio-db.js' });
  return { win: ctx.window, doc };
}

test('studio.html enforces script load order, local assets exist, and zero banned fonts/CDNs/reader cascade', () => {
  const html = fs.readFileSync(path.join(ROOT, 'studio.html'), 'utf8');
  const scriptSrcs = [...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map(m => m[1].split('?')[0]);
  const styleHrefs = [...html.matchAll(/<link[^>]+rel="stylesheet"[^>]+href="([^"]+)"/g)].map(m => m[1].split('?')[0]);

  const localScripts = scriptSrcs.filter(s => !/^https?:\/\//.test(s));
  const localStyles = styleHrefs.filter(s => !/^https?:\/\//.test(s));

  for (const rel of [...localScripts, ...localStyles]) {
    assert.ok(fs.existsSync(path.join(ROOT, rel)), `Missing local asset referenced by studio.html: ${rel}`);
  }

  const shellIdx = localScripts.indexOf('js/studio/shell.js');
  const mediaIdx = localScripts.indexOf('js/studio/media.js');
  const bootIdx = localScripts.indexOf('js/studio/studio-boot.js');
  assert.ok(shellIdx >= 0 && mediaIdx >= 0, 'shell.js and media.js must both be loaded');
  assert.ok(shellIdx < mediaIdx, 'shell.js must load before media.js');
  assert.equal(bootIdx, localScripts.length - 1, 'studio-boot.js must load last');

  assert.deepEqual(localStyles, ['styles/studio.css', 'styles/studio-writer.css', 'styles/studio-admin.css']);

  for (const rel of ['studio.html', 'styles/studio.css', 'styles/studio-writer.css', 'styles/studio-admin.css']) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.doesNotMatch(src, /\bInter\b/, `${rel} must not reference Inter font`);
    assert.doesNotMatch(src, /tailwind/i, `${rel} must not load Tailwind CDN`);
    assert.doesNotMatch(src, /font-?awesome|fontawesome/i, `${rel} must not load FontAwesome CDN`);
    assert.doesNotMatch(src, /['"]styles\.css/i, `${rel} must not load reader styles.css cascade`);
  }
});

test('js/studio/**/*.js contains zero native alert/confirm/prompt calls', () => {
  const files = walkJs(path.join(ROOT, 'js/studio'));
  const offenders = [];
  for (const file of files) {
    const rel = path.relative(ROOT, file).replace(/\\/g, '/');
    const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
    lines.forEach((line, idx) => {
      const trimmed = line.trim();
      if (trimmed.startsWith('//') || trimmed.startsWith('*')) return;
      if (rel === 'js/studio/studio-ui.js' && /^\s*function\s+(alert|confirm|prompt)\s*\(/.test(line)) return;
      if (/window\.(alert|confirm|prompt)\s*\(/.test(line) || /(?<![.\w])(alert|confirm|prompt)\s*\(/.test(line)) {
        offenders.push(`${rel}:${idx + 1}: ${trimmed}`);
      }
    });
  }
  assert.deepEqual(offenders, [], `Found native dialog calls:\n${offenders.join('\n')}`);
});

test('runWriterMutation trips sticky saveOutcomeUncertain on timeout and StudioState prevents reverting it to false', async () => {
  const { win } = loadStudioCore();
  const fakeClient = { from: () => ({}) };
  win.StudioDB.init({ client: fakeClient, isActive: () => true, user: { id: 'admin-1' } });

  assert.equal(win.StudioState.saveOutcomeUncertain, false);

  await assert.rejects(
    () => win.StudioDB.runWriterMutation((signal) => new Promise((_resolve, reject) => {
      signal.addEventListener('abort', () => {
        const err = new Error('The operation was aborted.');
        err.name = 'AbortError';
        reject(err);
      });
    }), { timeoutMs: 25, label: 'Test chapter save' }),
    (err) => err && err.code === 'writer_save_uncertain'
  );

  assert.equal(win.StudioState.saveOutcomeUncertain, true);

  // Sticky invariant: set({ saveOutcomeUncertain: false }) must be ignored.
  win.StudioState.set({ saveOutcomeUncertain: false });
  assert.equal(win.StudioState.saveOutcomeUncertain, true);

  // clearPersistedUncertainMarker only clears storage note, never the in-memory lock.
  win.StudioState.clearPersistedUncertainMarker();
  assert.equal(win.StudioState.saveOutcomeUncertain, true);

  // Subsequent mutations must immediately fail closed with writer_save_uncertain.
  await assert.rejects(
    () => win.StudioDB.runWriterMutation(() => Promise.resolve({ data: {} }), { label: 'Follow-up write' }),
    (err) => err && err.code === 'writer_save_uncertain'
  );
});

test('is_published chapters never autosave in js/studio/views/editor.js', () => {
  const src = fs.readFileSync(path.join(ROOT, 'js/studio/views/editor.js'), 'utf8');
  assert.match(src, /if\s*\(\s*ch\s*&&\s*ch\.is_published\s*\)\s*\{[\s\S]{0,160}return;/, 'markDirty must return early for published chapters');
  assert.match(src, /if\s*\(\s*!ch\s*\|\|\s*ch\.is_published\s*\|\|\s*st\.saveOutcomeUncertain\s*\)\s*return;/, 'scheduleAutosave must abort for published chapters');
  assert.match(src, /if\s*\(\s*options\.silent\s*&&\s*ch\.is_published\s*\)/, 'saveCurrentChapter must refuse silent autosaves on published chapters');
});

test('save_writer_context_preset and save_studio_media_post RPCs are wired properly', () => {
  const dbSrc = fs.readFileSync(path.join(ROOT, 'js/studio/studio-db.js'), 'utf8');
  const mediaSrc = fs.readFileSync(path.join(ROOT, 'js/studio/media.js'), 'utf8');
  assert.match(dbSrc, /sb\.rpc\(\s*'save_writer_context_preset'/);
  assert.match(mediaSrc, /client\.rpc\(\s*'save_studio_media_post'/);
});

test('writer_context_blocks uses block_type (never section) and writer_context_preset_items orders by position', async () => {
  const { win } = loadStudioCore();
  const recorded = { updates: [], orders: [] };
  const makeQuery = (table) => {
    const q = {
      _table: table,
      select() { return q; },
      eq() { return q; },
      in() { return q; },
      order(col, opts) { recorded.orders.push({ table, col, opts }); return q; },
      update(payload) { recorded.updates.push({ table, payload }); return q; },
      insert(payload) { recorded.updates.push({ table, payload }); return q; },
      single() { return q; },
      abortSignal() { return Promise.resolve({ data: { id: 'b1', ...recorded.updates[recorded.updates.length - 1]?.payload }, error: null }); },
      then(resolve) {
        if (table === 'writer_context_presets') return resolve({ data: [{ id: 'p1', name: 'Preset' }], error: null });
        return resolve({ data: [], error: null });
      }
    };
    return q;
  };
  win.StudioDB.init({ client: { from: makeQuery }, isActive: () => true, user: { id: 'admin-1' } });

  await win.StudioDB.loadContextWorkspace('story-1');
  const presetItemOrder = recorded.orders.find(o => o.table === 'writer_context_preset_items');
  assert.ok(presetItemOrder, 'loadContextWorkspace must query writer_context_preset_items');
  assert.equal(presetItemOrder.col, 'position', 'writer_context_preset_items must order by position, not sort_order');

  await win.StudioDB.saveContextBlock('b1', { section: 'outline', title: 'Arc 1', content: 'Notes' });
  const blockWrite = recorded.updates.find(u => u.table === 'writer_context_blocks');
  assert.ok(blockWrite, 'saveContextBlock must write to writer_context_blocks');
  assert.equal(blockWrite.payload.block_type, 'outline');
  assert.equal(Object.prototype.hasOwnProperty.call(blockWrite.payload, 'section'), false);

  const contextSrc = fs.readFileSync(path.join(ROOT, 'js/studio/views/context.js'), 'utf8');
  const contextCode = contextSrc.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
  assert.doesNotMatch(contextCode, /writer_context_preset_items[\s\S]{0,160}\.order\(\s*['"]sort_order['"]/);
  assert.match(contextCode, /writer_context_preset_items[\s\S]{0,200}\.order\(\s*['"]position['"]/);
  assert.match(contextCode, /block_type/);
});

test('.chapter-media-embed is stripped in Markdown, Plain, Rich, and Context exports', () => {
  const editorSrc = fs.readFileSync(path.join(ROOT, 'js/studio/writer-editor.js'), 'utf8');
  const workbenchSrc = fs.readFileSync(path.join(ROOT, 'js/studio/writer-workbench.js'), 'utf8');
  const dbSrc = fs.readFileSync(path.join(ROOT, 'js/studio/studio-db.js'), 'utf8');

  // Markdown export strips via stripMediaEmbedsFromHtml AND Turndown rule
  assert.match(editorSrc, /function exportChapterMarkdown[\s\S]{0,600}stripMediaEmbedsFromHtml/);
  assert.match(editorSrc, /td\.addRule\('mediaEmbedStrip'[\s\S]{0,200}chapter-media-embed/);
  // Plain text export strips via stripMediaEmbedsFromHtml AND richExportPlainText skip
  assert.match(editorSrc, /function exportChapterPlainText[\s\S]{0,300}stripMediaEmbedsFromHtml/);
  assert.match(editorSrc, /classList\.contains\('chapter-media-embed'\)\) return ''/);
  // Rich text export strips via stripMediaEmbedsFromHtml
  assert.match(editorSrc, /function exportChapterRichText[\s\S]{0,300}stripMediaEmbedsFromHtml/);
  // Context workbench strips in plainFromHtml, countWords, and Turndown cache
  assert.match(workbenchSrc, /function plainFromHtml[\s\S]{0,250}chapter-media-embed/);
  assert.match(workbenchSrc, /td\.addRule\('stripMediaEmbed'[\s\S]{0,200}chapter-media-embed/);
  // DB word count strips embeds
  assert.match(dbSrc, /function stripHtmlForCount[\s\S]{0,200}chapter-media-embed/);
});

test('Patreon Phase 4 write fence, retired admin_patreon_recheck, and zero profiles.email queries', async () => {
  const { win } = loadStudioCore();
  let invoked = false;
  win.StudioDB.init({
    client: {
      from: () => { throw new Error('Should not hit DB for fenced Patreon writes'); },
      functions: { invoke: () => { invoked = true; throw new Error('Should not invoke Edge Function for retired recheck'); } }
    },
    isActive: () => true,
    user: { id: 'admin-1' }
  });

  await assert.rejects(
    () => win.StudioDB.grantEntitlement({ user_id: 'u1', tier_id: 't1', provider: 'patreon', source: 'patreon' }),
    /reconciler/i
  );
  await assert.rejects(
    () => win.StudioDB.revokeEntitlement('ent-1', 'patreon'),
    /reconciler/i
  );
  const recheck = await win.StudioDB.recheckPatreon('conn-1');
  assert.equal(recheck.ok, false);
  assert.equal(recheck.status, 'retired');
  assert.equal(invoked, false);

  const readersSrc = fs.readFileSync(path.join(ROOT, 'js/studio/views/readers.js'), 'utf8');
  assert.match(readersSrc, /Reconciler-managed/);
  assert.match(readersSrc, /Recheck retired/);
  assert.doesNotMatch(readersSrc, /provider:\s*'admin_patreon_recheck'/);

  for (const file of walkJs(path.join(ROOT, 'js/studio'))) {
    const rel = path.relative(ROOT, file).replace(/\\/g, '/');
    const src = fs.readFileSync(file, 'utf8');
    const lines = src.split(/\r?\n/);
    lines.forEach((line, idx) => {
      const trimmed = line.trim();
      if (trimmed.startsWith('//') || trimmed.startsWith('*')) return;
      assert.doesNotMatch(line, /profiles\.email|\.select\([^)]*\bemail\b|\.eq\(\s*['"]email['"]/, `${rel}:${idx + 1} must not query profiles.email`);
    });
  }
});

test('protected legacy surfaces have zero git diffs and admin.html legacy recalc is neutralized', () => {
  const out = execFileSync('git', [
    'diff', '--name-only', '--',
    'writer.html', 'js/writer-ai-chat.js', 'js/writer-summary-manager.js'
  ], { cwd: ROOT, encoding: 'utf8' }).trim();
  assert.equal(out, '', `Protected legacy files were modified:\n${out}`);

  const adminHtml = fs.readFileSync(path.join(ROOT, 'admin.html'), 'utf8');
  assert.doesNotMatch(adminHtml, /if\s*\(!options\.skipRolling\s*&&\s*saved\?\.story_id\)\s*await\s+DB\.recalculateStoryAccess/, 'admin.html must not auto-run DB.recalculateStoryAccess on saveChapter');
  assert.match(adminHtml, /studio\.html#\/writer\/chapters/, 'admin.html must redirect chapter publishing/access to studio.html');
});
