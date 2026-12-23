# Changelog

## 2026-12-24 01:21 Asia/Kolkata - Studio Markdown Export Image Stripping & Multi-Chapter Bulk Copy

Area: studio, docs

- **Markdown Export Image Stripping (`js/studio/writer-editor.js`):** Added an `imageStrip` Turndown rule in `exportChapterMarkdown()` removing `<img>`, `<picture>`, and image-containing `<figure>` elements (alongside `.chapter-media-embed`) and collapsing extra blank lines so Markdown exports contain zero image links.
- **Multi-Chapter Bulk Copy & Context Export Fix (`js/studio/writer-workbench.js`, `js/studio/views/chapters.js`, `studio.html`):**
  - Fixed `copyChapterContentAs(chapter, 'context')` passing `chapter` instead of `(chapter.id, rawHtml)` to `htmlToMarkdownCached()`.
  - Added `copyMultipleChaptersContentAs(chapters, format)` (canonical reading order, supporting `Markdown (no images)`, `Rich text`, `Plain text`, and `Context export`) and wired a **`Copy chapters ▾`** popover into the floating multi-select bulk bar on `studio.html#/writer/chapters`.
  - Bumped `?v=20261224.1` on `writer-editor.js`, `writer-workbench.js`, and `views/chapters.js` in `studio.html`.
- **Files changed:** `js/studio/writer-editor.js`, `js/studio/writer-workbench.js`, `js/studio/views/chapters.js`, `studio.html`, `CHANGELOG.md`.

## 2026-12-24 01:11 Asia/Kolkata - Fix Hidden Chapter Comments (`Number(null) === 0` Bug)

Area: reader, tests, docs

- **Root Cause & Fix (`js/subscription/backend.js`, `js/subscription/views/story-reader.js`, `index.html`):**
  - Fixed `Number.isFinite(Number(para))` coercing `null` into `0` in `postChapterComment()` and `normalizeBackendComment()`, which had caused all 43 existing chapter-level comments in production `public.comments` to be stored with `metadata.para = 0` and subsequently filtered out by `commentsBlock()`.
  - Updated `commentsBlock()` to always render all comments for the chapter (chapter-level, legacy `para: 0`, and paragraph-anchored notes with a subtle `¶N` indicator) for every reader including public guests.
  - Bumped `?v=20261224.3` on `backend.js` and `story-reader.js` in `index.html` and added a regression test in `tests/reader-redesign.test.js` (`34/34` passing).
- **Files changed:** `js/subscription/backend.js`, `js/subscription/views/story-reader.js`, `index.html`, `tests/reader-redesign.test.js`, `docs/SUBSCRIPTION_FUNCTION_INDEX.md`, `CHANGELOG.md`.

## 2026-12-24 01:07 Asia/Kolkata - Stripped-Down Editorial Chapter Catalogue (Color-Legend Filters, Slim Quick-Dive Ribbon & Directional-Wash 2-Column Index)

Area: reader, styles, tests, docs

