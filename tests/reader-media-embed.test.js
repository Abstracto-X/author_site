const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');

test('index.html loads chapter-media-embed CSS and JS in valid order with existing local assets', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('styles/chapter-media-embed.css'), 'index.html must load styles/chapter-media-embed.css');
  assert.ok(html.includes('js/subscription/views/chapter-media-embed.js'), 'index.html must load chapter-media-embed.js');
  assert.ok(fs.existsSync(path.join(ROOT, 'styles/chapter-media-embed.css')));
  assert.ok(fs.existsSync(path.join(ROOT, 'js/subscription/views/chapter-media-embed.js')));

  const mediaPostsCssIdx = html.indexOf('styles/media-posts.css');
  const embedCssIdx = html.indexOf('styles/chapter-media-embed.css');
  assert.ok(mediaPostsCssIdx >= 0 && embedCssIdx > mediaPostsCssIdx, 'embed CSS must load after media-posts.css');

  const mediaStreamIdx = html.indexOf('js/subscription/views/media-stream.js');
  const embedJsIdx = html.indexOf('js/subscription/views/chapter-media-embed.js');
  const eventsJsIdx = html.indexOf('js/subscription/events.js');
  assert.ok(mediaStreamIdx >= 0 && embedJsIdx > mediaStreamIdx && eventsJsIdx > embedJsIdx, 'embed JS must load after media-stream.js and before events.js');
});

test('all 10 botanical copperplate frame assets exist and are referenced by styles/chapter-media-embed.css', () => {
  const css = fs.readFileSync(path.join(ROOT, 'styles/chapter-media-embed.css'), 'utf8');
  const expected = [
    'corner-tl.png', 'corner-tr.png', 'corner-bl.png', 'corner-br.png',
    'crest-top.png', 'crest-bottom.png',
    'rail-top.png', 'rail-bottom.png', 'rail-left.png', 'rail-right.png'
  ];
  for (const name of expected) {
    assert.ok(css.includes(`../assets/author-note-frame/${name}`), `CSS missing slice: ${name}`);
    assert.ok(fs.existsSync(path.join(ROOT, 'assets/author-note-frame', name)), `Asset file missing: ${name}`);
  }
  assert.ok(!css.includes('.proto-bar'), 'Production embed CSS must not contain prototype .proto-bar rules');
  assert.ok(css.includes('body.in-reader .cme-flow'), '100cqi container-query host must be scoped to .cme-flow so fixed reader chrome stays pinned');
  assert.ok(css.includes('.reader.theme-parchment'), 'Embed CSS must support live reader .theme-parchment theme');
});

test('backend.js textToBlocks preserves validated media_post & gallery_embed tokens and strips malformed embeds', () => {
  const src = fs.readFileSync(path.join(ROOT, 'js/subscription/backend.js'), 'utf8');
  assert.ok(src.includes('container.querySelectorAll("div.chapter-media-embed")'), 'textToBlocks must detect .chapter-media-embed before stripping attributes');
  assert.ok(src.includes('data-media-post-id'), 'textToBlocks must inspect data-media-post-id');
  assert.ok(src.includes('data-gallery-ids'), 'textToBlocks must inspect data-gallery-ids');
  assert.ok(src.includes('data-gallery-label'), 'textToBlocks must inspect data-gallery-label');
  assert.ok(src.includes('b.t === "media_post" || b.t === "gallery_embed"'), 'textToBlocks filter must preserve embed blocks');
  assert.ok(src.includes('async function loadMediaPostsByIdsBackend'), 'backend.js must define loadMediaPostsByIdsBackend');
  assert.ok(src.includes('get_media_posts_by_ids'), 'loadMediaPostsByIdsBackend must call get_media_posts_by_ids RPC');
  assert.ok(src.includes('window.ChapterMediaEmbed.refreshSignedUrls()'), 'scheduleMediaFeedRefresh must refresh reader embeds in place without full re-render');
});

test('story-reader.js wraps #rstage in .cme-flow and emits media_post / gallery_embed mounts', () => {
  const src = fs.readFileSync(path.join(ROOT, 'js/subscription/views/story-reader.js'), 'utf8');
  assert.ok(src.includes('<div class="cme-flow"><div class="reader-stage" id="rstage">${inner}</div></div>'), 'readerShell must wrap #rstage in .cme-flow');
  assert.ok(src.includes('if(b.t==="media_post")'), 'renderBlocks must emit media_post mount');
  assert.ok(src.includes('if(b.t==="gallery_embed")'), 'renderBlocks must emit gallery_embed mount');
});

test('events.js and router.js mount and unmount ChapterMediaEmbed cleanly', () => {
  const eventsSrc = fs.readFileSync(path.join(ROOT, 'js/subscription/events.js'), 'utf8');
  const routerSrc = fs.readFileSync(path.join(ROOT, 'js/subscription/router.js'), 'utf8');
  const mountMatches = eventsSrc.match(/ChapterMediaEmbed\.mountAll\(\)/g) || [];
  assert.ok(mountMatches.length >= 2, 'events.js must mount ChapterMediaEmbed in both renderReaderOnly and setupReader');
  assert.ok(routerSrc.includes('ChapterMediaEmbed.unmount()'), 'router.js must unmount ChapterMediaEmbed when leaving read route');
});

