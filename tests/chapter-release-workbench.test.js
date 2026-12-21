const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');

function makeSandbox() {
  const sandbox = {
    console,
    URL,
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
    Promise,
    AbortController,
    setTimeout,
    clearTimeout,
    Uint32Array,
    Uint8Array,
    TextEncoder,
    crypto: require('node:crypto').webcrypto,
    document: {
      getElementById() { return null; },
      createElement() { return { style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {} }, appendChild() {}, setAttribute() {}, addEventListener() {} }; },
      createTextNode(t) { return { nodeValue: t }; }
    },
    location: { href: 'https://cornyshitler.pages.dev/studio.html', reload() {}, hash: '#/writer/chapters' },
    matchMedia: () => ({ matches: false }),
    SUBSCRIPTION_SITE_CONFIG: {
      publicBaseUrl: 'https://cornyshitler.pages.dev/'
    }
  };
  sandbox.window = sandbox;
  const ctx = vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/studio/studio-state.js'), 'utf8'), ctx, { filename: 'studio-state.js' });
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/studio/studio-db.js'), 'utf8'), ctx, { filename: 'studio-db.js' });
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/studio/writer-workbench.js'), 'utf8'), ctx, { filename: 'writer-workbench.js' });
  return ctx.window;
}

const TIERS = [
  { id: 't-pass', slug: 'webnovel-pass', name: 'Mature Access Pass', tier_rank: 5, is_active: true },
  { id: 't-member', slug: 'member', name: 'Legacy Member', tier_rank: 10, is_active: false },
  { id: 't-licker', slug: 'resident-licker', name: 'Resident Licker', tier_rank: 10, is_active: true },
  { id: 't-tyrant', slug: 'resident-tyrant', name: 'Resident Tyrant', tier_rank: 20, is_active: true },
  { id: 't-nemesis', slug: 'resident-nemesis', name: 'Resident Nemesis', tier_rank: 30, is_active: true },
  { id: 't-evil', slug: 'resident-evil', name: 'Resident Evil', tier_rank: 40, is_active: true }
];

test('StudioState tier helpers include webnovel-pass, exclude inactive member, and enforce NSFW floor', () => {
  const win = makeSandbox();
  win.StudioState.tiers = TIERS;

  const selectable = win.StudioState.getSelectableTiers();
  assert.deepEqual(selectable.map(t => t.slug), [
    'webnovel-pass', 'resident-licker', 'resident-tyrant', 'resident-nemesis', 'resident-evil'
  ]);

  const paid = win.StudioState.getPaidTiers();
  assert.deepEqual(paid.map(t => t.slug), [
    'resident-licker', 'resident-tyrant', 'resident-nemesis', 'resident-evil'
  ]);

  const sfwOpts = win.StudioState.getChapterSelectableTiers(false);
  assert.equal(sfwOpts[0].slug, 'public');
  assert.equal(sfwOpts[0].id, null);

  const nsfwOpts = win.StudioState.getChapterSelectableTiers(true);
  assert.equal(nsfwOpts.some(t => t.id === null || t.slug === 'public'), false, 'NSFW must hide Public (Free)');
  assert.equal(nsfwOpts[0].slug, 'webnovel-pass');
  assert.match(nsfwOpts[0].displayLabel, /NSFW floor/i);
});

