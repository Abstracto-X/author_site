# Subscription Reader Function Index

## 2026-12-24 — Stripped-Down Editorial Chapter Catalogue (Color-Legend Filters, Quick-Dive Ribbon & Directional-Wash 2-Column Index)

- `js/subscription/views/story-reader.js`: Added `tocTierKey(ch)`, `tocShortTierLabel(label)`, and `buildTocTierSummary(story)`; updated `VIEWS.chapters()`, `getFilteredTocChapters(story)`, `renderTocGridMarkup(story, opts)`, and `chapterTocRow(ch, story, idx)` to render the top tier filter chips (built-in color legend), slim dual-split `Continue Reading` + readable `Latest Release` masthead, and a unified 2-column directional-wash index without per-row tier labels, share buttons, or Early Access Vault duplication.
- `js/subscription/backend.js`: Fixed `normalizeBackendComment(row)` and `postChapterComment(chapterId, text, para)` to guard against JavaScript `Number(null) === 0` coercion so chapter-level comments persist and normalize with `para: null`.
- `js/subscription/views/story-reader.js`: Updated `commentsBlock(chId)` and `commentHTML(c)` to render all chapter comments (including legacy `para: 0` rows and paragraph-anchored notes with `¶N` markers) visibly at the bottom of every chapter for all readers.
- `js/subscription/events.js`: Wired `data-act="toc-tier"`, `[data-chapter-sort]`, and `#toc-search-input` to update `#toc-grid-host` in place with staggered row transitions (`animate: true`) and synced `.toc-count-label`.

## 2026-12-23 — Reader Optimization Pipeline, Webnovel Table of Contents & Multi-Paragraph Synopsis

- `js/subscription/utils.js`: Added `formatStorySynopsis(raw, opts)` (multi-paragraph `.synopsis-para` splitting, borderless italic accent `.synopsis-system-line` formatting for standalone `[...]` lines, trailing `____` cleanup, safe HTML escaping, and focusable bounded in-place scrolling `.story-synopsis-prose` wrapper without layout-stretching accordion expansion), `formatTocChapterParts(ch)` (preserves sequential `tocIndex` for `.toc-num` while keeping combined/offset authored titles like `Chapter 11+12` and `Chapter 13..107`, normalizing missing colon spaces, and stripping outer `Chapter X: Chapter Y:` stutters), and `relativeReleaseTime(iso)`.
- `js/subscription/views/story-reader.js`: Upgraded `VIEWS.chapters()` to a compact 2-column desktop / 1-column mobile Webnovel-proportioned Table of Contents illuminated with full EvilArchives tier colors on every row (tier-tinted `.toc-latest-bar`, `#toc-search-input`, `.toc-volume-head`, `.toc-count-label`, `.toc-grid`, `chapterTocRow()` / `renderTocGridMarkup()` with glowing `.toc-tier-pill` on all tiers including `Public`); wired `formatStorySynopsis()` into `VIEWS.story()` and `VIEWS.recap()`; escaped chapter/story strings in `readerFull()` / `endOfChapter()`.
- `js/subscription/views/home-library.js`: Pruned 363 lines of dead overwritten legacy `VIEWS.home` definitions/helpers while preserving the Homepage 2-column tier-colored Curated `.rh-chapter` cards and `<span class="rh-tier">` pills across all tiers; `rAF`-batched `sizeHomeGalleryTiles()` and `setupHomeArchive()` to eliminate O(N²) synchronous layout thrashing; wired bounded in-place scrolling `formatStorySynopsis()` into `VIEWS.home()` and `libraryStoryCard()`.
- `js/subscription/aether-app.js`, `js/subscription/backend.js`, `js/subscription/auth.js`: Parallelized `loadBackendLibrary()` + `loadPublicAccessTiers()` and Wave 1 `get_chapter_catalog` (`CONFIG.library.primaryStoryId`) + `loadMediaPostsFeed(null, 40, 0)`; preserved loaded catalog on transient same-account reload failures; added `refreshGatedMediaInBackground()` on in-tab paid tier upgrades and extended signed-URL auto-refresh to `loadMediaPostsByIdsBackend()` rows.
- `js/subscription/router.js`, `js/subscription/chrome.js`, `js/subscription/events.js`, `js/subscription/sheets.js`: Added `/access` → `vault` route alias; wired `teardownReader()` and `window.teardownMediaStream()` on route leave; skipped full-page view transitions on `preserveScroll` updates; diffed chrome strings in `ensureChrome()` / `refreshTopbarChrome()`; stopped history/progress pollution on locked/unavailable chapters; fixed `expected-access` navigation to `/support/check-access`; wired `toggle-synopsis`, debounced `#toc-search-input` (with live `.toc-count-label` sync) and `#gallery-search-input`, `remove-bookmark`/`remove-quote`, and chapter-drawer focus trapping.
- `js/subscription/views/gallery.js`, `js/subscription/views/media-stream.js`, `js/subscription/views/chapter-media-embed.js`, `js/shared/media-layout.js`: Indexed character lookups via `Map`, updated `#gallery-lightbox` in place on Prev/Next/Vote, exported `window.teardownMediaStream()`, `rAF`-coalesced stream/carousel relayouts, routed locked media unlock CTAs to `/vault`, synced `readerThemeStyle()` onto `#cme-comment-drawer` for Light/Parchment reader themes, and clamped narrow-mobile tall-portrait expansion in `media-layout.js`.

## 2026-12-22 — Pause new email sign-ups (`emailSignUpEnabled: false`)

- `js/subscription/config.js`: Added `emailSignUpEnabled()` (`emailPasswordEnabled() && AUTH_CONFIG.emailSignUpEnabled !== false`), configured to `false` in `js/subscription/site-config.js` (keeping `emailPasswordEnabled: true` for existing email sign-ins and password resets).
- `js/subscription/auth.js`: `signUpWithPassword()` rejects when `!emailSignUpEnabled()` without calling Supabase Auth `signUp`.
- `js/subscription/membership-journey.js`, `js/subscription/sheets.js`, `js/subscription/events.js`: `sheetMembershipJourney()`, `sheetPersona()`, and `sheetSignup()` omit email sign-up forms/toggles when `!emailSignUpEnabled()`, routing new readers to Google Sign-In while keeping existing email sign-in and password reset available.

## 2026-12-20 — Media Access Key & Per-Item Tier Gating Fixes

- `js/subscription/views/chapter-media-embed.js`: `normalizeMediaPostRow()` tracks `requiredTierId` and `isAccessKeyTier`. `getItemAccess()` allows `Show NSFW` (`ctaAction: 'reveal-nsfw'`) whenever an item is server-unlocked (`!item.serverLocked && item.src`) so rank-5 `webnovel-pass` Access Key holders are no longer trapped behind `homeCanViewMatureGallery()` (rank `10+`). Locked `Mature Access Pass` items render `Redeem access key` (`ctaAction: 'redeem-key'` → `sheetRedeem` if signed in, `sheetPersona` if guest); locked higher-tier items render `Unlock <Tier>` (`ctaAction: 'unlock'` → `/access`). `mountAll()` re-reads `D.MEDIA_POSTS`/`D.GALLERY_IMAGES` after async fetches, clears `hidden`/`data-state="omitted"` on recovery, logs a warning if an embed truly cannot be resolved, and exposes `clearCache()` (called from `switchReaderAccount()` in `state.js` and `redeemKey()` in `events.js`).
- `js/subscription/backend.js`: `loadMediaPostsByIdsBackend()` deduplicates and falls back to `loadMediaPostsFeed(null, 40, 0)` when `get_media_posts_by_ids` is missing or returns incomplete rows; `setMediaFeedRows()` automatically re-mounts omitted/unmounted `.chapter-media-embed` blocks on `route.name === "read"`.
- `js/subscription/events.js`: `redeemKey()` clears `ChapterMediaEmbed` caches and refreshes `D.MEDIA_POSTS` so unlocked Access Key embeds render immediately without a page reload.
- `js/subscription/views/media-stream.js`: `buildHomeMediaPosts()` emits accurate per-post `tierLabel` (`Public`, single tier name like `Mature Access Pass`, `Mixed tiers`, or `Mixed access`). `renderTileInner()` routes signed-in locked clicks to `data-sheet="redeem"` (for `Mature Access Pass`) or `data-nav="/access"` (for higher paid tiers) rather than bouncing signed-in readers to `data-sheet="persona"`.

## 2026-12-20 — Inline Chapter Media Post & Gallery Carousels + Botanical Marginalia Note