- **Unified Chapter Catalogue (`js/subscription/views/story-reader.js`, `js/subscription/events.js`, `styles/reader-foundation.css`, `index.html`):**
  - Removed the redundant Early Access Vault, rainbow progress bar, per-row tier label pills, per-row share icons, and `3px` colored left stripes in `VIEWS.chapters` (`#/story/<slug>/chapters`).
  - Kept the top tier filter chips (`All`, `Public`, `Mature Pass`, `Licker`, `Tyrant`, `Nemesis`, `Evil`) as a built-in color legend paired with `#toc-search-input`, followed by a slim dual-split **Quick-Dive Ribbon** (`.toc-masthead`: `Continue Reading` with `%` progress pill on the left; `Latest Release` pointing to the newest chapter readable by the reader's current tier on the right).
  - Rendered a generous-gutter (`34px`) 2-column chapter index (`1-column` mobile) with directional horizontal tier gradient washes (`11% → 0%`, `19%` on hover) on tiered rows, neutral dark rows for Public chapters, brighter tier-tinted chapter numerals, quiet tier-tinted lock icons with hover tooltips (`<Tier> tier`) omitted on unlocked patron rows, stripped redundant `Chapter N:` title prefixes, faded read chapters (`opacity: 0.45`, lifting on hover), and staggered row entrance + hover/press micro-animations (`prefers-reduced-motion` safe).
  - Bumped cache-busting query strings to `?v=20261224.2` in `index.html` and updated `tests/reader-redesign.test.js` (`33/33` passing).
- **Files changed:** `index.html`, `js/subscription/views/story-reader.js`, `js/subscription/events.js`, `styles/reader-foundation.css`, `tests/reader-redesign.test.js`, `docs/SUBSCRIPTION_FUNCTION_INDEX.md`, `CHANGELOG.md`.

## 2026-12-23 19:05 Asia/Kolkata - Full-Scale Reader Optimization Pipeline, Webnovel Table of Contents & Multi-Paragraph Synopsis

Area: reader, styles, assets, tests, docs

- **Startup Waterfall, Non-Blocking Delivery & Bit-Exact Lossless Assets:**
  - Added `defer` to all 27 external `<script>` tags and non-blocking Google Fonts CSS delivery in `index.html`, and bumped modified asset cache-busting strings to `?v=20261223.2` / `?v=20261223.3`.
  - Collapsed 4 serial Supabase startup waves into 1 parallel wave across `aether-app.js` and `backend.js` (`loadBackendLibrary`, `loadPublicAccessTiers`, `get_chapter_catalog` for `primaryStoryId`, and `loadMediaPostsFeed` firing concurrently; Playwright cold-load hydrated render dropped from `2,550ms` to `961ms` [`-62.3%`], `domInteractive` `485ms → 146ms` [`-69.9%`], `FCP` `584ms → 292ms` [`-50.0%`]).
  - Pruned `-84.0 KB` (`-38.4%`, `3,353` dead lines) from reader-only `styles.css`, pruned `363` dead overwritten lines from `js/subscription/views/home-library.js`, and losslessly compressed `23/28` PNG UI ornaments under `assets/` (`-691.9 KB` saved with `max_rgba_diff === 0` pixel-for-pixel verification across all `28/28` PNGs to prevent white alpha-edge halos).
- **Tier-Illuminated 2-Column Table of Contents & In-Place Scrollable Multi-Paragraph Synopsis:**
  - Replaced boxy tall chapter rectangles in `VIEWS.chapters` (`#/story/<slug>/chapters`) with a compact 2-column desktop / 1-column mobile Webnovel-proportioned Table of Contents illuminated with EvilArchives' full tier color system on every row (`3px` tier spine, soft horizontal tier gradient wash, tier-tinted `.toc-num` index pill, and glowing `.toc-tier-pill` across all 6 audiences including emerald green `Public`), plus a tier-tinted `Latest Release :` bar, live focus-preserving `#toc-search-input` + synced `.toc-count-label`, preserved combined/offset authored chapter titles (`11 | Chapter 11+12`, `12 | Chapter 13`), and clean 2-row mobile badge stacking (`390×844`). Preserved Homepage `#home-chapters-panel` 2-column Curated tier-colored chapter cards unchanged.
  - Added `formatStorySynopsis()` in `js/subscription/utils.js` to render `\n\n` paragraph breaks and clean borderless italic accent `[System…]` lines inside a bounded **in-place vertical scroll container** (`max-height` per surface, zero layout-stretching accordion expansion), stripped trailing `____` dividers, hugged natural cover image aspect ratios (`height: auto`, zero cropping and zero black letterbox bars), and scoped `.reader-skip-link` strictly to `:focus-visible`.
- **Desktop/Mobile Overflow, Multi-Theme & Lifecycle Bug Fixes:**
  - Fixed horizontal cover cropping (`object-fit: contain` showing full `"THE DEAD MUST BREED"` title), hid redundant floating `#membership-widget` FAB over chapter prose and topbar views, moved mobile Home (`390×844`) primary CTAs above the fold, converted mobile `.reader-subnav-tabs` to a single-row `44px` horizontal scroller, and bumped mobile touch targets across Home, Library, Story, Chapters (`108 → 0` `<40px` targets), and Vault.
  - Fixed `data-theme="evil"` corner-ornament heading collisions and single-row hero CTA wrapping at `1440×900`, fixed Light-mode Media Stream & Gallery vote contrast defects, and synced `readerThemeStyle()` onto `#cme-comment-drawer` for Light/Parchment chapter reading.
  - Added `teardownReader()` and `window.teardownMediaStream()` on route leave (fixing leaked `readerScrollHandler` progress corruption), stopped history pollution on locked/unavailable chapters, fixed `expected-access` routing to `/support/check-access`, aliased `/access` → `/vault`, `rAF`-coalesced masonry/carousel relayouts, and added regression tests in `tests/reader-redesign.test.js` (`35/35` passing).
- **Files changed:** `index.html`, `styles.css`, `styles/{reader-foundation,reader-redesign,membership-journey,media-posts,chapter-media-embed}.css`, `js/shared/media-layout.js`, `js/subscription/{aether-app,auth,backend,chrome,events,membership-journey,onboarding,router,sheets,utils}.js`, `js/subscription/views/{account-access,chapter-media-embed,gallery,help-support,home-library,media-stream,reader-settings,story-reader}.js`, `assets/{author-note-frame,evil-theme,profile-frames}/*.png`, `tests/reader-redesign.test.js`, `docs/{CODEBASE_OVERVIEW,SUBSCRIPTION_FUNCTION_INDEX}.md`, `CHANGELOG.md`, `PROJECT_STATE.md`.

## 2026-12-23 17:27 Asia/Kolkata - Arm & Deploy Gate 4 Production Chapter Release Cron Worker

Area: automation, tests, docs

- **Armed and deployed `evil-archive-chapter-release-cron` to Cloudflare Workers (Gate 4 cutover complete):**
  - Updated `workers/chapter-release-cron/wrangler.toml` to `crons = ["*/1 * * * *"]` and pinned `SUPABASE_ORIGIN = "https://cqgrulawpwkrdvxagzez.supabase.co"`.
  - Uploaded `CHAPTER_RELEASE_DISPATCHER_SECRET` via `wrangler secret put` (never committed) and deployed `evil-archive-chapter-release-cron` (Version ID `94d94078-2901-4de9-b64a-58294901d328`, isolated from `evil-archive-patreon-reconciler`).
  - Updated `tests/chapter-release-dispatcher.test.mjs` to assert the armed production schedule and exact production `SUPABASE_ORIGIN` (`10/10` passing).
- **Files changed:** `workers/chapter-release-cron/wrangler.toml`, `workers/chapter-release-cron/src/worker.mjs`, `tests/chapter-release-dispatcher.test.mjs`, `CHANGELOG.md`, `PROJECT_STATE.md`.

## 2026-12-23 00:40 Asia/Kolkata - Sync Reader Tier Palette with Studio & Bump Asset Cache-Busting

Area: reader, studio, staging

- **Synced Reader tier colors to the permanent Studio palette** across chapter cards/rows, lock icons, 18+ badges, membership tiers, profile tier cards, and the staging server helper: Public Green (`#22c55e`), Mature Access Pass Pink (`#fb6eb8`), Resident Licker Yellow (`#facc15`), Resident Tyrant Red (`#ef4444`), Resident Nemesis Blue (`#3b82f6`), Resident Evil Purple (`#a855f7`).
- **Bumped `?v=20261223.1` cache-busting query strings** in `index.html` and `studio.html` for all updated CSS and JS modules so live browsers immediately pull the new Studio workspace and aligned Reader palette.
- **Files changed:** `js/subscription/site-config.js`, `js/subscription/views/story-reader.js`, `styles/membership-journey.css`, `scripts/serve-staging.mjs`, `index.html`, `studio.html`, `CHANGELOG.md`.

## 2026-12-22 21:32 Asia/Kolkata - Chapter Release & Arrangement System + Illuminated Editorial Studio (Gates 1–3 LIVE on Production)

Area: database, studio, reader, automation, tests, docs

- **Production Database Cutover (`cqgrulawpwkrdvxagzez` — Gates 1 & 2 PASS with 0 diffs):**
  - Applied atomic `supabase/migrations/20261221230000_chapter_access_canonical_ordering.sql` and `supabase/migrations/20261221231000_chapter_release_engine_and_arrangement.sql` (plus pre-Gate-2 hardening: `is_release_engine_worker()` guard on `compute_story_release_fingerprint`, `REVOKE ... FROM PUBLIC, anon` on `is_release_engine_worker`, `ai_editor` write-revoke on new tables, and `DROP TRIGGER IF EXISTS trg_guard_chapter_access_writes` in `scripts/database/rollback-chapter-release-phase1.sql`).
  - Replaced cutoff-based `mature_code_max_chapter` with single-source `chapters.required_tier_id` + DB-enforced `18+` floor (`webnovel-pass`, rank 5), canonical `reading_position` (`UNIQUE DEFERRABLE INITIALLY DEFERRED` + `BEFORE INSERT` auto-assign), `display_number`, and `release_behavior` (`standard | fixed_audience`). Preserved all 23 mature chapters `<= 93` (Ch 74 as `fixed_audience` + Mature Access Pass; Ch 93 as Mature Access Pass), deactivated legacy `member`, closed the `advance_reader_system_progress()` / `get_reader_system_state()` Ch 93 bypass, and installed `trg_guard_chapter_access_writes`.
  - Installed the transactional set-containment release engine (`preview_chapter_release`, `apply_chapter_release_batch`, `undo_chapter_release_batch`, `unpublish_chapters`), arrangement RPCs (`reorder_story_chapters`, `insert_chapter_at_position`), explicit schedule RPCs (`upsert/cancel/run_due_chapter_schedules`), release-oriented notifications (`can_read(after) AND NOT can_read(before)`), and Discord announcement queue state machine (`chapter_release_batches`, `chapter_release_batch_items`, `chapter_release_schedules`, `discord_announcements`, `chapter_access_migration_backup`).
  - Verified live production zero-diff parity via `snapshot-chapter-access.mjs --target prod-readonly --phase after` (**exit 0**: `0` access diffs across all 95 chapters × 8 personas [`59/59/82/88/91/94/95/95`], `0` notification/email mutations across `34,621` notifications and `34,570` queued emails; `patreon_reconciler_control` untouched with `fence_enabled=true`, `is_paused=false`).
- **Illuminated Editorial Studio (`studio.html`, `js/studio/*`, `styles/studio*.css`) & Legacy Neutralization (`admin.html`):**
  - Redesigned `Writer → Chapters` with a 3-level hierarchy, proportional **Chapter Progression Ribbon** (with flicker-free `Advance +1` hover boundary preview), permanent slug-based tier palette (Public green, Pass pink, Licker yellow, Tyrant red, Nemesis blue, Evil purple), illuminated full-row masked ambient hue glow + lightbulb live/draft indicators, **morphing hairline-to-pill discrete 5-stop tier slider** with smooth glide and anchored inline confirmation popover, `Copy as ▸` submenu (Rich text, Markdown, Plain text, Context export, Reader link), expanded multi-select bulk bar (`Set 18+ Mature`, `Set Regular`, `Access ▾`, `Publish`, `Unpublish`, `Pin fixed`, `Move together`, `Copy list`), outcome-centered `Advance chapter access` modal, intelligent `Schedule a release` modal, chronological **overlay** `Release history` & `Pass codes` drawers, dedicated `Rearrange` mode, Editor `Publish & Cascade` + `Chapter Position` + prose-independent `Unpublish`, and neutralized legacy `admin.html` rolling auto-recalculation.
- **Reader UX (`index.html`, `js/subscription/*`, `styles/reader-foundation.css`) & Gate 4 Automation Ready:**
  - Removed `mature_code_max_chapter` frontend coupling, fixed `utils.js` `daysUntil` date bug, standardized concrete tier lock labels, added `"This chapter is temporarily unavailable."` withdrawn-chapter state, and added personalized unlock countdowns across Home, Catalog, Lock Sheet, and Calendar.
  - Added isolated `supabase/functions/chapter-release-dispatcher/` and `workers/chapter-release-cron/` (unarmed `crons = []` until Gate 4 owner webhook/secret deployment).
- **Files changed:** `supabase/migrations/20261221230000_*.sql`, `supabase/migrations/20261221231000_*.sql`, `scripts/database/{rollback-chapter-release-phase1.sql,snapshot-chapter-access.mjs,chapter-release-staging-bootstrap.sql,bootstrap-chapter-release-staging.mjs,reset-chapter-release-staging.mjs}`, `scripts/serve-staging.mjs`, `styles/sites/staging-banner.css`, `js/studio/{icons,studio-ui,studio-state,studio-db,writer-workbench}.js`, `js/studio/views/{chapters,editor,access,stories}.js`, `styles/{studio,studio-writer,studio-admin,reader-foundation}.css`, `admin.html`, `js/subscription/{backend,utils,sheets,events}.js`, `js/subscription/views/{home-library,story-reader,account-access}.js`, `supabase/config.toml`, `supabase/functions/chapter-release-dispatcher/*`, `workers/chapter-release-cron/*`, `tests/*`, `docs/*`, `CHANGELOG.md`, `PROJECT_STATE.md`.

## 2026-12-22 20:57 Asia/Kolkata - Pause new email/password sign-ups to eliminate Supabase default SMTP bounces

Area: reader

- Added `auth.emailSignUpEnabled` (`false` in `js/subscription/site-config.js`, `true` in `site-config.template.js`) and `emailSignUpEnabled()` in `js/subscription/config.js` so new reader accounts use Google Sign-In while existing email/password accounts retain sign-in and password reset.
- Guarded `signUpWithPassword()` in `js/subscription/auth.js` and updated `sheetMembershipJourney()`, `sheetPersona()`, `sheetSignup()`, and `events.js` to hide email registration forms/buttons and guide new readers to Google Sign-In when `emailSignUpEnabled` is `false`.
- Added regression coverage in `tests/reader-membership-journey.test.js` (`49/49` reader/bootstrap tests passing).
- Files changed: `index.html`, `js/subscription/{site-config.js,site-config.template.js,config.js,auth.js,sheets.js,membership-journey.js,events.js}`, `tests/reader-membership-journey.test.js`, `docs/SUBSCRIPTION_FUNCTION_INDEX.md`, `CHANGELOG.md`.

## 2026-12-20 23:14 Asia/Kolkata - Fix inline chapter embed race condition & feed fallback recovery

Area: reader, tests, docs

- **Fixed silent embed omission when `D.MEDIA_POSTS` is empty/stale (`js/subscription/backend.js`, `js/subscription/views/chapter-media-embed.js`, `js/subscription/state.js`, `js/subscription/events.js`, `index.html`):**
  - `loadMediaPostsByIdsBackend()` now falls back (deduplicated via `mediaFeedFallbackPromise`) to `loadMediaPostsFeed(null, 40, 0)` when the optional `get_media_posts_by_ids` RPC is missing, fails, or misses requested IDs, and populates `D.MEDIA_POSTS` via `setMediaFeedRows()`.
  - `setMediaFeedRows()` schedules `ChapterMediaEmbed.mountAll()` when on `route.name === "read"` and any `.chapter-media-embed` is omitted or unmounted.
  - `ChapterMediaEmbed.mountAll()` re-reads `D.MEDIA_POSTS`/`D.GALLERY_IMAGES` after async fetches, clears `hidden`/`data-state="omitted"` when an embed resolves, and logs a `console.warn` when a post genuinely cannot be resolved.
  - Added `ChapterMediaEmbed.clearCache()`, invoked from `switchReaderAccount()` (`state.js`) and `redeemKey()` (`events.js`), and refreshed `D.MEDIA_POSTS` after access-key redemption so newly unlocked embeds display immediately.
  - Bumped cache-busting query strings in `index.html` (`state.js?v=20261220.1`, `backend.js?v=20261220.2`, `chapter-media-embed.js?v=20261220.3`, `events.js?v=20261220.2`).
- Verified: `node --check` passed on all 4 JS files, `60/60` Node tests passed (including new fallback/recovery test in `tests/reader-media-embed.test.js`), legacy diff guard empty, and Chrome Playwright verified missing-RPC fallback from `D.MEDIA_POSTS = []` + recovery of an omitted/hidden embed rendering all 3 slides (`692×725px`, `0` page errors).
- Files changed: `js/subscription/{backend,state,events}.js`, `js/subscription/views/chapter-media-embed.js`, `index.html`, `tests/reader-media-embed.test.js`, `docs/SUBSCRIPTION_FUNCTION_INDEX.md`, `CHANGELOG.md`.

## 2026-12-20 22:53 Asia/Kolkata - Media Studio minimum gating tier, higher per-item overrides & Access Key support

Area: studio, reader, tests, docs

- **No SQL migration required:** Live Supabase audit confirmed `reader_access_tiers` already contains active `webnovel-pass` (`Mature Access Pass`, `tier_rank = 5`), and `has_active_entitlement()`, `studio_media_audience_allows()`, `studio_media_can_read()`, and `save_studio_media_post()` already enforce cumulative `tier_rank` and persist distinct per-item `required_tier_id` values.
- **Media Studio tier model & UI (`js/studio/{media-model,media,ui-polish}.js`, `styles/studio.css`, `studio.html`):**
  - Added pure tier helpers on `window.StudioMedia`: `tierRank`, `inferBaseTierId`, `resolveItemTier`, `setItemTier` (auto-promotes to `paid`, rejects tiers below the post minimum, supports `__default__` reset), and `applyBaseTierChange` (moves inherited items, floor-clamps lower overrides, preserves higher overrides). Switching away from `'paid'` clears `required_tier_id` and `has_custom_tier`.
  - Upgraded `#post-tier` to `Minimum gating tier (default)` including `Mature Access Pass (Access Key · Rank 5)`.
  - Added per-item higher-tier override controls via floating bulk bar (`#bulk-tier-wrap`, `#pop-tier`, `#bulk-tier`), right-click context menu (`#ctx-tier-list`, `ui-polish.js` `tier` action), and Editorial Gold `.studio-badge.is-tier-override` (`↑`) tile badges.
  - Added `Access Key` (`data-value="key"`, rank 5) preview mode and relabeled paid audience controls to `Gated (Tier / Key)`.
  - Fixed `save(publish)` to persist each item's resolved `required_tier_id` instead of overwriting every gated item with a single post tier, and added mixed-tier summaries on library cards.
- **Live Reader Access Key fixes (`js/subscription/views/{chapter-media-embed,media-stream}.js`, `index.html`):**
  - Fixed the NSFW reveal trap in `chapter-media-embed.js`: server-unlocked items (`!item.serverLocked && item.src`) now always permit `Show NSFW` for `webnovel-pass` Access Key holders instead of requiring rank `10+`.
  - Added tier-aware locked CTAs: `Redeem access key` (`redeem-key` → `sheetRedeem` if signed in, `sheetPersona` if guest) for `Mature Access Pass` items, and `Unlock <Tier>` (`unlock` → `/access`) for higher paid tiers.
  - Updated `media-stream.js` `buildHomeMediaPosts()` mixed-tier badge labels and `renderTileInner()` signed-in locked routing (`data-sheet="redeem"` / `data-nav="/access"`).
- **Verification:** Added tier-gating unit test in `tests/media-first-studio.test.js`; `node --check` passed on all 5 JS files; `102/102` Node tests passed; legacy diff check empty (`admin.html`, `writer.html`, `js/writer-ai-chat.js`, `js/writer-summary-manager.js`); Chrome Playwright verified reader CTAs/reveal and Studio post tier options, inherited/override badges, bulk tier popover, `Access Key` preview screenshot, and `save_studio_media_post` RPC payload (`[null, 't-key', 't-tyrant', 't-nemesis']`).
- Files changed: `js/studio/{media-model,media,ui-polish}.js`, `styles/studio.css`, `studio.html`, `js/subscription/views/{chapter-media-embed,media-stream}.js`, `index.html`, `tests/media-first-studio.test.js`, `docs/{STUDIO_FUNCTION_INDEX,SUBSCRIPTION_FUNCTION_INDEX}.md`, `CHANGELOG.md`, `PROJECT_STATE.md`.

## 2026-12-20 20:23 Asia/Kolkata - Fix collapsed Gallery picker thumbnails & add expandable Media Post/Gallery previews in Studio

Area: studio, writer

- **Fixed collapsed 63-item Gallery picker grid (`styles/studio-writer.css`, `js/studio/writer-editor.js`):** Added `grid-auto-rows: max-content; align-content: start; align-items: start;`, explicit thumb heights (`144px` gallery / `128px` media post, `flex: 0 0 auto`), `object-position: center 20%`, widened modal (`.embed-modal-xl`, `min(840px, 100%)`), and eager loading for the first 16 gallery cards so rows never crush to `0px` inside `max-height`.
- **Added full multi-image preview before and after insert (`js/studio/studio-db.js`, `js/studio/writer-editor.js`, `styles/studio-writer.css`, `studio.html`):**
  - `getMediaPostsLookup()` now resolves and batch-signs `thumb_url` for every item in each post (sorted by `sort_order`), plus `duration_seconds`, `content_label`, and full `caption`.
  - `Embed Media Post` modal displays a live `.embed-modal-preview` shelf below the grid showing all item thumbnails (`▶` duration, bottom-right `NSFW` pill) + caption snippet before insertion.
  - Inline editor embed chips now have a `Preview ▾` / `Hide ▴` toggle (also clicking the bar title) expanding a horizontal thumbnail strip (+ caption note for Media Posts) with click-to-zoom quick-view modal, strictly excluded from saved HTML (`cleanChapterEditorHtml`) and exports (`stripMediaEmbedsFromHtml`).
- Verified: `node --check` passed, `66/66` Studio/Writer/Embed Node tests passed, and Chrome Playwright verified `64` gallery items (`minCardH: 202px`, `minThumbH: 144px`, `12/12` visible images loaded), `4`-item Media Post modal preview shelf (`minImgH: 90px`, `4/4` loaded), and expanded inline chips (`mpMinH: 102px`, `galMinH: 102px`, zero HTML/URL leakage).
- Files changed: `studio.html`, `styles/studio-writer.css`, `js/studio/{studio-db,writer-editor}.js`, `CHANGELOG.md`, `PROJECT_STATE.md`.

## 2026-12-20 18:56 Asia/Kolkata - Live reader inline chapter carousels, Botanical 10-slice Author's Note & Studio visual slash-command pickers

Area: reader, studio, writer, database (staged migration), tests, docs

- **Live Reader (`index.html`, `styles/chapter-media-embed.css`, `js/subscription/views/chapter-media-embed.js`, `js/subscription/{backend,events,router}.js`, `js/subscription/views/story-reader.js`):**
  - Promoted the approved Variable-Width Cinematic Carousel and 10-slice Botanical Copperplate Author's Note (`assets/author-note-frame/*.png?v=2`) into the live reader for BOTH inline Media Posts (`data-media-post-id`) and Character Gallery Carousels (`data-gallery-ids` + optional `data-gallery-label`).
  - Wrapped `#rstage` in `.cme-flow` (`container-type: inline-size`) inside `readerShell()` so `100cqi` full-bleed breakouts have zero horizontal overflow while keeping fixed `.reader-top`, `.reader-progress`, and `.reader-bar` viewport-pinned.
  - Updated `textToBlocks()` to validate and preserve `media_post` and `gallery_embed` tokens before generic attribute stripping (fail-closed on invalid UUIDs), added `loadMediaPostsByIdsBackend()` with graceful fallback when the optional RPC is not yet deployed, and extended `scheduleMediaFeedRefresh()` to perform in-place signed URL swaps on `route.name === "read"` without resetting scroll, active slide, playing `<video>`, or open comment drawer drafts.
  - Neutralized `.prose p::first-letter` drop-cap and parchment dark text inheritance inside `.cme-carousel` lock overlays, and added `visibility: hidden` to closed `.cme-comment-drawer` / `.cme-lightbox` overlays.
- **Studio Writer Editor (`js/studio/{studio-db,writer-editor}.js`, `js/studio/views/editor.js`, `styles/studio-writer.css`, `studio.html`):**
  - Upgraded `getMediaPostsLookup()` to return signed first-item `preview_url` thumbnails and added `getGalleryImagesLookup()`.
  - Upgraded `MediaPostEmbedBlot` to dual-kind UUID-only markers (`media_post` and `gallery`) with compact 1-row `36×26` inline mini preview thumbnails (`margin: 0` override against `.ql-editor img`), in-place `Edit ↗` for gallery carousels, and clean stripping from all exports & word counts.
  - Upgraded inline `/` slash commands (`/media`, `/gallery`, `/scene`, `/image`, `/clean`, `Enter`/`Tab`/`↑`/`↓`/`Esc`) and replaced the text-only `Media Post ▾` popover with **Visual Thumbnail Picker Modals**: `openMediaPostPickerModal` and ordered multi-select `openGalleryPickerModal` (numbered `1, 2, 3…` selection badges, character/search filters, optional heading, `At Start | At Cursor | At End` placement).
- **Staged Optional SQL Migration (not applied):** Added `supabase/migrations/20261220190000_get_media_posts_by_ids.sql` (owner-review-only) mirroring `get_media_post_feed` entitlements, capped at 20 UUIDs.
- **Tests & Docs:** Added `tests/reader-media-embed.test.js` (`7/7`), updated `tests/studio-parity-and-safety.test.js` legacy diff assertion to guard `admin.html`, `writer.html`, `js/writer-ai-chat.js`, and `js/writer-summary-manager.js`. Verified `101/101` Node tests passing, `8/8` `node --check` passing, and Chrome Playwright visual verification across `Dark`, `Light`, `Parchment` (`1440×900` & `390×844`) and Studio slash/modal/chip flows (`0` page/console errors, `0` overflow, `10/10` botanical slices HTTP `200`, `crest ratio 0.897`, `proseRect === noteBgRect = 692px`, `258px -> 526px` note expand). Updated `docs/{CODEBASE_OVERVIEW,SUBSCRIPTION_FUNCTION_INDEX,STUDIO_FUNCTION_INDEX,DATABASE_CONTEXT}.md`, `CHANGELOG.md`, and `PROJECT_STATE.md`.
- Files changed: `index.html`, `styles/chapter-media-embed.css`, `js/subscription/views/chapter-media-embed.js`, `js/subscription/{backend,events,router}.js`, `js/subscription/views/story-reader.js`, `studio.html`, `styles/studio-writer.css`, `js/studio/{studio-db,writer-editor}.js`, `js/studio/views/editor.js`, `supabase/migrations/20261220190000_get_media_posts_by_ids.sql`, `tests/{reader-media-embed,studio-parity-and-safety}.test.js`, `docs/{CODEBASE_OVERVIEW,SUBSCRIPTION_FUNCTION_INDEX,STUDIO_FUNCTION_INDEX,DATABASE_CONTEXT}.md`, `CHANGELOG.md`, `PROJECT_STATE.md`.

## 2026-12-20 15:56 Asia/Kolkata - Unified Author Studio (`studio.html`) integration & Track 0 reader embed prototype

Area: studio, writer, admin, media, reader-prototype, docs

- Integrated the full Run 2 unified Author Studio into `studio.html` (preserving `admin.html`, `writer.html`, `index.html`, and `styles.css` untouched as legacy/reader surfaces):
  - **Core & Styles (`styles/studio*.css`, `js/studio/icons.js`, `studio-ui.js`, `studio-state.js`, `studio-db.js`, `studio-router.js`):** Warm Obsidian & Editorial Gold design system (`Cinzel`, `Manrope`, `Lora`, `JetBrains Mono`; zero `Inter`, zero Tailwind CDN, zero FontAwesome CDN, zero reader `styles.css` cascade), inline SVG icon registry, custom Obsidian modals/popovers/toasts (zero native `alert`/`confirm`/`prompt`), sticky `saveOutcomeUncertain` safety lock, unified Supabase data layer enforcing `writer_context_blocks.block_type`, Patreon Phase 4 write fence, read-only `admin_patreon_creator_lookup`, and UUID/username/display_name-only `profiles` search. Fixed `js/studio/studio-db.js:322` to order `writer_context_preset_items` by `position` (matching live schema).
  - **Shell & Bootstrap (`studio.html`, `js/studio/shell.js`, `js/studio/studio-boot.js`):** Added built-in Obsidian email/password login gate inside `#studio-gate` (preserving `#gate-heading`, `#gate-message`, `#gate-signin`, `#gate-retry`), `AuthorSession.fetch` lifetime guard, 20s auth/profile deadlines, `SiteStorage.bindAuthor(user.id)`, and fail-closed `onAuthStateChange` lockdown hiding all panes (`#studio-library`, `#studio-editor`, `#studio-view-root`, `#studio-dossier`, `#dossier-backdrop`, etc.). Added stacked `W`/`A` **Writer | Admin** mode switcher, dynamic section rail (converting to mobile bottom bar on `<= 720px`), bottom misc tools (`Test Account`, `Censorship`, `System boxes`, `Live Reader`, `Collapse`), automatic hiding of `#studio-shell-header` on self-headed Writer views to prevent double headers, diagnostic `writer_save_uncertain` startup warning, and `#/media` deep-link preservation with default route `#/writer/chapters`.
  - **Writer, Media & Admin Views (`js/studio/media.js`, `writer-editor.js`, `writer-workbench.js`, `js/studio/views/*.js`):** Wired all 12 routes — Writer (`chapters`, `editor`, `context`, `media`, `ai`, `summaries`) and Admin (`readers` with `480px` Dossier slide-over, `access`, `stories`, `gallery` with Characters & Wallpapers, `community`, `settings`). Preserved all 32 `$('id')` Media Studio IDs verbatim and adapted `media.js` to register under `StudioRouter` with `init`/`mount`/`unmount`/`isDirty`/`flush`.
  - **Tests & Docs:** Minimally updated `tests/media-first-studio.test.js` to ignore external `https://` script URLs and check the 3 local Studio stylesheets (`7/7` passing). Added `docs/STUDIO_FUNCTION_INDEX.md` and updated `docs/CODEBASE_OVERVIEW.md`, `CHANGELOG.md`, and `PROJECT_STATE.md`.
- Track 0 (prototype only, awaiting owner review): built interactive standalone Front-End Chapter Reader Media Post Author-Note Widget prototype under `docs/studio-rebuild-research/reader-embed-prototype/` (`index.html`, `embed-reader.css`, `embed-reader.js`), verified across 4 themes (`Dark`, `Light`, `Sepia`, `Midnight`) and desktop/mobile viewports without modifying production reader files.
- Files changed: `studio.html`, `js/studio/{shell,studio-boot,studio-db,icons,studio-ui,studio-state,studio-router,media,writer-editor,writer-workbench}.js`, `js/studio/views/{chapters,editor,context,ai,summaries,readers,access,stories,gallery,community,settings}.js`, `styles/{studio,studio-writer,studio-admin}.css`, `tests/media-first-studio.test.js`, `docs/{CODEBASE_OVERVIEW,STUDIO_FUNCTION_INDEX}.md`, `docs/studio-rebuild-research/reader-embed-prototype/*`, `CHANGELOG.md`, `PROJECT_STATE.md`.

## 2026-12-20 00:55 Asia/Kolkata - Live production cutover of automated Phase 4 server-side Patreon reconciler

Area: database, Edge Functions, Cloudflare Worker, reader, admin

- Deployed and verified the full automated server-side Patreon entitlement system on production (`cqgrulawpwkrdvxagzez`), eliminating routine reader OAuth polling and indefinite `valid_until IS NULL` Patreon entitlements in favor of renewable 8-day (`192h`, renewed below `169h`) leases driven solely by Patreon V2 `currently_entitled_tiers`.
- Applied Migrations `20261211120000_patreon_reconciler_write_foundation.sql` and `20261211121000_patreon_reconciler_enable_write_fence.sql` (database-enforced write fence active, narrow non-`BYPASSRLS` roles, Supabase Vault creator token management with monotonic `credential_generation`, atomic `patreon_reconciler_link_account()`, two-pass destructive confirmation, per-run `15` and rolling 24h `25` circuit breakers, emergency pause, and version-checked rollback).
- Deployed `patreon-reconcile-updater`, `patreon-reconcile-watchdog` (direct Resend Gmail alerting with persistent DB cooldown, isolated from `reader_email_queue`), `patreon-oauth-callback` (`PATREON_OAUTH_HANDOFF_MODE=reconciler`), `sync-provider-entitlements` (read-only Patreon shim; retired `admin_patreon_recheck` & `service_role` Patreon sync; Boosty intact), and `provider-webhook` (Patreon rejected `410`).
- Published updated reader/admin frontend (`js/subscription/auth.js`, `js/subscription/views/account-access.js`, `admin.html`) with server-managed Patreon status, neutral 30-day expired-access toast, and retired Admin `Recheck Patreon` button (retaining read-only `Look up Patreon tier`).
- Executed supervised positive-only Pass 0 (`2dd160d9-79b4-4b91-8f03-dc5774b566d9`: `295` paying patrons updated/granted + `23` already-fresh = `318` paying patrons on finite leases; `0` adverse applied) and two-pass verified historical cleanup cohort (`82188b5f-86a5-4702-835e-b5cd68e02504`: `103` confirmed expired memberships revoked, `3` unresolved legacy `NULL` memberships bounded to a 14-day finite grace period, `1` excluded Writer test-override account preserved untouched).
- Deployed isolated Cloudflare 5-minute Cron Worker `evil-archive-patreon-reconciler` (`workers/patreon-reconciler-cron`, `*/5 * * * *`, HTTP `404` on public requests) and verified **8 consecutive healthy scheduled ticks** (`generations 7–14`, `0` failures, Watchdog `healthy: true`, Boosty/manual/access-key/Writer overrides/email queue 100% unaffected).
- Files changed: `supabase/migrations/20261211120000_patreon_reconciler_write_foundation.sql`, `supabase/migrations/20261211121000_patreon_reconciler_enable_write_fence.sql`, `supabase/functions/{patreon-reconcile-updater,patreon-reconcile-watchdog,patreon-oauth-callback,sync-provider-entitlements,provider-webhook}/*`, `workers/patreon-reconciler-cron/*`, `js/subscription/{auth.js,views/account-access.js}`, `admin.html`, `scripts/database/{phase4-prod-deploy.env.template,deploy-phase4-prod-stage-a.ps1,prepare-step7-cleanup.mjs}`, `docs/{CODEBASE_OVERVIEW.md,DATABASE_CONTEXT.md,ADMIN_FUNCTION_INDEX.md,SUBSCRIPTION_FUNCTION_INDEX.md}`, `CHANGELOG.md`, `PROJECT_STATE.md`.

## 2026-12-14 15:45 Asia/Kolkata - Contrast-aware light/parchment reader color bridge

Area: reader

- Extended `readerThemeStyle()` in `utils.js` to emit contrast-aware `color-scheme`, `--read-accent`, `--read-accent-soft`, `--read-on-accent`, `--read-good`, `--read-bad`, `--read-mature`, and `--read-track` tokens for Light, Parchment, Dark, and Custom reader themes.
- Bridged shared UI variables (`--text`, `--text-dim`, `--text-faint`, `--surface*`, `--border*`, `--accent*`, `--s*`, `--good`, `--bad`, `--track`) inside `.reader`, `.reader-preferences`, and `.reader-chapters-drawer` in `styles.css`, and updated `readerNavButtons()`, `readerPreview()`, `readerFull()`, `.cmt-form` placeholders, and `.locked-fallback .sub` so Light/Parchment reader pages never render dark-mode surfaces or low-contrast accents when the outer site is in Dark mode.
- Files changed: `index.html`, `styles.css`, `js/subscription/utils.js`, `js/subscription/views/story-reader.js`, `docs/SUBSCRIPTION_FUNCTION_INDEX.md`, `CHANGELOG.md`.

## 2026-12-14 01:14 Asia/Kolkata - Tabbed reader settings drawer, 0.9rem default text & guest comments polish

Area: reader

- Rebased chapter reader default text size `100%` from `1.12rem` to `0.9rem` (matching the previous `80%` size) across `story-reader.js`, `events.js`, and `styles.css`, with proportional ornate system-dialog sizing and `80%–160%` scaling.
- Fixed three reader layout/overflow issues caught by Playwright audit across `360x740`–`1440x900`: added `width: max-content; max-width: calc(100vw - 24px);` to `.reader-bar` (212px centered pill), tucked `.para .pchip` to `left: -20px` below `600px` so comment chips never clip off the left edge, and tightened `.reader-preferences` spacing/max-height (`64dvh`) so all 3 tabs have `0` vertical/horizontal overflow even at `360x740`.
- Replaced the scrolling, slider-heavy `.reader-preferences` drawer with a compact, non-modal 3-tab layout (`Text`, `Theme`, `Tools`) using `A−/A+` and `−/+` steppers plus segmented line-spacing and width presets (`sheets.js`, `events.js`, `styles.css`).
- Verified live Supabase `anon` `SELECT` access on `public.comments` and `public.chapter_reactions` (public read, login-only posting) and updated `commentsBlock()` with a loading state and compact guest sign-in bar so public comments stand out immediately.
- Files changed: `index.html`, `styles.css`, `js/subscription/{sheets,events}.js`, `js/subscription/views/story-reader.js`, `docs/SUBSCRIPTION_FUNCTION_INDEX.md`, `CHANGELOG.md`.

## 2026-12-14 00:19 Asia/Kolkata - Chapter reader UI cleanup, chrome fix & chapter list drawer

Area: reader

- Fixed the mobile bottom rail (`.bottomnav`) and topbar (`.topbar`) overlaying the chapter reader when navigating in from other pages by moving `body.in-reader` chrome-hiding rules outside the `>= 760px` media query in `styles.css` and removing app-shell chrome nodes via `removeAppChrome()` in `router.js`.
- Removed duplicate/confusing top-right controls (`Sun/Moon`, `Sliders`, `Aa`) from `.reader-top` and streamlined `.reader-bar` to 4 controls: `Previous`, `Chapters`, `Settings` (`I.gear`), and `Next`, with synced auto-hide on scroll and center-tap.
- Added an in-reader Chapter List drawer (`~75dvh` bottom drawer on mobile, side drawer on desktop) with active-chapter highlight/auto-scroll, read/lock/tier indicators, and oldest/newest order toggle, and moved chapter misc actions (Bookmark, Mark read, Save quote, Notes, Share, Site settings link) into the non-modal Reader Settings panel.
- Files changed: `index.html`, `styles.css`, `js/subscription/{router,utils,sheets,events,onboarding}.js`, `js/subscription/views/story-reader.js`, `docs/SUBSCRIPTION_FUNCTION_INDEX.md`, `CHANGELOG.md`.

## 2026-12-13 22:28 Asia/Kolkata - Reader access options after sign-in

- Fresh Google sign-in and the welcome email form now lead to enabled provider choices, a yellow access-code button and Continue browsing. Restored sessions stay quiet. A successful code redemption closes the form and refreshes chapter access.
- Changed `index.html`, `js/subscription/{auth,events,membership-journey,sheets}.js`, `styles/membership-journey.css`, `tests/reader-membership-journey.test.js`, `docs/CODEBASE_OVERVIEW.md`, `docs/SUBSCRIPTION_FUNCTION_INDEX.md` and `PROJECT_STATE.md`.

## 2026-12-13 22:02 Asia/Kolkata - Short Webnovel codes

- Writer generates two-word codes of 6–10 letters and retries duplicate hashes. The reader accepts spaces and mixed case. Existing codes remain valid. During rollout the reader retains authorized links for legacy external chapters and Admin omits unsupported cutoff writes.
- Files changed include `writer.html`, `admin.html`, `js/subscription/{backend,events,sheets,views/story-reader}.js`, `tests/writer-mature-access.test.js`, `tests/webnovel-mature-threshold-postgres.test.mjs`, both function indexes and `PROJECT_STATE.md`.

## 2026-12-13 21:49 Asia/Kolkata - Writer mature access management and reader gating

Area: Writer, Admin, reader, pending Supabase deployment

- Added Writer's Access & publishing panel for story cutoff changes, lifetime pass generation, counts and revocation, bulk NSFW changes, and test-account selection. The index and copied announcements use effective access. Admin partial saves preserve word counts.
- Suppressed mature previews and legacy links, restricted above-cutoff access to paid tiers, fixed gallery eligibility and guest redemption continuity, and staged conversion of paid chapters below 91. Neither SQL file has been deployed here.
- Files changed: `writer.html`, `admin.html`, `js/subscription/{auth,backend,events,membership-journey,sheets,utils}.js`, `js/subscription/views/{home-library,media-stream,story-reader}.js`, `supabase/migrations/20261213211500_webnovel_mature_threshold_access_code.sql`, `supabase/migrations/20261213214000_webnovel_convert_before_91.sql`, `tests/{writer-access-list,writer-mature-access,reader-redesign}.test.js`, `tests/webnovel-mature-threshold-postgres.test.mjs`, `docs/{CODEBASE_OVERVIEW,ADMIN_FUNCTION_INDEX,SUBSCRIPTION_FUNCTION_INDEX,DATABASE_CONTEXT}.md`, `PROJECT_STATE.md`.

## 2026-12-13 20:03 Asia/Kolkata — Close Phase 3 shadow verification with verified telemetry

Area: admin / Patreon integration / Edge Functions / Cloudflare Workers

- Closed Phase 3 read-only shadow verification after reviewing exported Supabase Edge Function logs (`supabase_logs.json`) and Cloudflare Worker metrics/triggers: `85 / 85` consecutive scheduled 5-minute sweeps (`23:50Z`–`06:50Z`) returned HTTP `200` with `0` errors, `0` duplicate slots, `p50 6.04s / p95 7.03s` wall time, `p50 110 ms` CPU, `12.3 MB` steady memory, exact auto-stop before `06:54:53Z` (`12:24:53 IST`), `0` Cron Triggers remaining, and `0` database mutations.
- Files: `PROJECT_STATE.md`, `CHANGELOG.md`.

## 2026-12-13 19:53 Asia/Kolkata — Complete Phase 3 Cron Trigger teardown

Area: admin / Patreon integration / Cloudflare Workers

- Detached the `*/5 * * * *` Cron Trigger from isolated Worker `evil-archive-patreon-shadow` by setting `crons = []` in `workers/patreon-shadow-cron/wrangler.toml` and redeploying ONLY that Worker (Version `67274d59-0ded-4fda-b185-be7a99164030`) after the `2026-12-13T06:54:53.522Z` (`12:24:53 IST`) auto-stop cutoff.
- Confirmed zero shadow-induced database mutations across the full trial period via `scripts/database/query-ai-db.ps1` (`entitlement_audit_log` recorded only 9 normal reader manual syncs; `indefinite_patreon_grants` remained `376`).
- Files: `workers/patreon-shadow-cron/wrangler.toml`, `PROJECT_STATE.md`, `CHANGELOG.md`.

## 2026-12-13 05:13 Asia/Kolkata — Deploy Phase 3 isolated 12-hour Patreon read-only shadow verification

Area: admin / Patreon integration / Edge Functions / Cloudflare Workers

- Deployed isolated read-only Supabase Edge Function `patreon-reconcile-shadow` (`verify_jwt = false`, dedicated `X-Shadow-Worker-Token` constant-time HMAC auth, hard `<= 12h` window pinned to `2026-12-12T18:54:53.522Z`–`2026-12-13T06:54:53.522Z` / `12:24:53 IST`, fault injection disabled by default) while leaving `patreon-reconcile-readonly` (`verify_jwt = true`) untouched.
- Deployed fresh isolated Cloudflare Worker `evil-archive-patreon-shadow` (`*/5 * * * *`, Cron-only HTTP `404`, strict `redirect: 'manual'`, pinned Supabase URL, best-effort per-POP slot dedup) while leaving the existing owner Cloudflare Worker untouched.
- Verified hosted smoke checks (`401`/`401`/`400`/`200` on `patreon-reconcile-shadow`, `404` on Worker HTTP endpoint, `7,612 ms` full sweep across `710` Patreon members and `601` site links, zero database writes confirmed).
- Files: `supabase/config.toml`, `supabase/functions/patreon-reconcile-shadow/index.ts`, `supabase/functions/patreon-reconcile-shadow/shadow-handler.mjs`, `workers/patreon-shadow-cron/wrangler.toml`, `workers/patreon-shadow-cron/src/worker.mjs`, `PROJECT_STATE.md`, `CHANGELOG.md`.
- Validation: Hosted `401`/`401`/`400`/`200` + `404` smoke checks, `scripts/database/query-ai-db.ps1` zero-mutation check, and Agent A approved `30/30` Node + `4/4` Python test suite.

## 2026-12-11 09:19 Asia/Kolkata — Deploy isolated read-only Patreon reconciler & complete Phase 2 verification

Area: admin / Patreon integration / Edge Functions

- Deployed isolated read-only Edge Function `patreon-reconcile-readonly` (`verify_jwt = true` in `supabase/config.toml`) implementing the simplified three-state `currently_entitled_tiers` eligibility model, 7-day freshness lease preview (`192h` lease / `169h` renew trigger), paginated exact-count DB reads, and fail-closed Patreon pagination/price validation.
- Added standalone local-only `--live-api` three-way verification CLI (`scripts/database/run-patreon-readonly-dryrun.mjs`) and aligned `scripts/database/patreon-audit-site-snapshot.sql` with top-level `patreon_valid_until`.
- Verified hosted authorization smoke checks exclusively on `patreon-reconcile-readonly` (`401` unauth, `401` bad bearer, `422` anon disabled, `403` non-admin `no-store`, `200` Admin `no-store` x2 with zero DB mutations confirmed) and completed live three-way comparison across `705` Patreon members and `596` linked Evil Archive accounts.
- Files: `supabase/config.toml`, `supabase/functions/patreon-reconcile-readonly/index.ts`, `supabase/functions/patreon-reconcile-readonly/handler.mjs`, `supabase/functions/patreon-reconcile-readonly/reconcile-core.mjs`, `scripts/database/patreon-audit-site-snapshot.sql`, `scripts/database/run-patreon-readonly-dryrun.mjs`, `tests/patreon-reconcile-readonly.test.mjs`, `docs/audits/2026-11-29-patreon-remediation-plan.md`, `PROJECT_STATE.md`, `CHANGELOG.md`.
- Validation: `node --test tests/patreon-reconcile-readonly.test.mjs` (22/22 passed), `python -B tests/patreon-membership-audit-test.py` (4/4 passed), hosted `401`/`403`/`200` smoke checks, and live three-way comparison.

## 2026-11-29 — Contain profile administrator role self-assignment

Area: security / database

- Owner applied `20261129024500_restrict_profile_client_writes.sql` manually. Verified effective browser permissions restrict profile updates to approved fields and do not allow role changes or inserts; the expected administrator and trusted signup/maintenance privileges were preserved.
- Files: migration above, `tests/profile-authorization.sql`, `docs/DATABASE_CONTEXT.md`, `docs/audits/2026-11-29-profile-admin-authorization-incident.md`, `PROJECT_STATE.md`. Migration-ledger reconciliation remains an owner-only follow-up.

## 2026-11-28 — Read-only Patreon creator lookup in Admin

Area: admin / Patreon integration

- Added **Look up Patreon tier**, an admin-only read that uses the creator credential and the stored Patreon user ID to report current Patreon tiers without changing site access.
- Files: `admin.html`, `ENV.example`, `supabase/functions/sync-provider-entitlements/`, `tests/admin-patreon-recheck.test.js`, `docs/ADMIN_FUNCTION_INDEX.md`, `docs/DATABASE_CONTEXT.md`, `PROJECT_STATE.md`.
- Implemented locally; hosted deployment and the first lookup are pending.

## 2026-11-28 20:31 Asia/Kolkata — Admin Patreon recheck

Area: admin / Patreon integration

- Added a confirmed **Recheck Patreon** action to active links in Reader CRM. Exact reader UUID searches find older links and grants. The Edge Function checks admin authorization, scopes the retry to the selected link, audits the actor, and returns a safe diagnostic stage and reference.
- Files: `admin.html`, `supabase/functions/sync-provider-entitlements/`, `supabase/functions/_shared/patreon.ts`, `tests/admin-patreon-recheck.test.js`, `docs/ADMIN_FUNCTION_INDEX.md`, `docs/DATABASE_CONTEXT.md`, `PROJECT_STATE.md`.
- Implemented locally; deployment and the live reader trial are on hold pending owner instruction.

## 2026-11-25 05:37 Asia/Kolkata — Group Writer "Copy access list" output by tier

Area: writer

- Updated `chapterAccessListEntries`, `chapterAccessListGroups`, `chapterAccessListText`, and `chapterAccessListHtml` in `writer.html` so **Copy access list** groups selected published chapters by access tier (highest tier rank first down to `everyone`, with descending `chapter_order` inside each group) under an `Unlocked for <audience>:` heading instead of repeating `unlocked for <audience>` on every line.
- Rich clipboard HTML now outputs `<p><strong>Unlocked for ...:</strong></p><ul><li><a href="...">...</a></li></ul>`, and plain-text Markdown outputs `Unlocked for ...:` followed by `- [Title](url)` bullets.
- Updated `tests/writer-access-list.test.js` and `docs/CODEBASE_OVERVIEW.md`.
- Files: `writer.html`, `tests/writer-access-list.test.js`, `docs/CODEBASE_OVERVIEW.md`, `CHANGELOG.md`.
- Validation: `node --test tests/writer-access-list.test.js tests/writer-safety.test.js` passed (36/36).

## 2026-11-24 18:15 Asia/Kolkata — Overhaul Author Studio (`studio.html`) in neutral obsidian/white craft system

Area: admin / author studio / design

- Replaced the blue-green/gold boxy Studio styling in `styles/studio.css` with a neutral obsidian/charcoal and crisp white palette (`#111113` / `#18181b` / `#222226` / `#ffffff` primary CTA) modeled after the owner's Tobto reference so artwork colors stay true.
- Removed nested border soup and replaced toolbar native `<select>` dropdowns (`#post-filter`, `#viewer`, `#batch-label`, `#bulk-label`, `#bulk-audience`) with sliding segmented pill controls and custom animated popovers synced to the underlying `js/studio/media.js` contracts.
- Added `js/studio/ui-polish.js`: collapsible left icon rail with hover tooltips (`Media`, `Writer`, `Admin CMS`, `Live Reader`), All Posts grid density switcher (`Compact | Balanced | Large`), floating glassmorphic bottom selection bar, smooth masonry tile reflow transitions, hover-revealed tile badges, Quick Look (`Space` / double-click), floating toast notices, and keyboard shortcuts (`Ctrl+S`, `Esc`, `Delete`).
- Files: `studio.html`, `styles/studio.css`, `js/studio/ui-polish.js`, `DESIGN.md`, `CHANGELOG.md`.
- Validation: `node --check` passed on `js/studio/ui-polish.js`, `js/studio/media.js`, `js/studio/shell.js`, and `js/studio/media-model.js`.

## 2026-11-24 17:30 Asia/Kolkata — Make Studio canvas-first

Area: Studio

- Open on the All Posts media mosaic. Give attachments the opened-post workspace, accept files across the canvas, and show bulk edits beside the selected tiles.
- Put save/publish in the sticky header and move metadata to a collapsible inspector that opens on validation. No public reader, backend, or shared-module changes.
- Files: `studio.html`, `styles/studio.css`, `js/studio/media.js`, `js/studio/shell.js`, `tests/studio-layout-browser.py`, `docs/CODEBASE_OVERVIEW.md`, `DESIGN.md`, `.impeccable/surfaces/studio.md`, `PROJECT_STATE.md`.

## 2026-11-24 17:08 Asia/Kolkata - Isolate Studio styling

Area: Studio / design tooling

- Keep Studio on the reader palette and mosaic layout without loading reader-only CSS. Document the existing Gallery Montserrat variant and scope the setup-notice radius exception to the reader entrypoint.
- Files: `studio.html`, `styles/studio.css`, `DESIGN.md`, `.impeccable/design.json`, `.impeccable/config.json`, `docs/CODEBASE_OVERVIEW.md`, `tests/media-first-studio.test.js`.

## 2026-11-24 17:07 Asia/Kolkata ? Build the Media-first Studio slice

Area: Studio / reader / database

- Added a parallel administrator workspace for browsing media posts, batch upload and visual selection, audience simulation, draft and live saves, and unpublishing. Writer and Admin stay in place; the legacy Media Studio remains for legacy posts.
- Shared the compact mosaic recipe and opened-post masonry with the reader. Added a staged private Storage boundary and a transactional save RPC for Public, Signed-in and Paid attachments, independent of pre-blurred teasers and solid blockers.
- Files: `studio.html`, `styles/studio.css`, `js/studio/`, `js/shared/media-*.js`, `index.html`, reader state/backend/events/Home/Media modules and media CSS, `media-studio.html`, `supabase/migrations/20261124164700_studio_media_private_access.sql`, Studio/reader tests, surface brief, implementation plan and project docs.
- Local tests cover reader behavior and a disposable database access matrix. Supabase Storage API and signed-in browser verification still require owner staging; no production changes.

## 2026-11-24 05:33 Asia/Kolkata — Document the incumbent visual system

Area: docs / design tooling

- Recorded the public archive's actual tokens and components, responsive shell, and chapter/Admin/Writer styling boundaries. Added Impeccable panel metadata and examples derived from the existing CSS. No runtime or UI changes.
- Files: `DESIGN.md`, `.impeccable/design.json`, `CHANGELOG.md`.

## 2026-11-24 05:18 Asia/Kolkata — Record Impeccable product context

Area: docs / design tooling

- Added the owner-confirmed product brief: reader and author workflows have equal weight, the public reader prioritizes returning supporters, and the archive combines serial fiction, related artwork, and reading activity.
- Configured Impeccable Live for the main static entrypoints without changing HTML or CSP. Left the build-path preference unset so it can be decided per project.
- Files: `PRODUCT.md`, `.impeccable/live/config.json`, `CHANGELOG.md`.

## 2026-11-23 23:30 Asia/Kolkata — Close Media Posts SQL access gaps

Area: database

- Preserve explicit item tier overrides when the referenced tier is removed; reserve inheritance for items intentionally using the post tier.
- Make likes RPC-only. Shield raw media comments from readers, enforce published targets and server-owned attribution/timestamps, and serialize guest and registered comment rate limits without changing existing chapter comment reads/edits.
- Ran the staged migration twice on disposable PostgreSQL and verified the feed, deleted tier override, guest engagement, comment privacy/rate limit, unpublished comment denial and chapter comment compatibility. No production apply; Studio changes and staging QA remain.
- Files: `supabase/migrations/20261123225500_media_posts_and_storage.sql`, `docs/DATABASE_CONTEXT.md`, `PROJECT_STATE.md`, `CHANGELOG.md`.

## 2026-11-23 23:14 Asia/Kolkata — Harden Media Posts gating, Storage listing, and lazy anonymous guest engagement

Area: reader / admin / database

- Hardened `supabase/migrations/20261123225500_media_posts_and_storage.sql`:
  - Removed broad `media-posts` `storage.objects` public `SELECT` policy so bucket listing is admin-only while keeping public object URLs.
  - Made `get_media_post_feed()` fail closed (only `access_mode = 'public'` is open to everyone; `blur_teaser`/`hard_lock` require an active non-null tier and non-anonymous `has_active_entitlement()`).
  - Restricted `media_post_likes` raw rows to admin/own row and serialized `toggle_media_post_like()` with `pg_advisory_xact_lock` on published posts only.
  - Added restrictive `INSERT` policy + `validate_media_post_comment_insert()` trigger (1–1000 chars, max 5 per 60s, published posts only, blocks anonymous sessions from non-`media_post` comments) plus `get_media_post_comments()` (displays guests as `Guest` without `user_id`) and `post_media_post_comment()`.
- Updated `media-studio.html` to use `crypto.randomUUID()` object paths and block `hard_lock` / draft items from Gallery sync (auto-tagging `blur_teaser` stills as `nsfw`).
- Added lazy `ensureMediaGuestSession()` in `js/subscription/auth.js` (`signInAnonymously()` on first media like/comment only, keeping anonymous sessions on the Guest path across all other UI) and wired `backend.js`, `media-stream.js`, and `events.js`.
- Validation: `node --check` passed on `auth.js`, `backend.js`, `media-stream.js`, `events.js`, `router.js`, and `home-library.js`. Staging acceptance checks & owner apply pending.

## 2026-11-23 22:54 Asia/Kolkata — Media Posts Phase 2 (Schema Migration, Media Studio, Video & Live Comments/Likes)

Area: reader / admin / database

- Added idempotent SQL migration `supabase/migrations/20261123225500_media_posts_and_storage.sql` creating `public.media_posts`, `public.media_post_items` (per-item `public | blur_teaser | hard_lock` gating + `blur_thumb_url`), `public.media_post_likes`, `get_media_post_feed()` RPC (strips locked `media_url` server-side while returning `blur_thumb_url` for `blur_teaser`), `toggle_media_post_like()` RPC, and the `media-posts` storage bucket (100MB, images + MP4/WebM).
- Built standalone admin `media-studio.html` with drag-and-drop image/video upload, in-browser video poster capture, pre-baked blurred teaser thumbnail generation (`blur_thumb_url`), per-item access/tier controls, and optional Character Gallery sync.
- Wired `js/subscription/backend.js`, `js/subscription/views/media-stream.js`, `js/subscription/events.js`, and `styles/media-posts.css` to render live `media_posts` (HTML5 `<video>` playback with preserved timestamp, blur-teaser/hard-lock tiles, persistent Hearts, and `public.comments` with `target_type = 'media_post'` + Discord-ready metadata), falling back to auto-grouped gallery sets until posts are published.
- Added native View Transitions (`document.startViewTransition`) in `js/subscription/router.js` with `mp-active-hero` morphing between Split Column cards and `#/media`.
- Files: `supabase/migrations/20261123225500_media_posts_and_storage.sql`, `media-studio.html`, `js/subscription/backend.js`, `js/subscription/views/media-stream.js`, `js/subscription/events.js`, `js/subscription/router.js`, `styles/media-posts.css`, `CHANGELOG.md`, `PROJECT_STATE.md`.
- Validation: `node --check` passed on `backend.js`, `media-stream.js`, `events.js`, `router.js`, and `home-library.js`. Owner migration apply + live browser QA pending.

## 2026-11-23 19:12 Asia/Kolkata — Integrate Media Posts Split Column & Unified Infinite Stream (Phase 1 UI)

Area: subscription reader / Home & Media Stream

- Replaced the Home Split Archive right-column masonry sampler with chronological Media Post cards (`buildHomeMediaPosts()`), auto-grouped from existing `character_gallery_images` by character and 30-minute upload window (capped at 9 items per post) with `NEW` stamps and `Expand Stream ↗` / `Gallery` header controls.
- Added `Split archive | Media feed | Multigrid` in the Home switcher and registered the `#/media` route (`VIEWS.media()`) for the full-width infinite-scroll Media Stream.
- Implemented the uncropped in-place living masonry (`solveOrganicMasonry`), 620ms card-to-post expand and reverse de-transition, right-edge glassmorphic Heart/Comment dock, translucent Comment Drawer (honest WIP pending Phase 2 DB), and Fullscreen Inspector in `js/subscription/views/media-stream.js` + scoped `styles/media-posts.css`.
- Files: `index.html`, `js/subscription/router.js`, `js/subscription/views/home-library.js`, `js/subscription/views/media-stream.js`, `js/subscription/events.js`, `styles/media-posts.css`, `docs/SUBSCRIPTION_FUNCTION_INDEX.md`, `CHANGELOG.md`, `PROJECT_STATE.md`.
- Validation: `node --check` passed on `router.js`, `home-library.js`, `media-stream.js`, `events.js`, and `aether-app.js`. Browser visual/interaction QA pending.

## 2026-11-09 13:50 Asia/Kolkata — Bounded multi-site configuration pilot

Area: reader / shared configuration

- Added standalone, not-yet-wired SiteSettings resolver with explicit site/backend validation, neutral failure, allowlisted detached identity/link settings and five tests.
- Replaced four hardcoded support-copy brand mentions with current runtime identity, neutral fallback and context-appropriate escaping; added two behavioral tests. Existing DB identity precedence remains unchanged.
- Bumped three affected reader script cache versions; no client/auth/schema/provider behavior changed.
- Files: js/subscription/site-settings.js, js/subscription/auth.js, js/subscription/sheets.js, js/subscription/views/help-support.js, index.html, tests/site-settings.test.js, tests/reader-site-copy.test.js, docs/CODEBASE_OVERVIEW.md, docs/SUBSCRIPTION_FUNCTION_INDEX.md, docs/audits/2026-11-09-delegation-pilot.md, PROJECT_STATE.md, CHANGELOG.md.
- Validation: baseline 101 tests; final 108 passing, four JS syntax checks, independent parent probes and whitespace check. Browser/DB not tested. See pilot report for delegation limits; Stage 1 is not complete.

## 2026-11-03 06:50 Asia/Kolkata — Fix Home masonry tile gap and add 50/50 NSFW/normal randomizer to Home & Gallery

Area: subscription reader / Home & Visual Archive gallery

- Fixed the dark empty bar / gap below artwork tiles in the Home Split Archive masonry grid (`.rh-masonry`): `homeMasonrySpan()` previously divided by `14` (`8px` row + `6px` gap) while `.rh-home .rh-masonry` used `gap: 8px` (`16px` step), inflating every card's grid span by ~15% and exposing `.traditional-gallery-card`'s inherited surface background beneath `height: auto` images. Updated `homeMasonrySpan()` and `sizeHomeGalleryTiles()` to compute spans from the live `grid-auto-rows` (`4px`) and `row-gap` (`8px`), and set `.rh-masonry .traditional-gallery-card`, `button`, and `img` to `height: 100%; min-height: 0; object-fit: cover; background: transparent; box-shadow: none;` so tiles sit flush against the 8px masonry gap.
- Added `shuffleGalleryArray()` and `buildBalancedGalleryOrder()` in `js/subscription/views/home-library.js` to randomize normal and NSFW artwork pools independently and interleave them in a 50/50 mixture for eligible readers (while guests continue to receive randomized safe artwork only).
- Wired `homeGalleryItems()` and `generateGalleryShuffleIds()` to use the 50/50 randomizer, made `shuffle` (`Shuffled`) the default gallery sort in `js/subscription/state.js` and `js/subscription/views/gallery.js`, refreshed shuffle contexts on route navigation in `js/subscription/router.js` (while keeping order stable across in-page `SHOW NSFW` / `Load more` rerenders), and raised the `character_gallery_images` fetch limit in `js/subscription/backend.js` from 60 to 500 so older NSFW/normal rows are not truncated.
- Files: `styles/reader-redesign.css`, `js/subscription/views/home-library.js`, `js/subscription/views/gallery.js`, `js/subscription/state.js`, `js/subscription/router.js`, `js/subscription/backend.js`, `index.html`, `tests/reader-redesign.test.js`, `docs/CODEBASE_OVERVIEW.md`, `docs/SUBSCRIPTION_FUNCTION_INDEX.md`, `CHANGELOG.md`, `PROJECT_STATE.md`.
- Validation: all 64 reader tests across 4 test suites and `node --check` syntax checks passed.

## 2026-11-03 06:40 Asia/Kolkata — Fix reader Profile edits rejected by RLS

Area: subscription reader / Profile

- Changed `updateReaderProfile()` from `profiles.upsert()` to an own-row `UPDATE ... WHERE id = signed-in user`. Production has own-row UPDATE/SELECT policies but no reader INSERT policy, so both name and avatar saves previously failed with an insert RLS error. No schema, grants, or login flow changed.
- Updated save tests to require the user-ID scope and bumped the reader auth script cache version.
- Files: `js/subscription/auth.js`, `index.html`, `tests/reader-membership-journey.test.js`, `docs/CODEBASE_OVERVIEW.md`, `docs/SUBSCRIPTION_FUNCTION_INDEX.md`, `CHANGELOG.md`, `PROJECT_STATE.md`.

## 2026-11-03 06:35 Asia/Kolkata — Gate Resident Evil site theme locally by verified tier

Area: subscription reader / appearance

- Resident Evil theme selection now requires a ready signed-in account with active Resident Evil entitlement. Settings shows the option as a locked tier perk; the topbar switcher skips it for other readers, and `setTheme()` enforces the same local check.
- A saved Evil theme shows dark while auth is unresolved and reverts to dark after confirmed downgrade/sign-out; existing chapter appearance and database access are unchanged.
- Files: `js/subscription/utils.js`, `js/subscription/views/reader-settings.js`, `js/subscription/events.js`, `js/subscription/auth.js`, `js/subscription/chrome.js`, `styles/reader-foundation.css`, `index.html`, `tests/reader-membership-journey.test.js`, `docs/CODEBASE_OVERVIEW.md`, `docs/SUBSCRIPTION_FUNCTION_INDEX.md`, `CHANGELOG.md`, `PROJECT_STATE.md`.
- Validation: all 101 Node tests passed and touched reader scripts parsed. Manual signed-in/guest/downgrade browser QA remains.

## 2026-11-03 05:04 Asia/Kolkata — Harden staged test-tier migration consistency and deployment

Area: database / tests

- Wrapped the pending test-account override migration in an explicit transaction, including the schema-cache notification, to prevent partial manual installation.
- Added `t.is_active = true` to the normal reader entitlement `is_active` calculation so inactive tiers cannot appear active while chapter authorization denies them. Added regression assertions for both changes.
- Files: `supabase/migrations/20261103043000_writer_test_account_tier_override.sql`, `tests/writer-safety.test.js`, `docs/DATABASE_CONTEXT.md`, `CHANGELOG.md`, `PROJECT_STATE.md`.
- Production migration remains unapplied; owner review/manual execution and live RLS/RPC verification remain required.
- Validation: 29 Writer tests passed, PostgreSQL statement parsing passed, and targeted diff whitespace checks passed. Repository-wide whitespace checking also reports an unrelated trailing blank line in `tests/reader-membership-journey.test.js`.

## 2026-11-03 05:35 Asia/Kolkata — Crop 4 horizontal tier banners, replace topbar membership pill, update Gallery & Resident Evil icons, and fix Evil theme sheet positioning

Area: subscription reader / topbar chrome / navigation & theme icons / UI assets

- Cropped the owner-supplied horizontal 4-tier banner sheet into `assets/profile-frames/topbar-banner-licker.png`, `topbar-banner-tyrant.png`, `topbar-banner-nemesis.png`, and `topbar-banner-evil.png` (`1024×92` RGBA each, cleanly separating the overlapping vertical bounds between Nemesis and Resident Evil without clipping).
- Updated `topbar()` in `js/subscription/chrome.js` (and `MEMBERSHIP_TIERS` in `js/subscription/membership-journey.js`) to replace the `Active · {Tier name}` text pill with `.access-chip.access-chip-banner` displaying the active tier's cropped horizontal banner artwork while preserving `/vault` navigation, accessible labels, and non-tier fallback states (`Not signed in`, `Checking account`, `Access expired`, `Sync pending`, `No access`, `Admin mode`).
- Replaced the off-center 4-point star (`I.spark`) used for Gallery and the Resident Evil topbar theme toggle: added a framed picture/landscape icon (`I.gallery`, also updating `I.spark`) for Gallery navigation/badges and an Umbrella octagon emblem (`I.evil`) for the Resident Evil mode in `topbar()` and `updateSiteThemeControls()`.
- Fixed a CSS specificity bug in `styles/reader-foundation.css` where `html[data-theme="evil"] body:not(.in-reader):not(.in-studio) :is(...,.sheet)` set `position: relative` on `.sheet`, overriding `.sheet`'s `position: fixed` and causing Profile/modal sheets to render offscreen at the bottom of `<body>` while `.scrim` blurred the viewport.
- Updated `refreshReaderAccessInBackground()` in `js/subscription/auth.js` so topbar chrome also re-renders when active entitlements change even if chapter catalog readability flags did not change.
- Files: `assets/profile-frames/topbar-banner-licker.png`, `assets/profile-frames/topbar-banner-tyrant.png`, `assets/profile-frames/topbar-banner-nemesis.png`, `assets/profile-frames/topbar-banner-evil.png`, `js/subscription/utils.js`, `js/subscription/chrome.js`, `js/subscription/router.js`, `js/subscription/events.js`, `js/subscription/membership-journey.js`, `js/subscription/auth.js`, `styles/reader-foundation.css`, `index.html`, `tests/reader-membership-journey.test.js`, `docs/CODEBASE_OVERVIEW.md`, `docs/SUBSCRIPTION_FUNCTION_INDEX.md`, `CHANGELOG.md`, `PROJECT_STATE.md`.
- Validation: ran syntax checks on modified scripts and passed 60/60 reader tests across `tests/reader-membership-journey.test.js`, `tests/reader-redesign.test.js`, and `tests/reader-access-refresh.test.js`.

## 2026-11-03 04:34 Asia/Kolkata — Stage admin-controlled test account tiers

Area: standalone Writer / subscription reader / database migration

- Added a Writer hamburger-menu dialog for the Divine Devil testing account with Free, Licker, Tyrant, Nemesis, Evil, and Restore normal access. The dialog calls fixed-account, admin-checked RPCs rather than editing entitlement rows in the browser.
- Prepared `20261103043000_writer_test_account_tier_override.sql`: a private, single-account override table; audited set/reset functions; override-aware chapter entitlement, direct chapter RLS, reader entitlement presentation, and mature-gallery helper. Existing Patreon/manual grants and the reader login session are not changed.
- Reader presentation now treats an explicit Free override as Free even when Patreon is connected, preserves known access if the entitlement RPC fails instead of reading raw grants, and refreshes an open Profile when effective entitlements change.
- Files: `writer.html`, `supabase/migrations/20261103043000_writer_test_account_tier_override.sql`, `js/subscription/auth.js`, `js/subscription/backend.js`, `js/subscription/membership-journey.js`, `index.html`, `tests/writer-safety.test.js`, `tests/reader-membership-journey.test.js`, `docs/CODEBASE_OVERVIEW.md`, `docs/ADMIN_FUNCTION_INDEX.md`, `docs/SUBSCRIPTION_FUNCTION_INDEX.md`, `docs/DATABASE_CONTEXT.md`, `CHANGELOG.md`, `PROJECT_STATE.md`.
- Validation: 99 Node tests passed; touched reader scripts and Writer inline scripts parsed; migration parsed as PostgreSQL statements. **The migration has not been applied to production.** Owner review and manual execution are required before the dialog can change access.

## 2026-11-03 04:30 Asia/Kolkata — Add site-wide Resident Evil theme with custom transparent PNG UI ornaments

Area: subscription reader / site theme / UI assets

- Added a site-wide **Resident Evil** theme (`html[data-theme="evil"]`) in `styles/reader-foundation.css` (scoped to `body:not(.in-reader):not(.in-studio)` so chapter reader colors remain independent) matching the Resident Evil Profile sheet's pure `#000000` background and vivid `#e5192b` crimson accents.
- Generated custom Gothic Victorian woodcut UI artwork matching `assets/profile-frames/resident-evil-crimson.png`, unmixed/keyed the backgrounds to true `Format32bppArgb` transparent PNGs in `assets/evil-theme/`, and wired them across the reader shell:
  - `assets/evil-theme/corner-ornament.png` (`360×360`) on top-left and bottom-right corners of `.rh-hero`, `.rh-panel`, `.reader-panel`, `.vault-membership`, `.sheet`, and `.sheet.profile-evil-sheet`.
  - `assets/evil-theme/button-frame.png` (`640×143`) via 9-slice `border-image` on primary/story buttons (`.btn.story`, `.btn.primary`).
  - `assets/evil-theme/divider-ornament.png` (`640×143`) on `.bar` progress/loading bars, `.reader-page-heading`, `.rh-panel-head`, and `.reader-nav-divider`.
  - `assets/evil-theme/crest-emblem.png` (`280×343`) on `.topbar .brand .mark`, collapsed `.sidenav a.rail-brand b`, `.empty .em`, and `.theme-preview-evil`.
- Wired `"evil"` in `js/subscription/state.js` (`loadStore`), `js/subscription/utils.js` (`THEMES`, `normalizeTheme`, `toggleSiteTheme`), `js/subscription/views/reader-settings.js` (`VIEWS.settings`), `js/subscription/chrome.js` (`topbar`), and `js/subscription/events.js` (`updateSiteThemeControls`, `afterRender`), including one-time automatic activation (`store.evilThemeAutoApplied`) for readers with an active Resident Evil entitlement.
- Files: `assets/evil-theme/button-frame.png`, `assets/evil-theme/divider-ornament.png`, `assets/evil-theme/corner-ornament.png`, `assets/evil-theme/crest-emblem.png`, `styles/reader-foundation.css`, `js/subscription/state.js`, `js/subscription/utils.js`, `js/subscription/chrome.js`, `js/subscription/events.js`, `js/subscription/views/reader-settings.js`, `index.html`, `tests/reader-membership-journey.test.js`, `docs/CODEBASE_OVERVIEW.md`, `docs/SUBSCRIPTION_FUNCTION_INDEX.md`, `CHANGELOG.md`, `PROJECT_STATE.md`.
- Validation: ran syntax checks across all modified reader scripts and passed `tests/reader-redesign.test.js` (28/28) and `tests/reader-membership-journey.test.js` (18/18).

## 2026-11-03 03:22 Asia/Kolkata — Crop tier banners for Profile and simplify Resident Evil Profile sheet

Area: subscription reader / Profile

- Cropped the supplied 4-tier artwork into `assets/profile-frames/tier-banner-licker.png`, `tier-banner-tyrant.png`, `tier-banner-nemesis.png`, and `tier-banner-evil.png` (`492x192` each) and updated `membershipProfileBanner()` to display the active tier's banner image in place of the text status block.
- Simplified `.sheet.profile-evil-sheet` to only set a pure `#000` background and red UI accent variables (`--accent`, `--tier`, borders, and dark surfaces), removing all custom fonts, pseudo-element decorations, and layout overrides.
- Files: `assets/profile-frames/tier-banner-*.png`, `js/subscription/membership-journey.js`, `js/subscription/sheets.js`, `styles/membership-journey.css`, `index.html`, `tests/reader-membership-journey.test.js`, `docs/CODEBASE_OVERVIEW.md`, `docs/SUBSCRIPTION_FUNCTION_INDEX.md`, `CHANGELOG.md`, `PROJECT_STATE.md`.
- Validation: ran `tests/reader-membership-journey.test.js` and syntax checks.

## 2026-11-03 01:22 Asia/Kolkata — Fill portrait openings and add a manual Evil grant

Area: subscription reader / production access

- Increased the photo diameter separately for each portrait frame so it reaches beneath each frame's inner edge without changing frame artwork or entitlement selection. Verified Licker and both Resident Evil variants in the signed-in Profile.
- Granted the owner's identified reader account a non-expiring `resident-evil` entitlement directly in `public.user_entitlements` with `source='manual'` and no provider, plus an audit row. The existing active Patreon Nemesis entitlement was left intact; no Patreon data or connection was changed. Confirmed the reader UI reports Resident Evil after fresh auth loading.
- Files: `styles/membership-journey.css`, `index.html`, `tests/reader-membership-journey.test.js`, `CHANGELOG.md`, `PROJECT_STATE.md`. Production rows: `public.user_entitlements`, `public.entitlement_audit_log`.
- Validation: verified both entitlement rows and the audit row through the restricted database role; checked photo fit in the local browser; focused reader tests passed.

## 2026-11-03 01:11 Asia/Kolkata — Render portrait frames with high-quality downsampling

Area: subscription reader / Profile

- Traced the pale-pixel problem to browser downscaling of the three-frame CSS background sprite: a same-size canvas comparison rendered the original art markedly cleaner. Profile now draws the selected original PNG crop into a high-quality canvas at the actual layout pixel size, redrawing on frame changes and resize. The CSS image remains only as a load/error fallback. The source PNGs, tier eligibility, photo uploads, and auth state are unchanged.
- Files: `js/subscription/membership-journey.js`, `js/subscription/sheets.js`, `js/subscription/events.js`, `styles/membership-journey.css`, `index.html`, `tests/reader-membership-journey.test.js`, `docs/CODEBASE_OVERVIEW.md`, `docs/SUBSCRIPTION_FUNCTION_INDEX.md`, `CHANGELOG.md`, `PROJECT_STATE.md`.
- Validation: compared CSS and canvas output at 148px; inspected Licker and Tyrant frames in the signed-in local Profile, restoring the prior Tyrant choice. The rendered canvas matches its 148px CSS layout size. Reader frame tests and syntax checks passed.

## 2026-11-03 00:56 Asia/Kolkata — Restore portrait frame detail at normal zoom

Area: subscription reader / Profile

- Removed the blur/brightness/saturation filter from the detailed member frames; it obscured fine artwork at normal zoom. Increased the Profile frame from 120px to a responsive 128–148px and scaled the portrait opening with it, preserving the existing tier art and frame selection.
- Files: `styles/membership-journey.css`, `index.html`, `tests/reader-membership-journey.test.js`, `CHANGELOG.md`, `PROJECT_STATE.md`.
- Validation: inspected signed-in Profile at desktop and 390px mobile widths; narrow-width geometry checked at 320px with no page overflow. Focused reader tests passed.

## 2026-11-02 23:50 Asia/Kolkata — Soften downscaled portrait frames

Area: subscription reader / Profile

- The detailed Licker, Tyrant, and Nemesis source PNGs contain pale highlights that become grainy when reduced to avatar size. Applied a subtle blur and highlight reduction to those three rendered overlays only; the two Resident Evil variants retain their original red treatment. No source art, account data, or frame eligibility changed.
- Files: `styles/membership-journey.css`, `index.html`, `CHANGELOG.md`, `PROJECT_STATE.md`.
- Validation: inspected the signed-in Tyrant frame in the local Profile after reload; reader tests passed.

## 2026-11-02 23:18 Asia/Kolkata — Add member portrait frames

Area: subscription reader / Profile

- Added the supplied transparent Licker/Tyrant/Nemesis frame sheet and two Resident Evil frames to `assets/profile-frames/`. Profile overlays the selected frame around the reader's photo, with previous/next controls for the current verified tier and all lower tiers. The first current-tier frame is the default, and the choice persists per reader in this browser.
- Frame eligibility comes only from active entitlements; a saved higher-tier choice cannot remain visible after access drops. Frame choice is purely decorative and does not change avatar uploads, provider links, or chapter access.
- Files: `assets/profile-frames/member-tiers.png`, `assets/profile-frames/resident-evil-crimson.png`, `assets/profile-frames/resident-evil-haunting.png`, `js/subscription/membership-journey.js`, `js/subscription/sheets.js`, `js/subscription/events.js`, `styles/membership-journey.css`, `index.html`, `tests/reader-membership-journey.test.js`, `docs/CODEBASE_OVERVIEW.md`, `docs/SUBSCRIPTION_FUNCTION_INDEX.md`, `CHANGELOG.md`, `PROJECT_STATE.md`.
- Validation: frame eligibility and preference tests passed; Nemesis, Tyrant, and Licker frames were visually inspected on the signed-in local reader at desktop size, and Profile geometry was checked at 390px. Resident Evil frames were checked as transparent source assets but not under a live Evil entitlement.

## 2026-11-02 22:52 Asia/Kolkata — Inline reader profile editing

Area: subscription reader / profile

- Replaced the separate profile-editing form with a photo control on the avatar and a pen control beside the displayed name. Name editing opens a small inline field with save/cancel; choosing a photo starts its update. Existing account shortcuts and membership banner remain in place.
- Hid the redundant username control while preserving existing username values during partial name/photo updates. Username remains a stored fallback for display name and part of comment metadata; no schema or auth-session behavior changed. Protected in-flight profile updates from applying to a different signed-in account.
- Files: `js/subscription/sheets.js`, `js/subscription/events.js`, `js/subscription/auth.js`, `js/subscription/utils.js`, `styles/membership-journey.css`, `index.html`, `tests/reader-membership-journey.test.js`, `docs/CODEBASE_OVERVIEW.md`, `docs/SUBSCRIPTION_FUNCTION_INDEX.md`, `CHANGELOG.md`, `PROJECT_STATE.md`.
- Validation: name edit/cancel and the compact Profile layout inspected in the local signed-in browser without writing account data; profile preservation tests and reader suite passed.

## 2026-11-02 03:41 Asia/Kolkata — Restore account shortcuts and verify session startup

Area: subscription reader / account / auth presentation

- Restored Vault, Notifications, My Shelf, Settings, and admin-only Writer/CMS links in the signed-in Profile panel. Kept the tier banner and profile editing in place.
- During startup, show "Checking account" rather than "Not signed in" and withhold guest onboarding/widget until session verification finishes, including when the bounded auth wait times out. Raised regular sheets above mobile navigation so Profile actions remain reachable.
- Files: `js/subscription/sheets.js`, `js/subscription/chrome.js`, `js/subscription/aether-app.js`, `js/subscription/events.js`, `js/subscription/membership-journey.js`, `styles/membership-journey.css`, `index.html`, `tests/reader-membership-journey.test.js`, `docs/CODEBASE_OVERVIEW.md`, `docs/SUBSCRIPTION_FUNCTION_INDEX.md`, `CHANGELOG.md`, `PROJECT_STATE.md`.
- Validation: 86 tests pass, syntax and diff checks pass. Local authenticated session survived repeated reloads, restored Settings navigation worked, and mobile Profile shortcuts/save/sign-out controls were reachable without signing out or changing account data.

## 2026-11-01 09:14 Asia/Kolkata — Move membership status into Profile

Area: subscription reader / account UI

- Limited first-visit onboarding and its floating reopen control to guests. Authenticated startup no longer opens the welcome sheet; account entry now opens Profile instead.
- Rebuilt Profile around the reader identity, an entitlement-backed tier-colored status banner, and display-name, username, and photo editing. Simplified the guest sign-in and subscription sheets to match the site's restrained dark editorial style; removed the obsolete tier-reveal panel and technical profile copy.
- Files: `js/subscription/membership-journey.js`, `js/subscription/sheets.js`, `js/subscription/events.js`, `styles/membership-journey.css`, `index.html`, `tests/reader-membership-journey.test.js`, `docs/CODEBASE_OVERVIEW.md`, `docs/SUBSCRIPTION_FUNCTION_INDEX.md`, `CHANGELOG.md`, `PROJECT_STATE.md`.
- Validation: authenticated desktop and mobile Profile inspected in the local browser; signed-in reload showed no onboarding or floating widget. Syntax and automated tests passed.

## 2026-11-01 09:03 Asia/Kolkata — Fix collapsed membership welcome sheet

Area: subscription reader / responsive account UI

- Fixed conflicting desktop `top` and `bottom` anchors that squeezed the welcome sheet to a 2px line. The panel now has a single vertical anchor on desktop and mobile, scrolls within the viewport, and sits above the mobile navigation. The close button is visible and unavailable profile images fall back to the account icon.
- Files: `styles/membership-journey.css`, `js/subscription/membership-journey.js`, `js/subscription/sheets.js`, `index.html`, `tests/reader-membership-journey.test.js`, `CHANGELOG.md`, `PROJECT_STATE.md`.
- Validation: local in-app browser at 1115px and 430px showed the full panel; computed geometry confirmed an approximately 795px desktop and 810px mobile dialog instead of the former 2px height. Reader tests and syntax checks passed.

## 2026-11-01 08:23 Asia/Kolkata — Unified reader sign-in and membership welcome

Area: subscription reader / account / provider access

- Added a first-visit, dismissible two-step sheet for email/Google account entry followed by Patreon, Boosty-through-Discord, or key connection. A persistent gold control reopens it on any reader route; locked chapters and the Vault now lead to the same flow.
- Added optional inline username/avatar editing, email-confirmation handling, guest explanation, configured subscription destinations, and four decorative tier previews. A tier-colored access reveal appears only for a current verified entitlement; a linked provider without access gets a distinct recovery message. Existing Supabase auth, OAuth, RLS, and chapter access contracts remain unchanged.
- Files: `index.html`, `styles/membership-journey.css`, `js/subscription/membership-journey.js`, `js/subscription/aether-app.js`, `js/subscription/auth.js`, `js/subscription/config.js`, `js/subscription/events.js`, `js/subscription/sheets.js`, `js/subscription/site-config.js`, `js/subscription/site-config.template.js`, `js/subscription/views/account-access.js`, `tests/reader-membership-journey.test.js`, `docs/CODEBASE_OVERVIEW.md`, `docs/SUBSCRIPTION_FUNCTION_INDEX.md`, `CHANGELOG.md`, `PROJECT_STATE.md`.
- Validation: Node syntax checks, `git diff --check`, and all 82 repository tests (including 4 new membership tests) passed. Signed-in browser/OAuth and mobile visual verification remain for the owner.

## 2026-10-30 05:46 Asia/Kolkata — Restore mobile story controls

- Restored metadata, reading progress and Follow actions in the redesigned mobile story sidebar by overriding legacy mobile hide rules; empty stories retain metadata and Follow. Chapter reader and background behavior unchanged.
- Files: `styles/reader-foundation.css`, `index.html` (CSS version), `tests/reader-redesign.test.js`, `PROJECT_STATE.md`.
- Validation: 40 reader tests pass; 390px browser computed styles confirm metadata/progress are block and actions flex. Screenshot: `design/review-2026-10-30/mobile-story-fixed.jpg`.


## 2026-10-29 23:16 Asia/Kolkata — Complete Stage 0–4 reader workspace UI redesign

Area: subscription reader UI / navigation / workspace layouts / light-mode contrast

- Completed the Stage 0–4 reader UI redesign planned in `design/ui-audit-2026-10-29/AUDIT.md` while keeping the Chapter Reader (`.in-reader`), Home (`.rh-home`), Unified Gallery (`.rg-browser`), Admin CMS (`admin.html`), and Standalone Writer (`writer.html`) out of scope:
  - **Stage 0–1 (Shell, Vault, Settings, Support, Light-mode contrast):** Collapsible 224px/76px desktop navigation rail (`store.sidebarCollapsed`) + 5-tab mobile bottom bar with `More` sheet; dedicated `#/settings` workspace (`js/subscription/views/reader-settings.js`); editorial `.vault-layout` membership dossier; honest self-service Check Access and Contact Support pages; fixed `applyBgSettings()` in `js/subscription/utils.js` to honor `store.settings.appBackground` so disabling "Background artwork" hides `#global-bg`, and added a protective theme wash and high-key light-mode backdrop filter in `styles/reader-foundation.css` so light mode remains legible even when background artwork is enabled.
  - **Stage 2 (Discovery & Story Family):** Redesigned `VIEWS.library` into `.reader-workspace.library-page` with a search/filter toolbar, `.library-story-card` dossier showcase, and `Pinned to My Shelf`; added shared `storySubnav(s, active)` across `VIEWS.story`, `VIEWS.chapters`, `VIEWS.recap`, `VIEWS.extras`, and `VIEWS.storyUpdates`; restructured `VIEWS.story` into a sticky sidebar + main dossier with unified reading progress and Curated latest releases; upgraded `VIEWS.chapters` and `VIEWS.updates` to `.reader-workspace` compositions with segmented sort controls.
  - **Stage 3 (Personal Archive & Member Surfaces):** Added `readerShelfSubnav(active)` across `VIEWS.shelf`, `VIEWS.bookmarks`, `VIEWS.quotes`, and `VIEWS.history`; restructured `VIEWS.shelf` into a two-column `.shelf-layout` with honest empty states instead of blank horizontal lanes; removed unimplemented "Share quote card" and "Offline" promises; upgraded `VIEWS.notifications`, `VIEWS.benefits`, and `VIEWS.onboarding` to `.reader-workspace` compositions.
  - **Stage 4 (Help, Recovery & Secondary Destinations):** Redesigned `VIEWS.help` into a two-column `.help-layout` (FAQ + features explained on the left, self-service tools + access-state glossary on the right), `VIEWS.wrongAccount` into a two-column recovery checklist + reconnect panel, and `VIEWS.calendar`, `VIEWS.collections`, `notFound`, and `emptyState` into SVG-bounded `.reader-workspace` states; upgraded remaining modal close buttons in `homeGalleryImageSheet` and `sheetWhatsNew` to `<button type="button" class="close-x">`.
- Files: `index.html`, `styles/reader-foundation.css`, `js/subscription/state.js`, `js/subscription/utils.js`, `js/subscription/chrome.js`, `js/subscription/router.js`, `js/subscription/events.js`, `js/subscription/sheets.js`, `js/subscription/views/reader-settings.js`, `js/subscription/views/home-library.js`, `js/subscription/views/story-reader.js`, `js/subscription/views/account-access.js`, `js/subscription/views/help-support.js`, `tests/reader-redesign.test.js`, `docs/CODEBASE_OVERVIEW.md`, `docs/SUBSCRIPTION_FUNCTION_INDEX.md`, `CHANGELOG.md`, `PROJECT_STATE.md`.
- Validation: all 19 loaded reader scripts pass `vm.Script` / `node --check`; all 6 test suites (75 tests total, including 25 reader redesign tests) pass.

## 2026-10-29 Asia/Kolkata — Unwrap AI Studio system-message code fences on Writer paste

Area: standalone Writer / Markdown paste

- Writer now detects Markdown `html` fences containing only `sys-msg-box` div lines and unwraps them before Markdown-to-Quill conversion. This prevents AI Studio's system messages from appearing as literal code while leaving unrelated code fences unchanged.
- Files: `writer.html`, `tests/writer-paste.test.js`, `docs/CODEBASE_OVERVIEW.md`, `docs/WRITER_MANUAL_QA.md`, `CHANGELOG.md`, `PROJECT_STATE.md`.
- Validation: 35 Writer tests and inline script syntax passed; signed-in browser paste verification is pending.

## 2026-10-24 Asia/Kolkata — Copy actual hyperlinks for Patreon access lists

Area: standalone Writer / chapter announcements

- Corrected **Copy access list** to place `text/html` anchor links alongside a `text/plain` Markdown fallback on the clipboard. Patreon can now receive already-linked chapter titles rather than literal Markdown that it merely auto-links at the URL. Unsupported browsers explicitly report the plain-text fallback.
- Files: `writer.html`, `tests/writer-access-list.test.js`, `docs/CODEBASE_OVERVIEW.md`, `docs/ADMIN_FUNCTION_INDEX.md`, `docs/WRITER_MANUAL_QA.md`, `CHANGELOG.md`, `PROJECT_STATE.md`.
- Validation: Writer contract tests passed; real Patreon draft paste remains to be checked by the owner.

## 2026-10-24 Asia/Kolkata — Homepage-only editorial geometry trial

Area: reader homepage styling

- Added the owner-requested selective editorial geometry trial: tighter structural corners, restrained card/control radii, square artwork/index numbers, and quieter borders, scoped to the homepage. The existing header, navigation, and membership pill shapes remain unchanged.
- Files: `styles/reader-redesign.css`, `index.html`, `tests/reader-redesign.test.js`, `PROJECT_STATE.md`.
- Validation: local signed-in visual inspection was recorded in `PROJECT_STATE.md`; automated reader tests pass. Owner mobile/light-mode/Multigrid visual acceptance remains pending.

## 2026-10-24 Asia/Kolkata — Copy chapter access list from Writer index

Area: standalone Writer / chapter announcements

- Added published-chapter checkboxes to the Writer index Actions column and a contextual **Copy access list** button beside **New Chapter**. It copies selected chapters in descending chapter order as Patreon-ready Markdown links with `unlocked for` and the current access tier; Nemesis also names Evil. Drafts are excluded, and selection clears when changing stories.
- Files: `writer.html`, `tests/writer-access-list.test.js`, `docs/CODEBASE_OVERVIEW.md`, `docs/ADMIN_FUNCTION_INDEX.md`, `docs/WRITER_MANUAL_QA.md`, `CHANGELOG.md`, `PROJECT_STATE.md`.
- Validation: Writer contract tests and inline-script syntax checks passed. Signed-in browser clipboard/Patreon paste verification remains pending.

## 2026-10-24 Asia/Kolkata — Restore chronological homepage artwork order

Area: reader homepage gallery

- Removed the special promotion that placed up to four older NSFW images together at the front of Home Artwork. All eligible artwork now follows the same newest-first timestamp order in the split panel and capped mixed feed; entitlement filtering and blur/reveal remain unchanged.
- Files: `js/subscription/views/home-library.js`, `index.html`, `tests/reader-redesign.test.js`, `docs/CODEBASE_OVERVIEW.md`, `docs/READER_REDESIGN.md`, `CHANGELOG.md`, `PROJECT_STATE.md`.
- Validation: reader regression tests and syntax check passed; signed-in browser visual verification is pending.

## 2026-10-14 20:47 Asia/Kolkata — Automatic reader membership recovery

Area: reader authentication / chapter access reliability

- Connected Patreon and Boosty/Discord now refresh automatically when stale or crossing expiry, at startup and on visible-tab/online lifecycle checks. Manual sync is no longer the default renewal workflow.
- Added bounded/coalesced provider calls, cooldown/backoff, safe verification outcomes, and expiry-signature tracking. Temporary account-read failures retain known state; account changes/late responses are guarded.
- Deferred Supabase auth-event network work outside the callback lock. Access-only catalogs preserve authorized loaded text; locked-chapter clicks and denied secure fetches attempt automatic recovery, with dismissal/navigation protection.
- Bumped touched reader asset versions. Added the first-pass reliability audit and explicitly tracked remaining backend/cross-tab/account-state/content/UX checks.
- Files: `index.html`, `js/subscription/auth.js`, `backend.js`, `utils.js`, `events.js`, `aether-app.js`, `views/account-access.js`, `tests/reader-access-refresh.test.js`, reader overview/function index/reliability audit, `CHANGELOG.md`, `PROJECT_STATE.md`.
- Validation: 39 reader regression tests passed (including 12 new lifecycle/recovery tests); loaded reader scripts parse. No production deployment, privileged provider resync, or database modification performed; signed-in/provider QA remains required.

## 2026-10-14 20:30 Asia/Kolkata — Reader chapter access labels follow server entitlement

Area: reader access

- Backend chapter cards and routes now honor catalog `can_read` instead of treating any paid tier as access to every paid chapter.
- Reader entitlement display excludes expired rows even when their stored status remains `active`.
- Files: `js/subscription/utils.js`, `js/subscription/auth.js`, `tests/reader-chapter-access.test.js`, `docs/CODEBASE_OVERVIEW.md`, `docs/SUBSCRIPTION_FUNCTION_INDEX.md`, `CHANGELOG.md`, `PROJECT_STATE.md`.
- Validation: three focused Node tests and syntax checks passed. Signed-in browser and production deployment checks remain pending.

## 2026-10-10 20:49 Asia/Kolkata — Gallery shuffle and front-page mature artwork order

Area: reader gallery / home artwork

- Selecting Shuffled in the Gallery sort dropdown now generates an actual order; switching collections while Shuffled regenerates that collection's order. The shuffle button still reshuffles.
- Eligible readers see up to four newest published mature artworks ahead of newer safe images in Home Artwork's initial gallery batch. Guests/non-entitled readers still see only safe artwork; blur/reveal behavior is unchanged. No artwork is fabricated if fewer than four exist.
- Files: `index.html`, `js/subscription/events.js`, `js/subscription/views/gallery.js`, `js/subscription/views/home-library.js`, `tests/reader-redesign.test.js`, `docs/CODEBASE_OVERVIEW.md`, `docs/SUBSCRIPTION_FUNCTION_INDEX.md`, `docs/READER_REDESIGN.md`, `CHANGELOG.md`, `PROJECT_STATE.md`.
- Validation: 24 isolated tests and touched JavaScript syntax checks passed; browser/entitlement visual QA remains pending.

## 2026-10-07 — Shared NSFW artwork reveal behavior

Area: reader presentation / access-aware artwork

- Added Show NSFW to Home Artwork and Gallery. Readers without active entitlement/admin see only safe images and receive a subscription-required prompt when pressing it.
- Eligible readers see mature-tagged images automatically but blurred by default in Home tiles, Multigrid, Gallery tiles/decks and full-size viewers. Hover reveals a single image; the shared toggle reveals all, and Blur NSFW restores blur. Entitlement filtering remains in force regardless of toggle state.
- No backend, RLS, schema, storage or Admin/Writer change. Files: `index.html`, `styles/reader-redesign.css`, `js/subscription/views/home-library.js`, `gallery.js`, `js/subscription/events.js`, tests and reader docs/state.
- Validation: 22 isolated tests and whitespace checks pass. Signed-in visual QA remains pending.


## 2026-10-07 — Actual variable-height Home Artwork masonry

Area: reader presentation

- Corrected the interim equal-row grid: artwork tile row spans now follow each image's natural aspect ratio, forming staggered two/three-column masonry with vertical-only scrolling.
- Resizes on image load and container-width changes without changing data, open-image actions or Multigrid behavior.
- Files: `index.html`, `styles/reader-redesign.css`, `js/subscription/views/home-library.js`, `tests/reader-redesign.test.js`, reader docs, `CHANGELOG.md`, `PROJECT_STATE.md`.
- Validation: 20 isolated tests and whitespace checks passed; fresh browser visual QA remains pending.


## 2026-10-07 22:50 Asia/Kolkata — Edge-latched rail and vertical Artwork scroll

Area: reader presentation

- Removed the desktop shell width cap and outer margins; fixed the reader-facing rail to the viewport's left edge and kept a full-width mobile shell.
- Replaced the height-constrained Artwork CSS multi-columns with grid rows and vertical-only internal scrolling, preventing horizontal column overflow. A follow-up clarification restored two or three tiles across without changing that scroll axis.
- Files: `index.html`, `styles/reader-redesign.css`, `tests/reader-redesign.test.js`, reader docs, `CHANGELOG.md`, `PROJECT_STATE.md`.
- Validation: 19 isolated tests and whitespace checks pass. Browser visual QA remains pending because the in-app preview tab repeatedly timed out.


## 2026-10-07 22:32 Asia/Kolkata — Home simplification and Curated Updates

Area: reader presentation

- Removed Compact/Focus modes entirely; Split archive always uses Curated cards and ignores old saved modes. Multigrid remains.
- Removed homepage Artwork image overlays/labels; reduced gutters/padding and squared tile/button/image corners while preserving accessible captions and opening behavior.
- Updates chapter entries now share the Curated renderer, retaining date groups, story/note context, tier/progress and resolved read/preview/lock actions. Non-chapter updates retain existing rows.
- Validation: 18 isolated tests passed; loaded scripts parse and whitespace checks pass. New browser visual QA is pending due to in-app browser timeouts (recorded in project state).
- Files: `index.html`, `styles/reader-redesign.css`, `js/subscription/router.js`, `events.js`, `views/home-library.js`, `views/account-access.js`, `tests/reader-redesign.test.js`, reader docs and `PROJECT_STATE.md`.


## 2026-10-07 15:35 Asia/Kolkata — Responsive reader verification and refinements

Area: reader presentation / accessibility

- Corrected legacy absolute cover positioning inside the new hero, added wallpaper scrims and consistent secondary-page cards/catalog rows, and refined narrow layouts.
- Lightbox makes the app background inert, restores actual button focus during image changes, and dismisses before guest sign-in. Home/gallery UI switches preserve scroll and focus.
- Chapter cards correctly display combined title numbers; followed Library/Shelf cards resolve current story IDs while retaining legacy slug compatibility.
- Validation: 16 isolated reader tests pass; desktop route audit, mobile/tablet layouts, dark/light and guest gallery/reader checks completed without console errors. Authenticated persistence remains owner-led QA, documented in project state.
- Files: `index.html`, `styles/reader-redesign.css`, `js/subscription/events.js`, `js/subscription/views/home-library.js`, `gallery.js`, `account-access.js`, `tests/reader-redesign.test.js`, reader documentation and `PROJECT_STATE.md`.

## 2026-10-07 15:30 Asia/Kolkata — Story home and unified artwork browser

Area: reader presentation

- Rebuilt the active homepage with reference hero, chapter/artwork split, tier-colored cards, Curated/Compact/Focus modes, tier filters, incremental loading, mobile tabs, and retained Multigrid. Existing reading/follow/access/progress and mature-home behavior are preserved.
- Unified archive and character gallery routes into one reference-style browser with character selection, search/tags/sort/shuffle, masonry and stacked decks, incremental artwork loading, and image-side metadata lightbox. Reused existing up/down vote contract; added focus lifecycle and single-flight/late-completion guards. No discussions or backend changes.
- Reference-style shared components apply to existing account/discovery/support routes while excluding the chapter reader. New sessions default to Split archive; saved home layout preferences are retained.
- Files: `index.html`, `styles/reader-redesign.css`, `js/subscription/state.js`, `js/subscription/router.js`, `js/subscription/events.js`, `js/subscription/views/home-library.js`, `js/subscription/views/gallery.js`, `tests/reader-redesign.test.js`, `docs/CODEBASE_OVERVIEW.md`, `docs/SUBSCRIPTION_FUNCTION_INDEX.md`, `CHANGELOG.md`, `PROJECT_STATE.md`.

## 2026-10-07 15:00 Asia/Kolkata — Reader redesign foundation

Area: reader presentation

- Added an isolated non-reader glass design layer, reference typography, boxed desktop shell/icon rail, responsive mobile navigation, light/dark tokens, and reduced-motion handling. Existing chapter-reader styling remains excluded.
- Added gallery active-navigation state and recorded the approved feature-preservation/verification contract. No backend, Admin, or Writer changes.
- Files: `index.html`, `styles/reader-redesign.css`, `js/subscription/chrome.js`, `js/subscription/router.js`, `docs/CODEBASE_OVERVIEW.md`, `docs/READER_REDESIGN.md`, `CHANGELOG.md`, `PROJECT_STATE.md`.

## 2026-10-02 Asia/Kolkata — Writer chapter link action

Area: standalone Writer

- Added a Copy link button beside Delete for each chapter in the Writer index. It copies the public reader URL and notes when an unpublished chapter is not yet available to readers.
- Files: `writer.html`, `docs/ADMIN_FUNCTION_INDEX.md`, `CHANGELOG.md`.

## 2026-10-01 Asia/Kolkata — Context canvas and large-story navigation

Area: standalone Writer Context

- Replaced the Context block side overlay with Prompt Preview / Item Content tabs in the central canvas. Chapter Open now previews content in Context with a separate Edit in Writer action; chapter cards offer Copy content instead of Duplicate.
- Promoted Clear selection to the main Context toolbar. Deferred and cached rich-text conversion, and coalesced search/preview redraws to reduce stalls when navigating large chapter lists.
- Added focused tests for chapter Open/Copy and lazy item conversion. Chapter version history, indexed outline ranges, overlap warnings, and a locally remembered outline combination remain unimplemented pending database design/owner review.
- Files: `writer.html`, `tests/writer-safety.test.js`, `docs/CODEBASE_OVERVIEW.md`, `docs/ADMIN_FUNCTION_INDEX.md`, `CHANGELOG.md`, `PROJECT_STATE.md`.

## 2026-10-01 18:45 Asia/Kolkata — Atomic Writer presets and note deletion guard

Area: standalone Writer / database integration

- Switched Context preset Save/Save As and Duplicate from separate browser table writes to the owner-installed `save_writer_context_preset` RPC. The ordered item selection and preset settings now commit together; there is no fallback to the old multi-request path.
- Made preset duplication single-flight and story-switch-blocking. A successful database write followed by a failed display refresh is reported as a refresh problem, while a timed-out or missing-result write remains unconfirmed until verified.
- Blocked Chapter Note deletion while a note save is in flight, preventing save/delete races.
- Verified the installed RPC signature, ordering fix, and authenticated EXECUTE grant with restricted read-only queries. Added Writer contract tests for RPC payload/order/error behavior, refresh messaging, note deletion guard, and inline-script syntax; signed-in browser QA remains pending.
- Files: `writer.html`, `tests/writer-safety.test.js`, `docs/CODEBASE_OVERVIEW.md`, `docs/ADMIN_FUNCTION_INDEX.md`, `docs/DATABASE_CONTEXT.md`, `docs/WRITER_MANUAL_QA.md`, `CHANGELOG.md`, `PROJECT_STATE.md`.

## 2026-09-30 21:00 Asia/Kolkata — Writer save safety and workspace UX repair

Area: standalone Writer

- Serialized Writer saves and tied Saved status to the edit revision actually persisted. Transition saves now flush newer typing instead of clearing it with an older response; failed saves keep an explicit failed status.
- Serialized rapid chapter-tab switches and publish/unpublish writes against draft saves so a late autosave cannot undo a publication-state change.
- Protected story/chapter switching against pending edits and in-flight uploads, blocked story changes while other Writer editors or AI generation are dirty/busy, and added safe story-load recovery.
- Stopped background autosave for published chapters. **Save Live Changes** is now the sole visible action for editing published content; drafts and chapter notes still autosave. This keeps the existing database contract without implying a private revision that does not exist.
- Scoped publishing shortcuts to the active, unobstructed Editor; corrected empty-title validation; removed silent base64 image-upload fallback; restored in-session chapter caret/scroll positions.
- Added Writer hash navigation, modal focus handling, Context preview scroll restoration, non-overlay tablet Context layout, more legible Context tabs, reduced-motion styling, startup read deadlines/retry, and removed duplicate chapter-note loading.
- Bounded Context, Summary, AI thread/message, and model-catalog reads and ignored older responses after a newer story/thread load, preventing stale auxiliary data from overwriting the current workspace.
- Added a Stop generation action and two-minute abort deadline for Summary Manager; dismissing an in-progress generation now cancels it instead of leaving story switching busy indefinitely.
- Added 30-second abort deadlines for chapter/note writes and a persistent unconfirmed-save state when the server outcome may be ambiguous. Further writes and note switching/closing remain blocked until the author copies their work and verifies the server state; a late save acknowledgement cannot clear the warning. Verified the pinned Supabase mutation builder exposes `abortSignal()`.
- Prevented a Chapter Note save response from hiding edits typed while that save was in flight. Concurrent note saves and note/chapter/story transitions are blocked during the write; newer edits remain visibly unsaved for another explicit save.
- Made new-chapter creation single-flight, retained the newly created row locally without a redundant reload, and distinguished creation failure from failure to open an already-created chapter. Bounded Context-block save/delete/duplicate writes, kept newer in-flight edits visibly unsaved, and surfaced ambiguous write outcomes instead of inviting duplicate retries.
- Kept the global unconfirmed-write warning monotonic for the page session: an unrelated later failure cannot downgrade an earlier ambiguous server outcome to an ordinary retry prompt.
- Changed Context preset replacement to stage new item rows before deleting old ones, with bounded writes and single-flight Save, so a failed insertion cannot erase the last known-good selection. This remains non-atomic pending a reviewed transaction-backed backend operation.
- Serialized quick chapter-tier updates with the Writer save lock and blocked overlapping tier clicks/story switches/deletion while access is changing, avoiding stale responses and concurrent draft writes that could restore an old tier.
- Added an owner-facing signed-in Writer QA checklist covering draft/live-save behavior, save races, Context/Notes, accessibility, responsive layouts, and failure recovery without touching real published content.
- Switched the standalone Writer from floating Supabase CDN major-version loading to the repository's pinned local 2.111.0 browser bundle.
- Added a plain browser fallback notice for missing Quill, Supabase, Markdown, or Tailwind globals so dependency failures do not strand authors on a blank Writer page.
- Added isolated Node regression tests for save races, published-chapter autosave prevention, and transition flushing. No schema or production-data changes.
- Files: `writer.html`, `js/writer-ai-chat.js`, `js/writer-summary-manager.js`, `tests/writer-safety.test.js`, `docs/CODEBASE_OVERVIEW.md`, `docs/ADMIN_FUNCTION_INDEX.md`, `docs/WRITER_MANUAL_QA.md`, `CHANGELOG.md`, `PROJECT_STATE.md`.

## 2026-09-15 08:32 Asia/Kolkata — Restrained reader header controls

Area: reader chrome

- Kept the existing subscription homepage layout unchanged.
- Reduced top-bar utility controls to 40px with 21px icons and replaced the settings sunburst/gear with a distinct sliders icon.
- Bumped only the changed stylesheet and utility-script asset URLs to `20260915.4`.
- Files: `index.html`, `styles.css`, `js/subscription/utils.js`, `CHANGELOG.md`, `PROJECT_STATE.md`.

## 2026-09-15 01:12 Asia/Kolkata — Harden reader library and chapter loading recovery

Area: reader

Summary:
- Replaced the floating third-party Supabase CDN dependency with a pinned, self-hosted Supabase JS 2.111.0 browser bundle and retained its MIT license/source metadata.
- Added deadlines and one bounded transient retry to the core published-story, chapter-catalog, and secure-chapter requests; optional reader datasets now also have deadlines and remain soft-fail.
- Stopped failed chapter requests from immediately restarting forever behind the loading screen; readers now receive Try again, Back to book, and Check access actions.
- Added actionable library recovery controls, explicit offline messaging, automatic recovery on reconnect, and a 12-second startup auth gate so a stalled account check cannot hold the public library indefinitely.
- Normalized browser-level network failures into reader-friendly recovery copy while retaining their transient retry classification.
- Versioned reader CSS/script URLs so new deployments bypass stale browser assets, and added a scoped Repair & reload action that clears this reader's Cache Storage/service-worker artifacts without deleting Supabase authentication or reader preferences.
- Verified the production database currently has one published story with 62 published chapters, and verified the public story, catalog, and readable-chapter endpoints return successfully.

Files changed:
- `index.html`
- `vendor/supabase/supabase-2.111.0.min.js`
- `vendor/supabase/LICENSE`
- `vendor/supabase/README.md`
- `js/subscription/aether-app.js`
- `js/subscription/backend.js`
- `js/subscription/router.js`
- `js/subscription/views/story-reader.js`
- `js/subscription/views/help-support.js`
- `js/subscription/events.js`
- `styles.css`
- `docs/CODEBASE_OVERVIEW.md`
- `docs/SUBSCRIPTION_FUNCTION_INDEX.md`
- `CHANGELOG.md`
- `PROJECT_STATE.md`

## 2026-09-12 10:07 Asia/Kolkata — Restore visible reader scene breaks

Area: reader

Summary:
- Made subscription-reader scene breaks render as a clearly visible, theme-accented divider with a central star instead of faint miniature text.
- Extended chapter normalization to recognize stored `<hr>` breaks even when they are the only HTML element, plus both Writer `--` and exported Markdown `---` forms.
- Verified the production chapters store Writer scene breaks as `<hr class="scene-break">`; no database change was required.

Files changed:
- `js/subscription/backend.js`
- `js/subscription/views/story-reader.js`
- `styles.css`
- `docs/SUBSCRIPTION_FUNCTION_INDEX.md`
- `CHANGELOG.md`
- `PROJECT_STATE.md`

## 2026-09-10 00:00 Asia/Kolkata - Chapter-gated ornate system dialogue

Area: reader / admin settings

Summary:
- Added the ornate three-slice system-dialogue artwork to the chapter reader while preserving the existing system-message treatment for earlier chapters.
- Added Admin Site Settings controls for enabling the ornate treatment and choosing the exclusive chapter cutoff; the default of 70 means Chapter 71 onward uses the new frame.
- The cutoff follows the displayed number in chapter titles, falling back to `chapter_order`, so numbered chapters remain correct when prologues or inserts offset their stored order.
- Replaced the initial artwork exports with three slices derived directly from the supplied transparent 1942×810 PNG; its exterior stays transparent while the enclosed black grid remains intact and opaque.
- Kept authored system-message HTML, links, caption detection, and chapter access behavior unchanged.

Files changed:
- `assets/system-dialog/system-dialog-top.png`
- `assets/system-dialog/system-dialog-middle.png`
- `assets/system-dialog/system-dialog-bottom.png`
- `styles.css`
- `js/subscription/config.js`
- `js/subscription/views/story-reader.js`
- `admin.html`
- `docs/CODEBASE_OVERVIEW.md`
- `docs/SUBSCRIPTION_FUNCTION_INDEX.md`
- `docs/DATABASE_CONTEXT.md`
- `CHANGELOG.md`
- `PROJECT_STATE.md`

## 2026-09-07 00:00 Asia/Kolkata - Keep Markdown brackets at system-box boundaries

Area: Writer / export

Summary:
- Fixed Copy as Markdown so each system dialogue box receives exactly one opening and closing square bracket around all of its lines.
- Removed empty bracket pairs caused by blank system lines while preserving separate bracket pairs for separate system boxes.

Files changed:
- `writer.html`
- `docs/CODEBASE_OVERVIEW.md`
- `docs/ADMIN_FUNCTION_INDEX.md`
- `CHANGELOG.md`

## 2026-09-06 00:00 Asia/Kolkata - Exclude images from Context Workspace prompts

Area: writer / context workspace

Summary:
- Removed embedded images from the Markdown used by Context Workspace prompt preview and exports, preventing image URLs from inflating character and token counts.

Files changed:
- `writer.html`
- `docs/CODEBASE_OVERVIEW.md`
- `docs/ADMIN_FUNCTION_INDEX.md`
- `CHANGELOG.md`

## 2026-08-31 12:06 Asia/Kolkata - Separate site settings and reader preferences

Area: reader / chapter display / settings

Summary:
- Separated dark/light site chrome from independent dark/light/parchment/custom chapter colors and added persistent top-bar theme and Settings controls.
- Replaced the reader's modal catch-all sheet with a non-modal right rail on desktop and bottom drawer on smaller screens, keeping chapter text visible and applying changes without rebuilding content or moving scroll position.
- Reduced Reader Preferences to page color, automatic custom-color contrast, brightness, text size, line spacing, width, and one Dyslexia mode; migrated obsolete presets and restored any legacy-hidden reader content.
- Moved site artwork, contextual story backdrops, and notification delivery into overall Settings, with distinct gear and Aa actions in the chapter header and reader bar.
- Kept the Georgia-first prose/italic improvements and compact theme-aware system/caption dialogue treatment across built-in and custom reader backgrounds.

Files changed:
- `styles.css`
- `js/subscription/state.js`
- `js/subscription/utils.js`
- `js/subscription/chrome.js`
- `js/subscription/router.js`
- `js/subscription/views/home-library.js`
- `js/subscription/views/story-reader.js`
- `js/subscription/views/account-access.js`
- `js/subscription/sheets.js`
- `js/subscription/events.js`
- `docs/CODEBASE_OVERVIEW.md`
- `docs/SUBSCRIPTION_FUNCTION_INDEX.md`
- `CHANGELOG.md`
- `PROJECT_STATE.md`

## 2026-08-20 13:27 Asia/Kolkata - Preserve dialogue text during system-format changes

Area: Writer / chapter editor

Summary:
- Corrected system-dialogue addition and removal so both operations use Quill block formatting only and never delete, split, or reconstruct selected manuscript text.
- Backspace at the beginning of a system dialogue and bulk toolbar removal now remove only the system-box formatting and transient bracket/frame classes.
- Multi-paragraph additions preserve authored contents in place and replace only the structural Quill paragraph separators between adjacent formatted lines with soft-break embeds, producing one actual system block in the live editor instead of repeated frames.
- Existing adjacent system blocks are normalized during hydration and editing, so previously authored multiline dialogue also renders as one box without waiting for a save/reload cycle.

Files changed:
- `writer.html`
- `docs/CODEBASE_OVERVIEW.md`
- `docs/ADMIN_FUNCTION_INDEX.md`
- `CHANGELOG.md`
- `PROJECT_STATE.md`

## 2026-08-20 12:57 Asia/Kolkata - Editable Writer system-dialogue source mode

Area: Writer / chapter editor

Summary:
- Added a system-dialogue toolbar format that combines an arbitrary dragged text selection into one multiline system box, preserves inline formatting, and removes formatting in bulk when selected dialogue blocks are toggled again.
- Changed rendered system boxes to lightweight bracket-source text while the caret is inside them; moving the caret away restores the reader-like box automatically.
- Added a persisted eye toggle for showing every system dialogue as bracket text, plus start-of-block Backspace unwrapping that keeps the dialogue text instead of requiring the destructive delete action.
- Kept source-view classes out of serialized chapter HTML so the reader and saved content contract remain unchanged.

Files changed:
- `writer.html`
- `docs/CODEBASE_OVERVIEW.md`
- `docs/ADMIN_FUNCTION_INDEX.md`
- `CHANGELOG.md`
- `PROJECT_STATE.md`

## 2026-08-07 05:30 Asia/Kolkata - Bracketed Writer system dialogue in Rich Text exports

Area: Writer / export

Summary:
- Updated Copy as Rich Text so every line inside a Writer system-message block is exported with its own square brackets, including multiline system dialogue separated by soft breaks.
- Preserved inline rich formatting and links inside system messages, kept the saved chapter/editor HTML unchanged, and generated a matching bracketed `text/plain` clipboard flavor for applications that ignore rich HTML.
- Left Copy as Plain Text unchanged, so that explicitly bracket-free export remains available.

Files changed:
- `writer.html`
- `docs/CODEBASE_OVERVIEW.md`
- `docs/ADMIN_FUNCTION_INDEX.md`
- `CHANGELOG.md`
- `PROJECT_STATE.md`

## 2026-08-07 05:03 Asia/Kolkata - Boosty subscriber access through Discord roles

Area: reader / admin / Edge Functions / database / provider access

Summary:
- Added a server-side Discord OAuth bridge for Boosty subscribers. The flow requests only identity and current-guild-member access, verifies the reader's exact role IDs in the configured Discord server, and maps the highest paid role to the existing cumulative reader tier model.
- Extended the shared provider sync function to support `boosty_discord`, refresh Discord tokens, expire access when a qualifying role/server membership disappears, and issue bounded 72-hour grants that renew on reader startup or manual sync.
- Added Boosty provider selection, connection, callback feedback, Vault status/sync controls, troubleshooting copy, and config feature gates across the subscription reader; added Boosty visibility to the Admin provider mapping/settings surfaces.
- Added and applied four idempotent production role mappings for Resident Licker, Tyrant, Nemesis, and Evil. Restricted database verification confirmed every Discord role ID points to the matching internal tier/rank.
- Added a deployment/setup guide covering the exact Discord redirect, least-privilege scopes, private Supabase secrets, Boosty bot role hierarchy, deployment commands, tests, and the bounded revocation model.
- Deployed `discord-oauth-start`, public `discord-oauth-callback`, and the updated `sync-provider-entitlements` function to Supabase project `cqgrulawpwkrdvxagzez` on 2026-08-07, then securely uploaded and name-verified the eight required Discord/Boosty Edge Function secrets. A public callback smoke test returned the expected safe `302` to the reader Vault.
- Preserved stored OAuth expiry timestamps when a manual Patreon or Discord sync uses a still-current access token.

Files changed:
- `ENV.example`
- `admin.html`
- `js/subscription/auth.js`
- `js/subscription/config.js`
- `js/subscription/events.js`
- `js/subscription/onboarding.js`
- `js/subscription/sheets.js`
- `js/subscription/site-config.js`
- `js/subscription/site-config.template.js`
- `js/subscription/views/account-access.js`
- `js/subscription/views/help-support.js`
- `js/subscription/views/home-library.js`
- `supabase/config.toml`
- `supabase/functions/_shared/discord.ts`
- `supabase/functions/_shared/patreon.ts`
- `supabase/functions/discord-oauth-start/index.ts`
- `supabase/functions/discord-oauth-callback/index.ts`
- `supabase/functions/sync-provider-entitlements/index.ts`
- `database/sql/2026-08-07_seed_boosty_discord_role_mappings.sql`
- `supabase/migrations/20260807130000_seed_boosty_discord_role_mappings.sql`
- `docs/BOOSTY_DISCORD_SETUP.md`
- `docs/CODEBASE_OVERVIEW.md`
- `docs/SUBSCRIPTION_FUNCTION_INDEX.md`
- `docs/ADMIN_FUNCTION_INDEX.md`
- `docs/DATABASE_CONTEXT.md`
- `CHANGELOG.md`
- `PROJECT_STATE.md`

## 2026-08-01 06:36 Asia/Kolkata - Entitled R18 artwork in home feeds

Area: reader / home

Summary:
- Updated the shared home gallery collection so mature-tagged artwork is included for admins and readers with an active entitlement, while guests and readers without active access continue to receive only non-mature artwork.
- The access-aware collection feeds both the Multigrid and Traditional home layouts, and recognizes `r18`, `mature`, `nsfw`, and `18+` tags consistently.

Files changed:
- `js/subscription/views/home-library.js`
- `docs/CODEBASE_OVERVIEW.md`
- `docs/SUBSCRIPTION_FUNCTION_INDEX.md`
- `CHANGELOG.md`

## 2026-07-30 16:40 Asia/Kolkata - Restricted AI database access and dual local backups

Area: database / operations / safeguards

Summary:
- Added and applied the restricted `ai_editor` PostgreSQL login for direct AI work. It can read, insert, update, use sequences, and create in `public`, while existing-table `DELETE`/`TRUNCATE` privileges and destructive `DROP` commands are blocked.
- Added database event/statement guards so tables created by `ai_editor` automatically reject that role's `DELETE` and `TRUNCATE` attempts.
- Rotated the production database password, DPAPI-encrypted the owner/access/service credentials outside the repository, removed them from `.env`, logged the Supabase CLI out, and left only the restricted `SUPABASE_AI_DB_URL` for ordinary agent access.
- Installed PostgreSQL 18 client tools and added validated custom-format backups for public schema/data, Auth data, and Storage metadata.
- Created and verified identical backup sets on `A:\Author Site Backups` and `G:\My Drive\Author Site Backups`, with SHA-256 manifests and 30-day retention.
- Registered `Author Site Supabase Backup` in Windows Task Scheduler for 03:00 daily with start-when-available behavior.
- Verified the first automatic run at 03:00 on 2026-07-31 completed with task result `0`; all three archives, the manifest, and finalized log matched byte-for-byte between A: and G:.
- Added a restricted query helper and documented the database safety boundary and manual destructive-migration workflow.

Files changed:
- `AGENTS.md`
- `ENV.example`
- `database/sql/2026-07-30_add_ai_database_safeguards.sql`
- `supabase/migrations/20260730103000_add_ai_database_safeguards.sql`
- `scripts/database/backup-supabase.ps1`
- `scripts/database/query-ai-db.ps1`
- `docs/DATABASE_SAFETY.md`
- `docs/CODEBASE_OVERVIEW.md`
- `docs/DATABASE_CONTEXT.md`
- `CHANGELOG.md`

## 2026-07-30 01:58 Asia/Kolkata - Patreon OAuth callback recovery and Vault connection status

Area: reader / Edge Functions / Patreon

Summary:
- Locked OAuth return destinations to the deployed HTTPS reader origin and made Patreon callback outcomes redirect to `#/vault` with safe status codes instead of exposing raw Edge Function errors.
- Added explicit reader handling for linked, no-tier, cancelled, expired, invalid-state, token-exchange, sync, provider, and generic callback failures; pending Syncing state is cleared, account data refreshes, feedback is shown, and callback parameters are removed from the URL.
- Loaded `provider_connections` for the signed-in reader and changed Vault to show active Patreon connections independently of active paid entitlements.

Files changed:
- `supabase/functions/_shared/cors.ts`
- `supabase/functions/patreon-oauth-start/index.ts`
- `supabase/functions/patreon-oauth-callback/index.ts`
- `js/subscription/auth.js`
- `js/subscription/views/account-access.js`
- `ENV.example`
- `docs/CODEBASE_OVERVIEW.md`
- `docs/SUBSCRIPTION_FUNCTION_INDEX.md`
- `docs/DATABASE_CONTEXT.md`
- `CHANGELOG.md`
- `PROJECT_STATE.md`

## 2026-07-29 23:49 Asia/Kolkata — Patreon campaign scoping and entitlement reconciliation

Area: database / Edge Functions / Patreon

Summary:
- Scoped Patreon identity sync to creator campaign `16299373` through the deployed `PATREON_CAMPAIGN_ID` secret.
- Replaced all Patreon tier mappings with creator-API-verified numeric IDs for Resident Licker, Tyrant, Nemesis, and Evil.
- Added a service-role-only `user_id` path to `sync-provider-entitlements` for controlled bulk reconciliation while preserving the normal signed-in reader path.
- Resynced all 233 active Patreon connections successfully. Final reconciliation found 211 current mapped paid memberships, 6 free memberships, 16 connections with no current tier, 212 active Patreon entitlements, and zero current mapped paid members missing entitlement.

Files changed:
- `database/sql/2026-07-29_patreon_campaign_tier_ids.sql`
- `supabase/migrations/20260729233500_patreon_campaign_tier_ids.sql`
- `supabase/functions/sync-provider-entitlements/index.ts`
- `docs/DATABASE_CONTEXT.md`
- `CHANGELOG.md`
- `PROJECT_STATE.md`

## 2026-07-29 03:32 Asia/Kolkata — Homepage startup and rendering performance

Area: reader / home / auth / styles

Summary:
- Parallelized the independent site-settings, story, character, gallery, chapter-image, lore, and wallpaper requests, plus per-story chapter-catalog RPCs.
- Parallelized signed-in account-state requests and prevented Supabase initial-session, token-refresh, and duplicate same-session sign-in callbacks from repeating the startup library refresh.
- Limited the Traditional artwork DOM to 18 initial images with 12-image session batches and stopped constructing hidden Multigrid image cards while Traditional mode is active.
- Added width-limited Supabase Storage render URLs for homepage hero, chapter, and gallery artwork with automatic original-image fallback.
- Removed the second blurred copy from Multigrid gallery cards.
- Disabled fixed noise, viewport background blur, and fixed navigation backdrop blur on mobile and for reduced-motion users.

Files changed:
- `js/subscription/auth.js`
- `js/subscription/backend.js`
- `js/subscription/state.js`
- `js/subscription/events.js`
- `js/subscription/views/home-library.js`
- `styles.css`
- `docs/CODEBASE_OVERVIEW.md`
- `docs/SUBSCRIPTION_FUNCTION_INDEX.md`
- `CHANGELOG.md`
- `PROJECT_STATE.md`

## 2026-07-26 15:42 Asia/Kolkata — Writer Context formatting and clipboard fix

Area: writer / context workspace

Summary:
- Prevented Context rich-toolbar buttons from stealing the editor selection before applying bold, italic, underline, list, heading, or clear-format commands.
- Preserved rich block, chapter, and Chapter Note formatting in Context prompt preview and exports by converting stored HTML to Markdown instead of flattening every source to plain text.
- Reworked Context plain-text extraction to preserve paragraph, heading, list-item, explicit `<br>`, horizontal-rule, and other block boundaries instead of merging them into one continuous text blob.
- Replaced reusable context-block Duplicate controls in library cards and the block editor with rich clipboard Copy actions that provide both HTML and plain-text clipboard formats.

Files changed:
- `writer.html`
- `docs/CODEBASE_OVERVIEW.md`
- `CHANGELOG.md`
- `PROJECT_STATE.md`

## 2026-07-26 05:47 Asia/Kolkata — Optional traditional home archive layout

Area: reader / home / styles

Summary:
- Added a persisted `Multigrid` / `Traditional` layout switch to the subscription home archive.
- Kept the existing mixed editorial grid intact while adding a two-column desktop view with a newest-first chapter index and an uncropped masonry artwork panel.
- Chapter rows preserve read, preview, and lock actions while showing tier colors, access state, release/update date, word count, read time, and read status.
- The traditional panels stack vertically on mobile, and gallery artwork continues to open the existing image sheet.

Files changed:
- `js/subscription/state.js`
- `js/subscription/events.js`
- `js/subscription/views/home-library.js`
- `styles.css`
- `docs/CODEBASE_OVERVIEW.md`
- `docs/SUBSCRIPTION_FUNCTION_INDEX.md`
- `CHANGELOG.md`
- `PROJECT_STATE.md`

## 2026-07-26 05:35 Asia/Kolkata — Vibrant solid color-filled tier blocks for text-based tiles

Area: reader / styles / views

Summary:
- Converted all text-based chapter tiles (`:not(.has-art)`) into **bold, fully filled solid color blocks** with a subtle 3D lighting/bevel gradient and high-contrast white text.
- Aligned tier color scheme to match exact requirements:
  - **Nemesis Tier**: Vibrant Crimson Red fill (`rgb: 225, 29, 72`, `accent: #fb7185`)
  - **Tyrant Tier**: Rich Royal Purple fill (`rgb: 147, 51, 234`, `accent: #c084fc`)
  - **Licker Tier**: Rich Amber / Golden Yellow fill (`rgb: 217, 119, 6`, `accent: #fbbf24`)
  - **Free Access**: Bright Emerald Green fill (`rgb: 16, 185, 129`, `accent: #34d399`)
- Styled internal elements on solid color tiles (badges, tier pills, kicker headers, action buttons) with crisp white text and translucent dark controls for contrast.
- Updated `chapterTierVisual` in `js/subscription/views/story-reader.js` to map Licker to Gold, Tyrant to Purple, Nemesis to Red, and Free to Green.
- All 16 subscription reader JS files passed `node --check` syntax verification.

Files changed:
- `styles.css`
- `js/subscription/views/story-reader.js`



Area: admin / writer / database / storage

Summary:
- Copied all 5 referenced `chapter-images` objects to new versioned Storage paths instead of overwriting CDN-visible objects.
- Copied all 13 referenced character profile/gallery objects to new versioned `characters` paths and updated `characters.profile_image_url` plus `character_gallery_images.image_url`.
- Set and verified a one-year browser cache lifetime (`public, max-age=31536000`) on every new object.
- Atomically replaced the old URLs in saved chapter content; the existing synchronization trigger rebuilt `chapter_feed_images`, leaving zero old chapter/feed references.
- Verified zero old character/gallery references remain and kept the old Storage objects unreferenced as a rollback safety net.
- Made the Writer's one-year cache setting an explicit upload configuration value; future uploads continue to use unique paths with `upsert: false`.
- Made one-year caching explicit at both character profile and character gallery upload call sites in the Admin CMS.

Files changed:
- `admin.html`
- `writer.html`
- `docs/CODEBASE_OVERVIEW.md`
- `docs/DATABASE_CONTEXT.md`
- `CHANGELOG.md`
- `PROJECT_STATE.md`

## 2026-07-26 03:35 Asia/Kolkata — Universal 3-mode theme system & contrast remediation

Area: reader / styles / utils / sheets

Summary:
- Replaced the 6 fantasy presets (*Aether, Ember, Frost, Midnight, Sage, Parchment*) with a universal **3-Mode Theme System**: **Dark Mode** (`dark`, default), **Light Mode** (`light`), and **Parchment Mode** (`parchment`).
- Configured CSS design tokens for `[data-theme="light"]` (`#f5f7fb` background, `#ffffff` card surfaces, `#1e293b` dark slate text, `#2563eb` blue accent) and refined `[data-theme="parchment"]` (`#f4efe2` sepia background, `#fbf7ee` cream surfaces, `#2d2319` warm dark text, `#8c5a2b` brown accent).
- Added automatic theme normalization in `js/subscription/utils.js` (`normalizeTheme()`) so legacy saved themes (`aether`, `ember`, `frost`, `midnight`, `sage`) seamlessly migrate to `dark` mode without breaking user settings.
- Fixed topbar and bottomnav chrome background mismatch by replacing hardcoded dark green `rgba(10, 14, 11, 0.98)` with dynamic `rgb(var(--chrome) / 0.96)`.
- Fixed hero header text contrast by replacing hardcoded faint greenish-grey `#c4cfc6` with `var(--text-dim)`.
- Fixed text-only chapter card contrast mismatch by removing forced white text and hardcoded dark green card backgrounds (`rgba(10, 14, 12, 0.96)`); text-only tiles now use `var(--surface-solid)` / `var(--surface-solid-2)` with a subtle `--chapter-tier-rgb` tint and high-contrast dark text (`var(--text)`) in light and parchment modes.
- Preserved white text (`#ffffff`) and dark backdrop gradient overlays (`.archive-chapter-shade`) on cover photo cards (`.has-art`) for 100% legibility over full-bleed imagery across all themes.
- Replaced hardcoded dark background (`rgba(11,17,13,.86)`) on footer quick nav cards (`.archive-home-links > a`) with `var(--surface-solid-2)`.
- Updated Reader Lighting options in `js/subscription/sheets.js` to `Dark`, `Light`, and `Parchment`.
- All 16 reader JS files passed `node --check` syntax verification.

Files changed:
- `styles.css`
- `js/subscription/utils.js`
- `js/subscription/sheets.js`

## 2026-07-26 03:10 Asia/Kolkata — Tile glow removal & chapter catalog ascending order alignment

Area: reader / styles / views

Summary:
- Removed performance-lagging glowing `box-shadow` effects, continuous `cta-pulse` button keyframe animations, radial gradient overlays, and `.archive-card-glow` elements across all cards and tiles in `styles.css`.
- Disabled the moving light sweep animation (`archiveUnreadSweep`) and pulsing glow animation (`archiveUnreadPulse`) on unread chapter cards, eliminating GPU animation loops for smooth, lag-free scrolling.
- Updated `VIEWS.chapters` in `js/subscription/views/story-reader.js` to present chapters in natural **Ascending Order** (`Chapter 1 → Chapter N`) by default, making sequential reading intuitive and unconfusing for readers.
- Added a chapter catalog sort control toggle (`[Chapter 1 → N (Ascending)]` vs `[Newest first (Descending)]`) stored in `store.filters.chapterSort` so readers can easily switch views if desired.
- Removed hardcoded dark green colors (`#090d0b`, `#080b09`, `rgba(4,8,6,...)`, `rgba(9,13,11,...)`) from `.archive-home`, `.archive-home-hero`, `.archive-tier-panel`, `.archive-feed-card`, `.archive-gallery-open`, and `.archive-feed-filters` in `styles.css`. Converted all homepage elements to use CSS design tokens (`var(--surface-solid)`, `var(--surface-2)`, `var(--bg)`, `var(--border)`, `var(--text)`), allowing the homepage to dynamically respond to all theme presets (Aether, Ember, Frost, Midnight Ink, Sage, Parchment).
- Updated `t.dataset.siteTheme` handler in `js/subscription/events.js` to call `render()`, ensuring full view re-renders when switching themes.

Files changed:
- `styles.css`
- `js/subscription/views/story-reader.js`
- `js/subscription/events.js`


## 2026-07-25 23:10 Asia/Kolkata — Character Gallery & Visual Archive import


Area: reader / views / state / backend / router / chrome / styles

Summary:
- Imported and integrated the complete Character Gallery & Visual Archive from Abstracto Tales into the EvilArchives subscription reader.
- Created `js/subscription/views/gallery.js` with `VIEWS.gallery()` (Visual Archive landing page) and `VIEWS.galleryChar()` (per-character artwork gallery viewer).
- Implemented featured character hero card with stats, character roster collection decks, "Fresh Transmissions" recent artwork feed with pagination, tag filter chips, search input, sort selection (Curated, Newest, Top Rated), view mode toggle (Grid View vs Deck View), and R18 mature content filter.
- Added full interactive Lightbox overlay with image zoom, keyboard navigation (ArrowLeft, ArrowRight, Escape), metadata sidebar, tag list, and upvote/downvote action buttons.
- Extended `js/subscription/state.js` with global gallery state (`gallerySearch`, `gallerySort`, `galleryViewMode`, `filterTag`, `showR18`, `imageVotes`, `lightboxIndex`).
- Added Supabase database vote bridge in `js/subscription/backend.js` (`fetchGalleryVotes`, `submitGalleryVote`, `loadCharacterGalleryImages`).
- Registered `#/gallery`, `#/gallery/:slug`, and `#/gallery/:slug/:charId` hash routes in `js/subscription/router.js`. Fixed missing `return r;` in `parseHash()` that caused hash navigation to return `undefined`.
- Fixed `loadBackendLibrary()` control flow structure in `js/subscription/backend.js`. Restored proper `try...catch...finally` scoping so `backendState.loaded = true` is set and `backendState.loading = false` is cleanly executed in `finally`, resolving the member library loading spinner freeze.
- Added Gallery navigation links in `js/subscription/chrome.js` (topbar, bottomnav, and sidenav).
- Included `<script src="js/subscription/views/gallery.js"></script>` in `index.html`.
- Added namespaced and responsive gallery CSS styles in `styles.css`.



Files changed:
- `js/subscription/views/gallery.js` (NEW)
- `js/subscription/state.js`
- `js/subscription/backend.js`
- `js/subscription/router.js`
- `js/subscription/chrome.js`
- `js/subscription/events.js`
- `index.html`
- `styles.css`
- `docs/SUBSCRIPTION_FUNCTION_INDEX.md`
- `docs/CODEBASE_OVERVIEW.md`

## 2026-07-25 22:25 Asia/Kolkata - Reader mobile and responsive audit remediation (31 issues fixed)


Area: reader / styles / chrome

Summary:
- Resolved 31 screenshot-grounded mobile (381px) and desktop (944px) audit rendering bugs and design issues across the subscription reader surface.
- Fixed root cause of middle-floating titles on artwork cards (`Chapter 23`, `Chapter 22`, etc.): removed conflicting `margin-top: auto` from `.archive-card-footer` and enforced `margin-top: 8px !important` on footers and `margin-top: auto !important` on `.archive-chapter-copy`. The chapter title and footer are now locked together at the bottom of the card over the dark gradient backdrop with zero vertical gap.
- Eliminated slot-stealing logic in `homeFeedItems()`: chapters are now strictly sorted in descending chapter index order (`Chapter 46, 45, 44, 43, 42, 41, 40...`). Older chapters with artwork (such as Chapter 23 and Chapter 22) are never pulled out of numerical sequence to fill early slots.
- Implemented feed artwork curation & pagination: up to 6 artwork cards (gallery images + character illustrations) are interspersed smoothly across the feed without breaking chapter sequence. Added a "Load More Chapters & Artwork" pagination button at the bottom of the grid.
- Simplified chapter card layout: removed top widget bar (`● NEW`, `CHAPTER`, `✓ Available` tickmark) and redundant card footer button (`Open chapter` / `Read ✓`). The entire tile remains natively clickable.
- Removed unused legacy `memberArchivePanel` component from the library view.
- Applied rich, fully-colored tier backgrounds (`radial-gradient` + `linear-gradient` using `--chapter-tier-rgb` / `--chapter-tier-accent`) across all chapter cards, replacing plain dark blue/default tiles. Free Access (emerald), Resident Licker (violet), Resident Tyrant (amber), Resident Nemesis (rose), and Resident Evil (cyan) cards now carry distinct tier-colored surfaces and glows.
- Added visual contrast for read vs unread state: unread chapters feature bright, vibrant tier backgrounds, glowing tier accents, and crisp white titles; read/completed chapters automatically shift to darker, subdued, muted tier shades with soft text and `Read ✓` action badges.
- Converted mobile viewports (`< 560px` / `381px`) to a clean 1-column feed layout (`flex-direction: column`). Cards receive full width (~350px), eliminating horizontal smushing, single-line text wrapping traps, kicker overlaps, and vertical text compression.
- Sticky topbar and fixed bottomnav now render as solid opaque dark surfaces (`rgba(10, 14, 11, 0.98)` / `var(--surface-solid)`) with backdrop blur and `z-index: 100`, eliminating content bleed and label overlay issues.
- Fixed `Chapter 23` creature image layering by enforcing proper stacking contexts (`img` `z-index: 0`, gradient shade `z-index: 1`, body `z-index: 2` with `position: relative`), preventing images from obscuring titles or metadata.
- Replaced fixed 174px/190px mobile card heights with content-driven vertical expansion and `16px` padding, ensuring titles, word counts, and tier badges remain 100% unclipped.
- Centered root main layout (`width: 100%; max-width: var(--maxw); margin: 0 auto`) to eliminate uncentered right-side empty space at 944px width.
- Enhanced hero progress bar track visibility/accessibility, boosted text contrast for secondary labels (`#c4cfc6`), fixed gallery card image clipping and zoom touch targets (`44px x 44px`), and updated selected filter chip states to use neutral brand accent colors.

Files changed:
- `styles.css`
- `js/subscription/chrome.js`
- `js/subscription/views/home-library.js`
- `js/subscription/utils.js`

## 2026-07-25 21:07 Asia/Kolkata - Multi-line system message block rendering alignment

Area: reader / writer

Summary:
- Updated `js/subscription/backend.js` `textToBlocks` parser to merge consecutive system message blocks into a single multi-line system card joined with `<br>` tags and replace `.sys-soft-break` embeds.
- Updated `writer.html` `cleanChapterEditorHtml` to merge adjacent `.sys-msg-box` sibling elements into single system blocks when saving HTML to Supabase.
- Aligned reader multi-line system message display with the Writer editor layout so multi-line system dialogs render in one unified system card instead of separate single-line boxes.

Files changed:
- `js/subscription/backend.js`
- `writer.html`
- `docs/SUBSCRIPTION_FUNCTION_INDEX.md`

## 2026-07-25 10:15 Asia/Kolkata - Add review-first Writer Summary Manager

Area: writer / database / edge-functions / docs

Summary:
- Added a separate responsive Summary Manager with exact saved-chapter sources for Short Summaries and exact accepted Short Summary sources for Long Summaries.
- Added distinct style-reference selection, coverage/gap/overlap warnings, source-setting staleness protection, private review editing, draft saves, explicit acceptance, archiving, and supersession.
- Added and applied the admin-only `writer_summary_details` lifecycle/provenance schema; managed drafts and archived summaries are excluded from reusable Context.
- Added and deployed the authenticated admin-only `writer-generate-summary` Edge Function using the official Google Gemma 4 model identifiers. The Google key remains server-side.
- Preserved the manuscript boundary: generation reads saved sources but has no chapter insert/update/delete path.

Files changed:
- `writer.html`
- `js/writer-summary-manager.js`
- `styles/writer-summary-manager.css`
- `supabase/functions/writer-generate-summary/index.ts`
- `supabase/config.toml`
- `supabase/migrations/20260725101500_add_writer_summary_details.sql`
- `database/sql/2026-07-25_add_writer_summary_details.sql`
- `docs/CODEBASE_OVERVIEW.md`
- `docs/ADMIN_FUNCTION_INDEX.md`
- `docs/DATABASE_CONTEXT.md`
- `docs/AI_INTEGRATION_HANDOVER.md`
- `CHANGELOG.md`
- `PROJECT_STATE.md`

## 2026-07-25 09:43 Asia/Kolkata - Add story-scoped Writer AI chat

Area: writer / database / edge-functions / docs

Summary:
- Added a persistent, resizable, responsive Writer AI drawer with story-scoped thread CRUD/search, reload continuity, and per-thread OpenRouter settings.
- Vendored Deep Chat 2.5.0 and its MIT license; canonical history remains in Supabase rather than component browser storage.
- Added streaming and Stop through an authenticated, admin-authorized Supabase Edge Function that keeps the OpenRouter key server-side.
- Added copy actions and explicit saves of the latest input or response as independent Context Workspace Scratchpads.
- Added **Copy context & open AI**, which copies assembled Context Markdown and opens the drawer without pasting or sending.
- Added and applied admin-only `writer_ai_chat_threads` and `writer_ai_chat_messages` tables with RLS, indexes, constraints, and cascading relationships.
- Deployed `writer-openrouter-chat`; live provider calls require `OPENROUTER_API_KEY` to be configured in Supabase secrets.

Files changed:
- `writer.html`
- `js/writer-ai-chat.js`
- `styles/writer-ai-chat.css`
- `vendor/deep-chat/*`
- `supabase/functions/writer-openrouter-chat/index.ts`
- `supabase/config.toml`
- `supabase/migrations/20260725093000_add_writer_ai_chat.sql`
- `database/sql/2026-07-25_add_writer_ai_chat.sql`
- `docs/CODEBASE_OVERVIEW.md`
- `docs/ADMIN_FUNCTION_INDEX.md`
- `docs/DATABASE_CONTEXT.md`
- `CHANGELOG.md`
- `PROJECT_STATE.md`

## 2026-07-23 19:20 Asia/Kolkata — Writer Context Workspace phases 1-2

Area: writer / database / docs

Summary:
- Added an admin-only, story-scoped Context Workspace to `writer.html` with reusable writing-style, summary, outline, and scratchpad blocks.
- Added searchable selection of context blocks, existing chapters, and existing chapter scratchpads without duplicating chapter content. A narrow browser-style tabbed library sits beside a dominant prompt-preview canvas and compact preset/order rail.
- Added complete source-aware card actions: rich drawer editing, duplication, and confirmed deletion for reusable blocks, plus handoff to existing chapter/scratchpad editors and their duplicate/delete workflows.
- Added whole-card colored selection, select-all/clear-tab/clear-all controls, persistent active tab/section order, reusable-block drag sorting, simple section ordering, and cross-section advanced drag ordering.
- Added total and per-section word/character/token statistics, configurable budget warnings, clipboard exports, and `.md`, `.txt`, and ChatGPT `.json` downloads.
- Added named reusable context presets with save, Save As, rename, duplicate, load, and delete; presets persist selection, section/item order, ordering mode, active tab, and token budget.
- Replaced the horizontally scrolling Context tabs with an equal-size, two-row properties-window tab grid and removed the exposed horizontal scrollbar.
- Added reload continuity: the Writer restores its last top-level surface, while each story restores its transient Context selection/order, mode, active tab/preset, budget, search, and library/preview scroll positions from local storage.
- Added and applied idempotent Supabase tables, indexes, constraints, foreign keys, and admin-only RLS policies for context blocks and presets.

Files changed:
- `writer.html`
- `database/sql/2026-07-23_add_writer_context_workspace.sql`
- `supabase/migrations/20260723170000_add_writer_context_workspace.sql`
- `database/sql/2026-07-23_add_context_preset_active_section.sql`
- `supabase/migrations/20260723173000_add_context_preset_active_section.sql`
- `docs/CODEBASE_OVERVIEW.md`
- `docs/ADMIN_FUNCTION_INDEX.md`
- `docs/DATABASE_CONTEXT.md`
- `CHANGELOG.md`
- `PROJECT_STATE.md`

## 2026-07-23 09:20 Asia/Kolkata - Make Writer workspace responsive and collapsible

Area: admin | writer | docs

Summary:
- Added independently collapsible left navigation and right chapter-settings rails, with each preference persisted locally for desktop use.
- Converted compact-width chapter settings into an overlay so it no longer steals the manuscript's writing height.
- Reflowed dashboard controls, editor actions, Quill toolbar, tables, toasts, and Writer modals for narrow screens; added dynamic viewport sizing for mobile browser chrome/keyboard behavior.
- Moved the rail controls beside the Writer Studio brand, replaced unsupported blank panel icons, rebuilt the chapter-number input as a spinner-free capsule, and normalized the editor header into consistent Export, Save Draft, and Publish actions.
- Removed cleanup and system-box deletion from the manuscript header; cleanup remains available through `/clean`, while system-box deletion remains in Chapter Settings.
- Restored the missing `ed-tag-badge` DOM identifier used when switching between chapter and scratchpad tabs.

Files changed:
- `writer.html`
- `docs/CODEBASE_OVERVIEW.md`
- `docs/ADMIN_FUNCTION_INDEX.md`
- `CHANGELOG.md`
- `PROJECT_STATE.md`

## 2026-07-20 17:15 Asia/Kolkata - Add chapter-attached Scratchpads feature in Writer

Area: database | writer | docs

Summary:
- Added `public.scratchpads` table with `ON DELETE CASCADE` reference to `public.chapters` and admin RLS policy (`scratchpads_admin_all`).
- Implemented `DB.loadScratchpads`, `DB.saveScratchpad`, and `DB.deleteScratchpad` data layer methods.
- Built interactive Scratchpad note creation directly attached to chapters: rendered as clickable note pills on Dashboard chapter rows and nested sidebar items under chapters.
- Supported seamless editor tab switching for scratchpads with `SP` header badge, dashed tab styling, autosave, and scratchpad-specific settings sidebar card.
- Updated database context, admin function index, and walkthrough documentation.

Files changed:
- `writer.html`
- `database/sql/2026-07-20_add_scratchpads.sql`
- `supabase/migrations/20260720170000_add_scratchpads.sql`
- `docs/DATABASE_CONTEXT.md`
- `docs/ADMIN_FUNCTION_INDEX.md`
- `CHANGELOG.md`
- `PROJECT_STATE.md`

## 2026-07-20 16:27 Asia/Kolkata - Fix system message markdown copy format

Area: admin | writer

Summary:
- Modified the Markdown copy option in `writer.html` to output system message boxes using the original square-bracket notation `[System message content]` instead of blockquoted text (`> **System message:**`).

Files changed:
- `writer.html`
- `docs/ADMIN_FUNCTION_INDEX.md`
- `CHANGELOG.md`

## 2026-07-17 10:41 Asia/Kolkata - Add versioned story-system foundation and separate AAA UI lab

Area: database | design

Summary:
- Added a story-agnostic structured system model with versioned page/field definitions, full chapter-end checkpoints, global page appearance, safe calculated fields, catalog references, slot validation, reader progress, RLS, and guarded RPCs.
- Seeded the supplied Resident Evil Version 1 and Alex values as an unpublished, admin-only baseline draft so no historical reader spoilers are exposed.
- Added a production-detached SVG design lab with BioCore Status Matrix, Red Queen Shop, and Mutation Nexus concepts. The status concept edits values directly inside the dialogue and includes an author/reader-preview toggle.
- Removed the initial plain frontend prototype from Writer and the reader. No new system UI is loaded by either production surface until the visual direction is approved.

Files changed:
- `design/system-panels/system-design-lab.html`
- `design/system-panels/biocore-status-editor.svg`, `red-queen-shop.svg`, `mutation-nexus.svg`
- Inactive implementation modules: `js/system-core.js`, `js/writer-system.js`, `js/subscription/system-panel.js`
- `supabase/migrations/20260717080000_story_systems.sql`, `database/sql/20260717080000_story_systems.sql`
- Project documentation and state files

## 2026-07-16 19:10 Asia/Kolkata - Repair mobile home access overview and notification refresh

Area: reader

Summary:
- Reworked the subscriber home screen for narrow phones, removing horizontal overflow, hiding desktop-only admin shortcuts, containing long controls, and tightening the cover/actions/cards without collapsing the content hierarchy.
- Added a latest-chapter access panel directly to Home with the same tier colors used by the story catalog, explicit Available/Preview/Locked state, and current-reader entitlement resolution.
- Replaced generic chapter update labels such as “Member drop” with the actual required access-tier name. Update titles now truncate inside a fixed grid column instead of pushing the tier pill and Read button around.
- Made in-app notifications refresh on startup, every minute while visible, and immediately after returning to the tab; added a manual Refresh control, a proper empty state, and read-state persistence when an alert is opened.

Files changed:
- `js/subscription/aether-app.js`
- `js/subscription/auth.js`
- `js/subscription/backend.js`
- `js/subscription/chrome.js`
- `js/subscription/events.js`
- `js/subscription/views/account-access.js`
- `js/subscription/views/home-library.js`
- `styles.css`
- `docs/CODEBASE_OVERVIEW.md`
- `docs/DATABASE_CONTEXT.md`
- `docs/SUBSCRIPTION_FUNCTION_INDEX.md`
- `CHANGELOG.md`
- `PROJECT_STATE.md`

## 2026-07-16 16:36 Asia/Kolkata - Color-code and share subscriber chapters

Area: reader

Summary:
- Applied access-tier color coding to subscriber chapter catalog cards and story chapter rows, including tier-tinted backgrounds, accent rails, dots, badges, borders, and hover states. Free Access is green; the resident tier ladder uses distinct purple, amber, rose, and cyan accents.
- Added share controls to catalog cards, story rows, open chapter navigation, locked chapter views, and external-only chapter views.
- Direct shares use the existing `#/read/<chapter-id>` route, opening the native share sheet when available or copying the URL otherwise. Recipient authentication and entitlement checks remain unchanged.

Files changed:
- `js/subscription/utils.js`
- `js/subscription/views/story-reader.js`
- `js/subscription/events.js`
- `styles.css`
- `docs/CODEBASE_OVERVIEW.md`
- `docs/SUBSCRIPTION_FUNCTION_INDEX.md`
- `CHANGELOG.md`
- `PROJECT_STATE.md`

## 2026-07-16 05:52 Asia/Kolkata - Expand standalone Writer chapter workflow

Area: admin | writer

Summary:
- Changed Markdown copy output to conventional LLM-friendly syntax, including asterisk emphasis, fenced code blocks, hyphen bullets, blockquoted system messages, and standard horizontal-rule scene breaks.
- Added confirmed chapter deletion from both the chapter index and editor settings, plus a delete-current-system-box editor action.
- Added a persistent scrollable chapter list beneath the left navigation and closable multi-chapter editor tabs that save dirty content before switching.
- Added direct access-tier selection to every chapter-index row without rewriting chapter content; rows now use distinct tier-colored tinting, accent rails, and access dots (with green reserved for Free Access).
- Added persisted Chapter Index sorting for chapter order, reversed order, newest updated, and oldest updated.
- Added a plus control to the editor tab strip that creates a real Supabase draft at the next available chapter index and opens it immediately as a new tab.

Files changed:
- `writer.html`
- `docs/CODEBASE_OVERVIEW.md`
- `docs/ADMIN_FUNCTION_INDEX.md`
- `CHANGELOG.md`
- `PROJECT_STATE.md`

## 2026-07-09 06:05 Asia/Kolkata - Add Wookieepedia planets scraper and extractor pipeline

Area: external-data | pipeline

Summary:
- Created a Python pipeline in the `abstracto_tales` data directory (`data/planets/`) to download all Star Wars planets from Wookieepedia.
- Features support for both Canon and Legends continuities, automatic name merging, local caching, request throttling, Chrome impersonation via curl_cffi, and key deduplication / citation removal.

Files changed:
- `C:/Users/admis/OneDrive/Documents/GitHub/abstracto_tales/data/planets/scrape_planets.py`
- `C:/Users/admis/OneDrive/Documents/GitHub/abstracto_tales/data/planets/run_pipeline.bat`

## 2026-07-09 00:00 Asia/Kolkata - Suppress Patreon free-tier audit noise

Area: edge-functions | database

Summary:
- Updated Patreon entitlement sync so users connected only to Patreon free/zero-dollar tiers remain linked but do not generate misleading `*_no_matching_tier` entitlement audit rows.
- Documented that Patreon free tiers are account links without paid reader access.

Files changed:
- `supabase/functions/_shared/patreon.ts`
- `docs/DATABASE_CONTEXT.md`

## 2026-07-08 14:05 Asia/Kolkata - Make provider entitlements idempotent

Area: database | edge-functions | admin

Summary:
- Added a migration that expires duplicate active provider entitlement rows, normalizes already-ended provider rows to expired, and adds a partial unique index allowing only one active provider entitlement per reader/provider.
- Updated Patreon OAuth/manual sync to refresh the existing active entitlement, keep only the highest matched cumulative tier, and avoid repeated grant inserts/audit rows on reconnect or sync retries.
- Updated the generic provider webhook active-grant path to refresh the current provider entitlement instead of blindly inserting duplicates.
- Applied the migration to the linked Supabase project and redeployed `sync-provider-entitlements`, `patreon-oauth-callback`, and `provider-webhook`.

Files changed:
- `database/sql/2026-07-08_provider_entitlement_idempotency.sql`
- `supabase/migrations/20260708140000_provider_entitlement_idempotency.sql`
- `supabase/functions/_shared/patreon.ts`
- `supabase/functions/provider-webhook/index.ts`
- `docs/DATABASE_CONTEXT.md`

## 2026-07-08 14:01 Asia/Kolkata - Refine Admin Reader CRM layout

Area: admin

Summary:
- Reworked the Admin Readers / CRM view into segmented sub-tabs for Readers & Grants, Provider Links, Key Redemptions, and Audit Log so the page no longer renders every CRM table in one long stack.
- Added scroll-safe table wrappers and long-code wrapping for admin tables, keeping wide CRM data usable without overflowing the page.
- Expanded CRM search to filter the active reader/provider/redemption/audit panels by reader identity and related provider/key/action fields.

Files changed:
- `admin.html`
- `docs/ADMIN_FUNCTION_INDEX.md`

## 2026-07-07 22:35 Asia/Kolkata - Add story wallpapers and reader customizations

Area: reader

Summary:
- Integrated public database wallpapers (`public.story_wallpapers`) into the subscription reader backend, loading and mapping them per-story.
- Added background modes (solid, ambient gradients, story artwork) and interactive wallpaper selector swatches inside reader settings.
- Added custom options to blur/unblur background artwork.
- Added reader width layout customization options (Compact, Medium, Wide, X-Wide) controlling the lines boundary (--reader-w).
- Added an option to use/keep background images visible during reading mode instead of unconditionally hiding them.

Files changed:
- `js/subscription/state.js`
- `js/subscription/backend.js`
- `js/subscription/utils.js`
- `js/subscription/sheets.js`
- `js/subscription/events.js`
- `styles.css`
- `docs/SUBSCRIPTION_FUNCTION_INDEX.md`

## 2026-07-07 22:20 Asia/Kolkata - Fix links and inline images rendering in subscription reader

Area: reader

Summary:
- Updated the `textToBlocks` parser in `js/subscription/backend.js` to whitelist anchor (`A`) and image (`IMG`) tags.
- Preserved necessary attributes for links (`href`, `target`, `rel`) and images (`src`) during element sanitation.
- Updated direct children mapping to return `outerHTML` for non-container tags (preserving full link/image attributes) when they are not nested inside paragraphs.

Files changed:
- `js/subscription/backend.js`

## 2026-07-07 22:15 Asia/Kolkata - Enable standalone Writer inline image upload and URL insertion

Area: admin

Summary:
- Added image upload capability to `writer.html` with support for PNG, JPG, WebP, and GIF up to 4 MB.
- Configured uploads to save to the public `chapter-images` Supabase Storage bucket.
- Implemented a base64 Data URL fallback for local development or cases where Supabase Storage is unconfigured or blocked.
- Updated the Quill toolbar configuration to route the default image tool button through the upload/URL modal flow instead of default inline insertion.
- Updated the media library modal UI to support pasting an image URL or selecting a local file.

Files changed:
- `writer.html`

## 2026-07-07 22:00 Asia/Kolkata - Fix standalone Writer autosave editor rewrite and paste formatting

Area: admin

Summary:
- Applied fixes to `writer.html` so the editor no longer rewrites itself during autosave.
- Standardized paste behavior so Markdown paste formatted text becomes rich text while raw rich text remains unchanged.
- Prevented double-firing on slash commands.
- Configured scene breaks as real `<hr>` elements and added native Quill toolbar icon tooltip hover labels.

Files changed:
- `writer.html`

## 2026-07-07 19:45 Asia/Kolkata - Add chapter editor cleanup and double-dash scene breaks

Area: admin | reader | docs

Summary:
- Added a Remove extra breaks cleanup action to the standalone Writer and embedded Admin Writer / Chapters editor to strip blank paragraph filler between paragraphs.
- Added Writer slash commands for `/scene`, `/clean`, and `/image`, with `--` automatically becoming the same scene break divider.
- Updated chapter normalization so pasted/saved standalone `--` markers become `<hr>` scene breaks, and the reader renders legacy standalone `--` content as the existing gold-star scene divider.

Files changed:
- `writer.html`
- `admin.html`
- `js/subscription/backend.js`
- `docs/CODEBASE_OVERVIEW.md`
- `docs/ADMIN_FUNCTION_INDEX.md`
- `docs/SUBSCRIPTION_FUNCTION_INDEX.md`
- `CHANGELOG.md`

## 2026-07-07 17:30 Asia/Kolkata - Add reader notifications, profile editing, what's-new popup, and app background

Area: reader | admin | database | edge-functions | docs

Summary:
- Added DB-backed reader notification tables/preferences plus a chapter publish trigger that fans out relevant in-app notifications and queued email rows to readers whose active entitlement/admin role covers the chapter tier.
- Added and deployed `send-reader-email-queue`, an optional Resend-backed Edge Function for processing queued reader emails when email provider secrets are configured.
- Added reader Settings controls for chapter alerts, email notifications, browser notification permission, and app background art.
- Added signed-in reader profile editing for display name, username, avatar URL, and avatar upload to `Reader/<user_id>/profile/...`.
- Added a one-time signed-in "What's new" popup linking directly to notification settings, profile editing, and background settings.
- Added Admin Settings fields for the subscription reader background image URL and enable/disable toggle under `site_settings.reader_behavior`.

Files changed:
- `admin.html`
- `styles.css`
- `js/subscription/config.js`
- `js/subscription/state.js`
- `js/subscription/auth.js`
- `js/subscription/backend.js`
- `js/subscription/sheets.js`
- `js/subscription/events.js`
- `database/sql/2026-07-07_reader_notifications_profile.sql`
- `supabase/migrations/20260707173000_reader_notifications_profile.sql`
- `supabase/functions/send-reader-email-queue/index.ts`
- `docs/CODEBASE_OVERVIEW.md`
- `docs/DATABASE_CONTEXT.md`
- `docs/SUBSCRIPTION_FUNCTION_INDEX.md`
- `docs/ADMIN_FUNCTION_INDEX.md`
- `CHANGELOG.md`

## 2026-07-07 16:53 Asia/Kolkata - Correct resident Patreon tier ladder

Area: database | docs

Summary:
- Applied a linked Supabase data migration for the corrected resident tier ladder: Licker rank 10, Tyrant rank 20, Nemesis rank 30, Evil rank 40.
- Converted the existing `resident-tyrant`/Resident Nemesis row in place to `resident-nemesis`, preserving its UUID so current Nemesis entitlements remain attached.
- Added new `resident-tyrant` and `resident-evil` access tiers; Resident Evil is the highest rank because it includes all Resident Nemesis benefits.
- Kept known Patreon numeric mappings for Licker (`28946758`) and Nemesis (`28946791`), and added temporary exact-title mappings for Tyrant and Evil until their numeric Patreon tier IDs are available.
- Seeded the story rolling access policy as Nemesis 3 + Tyrant 3 + Licker 6 slices. Existing chapter `required_tier_id` assignments were intentionally not rewritten during the migration, preserving current reader access immediately after the tier fix.

Files changed:
- `database/sql/2026-07-07_resident_tier_ladder.sql`
- `supabase/migrations/20260707165300_resident_tier_ladder.sql`
- `docs/DATABASE_CONTEXT.md`
- `CHANGELOG.md`

## 2026-07-07 09:18 Asia/Kolkata - Preserve Patreon paid-through access on cancellation

Area: database | edge-functions | docs

Summary:
- Updated Patreon OAuth/manual sync to request `next_charge_date`, `pledge_cadence`, and `will_pay_amount_cents` from Patreon member data.
- Added paid-through entitlement handling: renewing patrons stay active normally, while non-renewing/canceled Patreon memberships that are still currently entitled receive a bounded `valid_until` from Patreon's period dates.
- Changed provider revoke/expired webhook handling to preserve access only until a verified future paid-through timestamp from the webhook payload or stored entitlement metadata; otherwise it expires immediately.
- Stored Patreon period metadata on entitlement rows so later revokes can honor the already-verified paid-through period without trusting browser/client input.
- Deployed `patreon-oauth-callback`, `sync-provider-entitlements`, and `provider-webhook` to the linked Supabase project.

Files changed:
- `supabase/functions/_shared/patreon.ts`
- `supabase/functions/provider-webhook/index.ts`
- `docs/DATABASE_CONTEXT.md`
- `CHANGELOG.md`

## 2026-07-07 08:42 Asia/Kolkata - Relink Patreon tier mappings

Area: database | docs

Summary:
- Updated live Supabase Patreon provider mappings from title-based matching to actual Patreon tier IDs: `Resident Licker` -> `28946758`, and internal `resident-tyrant` -> current Patreon `Resident Nemesis` tier `28946791`.
- Renamed the internal `resident-tyrant` display name to `Resident Nemesis` while keeping the slug stable for compatibility with existing chapter/access references.
- Backfilled one connected Patreon account whose stored Patreon tier metadata matched `28946791` but lacked an active entitlement after the old title mapping missed the renamed tier.
- Verified all 12 connected Patreon tier matches now have active entitlement rows.

Files changed:
- `docs/DATABASE_CONTEXT.md`
- `CHANGELOG.md`

## 2026-07-07 06:25 Asia/Kolkata - Restore embedded Admin Writer navigation

Area: admin | docs

Summary:
- Restored the Admin CMS `Writer / Chapters` sidebar item to render the embedded `Views.chapters` workspace instead of linking directly to `writer.html`.
- Removed the immediate `Views.chapters` redirect to `writer.html`, fixing `admin.html` auto-redirects caused by stale `ea-admin-last-view = chapters` localStorage.
- Kept the standalone `writer.html` workspace available; this change only restores access to the still-useful embedded Admin Writer.

Files changed:
- `admin.html`
- `docs/CODEBASE_OVERVIEW.md`
- `docs/ADMIN_FUNCTION_INDEX.md`

## 2026-07-07 06:06 Asia/Kolkata - Add subscription reader admin access override

Area: reader | docs

Summary:
- Added an explicit admin reader override: signed-in profiles with `role = 'admin'` now resolve gated published chapters as readable in the subscription reader without requiring Patreon/access-key entitlements.
- Hardened admin role detection by normalizing the profile/app metadata role and forcing a backend catalog refresh after auth changes/email sign-in.
- Updated home, Vault, and account UI to use resolved persona access instead of raw backend `can_read_backend`/chapter state where admin overrides apply.
- Kept the override frontend/RPC-aligned only; no fake `user_entitlements` rows or schema changes were added.

Files changed:
- `js/subscription/auth.js`
- `js/subscription/utils.js`
- `js/subscription/views/account-access.js`
- `js/subscription/views/home-library.js`
- `js/subscription/sheets.js`
- `docs/CODEBASE_OVERVIEW.md`
- `docs/SUBSCRIPTION_FUNCTION_INDEX.md`

## 2026-07-07 04:55 Asia/Kolkata - Left-align standalone Writer drafting canvas

Area: admin

Summary:
- Fixed the standalone `writer.html` Quill drafting canvas so new chapters start at the left writing margin instead of a centered, narrow editor column.
- Kept the editor full-width inside the available workspace while preserving comfortable responsive padding and explicit left text alignment.

Files changed:
- `writer.html`

## 2026-07-07 00:00 Asia/Kolkata - Bound Writer demo to Supabase and shared system-message screen

Area: admin | reader | docs

Summary:
- Converted `writer.html` from mock/demo chapter data to the site Supabase config, admin profile gate, real story/chapter/tier loading, and real chapter insert/update/publish/unpublish writes.
- Removed bundled demo chapter/tier/story seed data from the Writer runtime cache and replaced mock media thumbnails with an honest no-bundled-media state.
- Preserved Writer `div.sys-msg-box` system-message blocks in reader chapter parsing and rendered them with the same techno SVG system-screen border concept in the main reader.
- Restored visible system-message screen treatment in Writer, fixed editor-mode scrolling, and added explicit Draft/Live pills in both the active editor header and chapter list.
- Added backward compatibility for preexisting bracket-authored system messages like `[content]` in both Writer loading and reader rendering.

Files changed:
- `writer.html`
- `js/subscription/backend.js`
- `js/subscription/views/story-reader.js`
- `styles.css`
- `docs/CODEBASE_OVERVIEW.md`
- `docs/ADMIN_FUNCTION_INDEX.md`
- `docs/SUBSCRIPTION_FUNCTION_INDEX.md`
- `CHANGELOG.md`
- `PROJECT_STATE.md`

## 2026-07-06 01:53 Asia/Kolkata ? Standalone Writer workspace

Area: admin, reader

Summary:
- Added `writer.html` and `js/admin-writer.js` as a dedicated admin-only chapter writing workspace.
- The chapter rail now preserves index, title, word count, live/draft state, tier name, NSFW/external flags, and release date metadata.
- The editor keeps chapter index beside title, rich/Markdown toolbar, contenteditable body, local autosave, Save Draft/Save Changes preserving publish state, explicit Publish, access controls, teaser generation, NSFW, and external URL behavior.
- Admin Writer / Chapters navigation now opens `writer.html`; reader `/studio/write` and `/studio/chapters` bridge to the standalone Writer page for admins.

Files changed:
- `writer.html`
- `js/admin-writer.js`
- `admin.html`
- `js/subscription/router.js`
- `js/subscription/chrome.js`
- `js/subscription/sheets.js`
- `js/subscription/views/home-library.js`
- `js/subscription/views/studio-preview.js`
- `docs/CODEBASE_OVERVIEW.md`
- `docs/ADMIN_FUNCTION_INDEX.md`
- `docs/SUBSCRIPTION_FUNCTION_INDEX.md`
- `CHANGELOG.md`
- `PROJECT_STATE.md`


Completed durable project changes only. Unfinished/deferred/risky work belongs in `PROJECT_STATE.md`.

## 2026-07-06 01:38 Asia/Kolkata - Reworked Admin Writer rail, tier labels, and collapse behavior

Area: admin | docs

Summary:
- Reworked the Writer / Chapters chapter rail into a wider, more polished card list with clearer chapter numbering, better title spacing, and restored visible tier names instead of stripping access context down to generic labels.
- Fixed sidebar collapse behavior so it now explicitly shrinks the chapter rail and gives the manuscript editor more horizontal space instead of depending on CSS selector behavior that could leave the editor layout wrong.
- Tightened the Writer manuscript presentation with stronger dark surfaces, better chapter-card hierarchy, and richer topbar metadata showing tier and live/draft state.

Files changed:
- `admin.html`
- `docs/CODEBASE_OVERVIEW.md`
- `docs/ADMIN_FUNCTION_INDEX.md`
- `CHANGELOG.md`
- `PROJECT_STATE.md`

## 2026-07-06 01:22 Asia/Kolkata - Simplified Admin Writer chapter list and metadata controls

Area: admin | docs

Summary:
- Simplified the Writer / Chapters sidebar from chunky card rows into a flatter compact chapter list with the index separated from the chapter title and smaller status/access metadata.
- Removed the separate Details tab from the Writer workspace; chapter index now sits directly beside the chapter title in the Write panel.
- Removed the visible published checkbox from the editor flow; Save Draft/Save Changes preserves the existing publish state while Publish explicitly publishes.

Files changed:
- `admin.html`
- `docs/CODEBASE_OVERVIEW.md`
- `docs/ADMIN_FUNCTION_INDEX.md`
- `CHANGELOG.md`
- `PROJECT_STATE.md`

## 2026-07-06 01:15 Asia/Kolkata - Polished Admin Writer / Chapters visual design

Area: admin

Summary:
- Reworked the Writer / Chapters view from a demo-like glass panel into a cleaner production writing desk with a compact active-story control strip, chapter metrics, and a stronger two-column workspace.
- Restyled the chapter sidebar with professional cards, active-state accenting, tighter spacing, and a collapsed-column grid behavior that gives the editor more room.
- Restyled the editor chrome with a sticky command header, pill tabs, manuscript sheet container, improved toolbar buttons, cleaner chapter canvas spacing, and a bottom metadata strip for word count/autosave status.

Files changed:
- `admin.html`
- `CHANGELOG.md`
- `PROJECT_STATE.md`

## 2026-07-05 19:35 Asia/Kolkata - Fixed Writer editor line breaks and Markdown input

Area: admin | docs

Summary:
- Updated the Admin Writer / Chapters editor sanitizer so pasted/browser-generated `<div>` blocks and plain text line breaks are normalized into safe paragraph/break HTML instead of collapsing into one large paragraph.
- Added Markdown-to-safe-HTML conversion for pasted plain text, including paragraphs, soft line breaks, headings, blockquotes, lists, emphasis, and scene breaks.
- Added a `Markdown → HTML` editor action plus paste handling and save-time normalization so Markdown/plain text and rich HTML inputs both persist cleanly to `chapters.content`.
- Fixed empty new-chapter autosaves so browser filler such as `&nbsp;` / non-breaking spaces is treated as empty content and removed instead of being restored into the next new chapter.

Files changed:
- `admin.html`
- `docs/CODEBASE_OVERVIEW.md`
- `docs/ADMIN_FUNCTION_INDEX.md`
- `CHANGELOG.md`

## 2026-07-05 19:20 Asia/Kolkata - Refocused Admin Writer / Chapters into a real writing workspace

Area: admin | docs

Summary:
- Reworked the Admin Writer / Chapters layout so the writing surface is a focused manuscript workspace with a large title field, sticky formatting toolbar, page-like contenteditable canvas, and local draft word count.
- Moved chapter order/published state, tier/public release/external-only settings, and preview/teaser editing into separate tabs instead of displaying every metadata field above the editor.
- Made the chapter list a compact sticky/scrollable sidebar and added `Forms.showWriterPanel()` for in-place panel switching without a full view re-render.

Files changed:
- `admin.html`
- `docs/CODEBASE_OVERVIEW.md`
- `docs/ADMIN_FUNCTION_INDEX.md`
- `CHANGELOG.md`

## 2026-07-05 18:40 Asia/Kolkata - Rebuilt Admin CMS into subscription cockpit with rolling access and rich chapter editor

Area: admin | reader | database | docs

Summary:
- Reworked Admin CMS navigation around Dashboard, Stories, Writer / Chapters, Rolling Access, Readers / CRM, Community, Site Settings, and Story Extras.
- Added a focused inline/fullscreen Writer / Chapters editor in `admin.html` with contenteditable safe HTML, formatting controls, word count, local draft autosave, preview helper, NSFW/external-only fields, and rolling-access recalculation after saves.
- Redirected legacy chapter modal entry points into the inline Writer / Chapters editor so stale buttons do not reopen the old modal workflow.
- Expanded Readers / CRM with search, entitlement list, provider connections, key redemptions, and entitlement audit data; expanded Community with comment reader/chapter links and reaction totals by chapter.
- Added `story_access_policies`, `chapters.is_nsfw`, and `chapters.external_url` migrations, plus updated chapter RPCs to return external fields and withhold local content for NSFW chapters.
- Applied and re-ran the linked Supabase migration to verify idempotency, and verified the new policies, chapter columns, and chapter RPC signatures.
- Added Admin rolling access policy UI/matrix, reader CRM, provider/redemption/audit views, community comments/reaction totals, and Story Extras secondary launcher.
- Added Site Settings behavior defaults for reader guides, provider settings display, provider display notes, and optional global external fallback metadata.
- Removed active reader-side Author Studio loading from `index.html`; `/studio/*` now redirects to `admin.html`.
- Updated reader chapter rendering to preserve sanitized basic formatting, apply Admin-authored reader guide/external fallback settings, and show external-only prompts for NSFW chapters.

Files changed:
- `admin.html`
- `index.html`
- `js/subscription/config.js`
- `js/subscription/backend.js`
- `js/subscription/router.js`
- `js/subscription/views/home-library.js`
- `js/subscription/views/story-reader.js`
- `database/sql/2026-07-05_cms_rebuild_rolling_access.sql`
- `supabase/migrations/20260705103000_cms_rebuild_rolling_access.sql`
- `docs/CODEBASE_OVERVIEW.md`
- `docs/DATABASE_CONTEXT.md`
- `docs/ADMIN_FUNCTION_INDEX.md`
- `docs/SUBSCRIPTION_FUNCTION_INDEX.md`
- `CHANGELOG.md`

## 2026-07-05 07:59 Asia/Kolkata - Added reader guide overlay, DB-backed chapter reactions/comments, and cleaned production UI copy

Area: reader | database | admin | docs

Summary:
- Added modular `js/subscription/onboarding.js`, loaded before app bootstrap, for a feature-gated highlighted reader walkthrough controlled by `features.enableReaderGuides`.
- Connected chapter reader notes to the existing Supabase `comments` table. Signed-in readers now post with their profile/account display name automatically instead of typing a name.
- Added `chapter_reactions` schema, RLS policies, SQL files, and a Supabase migration for signed-in chapter-end reactions with public aggregate reads.
- Loaded chapter comments and reaction counts from Supabase in the reader, and updated comment/reaction event handlers to write to Supabase instead of pretending local-only writes are production data.
- Removed or replaced production-facing mock/dev/internal UI copy, including simulated notification controls, backend/setup details in reader empty states, “concept” toasts, temporary access-model text, disabled provider teasers, and external placeholder image URLs in Admin CMS.
- Updated reader docs and database context for the new module, script order, community data flow, and reaction schema.

Files changed:
- `index.html`
- `admin.html`
- `styles.css`
- `js/subscription/onboarding.js`
- `js/subscription/aether-app.js`
- `js/subscription/auth.js`
- `js/subscription/author-studio.js`
- `js/subscription/backend.js`
- `js/subscription/events.js`
- `js/subscription/router.js`
- `js/subscription/sheets.js`
- `js/subscription/site-config.js`
- `js/subscription/site-config.template.js`
- `js/subscription/state.js`
- `js/subscription/utils.js`
- `js/subscription/views/account-access.js`
- `js/subscription/views/help-support.js`
- `js/subscription/views/home-library.js`
- `js/subscription/views/story-reader.js`
- `js/subscription/views/studio-preview.js`
- `database/sql/2026-07-05_chapter_reactions.sql`
- `supabase/migrations/20260705074000_chapter_reactions.sql`
- `docs/CODEBASE_OVERVIEW.md`
- `docs/DATABASE_CONTEXT.md`
- `docs/SUBSCRIPTION_FUNCTION_INDEX.md`
- `CHANGELOG.md`
- `PROJECT_STATE.md`

## 2026-07-05 07:32 Asia/Kolkata - Tightened responsive button and navigation containment

Area: reader | admin

Summary:
- Fixed the reader topbar brand markup/CSS mismatch so the site name and tagline can truncate correctly instead of forcing topbar overflow.
- Added responsive containment for reader buttons, chips, quicklinks, chapter rows, chapter catalog cards, and mobile story hub actions so long labels wrap or truncate inside their containers instead of spilling horizontally.
- Added admin CMS button/header/action wrapping and mobile table containment so dense action rows and modal/footer buttons do not force desktop-width layouts on narrow screens.

Files changed:
- `styles.css`
- `js/subscription/chrome.js`
- `admin.html`
- `CHANGELOG.md`

## 2026-07-04 02:51 Asia/Kolkata - Polished reader navigation, added start/end buttons, removed chapter index numbers, fixed cast images, locked tier coloring, and added dynamic required tier tags

Area: reader

Summary:
- Corrected the Cast & Glossary view bug to display dynamic, big rectangular character tiles (`.cast-grid` / `.cast-tile`) with cover-like initials fallback for missing profiles.
- Polished the Chapter Catalog grid and Chapter lists to remove raw index numbers (`Ch. X`) since titles are already numbered in this book context. Added clean status badges (green checkmark for read, lock icon for locked, faint book for readable but unread) in their place.
- Resolved dynamic lock styles based on required Patreon access tier: locked cards and rows now get a prominent gold border/glow for `Resident Tyrant` tier (rank 20) and a purple border/glow for `Resident Licker` tier (rank 10), while standard locks remain uncolored (grey).
- Added a dynamic database-backed required tier badge tag (e.g. `[Resident Licker]`, `[Resident Tyrant]`) on the left of the "Unlock" button in locked list rows and on the top-right of locked grid cards.
- Refined back navigation so that going back from a chapter reader view, locked fallback, or catalog footer returns the reader directly to the Book page (Story Hub), instead of automatically navigating to the Chapter Catalog.
- Added explicit, premium "Previous", "Book Hub", and "Next" navigation buttons at both the start and end of chapter contents.
- Replaced the static placeholder loader during secure chapter opening with a beautiful rotating `.reader-spinner` indicator.
- Disabled edge-tap chapter transition zones in the reading stage click handler to prevent accidental navigation while scrolling.

Files changed:
- `styles.css`
- `js/subscription/views/story-reader.js`
- `js/subscription/events.js`
- `docs/SUBSCRIPTION_FUNCTION_INDEX.md`

## 2026-07-04 02:30 Asia/Kolkata - Redesigned Chapter Catalog to a grid, enabled DB cast loading, migrated to word counts, and cleaned Library filters

Area: reader | database

Summary:
- Redesigned Chapter Catalog page from a list to a cards grid (`.chapter-catalog-grid`). Removed Chapter Comfort/Compact/Arc view segment controls and sorting toggles.
- Sorted chapters in the catalog newest first by default. Removed the individual chapter row read buttons, allowing clicking anywhere on the card to read/preview/unlock.
- Highlighted locked chapters in the grid card catalog with a distinct orange/gold glowing layout (`.chapter-card.locked`).
- Added database queries to `loadBackendLibrary` in `backend.js` to fetch and populate `characters` (cast) and `lore_entries` (glossary) dynamically from Supabase.
- Migrated reading minutes display to word counts across the application (tonight's reading card, feed updates, chapter catalog, reader header, end-of-chapter card, and sheets settings).
- Cleaned up the Library view by removing all quick select filter chips and Collections links, leaving a cleaner search experience.

Files changed:
- `js/subscription/views/story-reader.js`
- `js/subscription/views/home-library.js`
- `js/subscription/backend.js`
- `js/subscription/sheets.js`
- `js/subscription/author-studio.js`
- `styles.css`
- `CHANGELOG.md`

## 2026-07-04 02:22 Asia/Kolkata - Redesigned Book (Story Hub) page layout to a two-column desktop grid

Area: reader

Summary:
- Redesigned the Book (Story Hub) page from a single-column mobile-first scroll layout into a beautiful two-column responsive desktop layout (collapses on < 900px wide screens).
- Moved the cover art to a wide left sidebar, including cover art, title, author, genre/status eyebrow, tags, a horizontal reading progress bar, and primary side action buttons (Follow/All chapters).
- Designed a main right column containing the tagline, a large prominent primary CTA button (Start Reading / Continue), a horizontal quickactions row, a detailed progress card with a progress ring, the latest chapters list, and cast & glossary grid tiles.
- Cleaned up the empty state (no chapters published) to use the same matching split grid.

Files changed:
- `js/subscription/views/story-reader.js`
- `styles.css`
- `CHANGELOG.md`

## 2026-07-04 01:57 Asia/Kolkata - Renamed Chapter Shelf to Catalog and fixed rendering bugs

Area: reader

Summary:
- Renamed the "Chapter Shelf" view to "Chapter Catalog" to avoid confusion with the global "Shelf" navigation tab.
- Replaced the outer `<button>` container in `chapterRow` with a `<div class="row">` to resolve a nested button HTML rendering bug that was breaking layout rendering in browsers.
- Added sorting toggles ("Oldest first" and "Newest first") to let readers easily view the chapters list chronologically or in reverse chronological order.
- Renamed reader "Back to shelf" buttons and placeholders to "Back to chapters" and "chapter catalog".

Files changed:
- `js/subscription/views/story-reader.js`
- `js/subscription/events.js`
- `CHANGELOG.md`

## 2026-07-04 01:30 Asia/Kolkata - Redesigned subscriber portal home page layout

Area: reader

Summary:
- Replaced the full-screen cinematic book cover hero banner with a clean, responsive grid layout.
- Restructured the Book Cover Card so the book cover image fills the full card (padding: 0, overflow: hidden) and placed the book information, actions, and reading status below the card.
- Added a dedicated "Reading Status" progress bar section under the cover card to display the percentage read and chapter counts.
- Added explicit "Continue Reading" fallback logic (last read chapter -> first readable -> first previewable/locked -> story page).
- Integrated dynamic tier and connection resolution in `auth.js` `persona()` to pull real Patreon tier titles (e.g. `Resident Licker` or `Resident Tyrant`) from Supabase entitlements.
- Fixed access stats counters and updates notes to verify raw `access_state_backend` from Supabase, ensuring that admin accounts show correct tier-based access status.
- Fixed locked chapter updates mapping to "Member drop" instead of falling back to "Author note".
- Stretched the "Latest Updates" list card down to the bottom panels (`height: 100%` on container, removing `max-height` constraints on `.updates-scroller` to let the updates feed fill the entire vertical space) and expanded the scroller limit to show up to 10 updates, resolving the weird empty space in the right column.
- Created "Latest Announcement" section displaying honest empty state when no announcement data exists.
- Renamed account settings to "Access & Account" panel featuring quick actions (key redemption, Patreon resync, settings, sign out).
- Styled the "All updates" navigation link as a proper rounded ghost button in the card header.
- Added responsive styling with `.home-grid` using CSS grid minmax bounds and `align-items: stretch` to force equal column heights and trigger scrolling overflow.

Files changed:
- `js/subscription/auth.js`
- `js/subscription/views/home-library.js`
- `js/subscription/backend.js`
- `styles.css`
- `CHANGELOG.md`

## 2026-07-04 00:48 Asia/Kolkata - Fixed reader mojibake, site identity, and cover images

Area: reader / admin / database / docs

Summary:
- Corrected mojibake in active reader/admin strings so punctuation, bullets, emoji, and separators render properly.
- Renamed the reader/admin identity to `EvilArchives` in local config and saved the production identity in `site_settings.site_identity`.
- Added reader-side loading of `site_settings.site_identity` for site name, tagline, page title, and meta description.
- Improved Admin CMS Site Settings with a production-oriented Reader Identity form backed by `site_settings`.
- Added an idempotent unique index on `site_settings.setting_key` so production settings remain one-row-per-key.
- Fixed reader cover rendering so `stories.cover_image_url` / `cover_url` images display before falling back to generated SVG art.
- Verified the current Supabase cover URL returns HTTP 200.
- Updated architecture, function index, and database context docs.

Files changed:
- `index.html`
- `admin.html`
- `styles.css`
- `js/subscription/config.js`
- `js/subscription/backend.js`
- `js/subscription/utils.js`
- `js/subscription/chrome.js`
- `js/subscription/events.js`
- `js/subscription/sheets.js`
- `js/subscription/views/account-access.js`
- `js/subscription/views/help-support.js`
- `js/subscription/views/home-library.js`
- `js/subscription/views/story-reader.js`
- `js/subscription/site-config.js`
- `database/sql/2026-07-04_site_settings_identity_unique.sql`
- `supabase/migrations/20260704004800_site_settings_identity_unique.sql`
- `docs/CODEBASE_OVERVIEW.md`
- `docs/SUBSCRIPTION_FUNCTION_INDEX.md`
- `docs/ADMIN_FUNCTION_INDEX.md`
- `docs/DATABASE_CONTEXT.md`
- `CHANGELOG.md`

## 2026-07-03 23:03 Asia/Kolkata - Enabled Patreon connect and configured reader tiers

Area: reader / database / provider access

Summary:
- Enabled Patreon in the subscription reader runtime config.
- Updated Patreon entitlement sync so provider mappings can match either actual Patreon tier IDs or exact Patreon tier titles.
- Redeployed `patreon-oauth-start`, `patreon-oauth-callback`, and `sync-provider-entitlements` Edge Functions.
- Verified required deployed secret names are present except optional campaign/webhook values.
- Created/updated active `Resident Licker` and `Resident Tyrant` reader access tiers and Patreon mappings in the linked Supabase project.
- Updated database context with the configured Patreon access tiers and title-matching contract.

Files changed:
- `js/subscription/site-config.js`
- `supabase/functions/_shared/patreon.ts`
- `docs/DATABASE_CONTEXT.md`
- `CHANGELOG.md`

## 2026-06-29 01:06 Asia/Kolkata - Removed legacy `aether-data.js` runtime dependency

Area: reader / docs

Summary:
- Removed the `aether-data.js` script from `index.html`.
- Moved legacy bundled sample/mock data to `deleted/js/subscription/aether-data.js`.
- Added an empty runtime data contract in `js/subscription/config.js` so the reader starts with no local sample stories, updates, calendar, notifications, quotes, milestones, or studio analytics.
- Replaced mock studio preview routes with Admin CMS redirects/empty states.
- Replaced remaining hardcoded recap/extras/story-update fallback content with honest backend-only empty states.
- Updated reader docs, AGENTS guidance, and the subscription function index.

Files changed:
- `index.html`
- `js/subscription/config.js`
- `js/subscription/aether-app.js`
- `js/subscription/views/account-access.js`
- `js/subscription/views/story-reader.js`
- `js/subscription/views/studio-preview.js`
- `deleted/js/subscription/aether-data.js`
- `docs/CODEBASE_OVERVIEW.md`
- `docs/SUBSCRIPTION_FUNCTION_INDEX.md`
- `AGENTS.md`
- `CHANGELOG.md`
- `PROJECT_STATE.md`

## 2026-06-29 00:54 Asia/Kolkata — Documentation baseline and project memory workflow

Area: docs / shared

Summary:
- Rebuilt the active documentation set after stale-file cleanup.
- Expanded `docs/CODEBASE_OVERVIEW.md` with detailed subscription reader architecture, script order, module ownership, route groups, reader invariants, admin monolith notes, and verification commands.
- Added dedicated function indexes for subscription and admin code.
- Added a generated Supabase database context snapshot with schemas, policies, storage buckets, and RPC definitions.
- Added `CHANGELOG.md` and `PROJECT_STATE.md` as durable project memory files.
- Updated `AGENTS.md` to require reading/updating the new docs, changelog, and project state files.

Files changed:
- `docs/CODEBASE_OVERVIEW.md`
- `docs/SUBSCRIPTION_FUNCTION_INDEX.md`
- `docs/ADMIN_FUNCTION_INDEX.md`
- `docs/DATABASE_CONTEXT.md`
- `CHANGELOG.md`
- `PROJECT_STATE.md`
- `AGENTS.md`

## 2026-07-08 01:08 Asia/Kolkata - Add red linked system caption dialogs

Area: admin | reader

Summary:
- Added a linked/caption variant for Writer system-message boxes: any system dialog containing a hyperlink is marked and styled red in `writer.html`.
- Propagated the same linked system-message distinction through the subscription reader parser and renderer.
- Added reader CSS so linked system dialogs/caption boxes render red while normal system dialogs stay blue.

Files changed:
- `writer.html`
- `js/subscription/backend.js`
- `js/subscription/views/story-reader.js`
- `styles.css`
- `docs/SUBSCRIPTION_FUNCTION_INDEX.md`
- `docs/ADMIN_FUNCTION_INDEX.md`
- `CHANGELOG.md`
## 2026-07-24 13:22 Asia/Kolkata — Dead Must Breed desktop context import

Area: writer / database content / docs

Summary:
- Imported the non-chapter context from `A:\Novels\Dead Must Breed` into the existing `Resident Evil: A Zombie Tale` story: one writing-style block, one long summary, one chapter summary, and two outlines.
- Imported the desktop `Default Order` as an advanced web preset. Its chapter references resolve to the existing web Chapters 35 and 36.
- Explicitly skipped every desktop chapter file. No web chapter was inserted, updated, deleted, reordered, published, or unpublished.
- Created and verified a local pre-import backup containing all 40 web chapters, individual chapter HTML/metadata files, story data, Chapter Notes, tiers, and context data at `C:\Users\admis\Documents\author_site_backups\resident_evil_20260724_131801`.

Files changed:
- `CHANGELOG.md`
- `PROJECT_STATE.md`
- `docs/DATABASE_CONTEXT.md`

## 2026-07-24 12:17 Asia/Kolkata — Independent Scratchpads and in-screen Chapter Notes

Area: writer / docs

Summary:
- Reclassified reusable `writer_context_blocks` scratchpads as independent story-level Scratchpads and existing chapter-linked `scratchpads` rows as Chapter Notes without rewriting or deleting existing data.
- Removed Chapter Notes from the manuscript tab strip and added a dedicated in-screen side drawer with create, edit, save, delete, live word/token count, dirty-state confirmation, keyboard save, and unload protection.
- Added Chapter Notes to the active chapter settings panel and kept them accessible beneath chapters in the index/sidebar.
- Updated the Context Workspace Scratchpads dock to show independent scratchpads and optionally include Chapter Notes through a persisted checkbox; creating a normal Scratchpad now creates an independent reusable block.
- Preserved existing context-preset foreign keys and compatibility entry points, so saved presets and current chapter-note rows remain valid.

Files changed:
- `writer.html`
- `docs/CODEBASE_OVERVIEW.md`
- `docs/ADMIN_FUNCTION_INDEX.md`
- `docs/DATABASE_CONTEXT.md`
- `CHANGELOG.md`
- `PROJECT_STATE.md`
## 2026-07-25 19:41 Asia/Kolkata — Reader mixed archive home feed

- **Area:** Subscription reader
- Reworked the primary home experience into a cinematic story masthead—cover, reading controls, character artwork, synopsis, and story statistics—followed by a responsive editorial feed shared by chapter and gallery content.
- Added real Supabase loading and normalization for published characters and `character_gallery_images`; empty gallery data remains an honest empty/filter state.
- Added newest-first All, Chapters, Gallery, and dynamic character filters, compact image-led/editorial tiles, gallery image tiles, and a focused image sheet.
- Added `chapter_feed_images` plus an automatic trigger/backfill that indexes image URLs already embedded or referenced by published chapters without exposing chapter prose.
- Illustrated chapter tiles now show public indexed chapter artwork directly for every visitor, prioritize durable storage media near the top of the feed, fall back to compact text tiles when an external image fails, and open from the entire tile.
- Gallery cards size themselves from the artwork's natural aspect ratio and use uncropped `contain` rendering over an ambient backdrop.
- Added reduced-motion-aware unread chapter pulses and staggered sheen effects.
- Explicit mature gallery tags remain excluded from the general homepage pending a dedicated opt-in gallery flow.
- **Files changed:** `js/subscription/config.js`, `js/subscription/backend.js`, `js/subscription/utils.js`, `js/subscription/views/home-library.js`, `js/subscription/events.js`, `styles.css`, `database/sql/2026-07-25_add_chapter_feed_images.sql`, `database/sql/2026-07-25_fix_chapter_feed_images_public_read.sql`, `database/sql/2026-07-25_simplify_chapter_feed_images_public_read.sql`, matching Supabase migrations, `docs/CODEBASE_OVERVIEW.md`, `docs/SUBSCRIPTION_FUNCTION_INDEX.md`, `docs/DATABASE_CONTEXT.md`, `CHANGELOG.md`, `PROJECT_STATE.md`.

## 2026-07-25 23:25 Asia/Kolkata — Fix Visual Archive route render crash

Area: reader

Summary:
- Fixed `#/gallery` failing during view rendering because the new gallery template referenced an undefined `escAttr()` helper.
- Reused the reader's existing HTML-safe `esc()` helper for gallery URLs and `data-*`/form attribute values.
- Prevented stale character-gallery search/tag state from silently hiding R18 artwork on the Visual Archive landing page; that landing feed now responds only to its visible R18 toggle.
- Confirmed both the Visual Archive landing view and character gallery render in a local VM smoke test.

Files changed:
- `js/subscription/views/gallery.js`
- `CHANGELOG.md`
- `PROJECT_STATE.md`

## 2026-07-25 23:46 Asia/Kolkata — Gate mature gallery artwork by subscription

Area: reader | database

Summary:
- Replaced the public mature-gallery path with a subscription-aware reader experience: guests and readers without active entitlements see a compact subscription banner and no mature previews, while active subscribers and admins receive the opt-in R18 toggle.
- Added and applied `public.has_active_gallery_subscription()` plus a `character_gallery_images` SELECT policy that keeps safe published artwork public and exposes mature-tagged rows only to active subscribers/admins.
- Verified linked RLS behavior for anonymous, unsubscribed-authenticated, active-subscriber, and admin roles.

Files changed:
- `js/subscription/views/gallery.js`
- `styles.css`
- `database/sql/2026-07-25_gate_nsfw_gallery_by_subscription.sql`
- `supabase/migrations/20260725180600_gate_nsfw_gallery_by_subscription.sql`
- `docs/CODEBASE_OVERVIEW.md`
- `docs/DATABASE_CONTEXT.md`
- `CHANGELOG.md`
- `PROJECT_STATE.md`

## 2026-11-09 — Multi-site deployment URL foundation

Added tested publicRoot/readerUrl helpers to js/subscription/site-settings.js and tests/site-settings.test.js. Supports subdirectories and explicit destination readers without deriving published links from the authoring origin. Helpers are not yet wired. Updated overview/function index/state. Node tests and syntax checks passed; no browser/DB changes.

## 2026-11-09 — Connect validated multi-site bootstrap

Reader, Admin and Writer now load site-settings/site-bootstrap before clients. Repository site profiles own normalized identity/links; explicit backend pairing and public-root validation fail neutrally without a usable connection. Updated real configuration and template; added three bootstrap tests. Files: three HTML entrypoints, js/subscription/site-config.js, site-config.template.js, site-bootstrap.js, tests/site-bootstrap.test.js and overview/function indexes/state/changelog. 112 Node tests pass, including inline Writer syntax; bootstrap syntax checked. No DB/session changes. DB appearance overrides remain for subsequent ownership work.

## 2026-11-09 — Repository identity authority

Reader identity ownership: removed DB branding overrides, changed missing-name fallback to Reader, and made Admin identity fields explicitly repo-managed/read-only with a no-write legacy action. Files: js/subscription/config.js, admin.html, index.html (config cache version), tests/site-identity-ownership.test.js, overview/function indexes/state/changelog. 114 tests pass and config syntax check passes. No schema changes or deletion of stored identity rows.

## 2026-11-09 — Repository appearance boundary

Repository profiles now own appearance.appBackgroundUrl (absolute HTTPS or empty), enableAppBackground, enableOrnateSystemDialog and ornateSystemDialogAfterChapter. Resolver validates and detaches these fields; missing profile appearance defaults to no ornate decoration. Existing source profile explicitly retains ornate cutoff 70. Bootstrap forwards appearance; config initializes from it and ignores DB appearance aliases. Story background/content upload workflows are unchanged. Admin disables appearance controls with repo-ownership labels; saveReaderBehavior updates only guides/external URL/provider note and preserves legacy/unknown stored values. Generic JSON editor explains ignored presentation values.
Files: site-settings.js, site-bootstrap.js, site-config.js/template, config.js, three HTML entrypoints (cache versions/Admin), settings/ownership tests, overview/indexes/state/changelog. Validation: 115 tests and settings/config syntax pass; no schema change.

## 2026-11-09 — Neutral startup and destination reader links

Removed hardcoded brand from all entrypoint startup surfaces; bootstrap sets repo title/meta before network. Reader/Writer copied chapter links now resolve configured destination public root. Files: index.html, admin.html, writer.html, site-bootstrap.js, events.js, bootstrap/Writer clipboard tests, overview/indexes/state/changelog. 116 Node tests pass; bootstrap/events syntax pass. No DB changes.

## 2026-11-09 — Reader storage isolation foundation

Added site/backend-scoped storage adapter and connected reader LS. Explicit source reader-state migration preserves originals and prevents removed values reappearing. No auth storage changes. Files: site-storage.js, config.js, three HTML script lists, tests/site-storage.test.js, overview/reader index/changelog/state. 119 Node tests and adapter syntax pass.

## 2026-11-09 — Authoring site storage namespaces

Scoped Admin/Writer application persistence and Writer AI helper to SiteStorage.local without shadowing browser auth storage. Updated extraction harness AppStorage mocks and added no-raw-storage/legacy-preservation coverage. Files: admin.html, writer.html, js/writer-ai-chat.js, tests/writer-safety.test.js, tests/site-storage.test.js, overview/admin index/state/changelog. 120 tests and AI helper syntax pass. No DB changes.

## 2026-11-09 — Verified author account storage

Bound author application storage to verified account with memory-only pre-auth state and reload-required account changes. Added account namespace/facade tests and stale Admin profile guard. Files: site-storage.js, admin.html, writer.html, writer-ai-chat.js, three entrypoint cache versions, storage tests and overview/admin index/state/changelog. 122 tests and storage/AI syntax pass; no DB changes.

## 2026-11-09 — Author preference hydration and legacy recovery

Restored post-verification author UI preferences and added source-only private legacy draft export in Admin Settings. Files: admin.html, writer.html, three entrypoint storage cache versions, site-storage.js, storage tests, overview/admin index/state/changelog. 123 Node tests and storage syntax pass. Original drafts remain untouched, no DB or import/publish operation.

## 2026-11-09 — Reader account-local state

Separated reader saved state by guest/account within existing site/backend scope. Auth user assignments switch records before account refresh. Added behavioral Alice/Bob/guest progress/private-state test. Files: state.js, auth.js, index.html cache versions, tests/reader-account-storage.test.js and overview/reader index/state/changelog. 124 tests plus state/auth syntax pass. No DB changes.

## 2026-11-09 — Stale reader notification/community guards

Guarded stale reader notification/community completions across account-local store changes; reset community loaded flags on account transition. Files: backend.js, state.js, index.html cache versions, tests/reader-stale-notifications.test.js and overview/reader index/state/changelog. 130 tests pass including six delayed preference/notification cases; no DB changes.

## 2026-11-09 — Library and gallery account response isolation

Prevented old-account library catalogs/errors applying after store transition, queued pending force reloads, and guarded gallery personal-vote responses. Files: backend.js, state.js, index.html cache versions, stale notification/library tests and overview/reader index/state/changelog. 131 tests and backend syntax pass. No DB changes.

## 2026-11-09 — Tier-ID chapter presentation

Replaced chapter color/lock tier-name matching with validated repository tier-ID mappings. Verified source tier IDs with restricted read-only query; no writes. Files: site-settings.js, site-bootstrap.js, site-config.js, views/story-reader.js, three HTML cache versions, settings tests and overview/index/state/changelog. 133 tests and resolver/story-reader syntax pass. No access grants or schema changes.

## 2026-11-09 — Scoped topbar membership artwork

Moved topbar banner registry into site-scoped tier-ID presentation mappings; real entitlement names remain display labels. Added local asset validation and renamed/unknown/cross-profile tests. Files: site-settings.js, site-config.js, chrome.js, three HTML cache versions, membership tests and overview/index/state/changelog. 134 tests plus chrome/settings syntax pass. No DB/access changes.

## 2026-11-09 — Profile ID-based cosmetic eligibility

Replaced profile banner/theme and frame-entry eligibility tier-name matching with scoped entitlement IDs; custom theme explicitly enabled in source ID mapping. Added renamed/name-spoof/other-profile coverage. Files: membership-journey.js, site-settings.js, site-config.js, HTML cache versions, membership tests and overview/reader index/state/changelog. 135 tests and membership syntax pass. No DB/access changes.

## 2026-11-09 — Membership portability batch

Completed three related tasks: profileFrames are repository definitions with reviewed local art/sprite slice and cosmetic labels; tierPresentation.frameIds/defaultFrameId explicitly allow/default frames by mapped active entitlement (no array-position eligibility). Guest membershipTierCards renders D.ACCESS_TIERS real active backend names, escapes labels, supports any count and uses neutral provider-page guidance when unavailable. Removed MEMBERSHIP_TIERS bundled business names. Custom-theme control labels now say Member theme/eligible membership rather than a source tier name. Frame presentation never grants backend access. Files: site-settings/bootstrap/config, membership journey, backend/config/aether-app, utils/chrome/events/reader-settings, three HTML cache versions, settings/membership tests and overview/reader index/database context/state/changelog. 138 tests plus resolver/membership/backend syntax pass; public-read policy confirmed via restricted SELECT. No DB writes.

## 2026-11-09 — Generic audiences and trusted entitlement summaries

Removed Writer source-slug audience exception, name-derived entitlement summary and user-editable metadata admin inference. Added unrelated-tier rank/rename/inactive cases and trusted-role tests. Files: writer.html, auth.js, index.html cache version, writer access-list tests, new reader-authority tests, overview/indexes/state/changelog. 141 tests plus auth syntax pass; no DB changes.

## 2026-11-09 — Source tool isolation and legacy access cleanup

Isolated source Writer test-account controls behind explicit validated profile opt-in; moved fixed identity/options out of shared HTML/controller. Removed legacy name-based local chapter access inference and fabricated persona display dates. Files: settings/bootstrap/config, utils/state, three entrypoints/Writer, settings/writer-safety/authority tests, overview/indexes/state/changelog. 143 tests and settings/utils syntax pass; no DB changes or migration execution.

## 2026-11-09 — Scoped story decoration and neutral author defaults

Scoped ornate chapter rendering to explicit profile story IDs and changed new-story loader default to generic monogram. Files: settings/config/story-reader, admin.html, three HTML cache versions, new story-presentation test, overview/indexes/state/changelog. 144 tests and settings/story-reader syntax pass. Story ID verified by restricted SELECT; no DB writes.

## 2026-11-09 — Library selection and auth return boundaries

Added normalized primary/featured story selection and configured same-origin auth return URLs. Files: settings/bootstrap/config, backend.js, auth.js, three HTML cache versions, settings tests and overview/reader index/state/changelog. 146 tests plus settings/auth/backend syntax pass. No DB writes; deployment Auth allowlists still require verification.

## 2026-11-09 — Chapter guards and offline deployment gates

Hardened chapter request store/revision guards, added offline deployment preflight and Abstracto placeholder/runbook. Files: backend.js, auth.js, reader-access-refresh/stale tests, scripts/check-site-config.js, site-config.abstracto.template.js, tests/site-preflight.test.js, deployment/plan/overview/index/state/changelog docs. 148 tests and preflight pass; target placeholder rejects as intended. No target DB access or writes.

## 2026-11-09 — Continuation recovery and deployment audit

Fixed provider continuation loss across reader account-store switch, neutralized email-worker brand fallback, completed Edge environment template names and added progress audit. Files: state/auth, index cache versions, email Edge function, ENV.example, account/env tests and docs/audits/2026-11-09-multi-site-progress.md plus overview/index/state/changelog. 150 tests pass; Edge not deployed, no DB changes.

## 2026-11-09 — Neutral setup recovery and provider-aware guidance

Added strict validation gates and dependency-free neutral setup recovery in all entrypoints; composed membership/help guidance from enabled providers and hid disabled provider links. Files: three HTML entries, auth/aether-app/config/help-support/onboarding/membership-journey modules, membership/recovery tests and overview/indexes/state/changelog. 154 tests pass. No DB changes.

## 2026-11-09 — Local identity CSS and cosmetic preference migration

Added reviewed optional local identity CSS loading/preflight and source first-login cosmetic preference preservation. Files: settings/bootstrap/state, three entrypoint cache versions, preflight, settings/bootstrap/account tests, styles/sites/README.md and overview/index/state/changelog. 157 tests, source preflight and settings/bootstrap/state syntax pass. No DB changes.

## 2026-11-09 — Author request lifetime boundaries

Added author request-lifetime guard and integrated both authoring clients/account-change callbacks, AI/summary cancellation and setup/preflight checks. Files: js/author-session.js, admin.html, writer.html, scripts/check-site-config.js, author-session/setup tests and overview/admin index/state/changelog. 160 tests, helper syntax and offline preflight pass. No DB changes.

## 2026-11-09 — Story appearance ownership completed

Completed story appearance ownership across normalized config/reader and Admin forms/writes. Files: settings/bootstrap/config/backend, admin and three HTML cache versions, story/settings tests, overview/indexes/state/changelog. 162 tests, settings/backend syntax and source preflight pass. Source appearance verified by restricted SELECT only; no DB writes.

## 2026-11-09 — Independent backup targets and Admin selection validation

Added isolated backup target parameters/no-operation validation while preserving scheduled-source defaults; normalized stale Admin story selection against current real catalog. Files: scripts/database/backup-supabase.ps1, admin.html, backup/admin selection tests, database safety/deployment/overview/admin index/state/changelog. 167 tests pass including PowerShell validation-only cases; no backup/credential/network operations or DB changes.

## 2026-11-09 — Frontend key and Admin auth callback audit fixes

Fixed missing/privileged-key startup gap and Admin auth-lock/stale-user profile race. Files: settings/bootstrap, admin and three HTML cache versions, offline preflight, settings/bootstrap/admin tests, overview/indexes/state/changelog. 170 tests pass. No DB writes or credential values logged.

## 2026-11-09 — Two-identity integration and acceptance ledger

Added two-profile actual reader-module integration and source appearance parity evidence; fixed stale selection in late Admin chapter override; published full acceptance ledger. Files: admin.html, tests/multi-site-integration.test.js, docs/MULTI_SITE_ACCEPTANCE.md, overview/admin index/state/changelog. 171 tests and offline preflight pass. Source read-only reader_behavior query found no row. No DB writes/deployment.

## 2026-11-09 — Reconcile implementation and deferred acceptance handoff

Updated plan/current acceptance ledger and labelled mid-implementation audit historical. Final offline revalidation: 171 tests, seven inline scripts, 25 active local application script syntax checks and source preflight pass. Owner deferred browser/live-target checks; no deployment readiness claim. Files: plan, acceptance ledger, progress audit, PROJECT_STATE.md, CHANGELOG.md.