test('writerAudience uses single-source required_tier_id without mature cutoff', () => {
  const win = makeSandbox();
  const WB = win.StudioWriterWorkbench;

  const passCh = { id: 'c1', is_nsfw: true, required_tier_id: 't-pass', reading_position: 93 };
  assert.deepEqual(
    { audience: WB.writerAudience(passCh, TIERS).audience, tierRank: WB.writerAudience(passCh, TIERS).tierRank, groupKey: WB.writerAudience(passCh, TIERS).groupKey },
    { audience: 'Mature Access Pass and paid tiers', tierRank: 5, groupKey: '__mature__' }
  );

  const invalidNsfw = { id: 'c2', is_nsfw: true, required_tier_id: null, reading_position: 94 };
  assert.equal(WB.writerAudience(invalidNsfw, TIERS).blocked, true);

  const inactiveTierCh = { id: 'c3', is_nsfw: false, required_tier_id: 't-member', reading_position: 10 };
  assert.equal(WB.writerAudience(inactiveTierCh, TIERS).blocked, true);

  const pubCh = { id: 'c4', is_nsfw: false, required_tier_id: null, reading_position: 1 };
  assert.equal(WB.writerAudience(pubCh, TIERS).audience, 'everyone');
  assert.equal(WB.writerAudience(pubCh, TIERS).effectiveRank, 0);
});

test('Format A: overlapping +3 preserves multi-boundary gains, deduplicates intra-audience only, sorts descending by reading_position', () => {
  const win = makeSandbox();
  const WB = win.StudioWriterWorkbench;

  const liveChapters = [
    { id: 'c104', reading_position: 104, display_number: '104', title: 'Chapter 104: Breach', is_published: true, is_nsfw: false, required_tier_id: 't-licker' },
    { id: 'c105', reading_position: 105, display_number: '105', title: 'Chapter 105: Ambush', is_published: true, is_nsfw: false, required_tier_id: 't-tyrant' },
    { id: 'c106', reading_position: 106, display_number: '106', title: 'Chapter 106: Lab Zero', is_published: true, is_nsfw: false, required_tier_id: 't-tyrant' },
    { id: 'c107', reading_position: 107, display_number: '107', title: 'Chapter 107: Escape', is_published: true, is_nsfw: false, required_tier_id: 't-nemesis' }
  ];

  // Single +3 batch with multi-boundary crossings + duplicate item to verify intra-audience dedup
  const batches = [{
    id: 'b1',
    batch_type: 'advance',
    reverted_at: null,
    chapter_release_batch_items: [
      { chapter_id: 'c104', from_published: true, to_published: true, from_tier_rank: 30, to_tier_rank: 10 }, // Nemesis -> Licker (Tyrant & Licker gain)
      { chapter_id: 'c104', from_published: true, to_published: true, from_tier_rank: 30, to_tier_rank: 10 }, // duplicate in same selection
      { chapter_id: 'c105', from_published: true, to_published: true, from_tier_rank: 30, to_tier_rank: 20 }, // Nemesis -> Tyrant (Tyrant gains)
      { chapter_id: 'c106', from_published: true, to_published: true, from_tier_rank: 40, to_tier_rank: 20 }, // Evil -> Tyrant (Nemesis & Tyrant gain)
      { chapter_id: 'c107', from_published: true, to_published: true, from_tier_rank: 40, to_tier_rank: 30 }  // Evil -> Nemesis (Nemesis gains)
    ]
  }];

  const out = WB.formatCombinedReleaseAccessList(batches, liveChapters, TIERS, {
    format: 'A',
    baseUrl: 'https://cornyshitler.pages.dev/index.html'
  });

  assert.deepEqual(out.sections.map(s => s.audienceSlug), ['resident-nemesis', 'resident-tyrant', 'resident-licker']);
  assert.deepEqual(out.sections[0].entries.map(e => e.chapterId), ['c107', 'c106']);
  assert.deepEqual(out.sections[1].entries.map(e => e.chapterId), ['c106', 'c105', 'c104']); // c104 deduped inside Tyrant!
  assert.deepEqual(out.sections[2].entries.map(e => e.chapterId), ['c104']); // c104 kept across Tyrant + Licker!
  assert.match(out.text, /New for Resident Nemesis:/);
  assert.match(out.html, /<p><strong>New for Resident Tyrant:<\/strong><\/p><ul>/);
});