- `styles/chapter-media-embed.css`: Strictly scoped (`body.in-reader` / `.cme-*`) full-bleed `100cqi` variable-width aspect-ratio carousel, 10-slice Botanical Copperplate Author's Note (`../assets/author-note-frame/*.png?v=2`, aligned to `--reader-w`, `mix-blend-mode: multiply` over SVG aged-paper grain on light/parchment/sepia), scoped Comments drawer, and Lightbox. Neutralizes `.prose p::first-letter` drop-cap and dark text inheritance inside `.cme-carousel`.
- `js/subscription/views/chapter-media-embed.js`: Exposes `window.ChapterMediaEmbed = { mountAll, refreshSignedUrls, unmount }`. Hydrates `data-embed-kind="media_post"` (from `D.MEDIA_POSTS` + batched `loadMediaPostsByIdsBackend`, live `toggleMediaPostLikeBackend`, scoped `loadMediaPostComments`/`postMediaPostComment`, Author's Note omitted when caption empty) and `data-embed-kind="gallery"` (from `D.GALLERY_IMAGES` + on-demand `character_gallery_images` query, NSFW blur/reveal via `homeIsMatureGalleryImage`/`State.showR18`, live `submitGalleryVote`/`fetchGalleryVotes`, zero Author's Note). Swaps expired signed URLs in place without resetting scroll, active slide, playing `<video>`, or drawer drafts.
- `js/subscription/backend.js`: `textToBlocks()` detects `div.chapter-media-embed` before generic attribute stripping, validates UUIDs strictly, and emits `{ t: "media_post", postId }` or `{ t: "gallery_embed", galleryIds, label }`; added `loadMediaPostsByIdsBackend(ids)` calling optional `get_media_posts_by_ids` RPC with graceful missing-RPC fallback; `scheduleMediaFeedRefresh()` now covers `route.name === "read"` via `ChapterMediaEmbed.refreshSignedUrls()`.
- `js/subscription/views/story-reader.js`: `readerShell()` wraps `#rstage` in `<div class="cme-flow">` so `container-type: inline-size` never traps fixed `.reader-top`/`.reader-progress`/`.reader-bar`; `renderBlocks()` emits `.chapter-media-embed` mount placeholders for `media_post` and `gallery_embed`.
- `js/subscription/events.js` & `js/subscription/router.js`: `renderReaderOnly()` and `setupReader()` call `ChapterMediaEmbed.mountAll()`; `render()` calls `ChapterMediaEmbed.unmount()` when leaving `read`.

## 2026-12-19 — Phase 4 server-managed Patreon sync & neutral expiry notice (LIVE in production)

- `js/subscription/auth.js`: `refreshConnectedProviderAccess()` polls `boosty_discord` only (Patreon is server-managed by `patreon-reconcile-updater`); `syncProviderEntitlements('patreon')` performs a read-only DB refresh without invoking Edge Function writes; `showPatreonCallbackResult()` adds `already_linked` guidance; `maybeNotifyExpiredPatreonAccess()` shows a one-time neutral toast (`Patreon access has ended`) within a 30-day recency window when a non-admin reader without active entitlements or `test_override` has an ended Patreon row.
- `js/subscription/views/account-access.js`: `providerVerificationText('patreon')` displays automatic server-managed verification and current lease cutoff rather than stale browser `last_synced_at`.

## 2026-12-14 - Chapter reader UI cleanup, chrome isolation & 75dvh chapter drawer

- `js/subscription/router.js`: `removeAppChrome()` removes `.topbar`, `.bottomnav`, `.sidenav`, and `.studio-top` when entering chapter reader routes (`inReader`), and `render()` closes the chapter list drawer alongside reader preferences.
- `js/subscription/utils.js`: `readerThemeStyle()` now emits contrast-aware `color-scheme`, `--read-accent`, `--read-accent-soft`, `--read-on-accent`, `--read-good`, `--read-bad`, `--read-mature`, and `--read-track` tokens alongside `--read-bg`/`--read-fg`/`--read-card`/`--read-border`.
- `js/subscription/views/story-reader.js`: `readerShell()` rebases default chapter font size `100%` to `0.9rem` (matching the former `80%` size), removes duplicate top-right theme/site-settings/Aa controls, and keeps Back + a clickable centered story/chapter title that opens the chapter list drawer; `readerBar()` streamlines the floating dock to 4 controls (`Prev`, `Chapters`, `Settings` gear, `Next`) with boundary-aware disabled states; `commentsBlock()` shows a loading state before `communityState.commentsLoaded[chId]` resolves and compacts the guest sign-in bar above public comments; `readerNavButtons()` and `readerPreview()` use `--read-*` color tokens so light/parchment modes never inherit dark-mode surfaces or white text.
- `js/subscription/sheets.js`: `readerPreferencesPanel()` uses a zero-scroll 3-tab non-modal layout (`Text`, `Theme`, `Tools`) with `A−/A+` text-size and `−/+` brightness steppers, segmented line-spacing/width presets, and a 2×3 chapter tools grid; added `chapterDrawerPanel()`, `openChapterDrawer()`, `refreshChapterDrawer()`, `closeChapterDrawer()`, and `toggleChapterDrawer()` for the ~75dvh mobile bottom / desktop side chapter list drawer with active-chapter auto-scroll and order toggle.
- `js/subscription/events.js`: `setupReader()` syncs `.reader-top` and `.reader-bar` auto-hide on scroll and center-tap (staying visible while drawers are open or near top/bottom); `applyReaderPreferences()` uses the `0.9rem` base font scale; wired `[data-reader-chapters]`, `[data-reader-pref-tab]`, `[data-step-font]`, `[data-set-line-height]`, `[data-step-brightness]`, `close-chapter-drawer`, `reader-chapters-sort`, and `Escape` dismissal.
- `js/subscription/utils.js`: Added `I.gear` icon for the reader settings button.

## 2026-12-13 - Access after sign-in

- `initAuth()` marks a completed sign-in callback in memory for the current account. Restored sessions, password recovery and explicit provider connections bypass this step. `maybeShowMembershipWelcome()` consumes the marker after startup.
- `resumeChapterRedemption()` returns true when it opens the requested code form. This takes priority over the general choices. `sheetRedeem()` provides a way back. `redeemKey()` refreshes access and closes on success without reopening the provider sheet.

## 2026-12-13 — Hosted `is_nsfw` mature-threshold gating & access-code flow

- `js/subscription/backend.js`: `loadReaderChapterFromBackend()` removes the legacy `if (found.ch.is_nsfw)` short-circuit so authorized mature chapters render hosted prose from `get_reader_chapter()`.
- `js/subscription/views/story-reader.js`: `VIEWS.read()` and `readerFull()` render hosted `is_nsfw` prose with a subtle `18+` / `18+ Mature` badge; `chapterTierVisual()` distinguishes pass access from unavailable mature chapters; `readerLocked()` renders the subscribe / redeem-access-code gate banner for `access_state === 'locked_mature_code'`.
- `js/subscription/utils.js`: `reasonFor()` replaces legacy "External-only" copy with the subscribe/access-code message for locked mature chapters.
- `js/subscription/events.js` & `js/subscription/sheets.js`: `rememberReturn(chapterId)` accepts an explicit chapter ID, `redeem-access-code` prompts sign-in if anonymous or opens `sheetRedeem`, `redeemKey()` ignores spaces and letter case, refreshes backend chapter access via `refreshBackendChapterAccess()` and returns straight to the unlocked chapter, and `sheetLock()` presents Subscribe / Redeem Access Code actions for `locked_mature_code` chapters.

- `backendStateToAether()` and `normalizeBackendChapter()` suppress mature previews. `loadPublicAccessTiers()` excludes the code-only pass from provider offers. `homeCanViewMatureGallery()` requires admin or active rank 10+ for gallery artwork on Home, Gallery and the media stream.
- `events.js` saves a ten-minute, tab-scoped chapter ID for guest redemption. `resumeChapterRedemption()` consumes it after sign-in via the auth, membership welcome and email form paths. Above-cutoff chapters with no tier show an unavailable state.

## 2026-11-24 ? Media-first Studio reader integration

- `js/shared/media-layout.js` exports `MediaLayout.compactMosaic()` and `solveOrganicMasonry()` for reader cards and both canvases. Home stays primary-story scoped; the unified Media view consumes all loaded published posts.
- `js/shared/media-storage.js` resolves only authorized Studio object paths into short-lived signed URLs; failures do not fall back to a public object URL. `backend.js` uses `setMediaFeedRows()` and `scheduleMediaFeedRefresh()` for refresh on Home/Media; account switches clear rows and overlays.
- `mediaPostCanViewMature()` accounts for authorized Studio attachments as well as the existing gallery entitlement. Display preference remains separate from backend access.

## 2026-11-23 — Media Posts Split Column & Unified Stream (Phase 1)

| File | Function | Purpose |
|---|---|---|
| `views/media-stream.js` | `buildHomeMediaPosts(story)` | Groups existing `character_gallery_images` by character and 30-minute upload window (max 9 items) into chronological Media Posts. |
| `views/media-stream.js` | `homeMediaPostCard(post)` | Renders compact Split Column mosaic cards with `NEW` stamp, tier badge, and vote count. |
| `views/media-stream.js` | `VIEWS.media()` / `setupMediaStream()` | Full-width infinite-scroll Media Stream (`#/media`) with uncropped in-place organic masonry (`solveOrganicMasonry`), right-edge glassmorphic Heart/Comment dock, translucent Comment Drawer (WIP), and Fullscreen Inspector. |
| `views/media-stream.js` | `openMediaStreamFromCard()` / `backFromMediaStream()` | Smooth 620ms card-to-post expand and reverse de-transition back to Split Column. |

## 2026-11-09 — Multi-site pilot