test('staged optional SQL migration mirrors get_media_post_feed security contract and is marked owner-review-only', () => {
  const migPath = path.join(ROOT, 'supabase/migrations/20261220190000_get_media_posts_by_ids.sql');
  assert.ok(fs.existsSync(migPath), 'Optional migration file must exist');
  const sql = fs.readFileSync(migPath, 'utf8');
  assert.ok(sql.startsWith('-- Owner review only'), 'Migration must clearly mark owner review only');
  assert.ok(sql.includes('CREATE OR REPLACE FUNCTION public.get_media_posts_by_ids'), 'Migration must be idempotent');
  assert.ok(sql.includes('SECURITY DEFINER'), 'RPC must mirror SECURITY DEFINER');
  assert.ok(sql.includes('mp.is_published = true'), 'RPC must require published media posts');
  assert.ok(sql.includes('public.studio_media_story_published'), 'RPC must check story publish state');
  assert.ok(sql.includes('public.studio_media_audience_allows'), 'RPC must enforce studio audience');
  assert.ok(sql.includes('public.has_active_entitlement'), 'RPC must enforce entitlement');
  assert.ok(sql.includes('p_ids[1:20]'), 'RPC must cap UUID lookup to 20 items');
  assert.ok(sql.includes("NOTIFY pgrst, 'reload schema';"), 'Migration must notify PostgREST schema reload');
});

test('Studio writer-editor supports dual-kind embeds, /gallery slash command, and visual thumbnail modals', () => {
  const editorSrc = fs.readFileSync(path.join(ROOT, 'js/studio/writer-editor.js'), 'utf8');
  const viewSrc = fs.readFileSync(path.join(ROOT, 'js/studio/views/editor.js'), 'utf8');
  const dbSrc = fs.readFileSync(path.join(ROOT, 'js/studio/studio-db.js'), 'utf8');

  assert.ok(dbSrc.includes('async function getGalleryImagesLookup'), 'studio-db.js must expose getGalleryImagesLookup');
  assert.ok(dbSrc.includes('preview_url'), 'getMediaPostsLookup must return preview_url for visual thumbnails');
  assert.ok(editorSrc.includes("id: 'gallery'"), 'SLASH_COMMANDS must include /gallery');
  assert.ok(editorSrc.includes("id: 'media'"), 'SLASH_COMMANDS must include /media');
  assert.ok(editorSrc.includes('slashTab:'), 'Quill keyboard bindings must support Tab on slash menu');
  assert.ok(editorSrc.includes('function openMediaPostPickerModal'), 'writer-editor.js must define openMediaPostPickerModal');
  assert.ok(editorSrc.includes('function openGalleryPickerModal'), 'writer-editor.js must define openGalleryPickerModal');
  assert.ok(editorSrc.includes('embed-order-badge'), 'Gallery multi-select modal must render numbered order badges');
  assert.ok(editorSrc.includes('stripMediaEmbedsFromHtml'), 'Exports must strip .chapter-media-embed blocks');
  assert.ok(editorSrc.includes("data-gallery-ids"), 'Blot and cleaner must support data-gallery-ids');
  assert.ok(viewSrc.includes('openMediaPostPickerModal'), 'editor.js must wire Media Post button to visual modal');
  assert.ok(viewSrc.includes('openGalleryPickerModal'), 'editor.js must wire Gallery button and /gallery to visual modal');
});

test('loadMediaPostsByIdsBackend falls back to feed RPC and ChapterMediaEmbed recovers previously omitted embeds', () => {
  const backendSrc = fs.readFileSync(path.join(ROOT, 'js/subscription/backend.js'), 'utf8');
  const embedSrc = fs.readFileSync(path.join(ROOT, 'js/subscription/views/chapter-media-embed.js'), 'utf8');
  const stateSrc = fs.readFileSync(path.join(ROOT, 'js/subscription/state.js'), 'utf8');
  const eventsSrc = fs.readFileSync(path.join(ROOT, 'js/subscription/events.js'), 'utf8');

  assert.ok(backendSrc.includes('mediaFeedFallbackPromise'), 'backend.js must deduplicate feed fallback requests');
  assert.ok(backendSrc.includes('return await fallbackToFeed();'), 'loadMediaPostsByIdsBackend must fall back to loadMediaPostsFeed');
  assert.ok(backendSrc.includes('data-state="omitted"'), 'setMediaFeedRows must re-mount omitted embeds on read route');
  assert.ok(embedSrc.includes('const latestFeedById = new Map'), 'mountAll must re-read D.MEDIA_POSTS after async fetches');
  assert.ok(embedSrc.includes('desc.el.hidden = false;'), 'mountAll must un-hide previously omitted embed nodes on recovery');
  assert.ok(embedSrc.includes('desc.el.removeAttribute("data-state");'), 'mountAll must clear data-state="omitted" on recovery');
  assert.ok(embedSrc.includes('clearCache'), 'ChapterMediaEmbed must expose clearCache()');
  assert.ok(stateSrc.includes('ChapterMediaEmbed.clearCache()'), 'switchReaderAccount must clear ChapterMediaEmbed cache');
  assert.ok(eventsSrc.includes('loadMediaPostsFeed(null, 40, 0)'), 'redeemKey must refresh D.MEDIA_POSTS after redeeming an access key');
});