test('Format A: non-consecutive Monday + Wednesday (Tuesday excluded) MUST NOT include Tyrant gain', () => {
  const win = makeSandbox();
  const WB = win.StudioWriterWorkbench;

  const liveChapters = [
    { id: 'c104', reading_position: 104, display_number: '104', title: 'Chapter 104: Crossroads', is_published: true, is_nsfw: false, required_tier_id: 't-licker' }
  ];
  const monday = {
    id: 'b-mon', batch_type: 'advance', reverted_at: null,
    chapter_release_batch_items: [{ chapter_id: 'c104', from_published: true, to_published: true, from_tier_rank: 40, to_tier_rank: 30 }]
  };
  const tuesday = {
    id: 'b-tue', batch_type: 'advance', reverted_at: null,
    chapter_release_batch_items: [{ chapter_id: 'c104', from_published: true, to_published: true, from_tier_rank: 30, to_tier_rank: 20 }]
  };
  const wednesday = {
    id: 'b-wed', batch_type: 'advance', reverted_at: null,
    chapter_release_batch_items: [{ chapter_id: 'c104', from_published: true, to_published: true, from_tier_rank: 20, to_tier_rank: 10 }]
  };

  // Select Monday + Wednesday ONLY (exclude Tuesday)
  const monWed = WB.formatCombinedReleaseAccessList([monday, wednesday], liveChapters, TIERS, { format: 'A' });
  assert.deepEqual(monWed.sections.map(s => s.audienceSlug), ['resident-nemesis', 'resident-licker']);
  assert.equal(monWed.sections.some(s => s.audienceSlug === 'resident-tyrant'), false, 'Unselected Tuesday Tyrant gain must NOT leak');

  // Select Mon + Tue + Wed
  const allThree = WB.formatCombinedReleaseAccessList([monday, tuesday, wednesday], liveChapters, TIERS, { format: 'A' });
  assert.deepEqual(allThree.sections.map(s => s.audienceSlug), ['resident-nemesis', 'resident-tyrant', 'resident-licker']);
});

test('Format A: accidental Public -> corrected Nemesis clamps to live_rank=30 and never advertises Public', () => {
  const win = makeSandbox();
  const WB = win.StudioWriterWorkbench;

  // Live chapter was tightened back up to Nemesis (rank 30)
  const liveChapters = [
    { id: 'c105', reading_position: 105, display_number: '105', title: 'Chapter 105: Secret', is_published: true, is_nsfw: false, required_tier_id: 't-nemesis' }
  ];
  const accidentalBatch = {
    id: 'b-oops', batch_type: 'manual', reverted_at: null,
    chapter_release_batch_items: [{ chapter_id: 'c105', from_published: true, to_published: true, from_tier_rank: 40, to_tier_rank: 0 }]
  };

  const out = WB.formatCombinedReleaseAccessList([accidentalBatch], liveChapters, TIERS, { format: 'A' });
  assert.deepEqual(out.sections.map(s => s.audienceSlug), ['resident-nemesis']);
  assert.doesNotMatch(out.text, /Public|Licker|Tyrant/);
  assert.equal(out.excluded.correctedChapters, 1);
  assert.ok(out.warnings.some(w => /tightened\/corrected/i.test(w)));
});