| File | Function | Purpose |
|---|---|---|
| `site-settings.js` (not loaded yet) | `window.SiteSettings.resolve(deployment, profiles)` | Validate explicit site/backend pair; return detached allowlisted identity/HTTPS links or neutral failure. No backend clients, DB merge, or access decisions. |
| `auth.js` | `showBoostyCallbackResult(result)` | Boosty callback detail uses runtime site name as plain toast text. |
| `sheets.js` / `views/help-support.js` | `sheetConnectBoosty()` / `VIEWS.wrongAccount()` | Site-aware Boosty support copy with neutral fallback and escaped HTML names. |

Generated from the current codebase. One-line descriptions are intentionally concise so agents can quickly locate ownership before editing.

## 2026-10-29 — Stage 0–4 reader workspace redesign

| File | Function | Purpose |
|---|---|---|
| `chrome.js` | `readerNavItems()` / `readerNavLink()` / `sidenav(active)` / `bottomnav(active)` | Collapsible 224px/76px desktop navigation rail (`store.sidebarCollapsed`) and 5-tab mobile bottom bar with `More` sheet. |
| `chrome.js` | `readerPageHeading(title, sub, actions)` / `readerEmptyState(icon, title, sub, action)` | Shared header and SVG-bounded empty-state components used across `.reader-workspace` views. |
| `views/reader-settings.js` | `VIEWS.settings()` | Dedicated `#/settings` workspace for site theme; the Resident Evil option remains visible but disabled without verified Evil access. Also owns background artwork, notification preferences, and chapter typography guidance. |
| `utils.js` | `applyBgSettings(story)` | Honors `store.settings.appBackground` before applying `data-bg-mode` so disabling Background artwork turns off `#global-bg`. |
| `views/home-library.js` | `libraryStoryCard(s)` / `VIEWS.library()` | Two-zone `.reader-workspace.library-page` with search/filter toolbar, story dossier showcase cards, and `Pinned to My Shelf`. |
| `views/story-reader.js` | `storySubnav(s, active)` / `VIEWS.story()` / `VIEWS.chapters()` / `VIEWS.recap()` / `VIEWS.extras()` / `VIEWS.storyUpdates()` | Shared story orientation bar (`Overview`, `Chapters`, `Recap`, `Extras`, `Updates`, `Gallery`), two-column story hub with unified progress and Curated latest releases, and segmented chapter catalog sort controls. |
| `views/account-access.js` | `readerAccessSummary(P)` / `providerVerificationText(key)` / `VIEWS.vault()` | Editorial two-column Vault membership dossier, provider connection status, key redemption, and access records. |
| `views/account-access.js` | `readerShelfSubnav(active)` / `VIEWS.shelf()` / `VIEWS.bookmarks()` / `VIEWS.quotes()` / `VIEWS.history()` | Shared personal-archive subnav, two-column Shelf layout with honest empty states, and `.reader-workspace` saved-item views without fake quote-card export promises. |
| `views/account-access.js` | `VIEWS.updates()` / `VIEWS.calendar()` / `VIEWS.collections()` / `VIEWS.notifications()` / `VIEWS.benefits()` / `VIEWS.onboarding()` | `.reader-workspace` compositions for Updates, release calendar, curated collections, alerts, membership benefits, and onboarding steps. |
| `views/help-support.js` | `VIEWS.help()` / `VIEWS.checkAccess()` / `VIEWS.wrongAccount()` / `VIEWS.contact()` / `notFound(what)` / `emptyState(ic, title, sub)` | Two-column Help Center, honest self-service access check, Wrong Account recovery checklist, copyable private support details (no fake inbox), and SVG-bounded empty/404 states. |

## 2026-10-07 — Reference-style reader redesign

| File | Function | Purpose |
|---|---|---|
| `views/home-library.js` | Active `VIEWS.home()` | Reference hero and split archive with retained Multigrid, progress/follow/access, tier filters and incremental loading. |
| `views/home-library.js` | `homeReferenceChapterCard(item, index, context)` | Tier-colored Curated chapter card shared by Home and Updates, preserving read/preview/lock and progress; optional Updates story/note context. |
| `views/account-access.js` | `curatedUpdateCard(update, index)` | Resolves real chapter updates into shared Curated cards; retains original rows for non-chapter updates. |
| `views/home-library.js` | `homeMasonrySpan()` / `sizeHomeGalleryTiles()` | Measure natural artwork ratios into masonry row spans using computed grid track and row-gap sizes, and recalculate on image load/container resize; retain Multigrid image sizing. |
| `views/home-library.js` | `shuffleGalleryArray()` / `buildBalancedGalleryOrder()` | Shuffle normal and mature artwork pools independently and interleave them into a 50/50 mixture for Home and Gallery. |
| `views/home-library.js` | `setupHomeArchive()` | Disconnects stale observer and aligns desktop split-gallery height to the chapter panel. |
| `views/gallery.js` | `renderUnifiedGallery(charId)` | Shared story artwork browser with character collection deep-link support and mature-access gate/default blur. |
| `views/gallery.js` | `galleryMatureBlurClass(image)` / `matureArtworkAccessSheet()` | Applies the shared eligible-reader NSFW blur state and explains subscription requirements to other readers. |
| `views/gallery.js` | `galleryResultMarkup()` / `refreshGalleryResults()` | Filters/sorts real artwork and incrementally renders grid/decks without losing search focus. |
| `views/gallery.js` | `renderGalleryCard()` / `renderGalleryDecks()` | Masonry artwork cards and stacked tag collections with shared lightbox indices. |
| `views/gallery.js` | `galleryTone()` / `galleryVoteControls()` / `galleryImageFailed()` | Stable decorative accents, existing vote controls, and honest failed-image state. |
| `views/gallery.js` | `galleryLightboxImages()` / `renderGalleryLightbox()` / `openGalleryLightbox()` / `closeGalleryLightbox()` | Consistent visible collection, image/metadata split viewer, keyboard/focus lifecycle. |
| `views/gallery.js` | `generateGalleryShuffleIds()` / `shuffleGalleryArtwork()` / `voteGalleryArtwork()` | Collection-scoped 50/50 NSFW/normal balanced random ordering (now the default Gallery sort) for dropdown/button shuffle; single-flight existing vote write with late-overlay guard. |
| `router.js` | `render(options)` | Optional scroll/button-focus preservation for UI-only rerenders and lightbox cleanup on navigation. |

Library and `VIEWS.shelf()` resolve followed story IDs against `D.STORIES` before falling back to legacy slugs; storage keys and Follow writes remain unchanged. Gallery lightbox sets the application shell inert while open and restores opener focus when dismissed.


Recent Patreon callback reliability changes:

| File | Function | Purpose |
|---|---|---|
| `js/subscription/auth.js` | `refreshProviderConnections()` / `providerConnection()` / `providerIsConnected()` | Loads the signed-in reader's own provider connection rows and keeps connection state independent from paid entitlements. |
| `js/subscription/auth.js` | `readPatreonCallbackResult()` / `cleanPatreonCallbackUrl()` / `showPatreonCallbackResult()` | Consumes safe Patreon callback status codes, clears pending state, removes callback parameters, and displays a clear outcome. |
| `js/subscription/views/account-access.js` | `VIEWS.vault()` | Shows an active Patreon connection as connected even if it has no active site entitlement. |

Recent CMS rebuild reader changes:

| File | Function | Purpose |
|---|---|---|
| `js/subscription/auth.js` | `isAdmin()` / `persona()` | Normalizes admin role checks and treats `profiles.role = 'admin'` as an explicit admin reader override with full published-chapter access without creating fake entitlements. |
| `js/subscription/utils.js` | `chapterResolved(ch)` / `accessTag(r)` / `reasonFor(ch, r)` | Shows admin-gated chapters as readable “Admin Access” instead of subscription-locked when the signed-in profile is admin. |
| `js/subscription/views/home-library.js` | `VIEWS.home()` | Uses resolved reader access for start buttons/counts/tier display so admin accounts do not appear subscription-locked on the home page. |
| `js/subscription/views/account-access.js` | `VIEWS.vault()` | Displays the admin reader override in the Vault separately from Patreon/member entitlements. |
| `js/subscription/sheets.js` | `sheetPersona()` | Shows the admin reader override in the account sheet while keeping it distinct from paid/direct entitlements. |
| `js/subscription/backend.js` | `textToBlocks(value)` | Preserves safe basic rich chapter HTML from Supabase while stripping scripts/styles/iframes and unsupported tags; converts `<hr>`, standalone `--`, and Markdown `---` into scene breaks; merges consecutive system message blocks into unified multi-line system cards. |
| `js/subscription/config.js` | `applySiteSettings(rows)` | Applies Admin-authored `reader_behavior` so guide toggles and external fallback settings affect the reader runtime. |
| `js/subscription/views/story-reader.js` | `readerExternalChapter(ch, story, index, r)` | Renders NSFW/external-only chapters as an external-link prompt instead of local content. |
| `js/subscription/views/story-reader.js` | `chapterTierVisual(ch)` / `chapterTierStyle(ch)` | Assigns Free Access and each configured tier a consistent accent used by chapter catalog cards, story rows, badges, and share controls. |
| `js/subscription/views/home-library.js` | `homeChapterAccessRow(ch, story)` / `updateRow(u)` | Brings tier-colored chapter availability to the home screen and keeps update tier pills in a fixed column with truncated titles. |
| `js/subscription/events.js` | `chapterDirectUrl(chapterId)` / `shareChapterLink(chapterId)` | Builds a direct `#/read/<chapter-id>` URL and opens the native share sheet or copies the link while preserving normal reader access checks. |
| `js/subscription/router.js` | `parseHash()` | Redirects `/studio/*` to `admin.html`; the reader-side Author Studio prototype is inactive. |

Recent reader notification/profile changes:

| File | Function | Purpose |
|---|---|---|
| `js/subscription/auth.js` | `profileAvatar()` / `uploadReaderAvatar(file)` / `updateReaderProfile(...)` | Supports signed-in reader name/photo edits and avatar uploads to the `Reader/<user_id>/profile/...` storage path; updates only the signed-in user's existing `profiles` row under own-update RLS, preserving omitted fields (including legacy username). |
| `js/subscription/backend.js` | `loadNotificationPreferences()` / `saveNotificationPreferences(prefs)` | Loads and saves signed-in reader email/browser chapter notification preferences. |
| `js/subscription/backend.js` | `loadReaderNotifications(options)` / `markReaderNotificationsRead(ids)` / `dismissReaderNotification(id)` | Syncs DB-backed reader notifications into the existing notifications view and updates read/dismissed state. |
| `js/subscription/backend.js` | `refreshReaderNotifications(options)` / `startReaderNotificationPolling()` | Refreshes alerts while the tab is active, updates the bell/notification view, and resumes promptly when the tab becomes visible. |
| `js/subscription/backend.js` | `requestBrowserNotifications()` / `maybeShowBrowserNotifications(items)` | Requests browser notification permission and displays new chapter browser notifications while the site is open. |
| `js/subscription/events.js` | `openReaderNotification(id, chapterId, notificationUrl)` | Marks an opened alert read in local and Supabase state before navigating to its chapter/route. |
| `js/subscription/sheets.js` | `sheetProfile()` / `sheetWhatsNew()` | Profile combines reader identity with inline name/photo editing, selectable entitlement-gated avatar frames, an entitlement-backed tier banner, and the original account shortcuts; the separate versioned "What's new" popup remains. |
| `js/subscription/events.js` | `maybeShowWhatsNew()` / `dismissWhatsNew()` | Shows the update popup once per signed-in user/version and persists dismissal in local storage. |
| `js/subscription/config.js` | `applyAppBackground(url)` | Applies Admin-configured reader background imagery to the app shell. |
| `js/subscription/views/gallery.js` | `VIEWS.gallery()` / `VIEWS.galleryChar()` | Renders the Visual Archive landing page and individual character gallery viewer with tag filtering, search, view modes, interactive lightbox, and upvote/downvote support. |
| `js/subscription/backend.js` | `fetchGalleryVotes(imageIds)` / `submitGalleryVote(imageId, value)` | Synchronizes artwork upvotes and downvotes with Supabase `image_votes` table. |


## `js/subscription/config.js`

| Line | Function | Purpose |
|---:|---|---|
| 5 | `MemStore(()` | Helper used by this module. |
| 6 | `getStore()` | Helper used by this module. |
| 55 | `settingText(value, fallback)` | Normalizes site setting values from JSON or strings. |
| 63 | `applySiteSettings(rows)` | Applies `site_settings` identity and `reader_behavior` values to the reader runtime. |
| n/a | `readerBehavior()` | Returns the currently applied reader behavior settings. |
| n/a | `readerExternalUrl(fallback)` | Returns the Admin-configured global external fallback URL when present. |
| 74 | `feature(name, fallback)` | Helper used by this module. |
| 75 | `providerEnabled(name)` | Helper used by this module. |
| 76 | `googleEnabled()` | Helper used by this module. |
| 77 | `emailPasswordEnabled()` | Coordinates authentication/session behavior. |
| 78 | `patreonEnabled()` | Helper used by this module. |
| 79 | `accessKeysEnabled()` | Helper used by this module. |
| 80 | `mainArchiveEnabled()` | Helper used by this module. |
| 81 | `configuredSupabase()` | Helper used by this module. |
| 62 | `byId(id)` | Returns a DOM element by id. |
| 64 | `now()` | Helper used by this module. |

## `js/subscription/state.js`

| Line | Function | Purpose |
|---:|---|---|
| 17 | `defaultStore()` | Defines persisted defaults for independent site theme and reader color/brightness/typography preferences. |
| 47 | `loadStore()` | Loads saved state and migrates legacy unified themes, presets, sans mode, and hidden reader controls onto the independent preference model. |
| 64 | `saveStore()` | Persists changes to Supabase or updates local state. |

## `js/subscription/auth.js`

| Line | Function | Purpose |
|---:|---|---|
| 9 | `getSupabase()` | Helper used by this module. |
| 18 | `activeEntitlements()` | Keeps only currently valid active rows, honoring the RPC `is_active` flag and validity dates even if the stored status remains `active` after expiry. |
| 21 | `entitlementLevel()` | Helper used by this module. |
| 28 | `accountLabel()` | Helper used by this module. |
| 31 | `isAdmin()` | Helper used by this module. |
| 32 | `refreshProfile()` | Loads fresh data/state from Supabase or local runtime state. |
| 45 | `persona()` | Resolves the best verified tier; an explicit inactive Free test override suppresses stale local key-holder presentation. |
| 53 | `refreshEntitlements()` | Loads effective account access from `get_my_entitlements()` and preserves known state on read failure; it never falls back to raw entitlement rows that could bypass a test override. |
| n/a | `refreshProviderConnections()` / `providerConnection()` / `providerIsConnected()` | Loads and resolves the reader's own provider connection status. |
| n/a | `readPatreonCallbackResult()` / `cleanPatreonCallbackUrl()` / `showPatreonCallbackResult()` | Handles safe Patreon callback status feedback and cleanup. |
| n/a | `readBoostyCallbackResult()` / `cleanBoostyCallbackUrl()` / `showBoostyCallbackResult()` | Handles safe Boosty-through-Discord callback feedback, missing-role/server outcomes, and URL cleanup. |
| 76 | `authRedirectUrl()` | Coordinates authentication/session behavior. |
| 82 | `mergeOAuthParams(target, raw)` | Coordinates authentication/session behavior. |
| 91 | `oauthCallbackParams()` | Coordinates authentication/session behavior. |
| 102 | `cleanHashRoute(hash, fallbackRoute = "vault")` | Coordinates navigation or route rendering. |
| 113 | `cleanOAuthCallbackUrl()` | Coordinates authentication/session behavior. |
| 120 | `consumeOAuthCallback(client)` | Coordinates authentication/session behavior. |
| n/a | `refreshReaderAccountState(options = {})` | Refreshes account datasets, then automatically checks stale connected Patreon and Boosty/Discord access. |
| n/a | `refreshConnectedProviderAccess(options = {})` / `providerAccessStatus(provider)` | Checks connected providers when stale/expired, coalesces in-flight syncs, applies cooldown/backoff, and exposes safe verified/unavailable/reconnect status. |
| n/a | `startReaderAccessRefresh()` / `refreshReaderAccessInBackground()` | Binds visible-page minute, visibility, and online recovery checks; tracks effective entitlement changes across expiry/test-tier switches, reconciles catalog access, and rebuilds an open Profile sheet without logging the reader out. |
| 144 | `initAuth()` | Coordinates authentication/session behavior while ignoring duplicate `INITIAL_SESSION`, token-refresh, and same-session sign-in callbacks. |
| 185 | `signInWithPassword(email, password)` | Coordinates authentication/session behavior. |
| 200 | `signUpWithPassword(email, password)` | Coordinates authentication/session behavior. |
| 213 | `sendPasswordReset(email)` | Coordinates authentication/session behavior. |
| 221 | `updateReaderPassword(password)` | Persists changes to Supabase or updates local state. |
| 233 | `subscriptionRedirectTo()` | Helper used by this module. |
| 248 | `signInWithGoogle(nextAction = "")` | Coordinates authentication/session behavior. |
| 272 | `signOutReader()` | Helper used by this module. |
| n/a | `syncProviderEntitlements(provider = "patreon", options = {})` | Invokes the shared sync function with a 10-second deadline and per-user/provider single-flight request; refreshes account state only for the initiating user and supports access-only callers. |
| 302 | `requestPatreonOAuth()` | Coordinates authentication/session behavior. |
| n/a | `requestBoostyDiscordOAuth()` | Starts the authenticated Discord OAuth flow used to verify Boosty-assigned subscriber roles. |

## `js/subscription/author-studio.js`