test('Format A: excludes undone/reverted batches, unpublish batches, unpublished chapters, and splits Mature vs Public baseline', () => {
  const win = makeSandbox();
  const WB = win.StudioWriterWorkbench;

  const liveChapters = [
    { id: 'c102', reading_position: 102, display_number: '102', title: 'Chapter 102: Daylight', is_published: true, is_nsfw: false, required_tier_id: null },
    { id: 'c104', reading_position: 104, display_number: '104', title: 'Chapter 104: After Dark (R18)', is_published: true, is_nsfw: true, required_tier_id: 't-pass' },
    { id: 'c105', reading_position: 105, display_number: '105', title: 'Chapter 105: Pulled', is_published: false, is_nsfw: false, required_tier_id: 't-nemesis' }
  ];

  const batches = [
    {
      id: 'b-reverted', batch_type: 'advance', reverted_at: '2026-12-21T10:00:00Z',
      chapter_release_batch_items: [{ chapter_id: 'c102', from_published: true, to_published: true, from_tier_rank: 10, to_tier_rank: 0 }]
    },
    {
      id: 'b-live', batch_type: 'advance', reverted_at: null,
      chapter_release_batch_items: [
        { chapter_id: 'c102', from_published: true, to_published: true, from_tier_rank: 10, to_tier_rank: 0 },
        { chapter_id: 'c104', from_published: true, to_published: true, from_tier_rank: 10, to_tier_rank: 5 },
        { chapter_id: 'c105', from_published: false, to_published: true, from_tier_rank: null, to_tier_rank: 30 }
      ]
    }
  ];

  const out = WB.formatCombinedReleaseAccessList(batches, liveChapters, TIERS, { format: 'A' });
  assert.deepEqual(out.sections.map(s => s.audienceSlug), ['webnovel-pass', 'public']);
  assert.deepEqual(out.sections[0].entries.map(e => e.chapterId), ['c104']);
  assert.deepEqual(out.sections[1].entries.map(e => e.chapterId), ['c102']);
  assert.equal(out.excluded.revertedBatches, 1);
  assert.equal(out.excluded.unpublishedChapters, 1);
});

test('Format B: deduplicates globally by live effective audience with legacy-compatible headings', () => {
  const win = makeSandbox();
  const WB = win.StudioWriterWorkbench;

  const liveChapters = [
    { id: 'c104', reading_position: 104, display_number: '104', title: 'Chapter 104: Breach', is_published: true, is_nsfw: false, required_tier_id: 't-licker' },
    { id: 'c106', reading_position: 106, display_number: '106', title: 'Chapter 106: Lab Zero', is_published: true, is_nsfw: false, required_tier_id: 't-tyrant' }
  ];
  const batches = [{
    id: 'b1', batch_type: 'advance', reverted_at: null,
    chapter_release_batch_items: [
      { chapter_id: 'c104', from_published: true, to_published: true, from_tier_rank: 30, to_tier_rank: 10 },
      { chapter_id: 'c106', from_published: true, to_published: true, from_tier_rank: 40, to_tier_rank: 20 }
    ]
  }];

  const out = WB.formatCombinedReleaseAccessList(batches, liveChapters, TIERS, {
    format: 'B',
    baseUrl: 'https://cornyshitler.pages.dev/index.html'
  });
  assert.equal(out.chapterCount, 2);
  assert.equal(out.entryCount, 2);
  assert.match(out.text, /^Unlocked for Resident Tyrant and higher tiers:\n- \[Chapter 106: Lab Zero\]/);
  assert.match(out.text, /Unlocked for Resident Licker and higher tiers:\n- \[Chapter 104: Breach\]/);
});

test('checkChapterReadiness warns on empty body, placeholder title, unsaved edits, embedded Media Post & mature Gallery tier mismatches', () => {
  const win = makeSandbox();
  const WB = win.StudioWriterWorkbench;

  const chapter = {
    id: 'ch-draft',
    title: 'Chapter 108',
    content: '<div class="chapter-media-embed" data-media-post-id="mp-1"></div><div class="chapter-media-embed" data-gallery-ids="gal-1,gal-2"></div>'
  };
  const mediaPosts = [{
    id: 'mp-1',
    title: 'Bonus Art Drop',
    is_published: false,
    required_tier_id: 't-tyrant',
    items: [
      { id: 'i1', studio_audience: 'paid', required_tier_id: 't-nemesis', has_tier_override: true }
    ]
  }];
  const galleryImages = [
    { id: 'gal-1', is_published: true, image_tags: ['nsfw', 'ada'] },
    { id: 'gal-2', is_published: false, image_tags: ['sfw'] }
  ];

  // Target is Mature Access Pass (rank 5) — stricter media post (rank 30) & mature gallery (rank 10+) must warn!
  const res = WB.checkChapterReadiness(chapter, 5, mediaPosts, galleryImages, TIERS, { unsavedChanges: true });
  const codes = res.warnings.map(w => w.code);
  assert.ok(codes.includes('empty_body'));
  assert.ok(codes.includes('placeholder_title'));
  assert.ok(codes.includes('unsaved_edits'));
  assert.ok(codes.includes('embedded_media_unpublished'));
  assert.ok(codes.includes('embedded_media_higher_tier'));
  assert.ok(codes.includes('embedded_gallery_unpublished'));
  assert.ok(codes.includes('embedded_gallery_higher_tier'));
});

test('detectStoryIssues surfaces duplicate display_number, invalid mature tier, inactive tier, gaps, schedules & failed Discord', () => {
  const win = makeSandbox();
  const WB = win.StudioWriterWorkbench;

  const chapters = [
    { id: 'c31a', reading_position: 31, display_number: '31', title: 'Chapter 31: Revelations', is_published: true, is_nsfw: false, release_behavior: 'standard', required_tier_id: null },
    { id: 'c31b', reading_position: 32, display_number: '31', title: 'Chapter 32', is_published: true, is_nsfw: false, release_behavior: 'standard', required_tier_id: 't-nemesis' },
    { id: 'c33', reading_position: 33, display_number: '33', title: 'Draft Gap', is_published: false, is_nsfw: false, release_behavior: 'standard', required_tier_id: null },
    { id: 'c34', reading_position: 34, display_number: '34', title: 'Looser After Stricter', is_published: true, is_nsfw: false, release_behavior: 'standard', required_tier_id: 't-licker' },
    { id: 'c35', reading_position: 35, display_number: '35', title: 'Bad Mature', is_published: true, is_nsfw: true, release_behavior: 'standard', required_tier_id: null }
  ];
  const schedules = [{ id: 's1', chapter_id: 'c34', status: 'needs_review', conflict_reason: 'Order drift' }];
  const batches = [{ id: 'b1', summary_label: 'Advance +1', discord_announcements: [{ id: 'da1', status: 'failed', last_error_code: '403' }] }];

  const report = WB.detectStoryIssues(chapters, TIERS, schedules, batches);
  const codes = report.issues.map(i => i.code);
  assert.ok(codes.includes('duplicate_display_number'));
  assert.ok(codes.includes('unpublished_draft_gap'));
  assert.ok(codes.includes('reading_order_gap'));
  assert.ok(codes.includes('invalid_mature_tier'));
  assert.ok(codes.includes('schedule_needs_review'));
  assert.ok(codes.includes('discord_delivery_failed'));
});

test('computeReorderedIds moves non-contiguous multi-selected chapters together without dropping or duplicating IDs', () => {
  const win = makeSandbox();
  const WB = win.StudioWriterWorkbench;
  const chapters = ['a', 'b', 'c', 'd', 'e'].map((id, i) => ({ id, reading_position: i + 1 }));

  assert.deepEqual(WB.computeReorderedIds(chapters, ['b', 'd'], 'after', 'e'), ['a', 'c', 'e', 'b', 'd']);
  assert.deepEqual(WB.computeReorderedIds(chapters, ['d', 'b'], 'before', 'a'), ['b', 'd', 'a', 'c', 'e']);
  assert.deepEqual(WB.computeReorderedIds(chapters, ['c', 'e'], 'start', null), ['c', 'e', 'a', 'b', 'd']);
});