| Line | Function | Purpose |
|---:|---|---|
| 35 | `e(value)` | Helper used by this module. |
| 36 | `attr(value)` | Helper used by this module. |
| 37 | `ic(name)` | Helper used by this module. |
| 38 | `stamp()` | Helper used by this module. |
| 39 | `niceTime(iso)` | Helper used by this module. |
| 46 | `wordsFromText(text)` | Helper used by this module. |
| 49 | `textFromHtml(html)` | Helper used by this module. |
| 54 | `countWordsFromHtml(html)` | Helper used by this module. |
| 55 | `estimateReadMinutes(words)` | Helper used by this module. |
| 56 | `safeSlug(value)` | Helper used by this module. |
| 59 | `safeFileName(value)` | Helper used by this module. |
| 62 | `storyList()` | Handles story data or story-facing UI behavior. |
| 63 | `storyByDraft(draft)` | Handles story data or story-facing UI behavior. |
| 66 | `bucketName()` | Helper used by this module. |
| 71 | `ensureAuthorState()` | Coordinates authentication/session behavior. |
| 88 | `save()` | Persists changes to Supabase or updates local state. |
| 89 | `nextChapterOrder(story)` | Handles chapter catalog, reader, or chapter form behavior. |
| 94 | `makeDraft(seed)` | Helper used by this module. |
| 124 | `currentDraft()` | Helper used by this module. |
| 128 | `setActiveDraft(id)` | Helper used by this module. |
| 137 | `mutateDraft(fn, noSave)` | Helper used by this module. |
| 148 | `scheduleSave()` | Persists changes to Supabase or updates local state. |
| 159 | `sanitizeUrl(url)` | Escapes or normalizes unsafe/display text. |
| 165 | `sanitizeEditorHtml(html)` | Escapes or normalizes unsafe/display text. |
| 202 | `readerHtmlForDraft(draft)` | Helper used by this module. |
| 205 | `plainExcerpt(draft)` | Helper used by this module. |
| 209 | `patchRouter()` | Coordinates navigation or route rendering. |
| 217 | `name({ write:"studioWrite", chapters:"studioChapters", access:"studioAccess", announcements:"studioAnnouncements", media:"studioMedia", analytics:"studioAnalytics", settings:"studioSettings" })` | Helper used by this module. |
| 283 | `dashboardMetrics()` | Helper used by this module. |
| 291 | `kpi(label, value, detail, icon)` | Helper used by this module. |
| 294 | `draftStatusBadge(draft)` | Helper used by this module. |
| 299 | `draftRows(limit)` | Helper used by this module. |
| 311 | `studioDashboardView()` | Helper used by this module. |
| 357 | `storyOptions(draft)` | Handles story data or story-facing UI behavior. |
| 360 | `accessOptions(draft)` | Helper used by this module. |
| 371 | `statusOptions(draft)` | Helper used by this module. |
| 374 | `commandMenuHtml()` | Helper used by this module. |
| 377 | `studioWriteView()` | Helper used by this module. |
| 435 | `studioWorksView()` | Helper used by this module. |
| 450 | `studioMediaView()` | Helper used by this module. |
| 459 | `registerViews()` | Helper used by this module. |
| 467 | `afterStudioRender()` | Builds and returns or injects the HTML for this UI section. |
| 491 | `saveCurrentRange()` | Persists changes to Supabase or updates local state. |
| 498 | `restoreRange()` | Helper used by this module. |
| 510 | `onEditorPaste(evt)` | Helper used by this module. |
| 518 | `onEditorInput()` | Helper used by this module. |
| 521 | `onEditorKeydown(evt)` | Helper used by this module. |
| 544 | `moveMenu(delta)` | Helper used by this module. |
| 551 | `showCommandMenu()` | Helper used by this module. |
| 565 | `hideCommandMenu()` | Helper used by this module. |
| 570 | `caretRect()` | Helper used by this module. |
| 587 | `deleteSlashToken()` | Deletes/removes the selected item or UI state. |
| 603 | `insertHtmlAtCaret(html)` | Persists changes to Supabase or updates local state. |
| 620 | `runCommand(id)` | Helper used by this module. |
| 624 | `paragraph()` | Helper used by this module. |
| 625 | `heading()` | Helper used by this module. |
| 626 | `quote()` | Helper used by this module. |
| 627 | `divider()` | Helper used by this module. |
| 628 | `callout()` | Helper used by this module. |
| 631 | `link()` | Helper used by this module. |
| 632 | `poll()` | Helper used by this module. |
| 633 | `spoiler()` | Helper used by this module. |
| 634 | `lore()` | Helper used by this module. |
| 635 | `button()` | Helper used by this module. |
| 640 | `insertImage(url, caption)` | Persists changes to Supabase or updates local state. |
| 646 | `insertImageFromUrl()` | Persists changes to Supabase or updates local state. |
| 652 | `insertPoll()` | Persists changes to Supabase or updates local state. |
| 662 | `insertLink()` | Persists changes to Supabase or updates local state. |
| 672 | `insertButtonLink()` | Persists changes to Supabase or updates local state. |
| 680 | `openImagePicker()` | Opens the related modal, sheet, route, or external flow. |
| 684 | `uploadImage(file)` | Loads fresh data/state from Supabase or local runtime state. |
| 709 | `updateSaveStatus(text)` | Persists changes to Supabase or updates local state. |
| 717 | `refreshLiveStats(shouldSave = true)` | Loads fresh data/state from Supabase or local runtime state. |
| 738 | `onFieldInput(el)` | Helper used by this module. |
| 740 | `mutateDraft(draft => { if (field === "storyId")` | Helper used by this module. |
| 756 | `notify(title, sub, kind, iconName)` | Helper used by this module. |
| 759 | `saveDraftToSupabase()` | Persists changes to Supabase or updates local state. |
| 795 | `copyTextToClipboard(text)` | Helper used by this module. |
| 804 | `exportHtml()` | Helper used by this module. |
| 809 | `createNewDraft()` | Persists changes to Supabase or updates local state. |
| 816 | `duplicateDraft()` | Helper used by this module. |
| 825 | `deleteDraft()` | Deletes/removes the selected item or UI state. |
| 835 | `handleStudioAct(act, el)` | Handles a delegated event, route, or async workflow. |
| 844 | `handleAsAction(action, el)` | Handles a delegated event, route, or async workflow. |

## `js/subscription/backend.js`

| Line | Function | Purpose |
|---:|---|---|
| n/a | `backendWait(ms)` | Delays a bounded transient-request retry. |
| n/a | `backendFriendlyError(error, label)` | Converts offline, timeout, and backend failures into safe reader-facing recovery messages and codes. |
| n/a | `backendErrorIsTransient(error)` | Limits automatic retries to timeout, network, rate-limit, and server failures. |
| n/a | `runBackendRequest(label, requestFactory, options = {})` | Applies a request deadline and one bounded retry to core Supabase reads/RPCs. |
| 6 | `estimateReadTime(row)` | Helper used by this module. |
| 10 | `colorPair(row, index)` | Helper used by this module. |
| 15 | `normalizeBackendStory(row, index)` | Handles story data or story-facing UI behavior. |
| 40 | `backendStateToAether(row)` | Helper used by this module. |
| 48 | `textToBlocks(value)` | Normalizes Supabase chapter/preview text or safe HTML into reader blocks, including system messages and scene breaks from `<hr>`, standalone `--`, or Markdown `---`. |
| 63 | `normalizeBackendChapter(row, story)` | Handles chapter catalog, reader, or chapter form behavior. |
| 88 | `buildBackendUpdates(stories)` | Persists changes to Supabase or updates local state. |
| 110 | `relativeTime(iso)` | Formats comment timestamps for reader display. |
| 120 | `normalizeBackendComment(row)` | Normalizes Supabase comment rows into reader note objects. |
| 137 | `applyReactionRows(chapterId, rows)` | Aggregates Supabase chapter reaction rows into reader reaction counts. |
| 148 | `loadChapterCommunity(chapterId, options = {})` | Loads chapter comments and reaction totals from Supabase. |
| 187 | `postChapterComment(chapterId, text, para)` | Persists a signed-in reader note to Supabase comments. |
| 210 | `saveChapterReaction(chapterId, reaction)` | Persists or removes a signed-in reader chapter reaction. |
| 453 | `notificationStoreSignature()` | Builds a compact signature used to detect notification UI changes. |
| 456 | `refreshReaderNotifications(options = {})` | Reloads signed-in reader alerts and updates the notification view or top-bar bell when changed. |
| 467 | `startReaderNotificationPolling()` | Refreshes alerts every minute while visible and whenever the tab becomes visible again. |
| 103 | `loadSiteSettings()` | Loads reader identity/settings from Supabase `site_settings`. |
| n/a | `loadOptionalBackendRows(label, requestFactory)` | Resolves an optional Supabase reader query with a deadline while preserving soft-failure behavior. |
| 119 | `loadBackendLibrary(options = {})` | Loads independent reader datasets and per-story chapter catalogs with bounded core retries, then normalizes them into runtime state. |
| n/a | `refreshBackendChapterAccess()` | Fetches all existing-story catalogs before updating chapter access in place; preserves authorized loaded text, clears denied/unpublished text, and rejects stale-account/library results. |
| 168 | `loadReaderChapterFromBackend(chapterId)` | Loads secure chapter text with a deadline and bounded retry, retaining a recoverable error code for the UI; skips futile provider-resync retry when an explicit test override denies a chapter. |
| 520 | `incrementChapterViews(chapterId)` | Increments the views count of a chapter in the database using a SECURITY DEFINER RPC. |