test('StudioDB orders listChapters by reading_position, strips guarded fields on prose updates, and retires recalculateStoryAccess', async () => {
  const win = makeSandbox();
  const calls = { orders: [], updates: [], inserts: [] };
  const makeQuery = (table) => {
    const q = {
      select() { return q; },
      eq() { return q; },
      order(col, opts) { calls.orders.push({ table, col, opts }); return q; },
      update(payload) { calls.updates.push({ table, payload }); return q; },
      insert(payload) { calls.inserts.push({ table, payload }); return q; },
      single() { return q; },
      abortSignal() { return Promise.resolve({ data: { id: 'ch-1' }, error: null }); },
      then(resolve) { return resolve({ data: [], error: null }); }
    };
    return q;
  };
  win.StudioDB.init({ client: { from: makeQuery, rpc: () => ({ abortSignal: () => Promise.resolve({ data: { ok: true }, error: null }) }) }, isActive: () => true, user: { id: 'admin-1' } });

  await win.StudioDB.listChapters('story-1');
  assert.equal(calls.orders[0].col, 'reading_position');
  assert.equal(calls.orders[1].col, 'id');

  // Existing chapter save MUST strip guarded columns to avoid tripping trg_guard_chapter_access_writes
  await win.StudioDB.saveChapter('ch-1', {
    title: 'Edited Prose',
    content: '<p>Hello world</p>',
    display_number: '31.5',
    is_published: true,
    required_tier_id: 't-evil',
    release_behavior: 'fixed_audience',
    reading_position: 99
  });
  const upd = calls.updates.find(u => u.table === 'chapters');
  assert.ok(upd);
  assert.equal(upd.payload.title, 'Edited Prose');
  assert.equal(upd.payload.display_number, '31.5');
  assert.equal('is_published' in upd.payload, false);
  assert.equal('required_tier_id' in upd.payload, false);
  assert.equal('release_behavior' in upd.payload, false);
  assert.equal('reading_position' in upd.payload, false);

  // New draft insert keeps initial fields
  await win.StudioDB.saveChapter(null, { story_id: 'story-1', title: 'Draft', content: '', is_published: false, required_tier_id: null });
  const ins = calls.inserts.find(u => u.table === 'chapters');
  assert.ok(ins);
  assert.equal(ins.payload.is_published, false);

  // Story save strips retired mature_code_max_chapter
  await win.StudioDB.saveStory('story-1', { title: 'RE', mature_code_max_chapter: 93, theme_color: '#fff' });
  const storyUpd = calls.updates.find(u => u.table === 'stories');
  assert.equal('mature_code_max_chapter' in storyUpd.payload, false);
  assert.equal('theme_color' in storyUpd.payload, false);

  // Retired recalculateStoryAccess throws
  await assert.rejects(() => win.StudioDB.recalculateStoryAccess('story-1'), /retired/i);
});

test('Editor Unpublish is prose-independent and Chapters binds shared contextmenu + more button', () => {
  const editorSrc = fs.readFileSync(path.join(ROOT, 'js/studio/views/editor.js'), 'utf8');
  const unpubStart = editorSrc.indexOf('async function unpublishCurrentChapter()');
  const unpubEnd = editorSrc.indexOf('async function openPublishCascadeModal(', unpubStart);
  assert.ok(unpubStart >= 0 && unpubEnd > unpubStart, 'unpublishCurrentChapter exists');
  const unpubBody = editorSrc.slice(unpubStart, unpubEnd);
  assert.match(unpubBody, /window\.StudioDB\.unpublishChapters\(/);
  assert.doesNotMatch(unpubBody, /saveCurrentChapter\(/, 'Unpublish must NEVER save dirty editor prose');
  assert.doesNotMatch(editorSrc, /public_release_at/, 'Legacy public_release_at removed from Editor');

  const chaptersSrc = fs.readFileSync(path.join(ROOT, 'js/studio/views/chapters.js'), 'utf8');
  assert.match(chaptersSrc, /tr\.addEventListener\('contextmenu'[\s\S]{0,160}openChapterActionMenu\(/);
  assert.match(chaptersSrc, /openChapterActionMenu\(ch,\s*moreBtn\)/);
  assert.match(chaptersSrc, /reorderStoryChapters\(/);
  assert.match(chaptersSrc, /applyChapterReleaseBatch\(/);
});