## `js/subscription/utils.js`

| Line | Function | Purpose |
|---:|---|---|
| 15 | `applyTheme()` | Applies the normalized dark/light/evil site-chrome mode (`data-theme`). |
| 19 | `setTheme(id)` | Saves and applies the independent dark/light/evil site-chrome mode. |
| n/a | `canUseEvilSiteTheme()` / `effectiveSiteTheme()` / `reconcileSiteThemeAccess()` | Gate Evil appearance on verified Evil entitlement, display dark during pending auth, and persist a dark fallback after confirmed downgrade/sign-out. |
| n/a | `toggleSiteTheme()` | Cycles `dark -> evil -> light` for verified Evil readers, or `dark -> light` otherwise, without changing chapter colors. |
| n/a | `normalizeReaderTheme(id)` | Normalizes the reader-only dark/light/parchment/custom color selection. |
| n/a | `readerThemeStyle(settings)` | Derives brightness-adjusted reader surfaces and accessible foreground/dialogue tokens, including custom colors. |
| 18 | `chapterResolved(ch)` | Uses backend catalog `can_read` as the authority for Supabase chapters; the legacy local persona fallback applies only to non-backend chapters. |
| 43 | `gateDisplay(ch)` | Helper used by this module. |
| 50 | `reasonFor(ch, r)` | Helper used by this module. |
| 57 | `isReadable(r)` | Helper used by this module. |
| 58 | `hasImages(ch)` | Handles image preview/upload/storage URL behavior. |
| 120 | `icon(n, cls)` | Helper used by this module. |
| 123 | `coverArt(s)` | Helper used by this module. |
| 132 | `poly(cx,cy,r,n,fill,op)` | Helper used by this module. |
| 145 | `badge(kind, text)` | Helper used by this module. |
| 146 | `chip(label, act, active, svg)` | Helper used by this module. |
| 147 | `storyAccentVars(s)` | Handles story data or story-facing UI behavior. |
| 148 | `hexA(hex,a)` | Helper used by this module. |
| 150 | `accessTag(r)` | Helper used by this module. |
| 165 | `axInline(r)` | Helper used by this module. |
| 167 | `progressBar(pct)` | Helper used by this module. |
| 168 | `ring(pct)` | Helper used by this module. |
| 170 | `commentCount(chId)` | Helper used by this module. |
| 171 | `paraComments(chId, p)` | Helper used by this module. |
| 173 | `ctaFor(ch, r, story, opts)` | Helper used by this module. |
| 187 | `fmtDate(iso)` | Helper used by this module. |
| 188 | `daysUntil(iso)` | Helper used by this module. |
| 189 | `setStoryAccent(s)` | Handles story data or story-facing UI behavior. |
| 197 | `getActiveStory()` | Returns the active story based on the current route. |
| 205 | `applyBgSettings()` | Applies the background mode (artwork, ambient, solid), blur settings, reader width, and reader background. |
| 190 | `meta(items)` | Helper used by this module. |
| 191 | `countReadable()` | Helper used by this module. |
| 192 | `activeReads()` | Helper used by this module. |
| 193 | `totalComments()` | Helper used by this module. |
| 196 | `storyCard(s)` | Handles story data or story-facing UI behavior. |
| 207 | `storyCardWide(s)` | Handles story data or story-facing UI behavior. |

## `js/subscription/chrome.js`

| Line | Function | Purpose |
|---:|---|---|
| 5 | `brandMark()` | Helper used by this module. |
| n/a | `topbarTierBanner(P, checkingAccount)` | Resolves the active Resident tier's cropped horizontal topbar banner (`assets/profile-frames/topbar-banner-*.png`). |
| 7 | `topbar()` | Renders the top bar, replacing the `Active · {Tier name}` pill with the cropped tier banner image when an active Resident tier exists. |
| 21 | `bottomnav(active)` | Coordinates navigation or route rendering. |
| 25 | `sidenav(active)` | Coordinates navigation or route rendering. |
| 29 | `announcement()` | Helper used by this module. |
| 32 | `toast(title, sub, opts)` | Displays a transient status message. |

## `js/subscription/router.js`

| Line | Function | Purpose |
|---:|---|---|
| 6 | `parseHash()` | Helper used by this module. |
| 32 | `nav(path)` | Coordinates navigation or route rendering. |
| 35 | `backendSetupRequired()` | Helper used by this module. |
| 36 | `backendSetupView()` | Helper used by this module. |
| 42 | `render()` | Builds and returns or injects the HTML for this UI section. |
| 51 | `apply()` | Helper used by this module. |
| 66 | `adminGate()` | Helper used by this module. |
| 69 | `prefersReducedMotion()` | Helper used by this module. |
| 72 | `ensureChrome()` | Helper used by this module. |
| 92 | `ensureStudioChrome()` | Helper used by this module. |
| 101 | `studioTop()` | Helper used by this module. |

## `js/subscription/views/home-library.js`

| Line | Function | Purpose |
|---:|---|---|
| n/a | `homeSafeMediaUrl(value)` | Allows only HTTP(S) gallery media URLs before rendering them in the home feed or image sheet. |
| n/a | `homeThumbnailUrl(value, width)` | Converts public Supabase Storage object URLs to width-limited image-render URLs while leaving other HTTP(S) sources unchanged. |
| n/a | `homeThumbnailFailed(image)` | Falls back from a failed transformed thumbnail to its original media URL, then hides an unavailable image. |
| n/a | `homeCanViewMatureGallery()` | Checks whether the current reader is an admin or has an active entitlement that permits mature gallery artwork on the home feed. |
| n/a | `homeIsMatureGalleryImage(image)` | Detects explicitly mature gallery tags so those images stay out of the home feed for guests and readers without active access. |
| n/a | `homeFeedDate(value)` | Normalizes feed timestamps for newest-first sorting. |
| n/a | `homeGalleryItems(story)` | Builds the complete newest-first gallery collection used by the traditional masonry panel and capped mixed feed, including mature artwork for admins/active-entitlement readers. |
| n/a | `homeFeedItems(story)` | Merges real chapter catalog rows and published gallery rows into the primary story home feed. |
| n/a | `homeFeedFilterLabel(value)` | Resolves human-readable labels for home feed filters. |
| n/a | `homeFeedLayoutClass(index, type, hasArtwork)` | Assigns compact text or media-led span patterns for the mixed feed. |
| n/a | `homeFeedChapterCard(item, index)` | Renders a tier-aware chapter tile for the mixed archive feed. |
| n/a | `homeFeedImageFailed(image)` | Converts an unavailable chapter-art tile back into a compact text tile. |
| n/a | `homeFeedGalleryCard(item, index)` | Renders an image-led gallery tile for the mixed archive feed. |
| n/a | `homeTraditionalChapterRow(item)` | Renders a newest-first chapter index row with tier, availability, date, word-count, read-time, and read-state metadata. |
| n/a | `homeTraditionalGalleryCard(item)` | Renders an uncropped thumbnail-backed masonry artwork tile for the traditional split view, whose DOM is expanded in batches. |
| n/a | `sizeHomeGalleryTiles()` | Measures loaded gallery artwork and expands its grid-row span so the complete image remains visible. |
| n/a | `homeGalleryImageSheet(url, caption, character)` | Builds the focused image sheet opened from a home gallery tile. |
| 86 | `accessBanner(kind,title,sub,link,label)` | Helper used by this module. |
| 94 | `memberArchivePanel()` | Helper used by this module. |
| 113 | `updateRow(u)` | Persists changes to Supabase or updates local state. |
| 130 | `homeChapterAccessRow(ch, story)` | Renders a fixed-column, tier-colored chapter access row for the home screen. |
| 131 | `matches(s)` | Helper used by this module. |
| 197 | `bookHero(s, o)` | Helper used by this module. |
| 202 | `buildBookFeed(s)` | Helper used by this module. |
| 208 | `themeSwatches()` | Helper used by this module. |

## `js/subscription/views/story-reader.js`

| Line | Function | Purpose |
|---:|---|---|
| 211 | `getLockTierClass(ch)` | Helper to get CSS class name (`tier-tyrant`/`tier-licker`/`tier-standard`) based on chapter required access tier. |
| 218 | `getLockColor(ch)` | Helper to get border/shadow/icon color based on chapter required access tier. |
| 225 | `chapterGridCard(ch, story)` | Renders a premium card for the chapter catalog grid. |
| 264 | `chapterRow(ch, story)` | Renders a table row in the story hub chapter list. |
| n/a | `chapterTierVisual(ch)` / `chapterTierStyle(ch)` | Maps Free Access and named/fallback member tiers to reusable reader accent variables. |
| 373 | `readerShell(themeClass, inner, settings)` | Renders the chapter layout with independent reader color, brightness, typography, top controls, and optional Dyslexia mode. |
| 387 | `readerBar()` | Renders the bottom navigation bar for settings/reactions/comments. |
| 403 | `systemDialogChapterNumber(chapter)` | Resolves the displayed chapter number from a title such as `Chapter 72`, falling back to the stored chapter order. |
| 408 | `renderBlocks(blocks, chId, chapter)` | Renders chapter blocks and selects the legacy or ornate system-dialogue treatment from the configured displayed-chapter cutoff. |
| 359 | `readerNavButtons(ch, story, index)` | Renders standard next/previous/book navigation buttons at start/end of chapter. |
| 380 | `readerFull(ch, story, index, r)` | Renders full unlocked chapter contents and comments. |
| 401 | `readerPreview(ch, story, index, r)` | Renders chapter preview mode with preview-wall. |
| 429 | `readerLocked(ch, story, index, r)` | Renders lock fallback state when reader lacks tier access. |
| 447 | `endOfChapter(ch, story, next, nr)` | Renders comments/bookmarks/reactions footer under chapter content. |
| 468 | `commentsBlock(chId)` | Renders reader notes list and submission form. |
| 476 | `commentHTML(c)` | Renders individual reader note comment card. |

## `js/subscription/views/account-access.js`

| Line | Function | Purpose |
|---:|---|---|
| n/a | `activeProviderTier(provider)` | Resolves the highest active internal tier for one provider. |
| 79 | `providerCard(name, key, connected, tier, since, note)` | Renders a provider-specific connect or sync card for Patreon and Boosty through Discord. |
| 86 | `maskKey(c)` | Helper used by this module. |

## `js/subscription/views/help-support.js`

| Line | Function | Purpose |
|---:|---|---|
| 58 | `notFound(what)` | Helper used by this module. |
| 59 | `emptyState(ic,title,sub)` | Helper used by this module. |

## `js/subscription/membership-journey.js`

| Function | Purpose |
|---|---|
| `membershipTier` / `membershipTierCards` | Map the four known tier names to decorative emblems and neutral tier previews; never determine access. |
| `profileHasEvilTheme` | Apply the Resident Evil Profile skin only when current active entitlements include that tier, independent of the chosen decorative frame. |
| `membershipProfileBanner` | Render the cropped tier banner image (`assets/profile-frames/tier-banner-*.png`) for active entitlements within signed-in Profile, with distinct admin, Free-override, unconnected, and connection-needs-attention states. |
| `availableProfileFrames` / `selectedProfileFrame` / `shiftProfileFrame` | Offer only the current verified membership tier's and lower-tier portrait frames; default to the current tier and persist the selected art per user in local browser storage. |
| `loadProfileFrameArt` / `renderProfileFrame` | Cache the original transparent PNGs and draw the selected portrait frame to a high-quality canvas at its displayed pixel size, avoiding CSS sprite downscale aliasing; CSS art remains a load/error fallback. |
| `sheetMembershipJourney` | Render guest sign-in/create-account with a locked provider preview and guest choice. |
| `openMembershipJourney` / `refreshMembershipJourney` | Open guest account entry and transition the sign-in form to access choices on success. |
| `updateMembershipWidget` | Keep the fixed account reopen control on guest reader routes only, hidden until session verification ends. |
| `maybeShowMembershipWelcome` | Show guest onboarding or one-time access choices after a fresh sign-in, outside recovery flows. |
| `showMembershipGuestNotice` | Explain guest limitations without blocking free reading. |
| `openMembershipSubscribe` | Open the styled subscription-choice dialog. |
| `sheetMembershipSubscribe` | Show four tier previews and configured Patreon/Boosty subscription choices. |

## `js/subscription/sheets.js`

| Line | Function | Purpose |
|---:|---|---|
| 6 | `openSheet(builder, opts)` | Opens the related modal, sheet, route, or external flow. |
| 17 | `closeSheet(silent)` | Closes the related modal, sheet, or transient UI. |
| 26 | `wallpaperSwatches(story)` | Builds thumbnail swatches for selecting wallpapers. |
| n/a | `readerPreferencesPanel()` | Builds the chapter-only page color, brightness, typography, width, and Dyslexia controls. |
| n/a | `openReaderPreferences()` | Opens the non-modal desktop rail or mobile bottom drawer without a scrim. |
| n/a | `refreshReaderPreferences()` | Refreshes control states while preserving the open preference surface. |
| n/a | `closeReaderPreferences()` | Closes Reader Preferences and restores the normal chapter layout. |
| n/a | `toggleReaderPreferences()` | Toggles the dedicated Reader Preferences surface from Aa controls. |
| 56 | `sheetReaderSettings()` | Compatibility builder that returns the dedicated Reader Preferences controls. |
| 78 | `sheetNotificationSettings()` | Builds the independent in-app, email, and browser chapter-alert preferences. |
| 90 | `sheetSiteSettings()` | Builds site appearance controls and exposes story backdrops only on relevant story surfaces. |
| 104 | `sheetSettings()` | Builds overall site appearance/backdrop and notification settings; it never dispatches reader controls. |
| 108 | `toggleRow(key,title,sub,on)` | Helper used by this module. |
| 110 | `sheetPersona()` | Builds or controls bottom-sheet/modal content. |
| 56 | `sheetSignup()` | Coordinates authentication/session behavior. |
| 61 | `sheetForgotPassword()` | Coordinates authentication/session behavior. |
| 65 | `sheetUpdatePassword()` | Persists changes to Supabase or updates local state. |
| 69 | `sheetLock(chId)` | Builds or controls bottom-sheet/modal content. |
| 82 | `sheetRedeem()` | Builds or controls bottom-sheet/modal content. |
| 86 | `sheetConnectPatreon()` | Builds or controls bottom-sheet/modal content. |
| n/a | `sheetConnectProvider()` | Offers enabled Patreon, Boosty and access-code actions plus Continue browsing. |
| n/a | `sheetConnectBoosty()` | Explains the Boosty-to-Discord role prerequisites and starts role verification. |
| 92 | `sheetContext()` | Builds or controls bottom-sheet/modal content. |
| 108 | `sheetParaComments(chId, p)` | Builds or controls bottom-sheet/modal content. |
| 114 | `sheetImage(fig, cap)` | Handles image preview/upload/storage URL behavior. |

## `js/subscription/events.js`

| Line | Function | Purpose |
|---:|---|---|
| 5 | `toggleFollow(id)` | Helper used by this module. |
| 6 | `setReaction(chId,k)` | Helper used by this module. |
| 7 | `toggleBookmark()` | Helper used by this module. |
| 8 | `toggleMarkRead()` | Helper used by this module. |
| 9 | `saveQuote()` | Persists changes to Supabase or updates local state. |
| 10 | `rememberReturn()` | Helper used by this module. |
| n/a | `repairReaderAssets()` | Removes only Cache Storage entries/service workers scoped to this reader and reloads through a unique URL without clearing auth or preferences. |
| 11 | `connectPatreonGo()` | Helper used by this module. |
| n/a | `openChapterAccess(chapterId)` | Rechecks connected membership before showing a gate, opens restored chapters automatically, and ignores late completions after dismissal/navigation/account change. |
| n/a | `connectBoostyDiscordGo()` | Signs the reader in when necessary, then starts Boosty subscriber-role verification through Discord OAuth. |
| 26 | `redeemKey(code)` | Helper used by this module. |
| 52 | `copyText(t)` | Helper used by this module. |
| n/a | `chapterDirectUrl(chapterId)` | Builds the canonical hash-route URL for a published chapter. |
| n/a | `shareChapterLink(chapterId)` | Uses the native share sheet when available and otherwise copies the direct chapter URL. |
| 67 | `openReaderNotification(id, chapterId, notificationUrl)` | Marks an alert read before opening its chapter or internal route. |
| 55 | `renderReaderOnly()` | Builds and returns or injects the HTML for this UI section. |
| n/a | `applyReaderPreferences()` | Applies reader color/brightness/typography variables and classes live without rebuilding chapter HTML. |
| n/a | `updateSiteThemeControls()` | Refreshes top-bar site-theme toggle icons and labels in place. |
| 64 | `updateReaderBar()` | Persists changes to Supabase or updates local state. |
| 68 | `afterRender()` | Builds and returns or injects the HTML for this UI section. |
| 75 | `setupReader()` | Helper used by this module. |
| 84 | `onScroll()` | Helper used by this module. |
| 105 | `goReaderChapter(dir)` | Handles chapter catalog, reader, or chapter form behavior. |
| 112 | `handleAttr(el, name, val)` | Handles a delegated event, route, or async workflow. |
| 115 | `delegate()` | Helper used by this module. |
| 193 | `renderHeaderless()` | Builds and returns or injects the HTML for this UI section. |
| 196 | `ensureQuoteFab(show)` | Helper used by this module. |
| 198 | `handleAct(act, el)` | Handles a delegated event, route, or async workflow. |

## `js/subscription/onboarding.js`

| Line | Function | Purpose |
|---:|---|---|
| 44 | `enabled()` | Checks whether reader guide walkthroughs are feature-enabled. |
| 47 | `dismissed()` | Reads local dismiss state for the reader guide. |
| 50 | `routeName()` | Determines the current route for contextual guide steps. |
| 53 | `visible(el)` | Checks whether a potential guide target is currently visible. |
| 58 | `stepsForRoute()` | Selects guide steps relevant to the current route. |
| 62 | `clear()` | Removes guide highlight and overlay UI. |
| 67 | `dismiss()` | Dismisses the guide and persists that choice locally. |
| 72 | `renderStep()` | Renders the current highlighted guide step. |
| 97 | `start()` | Starts the reader guide walkthrough. |
| 103 | `afterRender()` | Repositions/renders the guide after route rendering. |

## `js/subscription/views/studio-preview.js`

| Line | Function | Purpose |
|---:|---|---|
| 4 | `studioAdminRedirect(title, body)` | Helper used by this module. |

## `js/subscription/aether-app.js`

| Line | Function | Purpose |
|---:|---|---|
| n/a | `bootstrapReaderData()` | Bounds the startup auth wait, loads the library, and refreshes catalog access if delayed authentication recovers; guest onboarding waits until the auth promise settles. |
| 5 | `init()` | Initializes this module or application surface. |


## 2026-07-06 01:53 Asia/Kolkata - Standalone Writer route bridge

- `js/subscription/router.js` redirects `/studio/write` and `/studio/chapters` to `writer.html`; other `/studio/*` paths continue to send users toward Admin CMS.
- Admin-only reader chrome/account/home links now expose `writer.html` as a direct Writer entry point while preserving normal reader separation.


## 2026-07-07 00:00 Asia/Kolkata - Reader system-message rendering

- `js/subscription/backend.js` preserves saved Writer `div.sys-msg-box` blocks as `system` chapter blocks instead of flattening them into normal paragraphs.
- `js/subscription/views/story-reader.js` renders `system` blocks as `.reader-system-message`; `styles.css` carries the same SVG system screen border concept from Writer into the reader.

## 2026-07-08 01:08 Asia/Kolkata - Linked system caption dialog styling

- Standalone `writer.html` now marks Quill `sys-msg-box` blocks that contain hyperlinks with a caption variant so linked system dialogs render red in the editor while normal system dialogs remain blue.
- `js/subscription/backend.js` now tags parsed saved system-message blocks that contain links as `variant: "caption"`.
- `js/subscription/views/story-reader.js` renders linked system messages with `reader-system-caption`, and `styles.css` gives those linked/caption system dialogs a red treatment in the subscription reader.

## 2026-07-17 10:41 Asia/Kolkata - Structured system integration status

- The subscription reader does not load a persistent structured-system panel yet. The initial reader prototype was detached pending approval of the standalone SVG designs.
- `js/subscription/system-panel.js` and `js/system-core.js` are inactive implementation references, not runtime modules in `index.html`.
- Existing narrative system-message rendering remains unchanged while the new persistent widget is redesigned.

SiteSettings.publicRoot(base, pageUrl) validates a public deployment directory; SiteSettings.readerUrl(base, pageUrl, chapterId) builds encoded destination-reader links. Both remain unwired pending startup integration.

site-bootstrap.js (startup IIFE): resolve repository profile/pair, validate public root, publish normalized compatibility config and SITE_CONFIGURATION_STATUS before clients. No database operations.

## 2026-11-09 — Repository identity authority

applySiteSettings(rows): ignores DB identity keys, applies operational reader behavior and repository-derived title/meta; no source-brand missing-name fallback.

## 2026-11-09 — Repository appearance boundary

Repository profiles now own appearance.appBackgroundUrl (absolute HTTPS or empty), enableAppBackground, enableOrnateSystemDialog and ornateSystemDialogAfterChapter. Resolver validates and detaches these fields; missing profile appearance defaults to no ornate decoration. Existing source profile explicitly retains ornate cutoff 70. Bootstrap forwards appearance; config initializes from it and ignores DB appearance aliases. Story background/content upload workflows are unchanged. Admin disables appearance controls with repo-ownership labels; saveReaderBehavior updates only guides/external URL/provider note and preserves legacy/unknown stored values. Generic JSON editor explains ignored presentation values.

## 2026-11-09 — Neutral startup and destination reader links

chapterDirectUrl(chapterId) now targets configured publicBaseUrl via SiteSettings.readerUrl. Bootstrap also updates title/meta before network. Neutral static HTML no longer embeds source author branding.

## 2026-11-09 — Reader storage isolation foundation

getStore(): returns SiteStorage.local or in-memory fallback. SiteStorage.create(): scoped getItem/setItem/removeItem adapter with explicit non-destructive legacy import, removal tombstone and memory fallback. No account scoping yet.

## 2026-11-09 — Reader account-local state

readerStoreKey(): selects guest versus account-specific state key. switchReaderAccount(userId): flush old local state and hydrate destination account state. loadStore/saveStore use that key. Auth assignment paths invoke account switching; server access remains backend authority.

## 2026-11-09 — Stale reader notification/community guards

loadNotificationPreferences/saveNotificationPreferences/loadReaderNotifications and loadChapterCommunity/postChapterComment/saveChapterReaction capture requestStore/requestUserId and reject stale application. switchReaderAccount resets community commentsLoaded/reactionsLoaded. Server writes are not cancelled by these guards.

## 2026-11-09 — Library and gallery account response isolation

loadBackendLibrary(options): coalesces forced reload during loading and guards stale catalogs/errors before shared-data application. fetchGalleryVotes/submitGalleryVote: guard captured account/store; switchReaderAccount clears personal vote cache.

## 2026-11-09 — Tier-ID chapter presentation

chapterTierVisual(ch)/getLockTierClass(ch): use CONFIG.tierPresentation[ch.required_tier_id], neutral fallback without name matching. SiteSettings.resolve validates scoped tier color mappings and strips names/access fields.

## 2026-11-09 — Scoped topbar membership artwork

topbarTierBanner(P,checkingAccount): uses highest current entitlement tier_id and site-scoped artwork; unknown/other-profile IDs return null, allowing normal textual state. No name matching or duplicate registry. SiteSettings.resolve validates optional local banner paths.

## 2026-11-09 — Profile ID-based cosmetic eligibility

membershipTier(entitlement): ID-only scoped presentation lookup (changed from name argument). profileHasEvilTheme(): active mapped siteTheme cosmetic eligibility. membershipProfileBanner(): real tier label plus scoped ID artwork. availableProfileFrames(): mapped class check pending replacement of legacy frame-order registry.

## 2026-11-09 — Membership portability batch

loadPublicAccessTiers(): public active reader_access_tiers catalog, honest empty on failure. membershipTierCards(): real catalog labels and scoped decoration. availableProfileFrames()/selectedProfileFrame(): explicit mapped frameIds/defaultFrameId, not legacy tierIndex. PROFILE_FRAMES/PROFILE_FRAME_ART derive from normalized repository profileFrames; no hardcoded frame registry.

## 2026-11-09 — Generic audiences and trusted entitlement summaries

entitlementLevel(): maximum active backend tier_rank; no Archivist name matching. isAdmin(): trusted profile/app_metadata only, never user-editable user_metadata. No backend grant logic changed.

## 2026-11-09 — Source tool isolation and legacy access cleanup

chapterResolved(): backend catalog still authoritative; nonbackend paid rows without explicit positive required_tier_rank cannot infer access from names. Persona display scaffold no longer contains fabricated dates or Archivist display label.

## 2026-11-09 — Scoped story decoration and neutral author defaults

renderBlocks(blocks,chId,chapter): source ornate design now requires site-scoped story-ID allowlist plus enabled flag/cutoff. SiteSettings.resolve validates/clones appearance.ornateStoryIds.

## 2026-11-09 — Library selection and auth return boundaries

SiteSettings.selectLibrary(stories,settings): resolves primary/featured IDs against actual catalog. SiteSettings.authReturnUrl(base,pageUrl): safe same-origin reader callback URL without route/query/token. authRedirectUrl/subscriptionRedirectTo consume it. loadBackendLibrary clears stale primary/featured slugs on empty/error.

## 2026-11-09 — Chapter guards and offline deployment gates

refreshBackendChapterAccess/loadReaderChapterFromBackend also guard captured store identity. Secure text uses contentRevision; auth account reset invalidates revision and clears loading. New offline script checks reviewed public config without printing keys or contacting backend.

## 2026-11-09 — Continuation recovery and deployment audit

switchReaderAccount(): recent allowlisted provider continuation transferred once from guest, never private state. signInWithGoogle stores pendingAuthActionAt; differing-user initial/token events use full account reset.

## 2026-11-09 — Neutral setup recovery and provider-aware guidance

providerSyncCopy(): plain supported-provider help text from actual feature gates, neutral when none. Reader getSupabase/init now require validated bootstrap status; HTML guard recovers independently of settings/bootstrap resource loading. Membership subscribe/wrong-account copy filters disabled providers.

## 2026-11-09 — Local identity CSS and cosmetic preference migration

SiteSettings.resolve validates optional stylesheets; bootstrap schedules CSS after DOM parsing with base fallback. switchReaderAccount preserves allowlisted source guest appearance for a new account record only; no private guest fields copied.

## 2026-11-09 — Story appearance ownership completed

colorPair(row,index): repo storyPresentation accent/accent2 or shared palette, not legacy DB theme_color/secondary_color. Resolver validates supported story styles and strips content fields.

## 2026-11-09 — Frontend key and Admin auth callback audit fixes

SiteSettings.publicKeyAllowed(value): public frontend key shape/legacy anon-role screening; backend validates actual credentials. Bootstrap invalid_public_key stops unconfigured connection/branding.
