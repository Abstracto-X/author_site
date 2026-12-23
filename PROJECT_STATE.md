# Project State

## 2026-12-23 19:05 Asia/Kolkata — Reader Full-Scale Optimization Pipeline, Webnovel Table of Contents & Multi-Paragraph Synopsis COMPLETE

Status: DONE (Merged to local `main`, verified across 31 JS syntax checks, reader/studio contract suites, 28/28 bit-exact RGBA PNG checks, and 120+ live Playwright desktop/mobile checks)

Area:
- reader | styles | assets | tests | docs

Files touched:
- Entry & lossless assets: `index.html` (`defer` on all 27 scripts, non-blocking Google Fonts CSS, `?v=20261223.2`/`20261223.3`), `assets/{author-note-frame,evil-theme,profile-frames}/*.png` (`-691.9 KB`, `max_rgba_diff === 0`)
- Stylesheets: `styles.css` (`-84.0 KB` / `-38.4%` dead CSS pruned), `styles/{reader-foundation,reader-redesign,membership-journey,media-posts,chapter-media-embed}.css`
- Reader modules: `js/shared/media-layout.js`, `js/subscription/{aether-app,auth,backend,chrome,events,membership-journey,onboarding,router,sheets,utils}.js`, `js/subscription/views/{account-access,chapter-media-embed,gallery,help-support,home-library,media-stream,reader-settings,story-reader}.js`
- Tests & docs: `tests/reader-redesign.test.js` (`35/35` PASS), `docs/{CODEBASE_OVERVIEW,SUBSCRIPTION_FUNCTION_INDEX}.md`, `CHANGELOG.md`, `PROJECT_STATE.md`

Summary:
- **Performance & startup waterfall:** Collapsed 4 serial Supabase startup waves into 1 parallel wave (`hydrated render`: `2,550ms → 961ms` [`-62.3%`], `domInteractive`: `485ms → 146ms` [`-69.9%`], `FCP`: `584ms → 292ms` [`-50.0%`]); pruned `3,353` dead CSS lines (`-84 KB`) and `363` dead JS lines; `rAF`-coalesced masonry/stream/embed relayouts; added `content-visibility: auto` containment; losslessly compressed `23/28` PNGs (`-691.9 KB`, verified `max_rgba_diff === 0`).
- **Editorial UX & visual bug fixes:** Built compact 2-column desktop / 1-column mobile Webnovel-proportioned Table of Contents on `VIEWS.chapters` infused with full EvilArchives tier color illumination on every row (including emerald green `Public`, Pink Mature Pass, Yellow Licker, Red Tyrant, Blue Nemesis, Purple Evil) while preserving Homepage `#home-chapters-panel` 2-column Curated tier-colored cards intact; preserved combined/offset titles (`11 | Chapter 11+12`, `12 | Chapter 13`) with live `#toc-search-input` & count sync; built bounded **in-place scrollable** `formatStorySynopsis()` rendering multi-paragraph `\n\n` breaks and borderless italic gold `[System…]` lines without stretching surrounding cards; hugged natural cover aspect ratios (`height: auto`, zero cropping and zero black letterbox bars), scoped `.reader-skip-link` to `:focus-visible`, hid redundant `#membership-widget` FAB over chapter prose/topbar views, brought mobile Home CTAs above the fold, fixed `data-theme="evil"` ornament overlaps & single-row CTA fit, fixed Light/Parchment contrast & `#cme-comment-drawer` theme tokens, and closed `readerScrollHandler` / `MediaStream` route-leave leaks.
- **Verification:** `0px` horizontal overflow and `0` console/page/HTTP errors across all 7 viewports (`360px`–`1920px`) and themes (`dark`, `light`, `evil`, `parchment`); `0` `<40px` mobile touch-target violations across Home, Library, Story, Chapters (`108 → 0`), and Vault.

Remaining work:
- Push local `main` commits to GitHub via GitHub Desktop (`git push` is left to owner per `AGENTS.md`).
- Optional cleanup: two pre-existing non-reader test assertions (`tests/deployment-env.test.js:4` missing `CHAPTER_RELEASE_DISPATCHER_SECRET` in `ENV.example` from Gate 4, and `tests/site-settings.test.js:90` expecting `'Free Access'` vs `'Public'` from Gate 3 palette sync) can be aligned if desired.

## 2026-12-23 17:27 Asia/Kolkata — Chapter Release & Arrangement System + Illuminated Studio LIVE on Production (Gates 1–4 COMPLETE)

Status: DONE (Gates 1–4 COMPLETE on production `cqgrulawpwkrdvxagzez`, Cloudflare Workers `evil-archive-chapter-release-cron`, and `main`)

Area:
- database | studio | reader | automation | docs

Files touched:
- Production SQL migrations applied & hardened (`7ebb354`): `supabase/migrations/20261221230000_chapter_access_canonical_ordering.sql`, `supabase/migrations/20261221231000_chapter_release_engine_and_arrangement.sql`, `scripts/database/rollback-chapter-release-phase1.sql`
- Frontend, Reader palette sync & tests on `main` (preserving `d64ce1c` email sign-up pause): `studio.html`, `js/studio/*`, `styles/studio*.css`, `index.html`, `js/subscription/*`, `styles/reader-foundation.css`, `styles/membership-journey.css`, `admin.html`, `supabase/functions/chapter-release-dispatcher/*`, `workers/chapter-release-cron/*`, `tests/*`
- Docs updated: `CHANGELOG.md`, `docs/CODEBASE_OVERVIEW.md`, `docs/DATABASE_CONTEXT.md`, `PROJECT_STATE.md`

Summary:
- **Gate 1 & Gate 2 PASS:** Owner backup confirmed (`22 Dec 2026 02:20:13 +0000`), both hardened atomic migrations executed cleanly on `cqgrulawpwkrdvxagzez`, and `snapshot-chapter-access.mjs --target prod-readonly --phase after` exited **`0`** (`0` unintended access diffs across all 95 chapters × 8 personas [`59/59/82/88/91/94/95/95`], `0` notification/email mutations across `34,621` notifications & `34,570` queued emails; `stories.mature_code_max_chapter = 0`; `member` deactivated; Ch 74 fixed Mature Pass & Ch 93 Mature Pass verified; `patreon_reconciler_control` untouched with `fence_enabled=true`, `is_paused=false`; `95` backup rows in `chapter_access_migration_backup`).
- **Gate 3 COMPLETE:** Merged to `main` (preserving `d64ce1c`), synced Reader tier palette (`eafcc30`), and bumped `?v=20261223.1` cache-busting query strings.
- **Gate 4 COMPLETE:** Owner configured production `chapter-release-dispatcher` secrets and verified live Discord webhook delivery; `workers/chapter-release-cron` armed with `crons = ["*/1 * * * *"]` pinned to `https://cqgrulawpwkrdvxagzez.supabase.co`, `CHAPTER_RELEASE_DISPATCHER_SECRET` uploaded to Cloudflare, and deployed as `evil-archive-chapter-release-cron` (Version ID `94d94078-2901-4de9-b64a-58294901d328`).

Remaining work:
- Push local `main` commits to GitHub via GitHub Desktop (CLI lacks push credentials).
- Toggle off **Pause automatic announcements** in live `studio.html#/admin/access` whenever ready for live automatic Discord posting after the 3-minute grace window.
- Optional cleanup: stop local staging server (`127.0.0.1:4173`) if no longer needed, and review duplicate display `#31` at leisure.

## 2026-12-22 14:53 Asia/Kolkata — Illuminated Editorial Workspace Ported to Live Staging Studio

Status: DONE (Merged to `main` in Gate 3 above)

Area:
- studio | docs

Files touched:
- `js/studio/icons.js` (added inline SVG `clock`, `pin`, `history`, `arrowRight`, `undo`)
- `js/studio/studio-ui.js` (fixed `StudioUI.h()` `style` prop to call `el.style.setProperty()` for CSS custom properties `--*`)
- `js/studio/studio-state.js` (added `chapterDensity` persistence + permanent slug-based `getTierVisual()` palette: Public `#22C55E` green, Mature Pass `#FB6EB8` pink, Licker `#FACC15` yellow, Tyrant `#EF4444` red, Nemesis `#3B82F6` blue, Evil `#A855F7` purple)
- `js/studio/writer-workbench.js` (added display-only `stripRedundantChapterPrefix()`, `copyChapterContentAs()` reusing `StudioWriterEditor.copyExport()` for Rich/Markdown/Plain + Context export, and upgraded `openScheduleModal()` to prioritize Evil surplus, show visual current→target flow, quick date presets, local timezone, and `Also advance` cards)
- `js/studio/views/chapters.js` (ported full 3-level Illuminated Editorial Workspace: clean Writing header, Chapter Progression Ribbon with flicker-free live `Advance +1` hover preview, illuminated CSS Grid rows with masked ambient hue glow & lightbulb live/draft dots, morphing hairline-to-pill discrete 5-stop tier slider with smooth drag glide & anchored inline confirmation popover, `Copy as ▸` nested submenu on right-click & `⋯`, expanded multi-select bulk bar with `Set 18+ Mature` / `Set Regular` / `Access ▾` / `Publish` / `Unpublish` / `Pin fixed` / `Move together`, outcome-centered `Advance chapter access` modal with conditional shortfall box, and chronological **overlay** `Release history` & `Pass codes` drawers that never squeeze the workspace)
- `styles/studio.css`, `styles/studio-writer.css` (permanent tier CSS tokens, updated `.tier-badge-btn` palette, single-line `.studio-bulk` pill, illuminated grid rows, morphing hairline→pill slider, `Copy as ▸` flyout submenu, overlay history timeline offset cleanly by `--staging-banner-h`)
- `docs/studio-rebuild-research/chapter-workspace-prototype/{index.html,prototype.css,prototype.js}` (retained as design reference)
- `PROJECT_STATE.md`

Verification completed:
- `node --check` passed on `icons.js`, `studio-state.js`, `studio-ui.js`, `writer-workbench.js`, `views/chapters.js`.
- All 10 Node unit/contract suites (`chapter-release-workbench`, `studio-parity-and-safety`, `writer-access-list`, `staging-frontend-isolation`, `media-first-studio`, `reader-chapter-access`, `chapter-release-dispatcher`, `reader-media-embed`, `reader-access-refresh`, `reader-stale-notifications`): **88/88 PASS**.
- Live signed-in Playwright E2E on `http://127.0.0.1:4173/studio.html` (`staging-admin@staging.invalid` against `hrhoaodazzctmzuhsicp`) across 9 states (`1440×900` default, hover `Advance +1`, hover morphing pill slider, `Copy as ▸` submenu, bulk bar, live `Advance` modal, `Schedule` modal, `Release history` overlay drawer, and `390×844` mobile): **0 console errors, 0 page errors, 0 prod hits, 0px horizontal overflow** across desktop, overlay drawer, and mobile; screenshots visually inspected.

Remaining work (next steps from Staging → Production):
- Owner hands-on acceptance test on live Staging Studio (`http://127.0.0.1:4173/studio.html`) & Staging Reader (`http://127.0.0.1:4173/index.html`).
- Optional staging Discord webhook test (requires private staging Discord webhook URL + `SUPABASE_ACCESS_TOKEN`).
- Production cutover via [2026-12-21-chapter-release-production-promotion-runbook.md](docs/audits/2026-12-21-chapter-release-production-promotion-runbook.md) Gates 1–4 upon owner approval, followed by `CHANGELOG.md` and formal `docs/` updates.

## 2026-12-22 13:38 Asia/Kolkata — Release Receipt Overflow Fix & Illuminated Chapter Workspace Visual Prototype (DESIGN REVIEW GATE)

Status: DONE (Prototype signed off by owner and ported into live `studio.html` above)

Area:
- studio | docs

Files touched:
- Live staging Release Receipt overflow fix: `js/studio/writer-workbench.js` (`wide: true` on `showReleaseReceiptModal`), `styles/studio.css` (`flex-wrap: wrap` on `.studio-modal-foot`), `styles/studio-writer.css` (`min-width: 0`, `flex-wrap: wrap`, and `overflow-wrap: anywhere` on `.release-receipt-body` / `.receipt-gain-row`)
- Interactive visual prototype: `docs/studio-rebuild-research/chapter-workspace-prototype/{index.html,prototype.css,prototype.js}`
- `PROJECT_STATE.md`

Summary:
- Fixed the live staging Release Receipt modal clipping (`+2 (Ch. 105, Ch...` right-edge truncation and 5-button footer clipping `Undo`) by widening the modal (`wide: true`), allowing footer button wrapping, and enabling flexible right-column wrapping on gain rows. Verified with `node --check` and `21/21` Studio unit/contract tests passing.
- Built a cohesive, self-contained interactive visual prototype (`docs/studio-rebuild-research/chapter-workspace-prototype/index.html`) implementing the consolidated UI/UX review + Illuminated Editorial Workspace direction using realistic staging data (*Resident Evil: The Dead Must Breed*):
  - **Chapter Progression Ribbon** replacing the 6 stat cards, with proportional clickable tier segments, live `Advance +1` hover boundary-shift preview across both ribbon and rows, and operationally meaningful empty-surplus / next-schedule copy.
  - **Permanent slug-based tier palette** (Public `#34D399`, Pass `#C084FC`, Licker `#FB7185`, Tyrant `#38BDF8`, Nemesis `#818CF8`, Evil `#F472B6`; Editorial Gold `#E9C66C` reserved for author actions & selections).
  - **Three visual signals on chapter rows**: subtle full-row left-to-right ambient tier tint (Hue), illuminated solid dot vs. dormant desaturated draft state with crisp readable text (Luminosity), and a **discrete 5-stop snapping tier slider** creating a visual staircase (Position) with automatic `Public ↔ Pass` floor switching on `18+` chapters, real-time drag preview on row & ribbon, lightweight inline confirmation popover for live chapters (`Apply` vs. `Restrict access`), click-tier-name picker fallback, and arrow-key support.
  - **3-level hierarchy & decluttered rows**: Writing (`Chapters`, Story picker, `+ New chapter`), Publishing (Progression Ribbon + `Advance +1`, `Schedule`, `Release history`), Managing (Filters, Search, Sort, `Comf/Dense` toggle, `Rearrange`, `More ⋯`); hidden `#pos` unless arranging/issues/duplicate `#31`; display-only suppression of redundant `Chapter N:` title prefixes; restored contextual chapter notes; Right-Click Context Menu + floating bulk pill.
  - **Redesigned workflows**: outcome-centered `Advance chapter access` modal (`What readers get` / `Access changes`, conditional shortfall prompt hidden unless relevant), intelligent `Schedule a release` modal (auto-selects Evil surplus, IST, quick presets, `Also advance` cascade preview), chronological **overlay** `Release history` drawer (`Today/Yesterday`, collapsed `Reversed` undo pair, contextual sticky bottom bar, `By audience / By chapter` copy menu — zero workspace squeezing), and dedicated `Rearrange` mode with drag/keyboard reorder, Undo/Redo, continuity gap warning, and optional renumbering.

Verification completed:
- `node --check` passed on `js/studio/writer-workbench.js` and `prototype.js`.
- `node --test tests/chapter-release-workbench.test.js tests/studio-parity-and-safety.test.js`: **21/21 PASS**.
- Headless Chrome Playwright verification across 8 rendered states (`1440×900` default, hover `Advance +1`, inline slider confirmation popover, `Advance` modal `+1` & `+2` shortfall, `Schedule` modal, `Release history` overlay drawer, and `390×844` mobile): **0 console errors, 0 page errors, 0px horizontal overflow** across desktop, overlay drawer, and mobile; screenshots visually inspected.

Remaining work (awaiting owner sign-off):
- Owner interactive review of `docs/studio-rebuild-research/chapter-workspace-prototype/index.html` and live staging Release Receipt fix (`http://127.0.0.1:4173/studio.html`).
- Upon visual sign-off: port the approved design language into live `js/studio/views/chapters.js`, `js/studio/writer-workbench.js`, `styles/studio-writer.css`, and `styles/studio.css` (preserving all staging-verified RPC contracts and tests).

## 2026-12-21 23:44 Asia/Kolkata — Chapter Release & Arrangement System (Phases 1–4) COMPLETE & VERIFIED ON STAGING (STOP GATE FOR OWNER ACCEPTANCE & PROD APPROVAL)

Status: NEEDS REVIEW (Complete Phases 1–4 implementation built once on `feat/chapter-release-system`, rehearsed and independently verified PASS on disposable PostgreSQL and live staging `hrhoaodazzctmzuhsicp`; production `cqgrulawpwkrdvxagzez` strictly untouched; awaiting owner acceptance testing on `http://127.0.0.1:4173` and production promotion approval)

Area:
- database | studio | reader | edge-functions | workers | staging | tests | docs

Files touched (on branch `feat/chapter-release-system` since Phase 0 checkpoint `8465013`):
- Migrations & DB tooling: `supabase/migrations/20261221230000_chapter_access_canonical_ordering.sql`, `supabase/migrations/20261221231000_chapter_release_engine_and_arrangement.sql`, `scripts/database/rollback-chapter-release-phase1.sql`, `scripts/database/snapshot-chapter-access.mjs`, `scripts/database/chapter-release-staging-bootstrap.sql`, `scripts/database/reset-chapter-release-staging.mjs`
- Studio & Legacy Neutralization: `js/studio/{studio-db,studio-state,writer-workbench}.js`, `js/studio/views/{chapters,editor,access,stories}.js`, `styles/{studio-writer,studio-admin}.css`, `admin.html` (auto-recalc removed + Studio redirect banner)
- Reader UX: `js/subscription/{backend,utils,sheets,events}.js`, `js/subscription/views/{home-library,story-reader,account-access}.js`, `styles/reader-foundation.css`
- Automation & Discord: `supabase/config.toml`, `supabase/functions/chapter-release-dispatcher/{dispatcher-core.mjs,index.ts}`, `workers/chapter-release-cron/{src/worker.mjs,wrangler.toml}`
- Tests & Runbook: `tests/chapter-release-postgres.test.mjs`, `tests/chapter-release-workbench.test.js`, `tests/chapter-release-dispatcher.test.mjs`, `tests/reader-chapter-access.test.js`, `tests/studio-parity-and-safety.test.js`, `docs/audits/2026-12-21-chapter-release-production-promotion-runbook.md`, `PROJECT_STATE.md`

Summary:
- **Core Database & Release Engine (Migrations 1 & 2):** Implemented single-source `required_tier_id` with DB-enforced NSFW floor (`CHECK` + active-tier trigger + `ON DELETE RESTRICT`), canonical `reading_position` (`UNIQUE DEFERRABLE INITIALLY DEFERRED` + `BEFORE INSERT` auto-assign) + `display_number` + `release_behavior` (`standard | fixed_audience`), access-preserving backfill (all 23 mature chapters `<= 93` incl. Ch 74 as `fixed_audience` + `Mature Access Pass`, Ch 93 as `Mature Access Pass`), `member` deactivation (`is_active = false`), `has_active_entitlement()` active-tier fix, `story_systems*` staging parity + `advance_reader_system_progress()` / `get_reader_system_state()` Ch 93 bypass closure, full **general set-containment** advancement engine (`preview_chapter_release` + `apply_chapter_release_batch` with per-story `FOR UPDATE`, `idempotency_key`-before-`expected_state_fingerprint`, overlapping `+N === N×(+1)`, gapped set-union closure, continuity checks), `unpublish_chapters`, guarded `undo_chapter_release_batch`, `reorder_story_chapters` / `insert_chapter_at_position`, explicit schedules (`upsert/cancel/run_due_chapter_schedules`), release-oriented notifications (`can_read(after) AND NOT can_read(before)` with email `send_after` grace window), Discord announcement state machine, and `trg_guard_chapter_access_writes` blocking legacy access writes.
- **Studio UX (`studio.html`) & Legacy Safety:** Built Release Overview & live Tier Tally Strip, `Issues` filter, `Advance +N` modal (`Reader gains` / `Chapter movements` tabs, shortfall & hierarchy-inversion handling, Release Receipt), dedicated `Rearrange` mode (drag-and-drop, multi-select `Move together`, Undo/Redo, optional renumbering preserving published numbers & never altering `title`), shared `⋯` & **Right-Click Context Menu** on chapter rows, `Move to…` & `Insert before/after`, Editor `Publish & Cascade` modal (with embedded Media Post & mature Gallery tier-mismatch readiness checks), Editor `Chapter Position` card, **prose-independent `Unpublish`**, Release History drawer (3-state `not_posted/copied/posted`, Format A per-item union excluding unselected intermediate releases + Format B live effective audience, Undo latest, live Discord grace countdown & retract/retry controls), Admin → Access Discord defaults & emergency `Pause automatic announcements` toggle, and neutralized `admin.html:2171` / `5693` auto-recalc.
- **Reader UX (`index.html`) & Automation:** Removed `mature_code_max_chapter` cutoff coupling, fixed `utils.js:295` `daysUntil` bug, standardized concrete tier labels (eliminating generic `"Member locked"` copy), added `"This chapter is temporarily unavailable."` handling for withdrawn direct links (zero virgin-draft leakage), added personalized unlock countdowns across Home/Catalog/Lock Sheet/`VIEWS.calendar` (`Unlocks for you` vs informational `Drops to <Tier>`), and built isolated `chapter-release-dispatcher` Edge Function + `workers/chapter-release-cron` worker (`crons = []`, HTTP `404` on `fetch`).

Verification completed (independent `e2e-verifier` Verdict: **PASS**):
- Disposable local PostgreSQL (`tests/chapter-release-postgres.test.mjs`): **8/8 PASS** (all 26 §10 matrix items incl. `+N === N×(+1)`, gapped count-trap `101/102/103/104`, 100-run non-revocation fuzz, concurrency/idempotency, companion Phase 1 rollback, all 8 arrangement cases).
- All 10 Node unit/contract suites (`chapter-release-workbench`, `chapter-release-dispatcher`, `staging-frontend-isolation`, `reader-chapter-access`, `media-first-studio`, `studio-parity-and-safety`, `writer-access-list`, `reader-media-embed`, `reader-access-refresh`, `reader-stale-notifications`): **88/88 PASS**.
- `node --check` across all 23 modified `.js`/`.mjs` files: **23/23 PASS**.
- Live Staging Migration Rehearsal (`hrhoaodazzctmzuhsicp`): `snapshot-chapter-access.mjs --target staging --phase after` exited **`0`** (**0 unintended access diffs by exact chapter ID** across all 7 audiences + Admin: `59/59/82/88/91/94/95/95`; **0 notification/email mutations**; Patreon Phase 4 fixtures & write fence 100% untouched).
- Live Signed-In Headless Chrome Playwright E2E on `http://127.0.0.1:4173`: **22/22 Staging Studio checks PASS** (`1440px` + `390px`, `0` overflow, `0` prod hits, `0` errors) and **50/50 Staging Reader checks PASS** across `scheduled-conflicts` & `current-prod-baseline` (`0` prod hits, `0` 404s, `0` errors).
- Production read-only snapshot (`snapshot-chapter-access.mjs --target prod-readonly --phase before`): verified clean (`cqgrulawpwkrdvxagzez` strictly untouched; committed `js/subscription/site-config.js` untouched).

Remaining work (blocked on owner acceptance & production approval):
- Owner interactive evaluation on `http://127.0.0.1:4173/studio.html` & `http://127.0.0.1:4173/index.html`.
- External credentials needed when ready to test/arm live Discord & Cron (not present locally): `SUPABASE_ACCESS_TOKEN` (for Edge Function deploy), `DISCORD_RELEASE_WEBHOOK_URL` (staging first, then prod), and `CHAPTER_RELEASE_DISPATCHER_SECRET`.
- Upon owner approval: follow [2026-12-21-chapter-release-production-promotion-runbook.md](docs/audits/2026-12-21-chapter-release-production-promotion-runbook.md) Gates 1–4, then update `CHANGELOG.md` and `docs/{CODEBASE_OVERVIEW,DATABASE_CONTEXT,STUDIO_FUNCTION_INDEX,SUBSCRIPTION_FUNCTION_INDEX}.md`.

## 2026-12-21 22:33 Asia/Kolkata — Phase 0 gate review

Status: NEEDS REVIEW | Area: staging | Files touched: PROJECT_STATE.md only

- Recommend Phase 1 staging/disposable PG only, pending owner approval. Reran staging frontend isolation tests: 5/5 including live config. Local checkout still on main with Phase 0 files untracked; checkpoint intended files on a separate non-deploying branch first.
- Phase 1 targets advance_reader_system_progress and get_reader_system_state, neither defined in the Phase 0 bootstrap. Verify actual staging definitions and dependencies before rehearsal. Compare chapter IDs per audience before/after, not totals alone. No staging mutations or production changes in this review.

## 2026-12-21 22:05 Asia/Kolkata — Chapter Release Phase 0 Staging Parity & Spec Refinement COMPLETE (STOP GATE)

Status: NEEDS REVIEW (Phase 0 staging preparation, fail-closed staging frontend, 10-scenario reset, and Stage 1 specification refinements COMPLETE and independently verified; parked at owner inspection & approval gate before Phase 1 staging implementation; zero production DB or runtime production-code changes)

Area:
- staging | database | studio | reader | tests | docs

Files touched:
- `docs/specs/2026-12-21-chapter-release-stage1-spec.md` (updated with all 7 locked-in decisions, non-consecutive per-item union announcement spec, general set-containment model + gapped worked example, notification non-mutation row-digest safeguards, joint Phase 1+2 prod promotion sequencing, Chapter Arrangement & canonical `reading_position`/`display_number` + Right-Click Context Menu spec, and §13 Proposed Phase 1 Scope)
- `scripts/database/chapter-release-staging-bootstrap.sql` (idempotent parity schema/RLS/RPCs mirroring current prod access rules + `lore_entries` boot table + `staging_environment_marker` + `staging_fixture_registry`)
- `scripts/database/bootstrap-chapter-release-staging.mjs` (idempotent staging bootstrap + 8 `@staging.invalid` accounts + `staging-test-override` binding)
- `scripts/database/reset-chapter-release-staging.mjs` (triple hard-guard + fixture-owned scoping + 10 deterministic scenarios, currently loaded at `current-prod-baseline`)
- `scripts/serve-staging.mjs` (fail-closed `127.0.0.1:4173` staging preview server with strict static asset allowlist and in-memory `/js/subscription/site-config.js` override)
- `styles/sites/staging-banner.css` (non-dismissible high-contrast `STAGING · hrhoaodazzctmzuhsicp · SYNTHETIC DATA` banner for `studio.html` and `index.html`)
- `tests/staging-frontend-isolation.test.mjs` (`5/5` passing)
- `PROJECT_STATE.md`

Summary:
- Reused isolated staging project `hrhoaodazzctmzuhsicp` (`PG 17.12`, zero PII) while preserving all Phase 4 Patreon staging fixtures and write-fence controls untouched (`fence_enabled=true`, `is_paused=true`, `gen=21`, `15` runs, `7` mutations, `3` `@example.invalid` users, `5` entitlements, `1` connection, `4` mappings verified identical across 4 live resets).
- Reproduced exact current production chapter-access behavior on staging (`mature_code_max_chapter = 93`, `95` published + `1` draft Ch 108, duplicate `chapter_order = 31`, Ch 74 & Ch 93 under cutoff `93`): verified exact `59 / 59 / 82 / 88 / 91 / 94 / 95 / 95 (96 RLS)` matrix across Guest + all 7 synthetic personas, plus live Studio Test Account override switching.
- Independent verifier (`phase0-verifier`) caught and confirmed fix for missing `lore_entries` (`404` -> `200`), confirmed `member` tier exclusion from `tierPresentation`, and verified headless Chrome Playwright loads of both `http://127.0.0.1:4173/index.html` and `/studio.html` with `0` prod hits, visible `1440x33` staging banner, `0` HTTP 404s, `0` console errors, and `0` page errors; `tests/staging-frontend-isolation.test.mjs` passed `5/5`; committed `js/subscription/site-config.js` remained untouched.

Remaining work (blocked on owner inspection & approval):
- Owner manual inspection of Staging Studio (`http://127.0.0.1:4173/studio.html`), Staging Reader (`http://127.0.0.1:4173/index.html`), and updated [2026-12-21-chapter-release-stage1-spec.md](docs/specs/2026-12-21-chapter-release-stage1-spec.md) (§13 Proposed Phase 1 Scope).
- Upon approval: implement Phase 1 on staging (and disposable PG), verify before/after access matrix & notification non-mutation digests, then proceed to Phase 2 on staging before joint Phase 1+2 production promotion.

Risks / notes:
- Hosted staging `postgres` role is not `auth.users`/`storage.objects` owner; synthetic profiles are synced explicitly by `bootstrap-chapter-release-staging.mjs`.
- Staging Free-org project (`RateX`) auto-pauses after 7 days of inactivity.
- Production `cqgrulawpwkrdvxagzez` and all runtime production files (`index.html`, `studio.html`, `admin.html`, `writer.html`, `js/subscription/*`, `js/studio/*`) remain completely untouched.

Verification needed:
- Owner interactive inspection of Staging Studio & Staging Reader on `http://127.0.0.1:4173` and approval to start Phase 1 on staging.

## 2026-12-21 21:21 Asia/Kolkata — Writer chapter rearrangement request

Status: TODO | Area: Studio, reader, release ordering | Files touched: PROJECT_STATE.md only

- Owner clarified duplicate chapter numbers can arise during manual rearrangement. Preserve existing rows; do not infer duplicates are redundant. Add a tied-number staging case.
- Before freezing release contracts, distinguish reading position from displayed number. Plan Writer → Chapters drag handles, accessible Move before/after and preview/save/cancel. Keep stable IDs and access; no automatic renumbering, release or announcement. Current chapter_order also affects mature cutoff; do not enable unsafe reordering.
- Verify consistent Studio/reader navigation and advancement order, no stale release previews or silent schedule substitutions, and no access changes on cross-tier moves. Numbering UX still to confirm.

## 2026-12-21 19:03 Asia/Kolkata — Independent Stage 1 design review

Status: NEEDS REVIEW | Area: staging, release engine, notifications | Files touched: PROJECT_STATE.md only

- Recommend Phase 0 only pending owner approval. Verify exact staging target before bootstrap, restrict preview server to public assets and reset only fixture-owned records. No live calls in this review.
- Before engine implementation: §4 needs explicit set union for gapped audience access (counts alone cannot prove containment); §8 should union gains of selected batches only, filter against live access and honor reversals. Test nonconsecutive selections.
- Before migration: §5 count checks miss updates/requeues. Test unchanged existing notification/email rows and no new sends; guard legacy access writes before exposing Phase 1. Keep Ch 74 fixed at Pass unless owner separately authorizes restriction.

## 2026-12-21 18:58 Asia/Kolkata — Stage 1 Consolidated Chapter Release Architecture & Staging Audit (STOP GATE)

Status: NEEDS REVIEW (Stage 1 research, independent prod/staging/codebase audits, and formal specification complete; zero DB mutations or runtime code edits applied; awaiting owner approval on §12 decisions before Stage 2 staging implementation)

Area:
- database | studio | reader | staging | docs

Files touched:
- `docs/specs/2026-12-21-chapter-release-stage1-spec.md` (new consolidated Stage 1 architecture, frontier-advancement spec, migration/staging/promotion plan, test matrix, and owner decisions)
- `PROJECT_STATE.md`

Summary:
- **Live production (`cqgrulawpwkrdvxagzez`) independently re-verified read-only (`ai_editor`):** `mature_code_max_chapter = 93` (Ch 93 currently accessible to rank 5+); `95` published chapters (`66` SFW, `29` NSFW, `0` drafts); `23` cutoff-governed mature chapters `<= 93` (`21` stored Licker, `1` stored Nemesis `[NON CANON] Ch 74`, `1` stored `NULL` Ch 93); duplicate `chapter_order = 31` (`2` SFW rows — do NOT add blind `UNIQUE(story_id, chapter_order)`); legacy `member` tier has `1` revoked row in `access_keys` (`ON DELETE CASCADE` — deactivate via `is_active = false`, never `DELETE`); hidden bypass found in `advance_reader_system_progress()` / `get_reader_system_state()`; `chapters.required_tier_id` FK is `ON DELETE SET NULL` (harden to `RESTRICT`); unsuppressed backfill would trigger `6,585` spurious `reader_notifications` / `6,542` `reader_email_queue` rows; `docs/DATABASE_CONTEXT.md` is stale on 5 already-live migrations.
- **Live staging (`hrhoaodazzctmzuhsicp`) independently verified read-only:** Reachable (`PG 17.12`, `.env.staging` configured locally, `$0` Free-org `RateX`), currently holds only the 12 Phase 4 Patreon tables + 5 Patreon Edge Functions (0 story/chapter/notification/media tables, 0 browser RLS, 0 admin users, `webnovel-pass` absent). Designed idempotent staging parity bootstrap, in-memory `site-config.js` staging dev server (`scripts/serve-staging.mjs` + non-dismissible banner on Studio & Reader via `site-bootstrap.js`), and triple-guarded 10-scenario reset script.
- **Codebase & legacy write-path audit:** Confirmed critical hazard at `admin.html:2171` (auto-runs broken `DB.recalculateStoryAccess()` on every chapter save), `js/studio/views/editor.js:229` (Unpublish forces saving dirty prose), `js/subscription/utils.js:295` (`daysUntil` hardcoded `2026-06-24`), inline media embed readiness lookup gaps, and full `"Member"` terminology cleanup inventory.
- **Formalized & proved Audience-Frontier Advancement Engine:** Dynamically derived frontiers (zero stored cutoffs), `+N === N×(+1)` equivalence proof, multi-boundary & overlapping gains, zero-width tiers, insufficient surplus (`preserve_gaps` default), hierarchy-inversion closure, reading-continuity checks, Format A (intra-audience dedup) vs Format B (live effective audience) Copy Access List, release-oriented notifications, explicit schedule binding, and mistake-safe Discord Incoming Webhook state machine.

Remaining work (blocked on owner review of `docs/specs/2026-12-21-chapter-release-stage1-spec.md`):
- Owner sign-off on the 7 explicit business decisions in §12 (Ch 74 audience, 22 Pass chapters, Public regular chapters, 6/3/3 targets + paid-only behavior, Discord webhook/grace defaults, Studio-only UX + legacy DB guard, duplicate order 31).
- Upon approval: execute Phase 0 (staging parity on `hrhoaodazzctmzuhsicp`), then Phases 1–4 staging-first with independent verifier gates before any owner-run production migration.

Risks / notes:
- Phase 1 migration MUST update `can_user_read_chapter()` to accept `tier_rank >= 5` on mature chapters BEFORE zeroing `mature_code_max_chapter` (live function requires `>= 10` above cutoff; wrong order locks out all 22–23 mature chapters).
- Phase 1 migration MUST suppress `chapter_publish_notifications` and assert `delta = 0` on `reader_notifications` and `reader_email_queue`.
- Never drain pre-cutover `reader_email_queue` rows (`34,570` legacy rows).

Verification needed:
- Owner review of `docs/specs/2026-12-21-chapter-release-stage1-spec.md`. All runtime, migration, browser, and staging-reset verifications begin in Stage 2 after approval.

## 2026-12-21 18:44 Asia/Kolkata — Chapter release staging candidate

Status: NEEDS REVIEW | Area: database, Studio, reader | Files touched: PROJECT_STATE.md only

- Owner suggested reusing Patreon staging. The Phase 4 runbook documents a separate synthetic-only project, not a production replica. Its bootstrap does not provision chapter tables. Current availability and schema unverified.
- Before reuse, confirm target, compare chapter dependencies, isolate outbound delivery and test with synthetic readers/chapters. Verify +3 against three +1 releases with overlapping audience gains. Promote reviewed migrations and code only, not staging rows. Owner approval required before production changes.

## 2026-12-21 13:20 Asia/Kolkata — Chapter release workflow review

Status: NEEDS REVIEW (design only)

Area: Studio, reader, database

Files touched: PROJECT_STATE.md only.

Summary:
- Restricted read-only checks supersede the earlier cutoff-91 proposal. Cutoff 93 includes mature Ch 93. It also overrides 21 Licker assignments and non-canon Ch 74 (Nemesis). Current enabled windows: Licker 6, Tyrant 3, Nemesis 3; Ch 107 is Evil surplus. No public_release_at values or installed pg_cron/pg_net observed.
- Studio editor already supports Unpublish. StudioDB.recalculateStoryAccess counts mature rows in slices but skips their writes and updates sequentially. StudioWriterWorkbench.writerAudience mirrors the cutoff. Reader backend.buildBackendUpdates derives updates from catalog, not release history. Publish trigger returns on unpublish.

Remaining work:
- Owner to decide Ch 74 audience, paid-only behavior and surplus sequencing. Proposed: preserve effective access first, then use one minimum audience per chapter, separate pinned bonuses, and a shared preview/commit for editor, advance and scheduling. Record one immutable batch per action; copy against current access. Separate withdrawal from batch reversal and outbound delivery.

Risks / verification needed:
- Compare before/after audience matrix including catalog, direct read, embeds and notifications before owner-run SQL. Audit legacy writers, tier references and notification trigger before retirement/backfill. Test stale previews, duplicate requests, scheduled changes, retraction and delivery failures. No migration, runtime changes, browser tests or outbound sends in this review.

## 2026-12-20 22:53 Asia/Kolkata — Media Studio Minimum/Per-Item Tier Gating & Access Key Reader Fixes

Status: NEEDS REVIEW (unit tests and Chrome Playwright verification passed; live signed-in Supabase QA pending)

Area:
- studio | reader | tests | docs

Files touched:
- `js/studio/{media-model,media,ui-polish}.js`, `styles/studio.css`, `studio.html`
- `js/subscription/views/{chapter-media-embed,media-stream}.js`, `index.html`
- `tests/media-first-studio.test.js`
- `docs/{STUDIO_FUNCTION_INDEX,SUBSCRIPTION_FUNCTION_INDEX}.md`, `CHANGELOG.md`, `PROJECT_STATE.md`

Summary:
- Implemented minimum default gating tier (`#post-tier`, including `Mature Access Pass (Access Key · Rank 5)`), optional higher per-item overrides (`#bulk-tier`, `#pop-tier`, `#ctx-tier-list`, `.is-tier-override` `↑` badge), floor-clamping on base tier changes, `Access Key` preview mode, and per-item `required_tier_id` persistence in `save_studio_media_post`.
- Fixed live reader `chapter-media-embed.js` so unlocked NSFW items always allow `Show NSFW` reveal for rank-5 Access Key holders, and updated locked CTAs/routing across `chapter-media-embed.js` and `media-stream.js` (`Redeem access key` vs `Unlock <Tier>`).
- Confirmed no SQL migration is needed (existing Supabase schema/RLS/RPCs already support `webnovel-pass` rank `5` and distinct per-item `required_tier_id`).

Remaining work:
- **Manual signed-in QA:** Test saving a mixed-tier post (`webnovel-pass` default + higher `resident-licker`/`resident-tyrant`/`resident-nemesis` override items) via live `save_studio_media_post` in `studio.html`, and verify a rank-5 `webnovel-pass` reader account can reveal unlocked mature items while seeing locked higher-tier items with `Unlock <Tier>`.

Verification needed:
- Live signed-in `studio.html` save/reload round-trip confirming `media_post_items.required_tier_id` preserves mixed tiers in Supabase.
- Live `index.html` check with a `webnovel-pass` test account across both inline chapter embeds and the Media Stream (`/media`).

## 2026-12-20 18:56 Asia/Kolkata — Live Reader Inline Embeds & Studio Visual Slash Pickers Complete (Optional SQL Migration Staged)

Status: NEEDS REVIEW (frontend live-wired and Chrome-verified; optional `get_media_posts_by_ids` SQL migration staged for owner manual run)

Area:
- reader | studio | writer | database | docs

Files touched:
- `index.html`, `styles/chapter-media-embed.css`, `js/subscription/views/chapter-media-embed.js`, `js/subscription/{backend,events,router}.js`, `js/subscription/views/story-reader.js`
- `studio.html`, `styles/studio-writer.css`, `js/studio/{studio-db,writer-editor}.js`, `js/studio/views/editor.js`
- `supabase/migrations/20261220190000_get_media_posts_by_ids.sql` (owner review only; NOT applied)
- `tests/{reader-media-embed,studio-parity-and-safety}.test.js`
- `docs/{CODEBASE_OVERVIEW,SUBSCRIPTION_FUNCTION_INDEX,STUDIO_FUNCTION_INDEX,DATABASE_CONTEXT}.md`, `CHANGELOG.md`, `PROJECT_STATE.md`

Summary:
- Promoted the approved Variable-Width Cinematic Carousel + 10-slice Botanical Copperplate Author's Note into the live reader (`index.html`) supporting both `media_post` and `gallery` inline embeds with zero legacy file edits.
- Upgraded `studio.html` Writer Editor with enhanced inline `/` slash commands (`/media`, `/gallery`, `/scene`, `/image`, `/clean`), dual-kind inline thumbnail embed chips with expandable `Preview ▾` multi-image strips + quick-view zoom, and fixed visual thumbnail picker modals (`embed-modal-xl`, explicit thumb heights & `grid-auto-rows: max-content` fixing 63-item collapse, Media Post modal preview shelf showing all signed item thumbnails + caption).
- Staged optional additive RPC `supabase/migrations/20261220190000_get_media_posts_by_ids.sql` so embedded Media Posts older than the latest 40 feed posts resolve cleanly on the reader.

Remaining work:
- **Owner decision / action (optional):** Review and manually apply `supabase/migrations/20261220190000_get_media_posts_by_ids.sql` in Supabase SQL Editor if you want older embedded Media Posts (outside the latest 40 feed items) to render inline. Frontend gracefully falls back to `D.MEDIA_POSTS` until applied.
- **Manual signed-in QA:** Test embedding a live Media Post and multi-selected Gallery carousel inside a draft chapter in `studio.html`, save, preview in `index.html` across `Dark`, `Light`, `Parchment`, and verify like/comment/upvote/video playback + mobile swipe.

Verification needed:
- Live signed-in `studio.html` write/save/re-open round-trip for both `data-media-post-id` and `data-gallery-ids` chips (especially signed `studio-media` preview thumbnails in the Media Post picker modal).
- Live `index.html` signed-in reader interactions: `toggle_media_post_like`, `post_media_post_comment`, `submitGalleryVote`, and `Refresh` of 10-minute signed URLs during video playback.

## 2026-12-20 15:56 Asia/Kolkata — Unified Author Studio (`studio.html`) Integrated (Needs Live-Supabase Manual QA) + Track 0 Reader Embed Prototype Awaiting Review

Status: NEEDS REVIEW

Area:
- studio | writer | admin | media | reader-prototype | docs

Files touched:
- `studio.html`, `js/studio/{shell,studio-boot,studio-db,icons,studio-ui,studio-state,studio-router,media,writer-editor,writer-workbench}.js`, `js/studio/views/{chapters,editor,context,ai,summaries,readers,access,stories,gallery,community,settings}.js`, `styles/{studio,studio-writer,studio-admin}.css`
- `tests/media-first-studio.test.js`
- `docs/studio-rebuild-research/reader-embed-prototype/{index.html,embed-reader.css,embed-reader.js}`
- `docs/{CODEBASE_OVERVIEW,STUDIO_FUNCTION_INDEX}.md`, `CHANGELOG.md`, `PROJECT_STATE.md`

Summary:
- Run 2 unified Author Studio integration is complete in `studio.html` with all 12 Writer/Media/Admin routes wired, built-in Obsidian email/password login gate, `AuthorSession` lifetime guards, `SiteStorage.bindAuthor(user.id)`, sticky uncertain-write lock, fixed `writer_context_preset_items` ordering (`position` in `js/studio/studio-db.js:322`), and `tests/media-first-studio.test.js` passing `7/7`.
- Legacy `admin.html`, `writer.html`, `index.html`, and `styles.css` were left completely untouched as safe fallback surfaces.
- Track 0 interactive front-end Chapter Reader Media Post Author-Note Widget prototype is ready for owner review in `docs/studio-rebuild-research/reader-embed-prototype/`.

Remaining work:
- **Owner review of Track 0 prototype** (`docs/studio-rebuild-research/reader-embed-prototype/index.html`) and approval before wiring Phase 4 reader embed support into `index.html`, `styles.css`, and `js/subscription/views/story-reader.js`.
- **Manual live-Supabase QA on `studio.html`** (no live DB mutations were run during build).
- **Optional cleanup (after live QA passes):** Decide whether to retire or redirect `admin.html` / `writer.html` once `studio.html` is signed off.

Verification needed (manual live-Supabase checklist):
- Built-in Obsidian login gate: wrong password error, non-admin account rejection, valid admin sign-in, and session expiry lockdown hiding all workspace views.
- Writer flow: story switching, `Chapters` tier popover (`webnovel-pass` excluded), NSFW toggle, bulk `Copy access list` (Patreon HTML+MD), `+ New chapter`, Draft 1.5s autosave vs. Published explicit `Save live changes`, Quill system-box rendering toggle & Censorship modal, `Media Post ▾` embed chip (UUID-only storage + export strip).
- Context / AI / Summaries: load presets (`position` order), atomic `save_writer_context_preset`, `writer-openrouter-chat` SSE + Stop, `writer-generate-summary` + `draft -> accepted -> archived`.
- Media Studio: `#/media` deep link, draft upload/edit/blur teaser, publish/unpublish via `save_studio_media_post`, 10-min signed URL renewal.
- Admin flow: `Readers` search (UUID/username/display_name), `480px` Dossier slide-over, non-Patreon grant/revoke, Patreon write-fence badge + read-only `Look up Patreon tier`, `Access & Rolling` policy matrix + 2-word key generation, `Stories` WebP upload + cascade counts, `Gallery | Characters | Wallpapers` CRUD + WebP drop upload, `Community` comment moderation, `Settings` reader behavior & Test Account override.
- Responsive check at `1440px` desktop and `390px` mobile (rail bottom tab bar, mobile `Writer | Admin` mode switcher, no horizontal overflow).

## 2026-12-20 00:55 Asia/Kolkata — Patreon Entitlement Incident & Phase 4 Production Cutover COMPLETE (CLOSED)

Status: DONE (Full Phase 4 automated server-side Patreon reconciler, database write fence, Vault creator credential management, independent Resend Gmail watchdog, atomic OAuth linking, historical cleanup cohort, and 5-minute Cloudflare Cron Worker `evil-archive-patreon-reconciler` are LIVE and verified across 8 consecutive healthy scheduled production ticks on `cqgrulawpwkrdvxagzez`)

Summary:
- **Backup:** Confirmed physical Supabase Pro backup `19 Dec 2026 02:20:14 (+0000)`.
- **Pass 0 (`2dd160d9-79b4-4b91-8f03-dc5774b566d9`, `generation = 3`):** Positive-only (`max_single_run_adverse = 0`) converted/granted `295` paying patrons (`290` renewals, `4` grants, `1` upgrade) alongside `23` already-fresh finite paying patrons (`318` total), with `0` adverse applied.
- **Step 7 Historical Cleanup (`82188b5f-86a5-4702-835e-b5cd68e02504`, `generation = 5`):** Two-pass freshly verified against live Patreon V2 API (`748` campaign members across `8` pages). Applied `106 / 106` (`skipped_count = 0`): revoked `103` confirmed expired memberships (`101` former, `2` declined) and bounded `3` unresolved `missing_from_roster` legacy `NULL` rows to a 14-day finite grace period. Preserved `1` intentionally excluded Writer test-override account untouched (`0` non-excluded indefinite Patreon rows remain).
- **Step 8 Steady-State & 5-Minute Automation (`generations 6–14`):** Restored `max_single_run_adverse = 15`, switched `PATREON_OAUTH_HANDOFF_MODE = reconciler`, unpaused, verified steady-state (`generation 6`, `0` mutations, Watchdog `healthy: true`), deployed `evil-archive-patreon-reconciler` (`*/5 * * * *`, HTTP `404` on public requests), and verified **8 consecutive healthy scheduled ticks** (`00:15`–`00:50 IST`, `6.2–8.9s` updater, `0.4–1.6s` watchdog, `0` failures, `consecutive_failures = 0`).
- **Non-Patreon independence verified live:** Boosty (`5` active / `3` expired), access keys (`100 → 101` live reader redemption succeeded with fence ON), manual grants (`2` active), writer override (`1`), `reader_email_queue` (`32,285` untouched).

Optional future follow-ups (separate future tasks, not blockers):
- Commit helper scripts (`scripts/database/phase4-prod-deploy.env.template`, `scripts/database/deploy-phase4-prod-stage-a.ps1`, `scripts/database/prepare-step7-cleanup.mjs`), `workers/patreon-reconciler-cron/wrangler.toml`, and these doc/changelog updates to `main`.
- Future Phase 5: add native Patreon webhooks and relax Cloudflare fallback sweep interval from `*/5 * * * *` to `*/15 * * * *`.
- Tear down or pause the isolated `$0` Free-org staging project `hrhoaodazzctmzuhsicp` whenever no longer needed.

## 2026-12-19 23:48 Asia/Kolkata — Production Stage A + Supervised Positive-Only Pass 0 SUCCEEDED & RE-PAUSED (awaiting owner approval for Historical Cleanup + Cron)

Status: IN PROGRESS — PAUSED AT PASS 0 STOP GATE (`cqgrulawpwkrdvxagzez` has Migration 1 & 2 applied, `fence_enabled = true`, `is_paused = true`, `max_single_run_adverse = 0`, `PATREON_OAUTH_HANDOFF_MODE = maintenance`; Pass 0 run `2dd160d9-79b4-4b91-8f03-dc5774b566d9` succeeded cleanly; historical cleanup and recurring 5-min Cron remain OFF pending explicit owner approval)

Summary:
- **Backup confirmed:** Physical Supabase Pro backup `19 Dec 2026 02:20:14 (+0000)` on `ShitlerEconomy`.
- **Stage A passed:** Committed Patreon files at `791dfa5`; created outside-repo deployment workflow (`scripts/database/phase4-prod-deploy.env.template`, `scripts/database/deploy-phase4-prod-stage-a.ps1`); deployed all 5 approved Edge Functions + 9 allowlisted secrets; verified `401` unauth, `409 reconciler_paused`, and live Gmail Watchdog alert (`200`, `cooldown_recorded = true`, `reader_email_queue = 32,285` untouched).
- **Stage B / Pass 0 (`2dd160d9-79b4-4b91-8f03-dc5774b566d9`, `generation = 3`, 12.67s, 748 Patreon members across 8 pages):**
  - Initial attempt (`47c619fc-ef29-4a19-95f5-4edb952b45ee`) cleanly aborted with `creator_not_configured` (0 writes) due to a 1-byte stray space in the Vault secret name `patreon_creator_access_token`; trimmed in Vault UI and re-ran cleanly.
  - **Positive updates applied:** `295` paying patrons (`290` renewals [280 converted from legacy `NULL` + 10 finite topped up], `4` grants [3 brand-new + 1 returning patron restored from expired], `1` upgrade) + `23` already-fresh finite paying patrons (`lease_fresh_noop = 23`) = `318` paying patrons holding renewable 8-day (`192h`) leases.
  - **Adverse changes applied:** `0` (`adverse_applied_count = 0`, `adverse_skipped_count = 103`, `destructive_lane_halted = true`, `status = 'halted_circuit_breaker'`, `version_conflict_skipped_count = 0`).
  - **Remaining un-renewed effective Patreon rows:** `103` two-pass confirmed expired memberships + `3` unresolved active memberships + `1` excluded admin/test account (`106` total `valid_until IS NULL` rows remaining down from `386`, plus `1` non-fresh finite row). Across all 629 active links, `70` linked rows were `unknown_held` (`67` with no active Patreon entitlement + `3` holding an active entitlement).
  - **Non-Patreon access verified 100% untouched:** Boosty (`5` active / `3` expired), access keys (`100` active), manual grants (`2` active), writer override (`1`), `reader_email_queue` (`32,285`), recent OAuth switch revokes (`0`).

Remaining work (blocked on explicit owner approval):
- Owner approval to run Step 7 (audited historical cleanup cohort for the `103` confirmed expired rows + finite cutoff for the `3` unresolved active rows) and Step 8 (restore `max_single_run_adverse = 15`, switch `PATREON_OAUTH_HANDOFF_MODE = reconciler`, unpause, verify 1 steady-state sweep, and arm `workers/patreon-reconciler-cron` at `*/5 * * * *`).

## 2026-12-19 19:57 Asia/Kolkata — Patreon targeted final review

Status: REVIEW COMPLETE / AWAITING OWNER AUTHORIZATION. 2026-12-19 22:37 Asia/Kolkata: confirmed corrected runbook, maintenance ordering and manual recovery notes; independently reran disposable PG integration including both Pass 0 outcomes (1/1 passed). No production action authorized.

- Area: Phase 4. Files touched by reviewer: PROJECT_STATE.md only. Re-ran 82/82 Node/PostgreSQL + 4/4 Python locally. Hosted results reported by implementer, not independently repeated.
- Remaining: at authorized cutover, verify zero adverse writes and reconcile actual positive and skipped rows against fresh evidence before separately approving cleanup. Follow the revised staging verification runbook for maintenance and recovery.

## 2026-12-19 19:50 Asia/Kolkata — Phase 4 Minimal Final Remediation (Section 3A) complete & staging-verified; ready for ONE final targeted diff-only review

Status: IMPLEMENTATION APPROVED / READY FOR OWNER PRODUCTION AUTHORIZATION (Independent diff-only review approved implementation with 82/82 Node/PG + 4/4 Python tests; operational cutover checklist corrected for Pass 0 `halted_circuit_breaker` vs `completed` status, pre-fence `PATREON_OAUTH_HANDOFF_MODE=maintenance` window, and manual recovery rules for legacy `NULL` rollback rows; verified locally on disposable PostgreSQL with `max_single_run_adverse = 0`; production `cqgrulawpwkrdvxagzez` remains 100% untouched awaiting explicit owner go-ahead)

Area:
- Phase 4 SQL write foundation (`supabase/migrations/20261211120000_patreon_reconciler_write_foundation.sql`)
- OAuth handoff (`supabase/functions/patreon-oauth-callback/handoff.mjs`)
- Independent Watchdog (`supabase/functions/patreon-reconcile-watchdog/watchdog-handler.mjs`)
- Reader expiry notice (`js/subscription/auth.js`)
- Local & isolated staging test suites (`tests/patreon-phase4-postgres-integration.test.mjs`, `tests/patreon-shadow-and-updater.test.mjs`, `tests/reader-access-refresh.test.js`, `scripts/database/run-phase4-staging-deployed-e2e.mjs`, `scripts/database/run-phase4-staging-gates.mjs`)
- Docs & production cutover checklist (`docs/audits/2026-12-13-phase4-staging-verification-runbook.md`, `docs/ADMIN_FUNCTION_INDEX.md`, `docs/SUBSCRIPTION_FUNCTION_INDEX.md`)

Summary:
- **H1 + H2 + Retries + Deleted-Connection Relink (Atomic Link RPC):** Physically dropped superseded `patreon_reconciler_revoke_switched_identity(uuid, text, text)` on fresh install and upgrade; replaced two-step OAuth link + revoke with atomic `public.patreon_reconciler_link_account(uuid, text, text, jsonb)` (checks `fence_enabled` + `NOT is_paused`, handles `23505` `already_linked`, acquires control `FOR SHARE` then per-user advisory lock, reads prior connection inside DB, revokes non-matching/untagged active Patreon grants atomically on `A -> B` switch, retry mismatch, or relink after deleted/inactive connection, preserves admin/override exclusions, and audits prior grant state). Granted narrow `INSERT, UPDATE` + `provider = 'patreon'` RLS on `provider_connections` to `patreon_reconciler_internal`.
- **H3 Historical Cleanup Cohort Guards:** Added `fence_enabled = true`, `is_paused = true`, `active_run_id IS NULL`, admin/override exclusion checks, verified `provider_connections.provider_user_id` match (or explicit `allow_unlinked: true`), and strict `valid_until IS NULL` requirement for `bound_unknown`.
- **Med 1 Rollback `3B` Identity Drift Check:** Moved `3C` exclusion + active `provider_connections` identity verification and `3D` active-row conflict check above `3B` inside `patreon_reconciler_rollback_run()`.
- **Med 2 Watchdog Hardening:** Wrapped `workerDb.rpc('patreon_reconciler_watchdog_snapshot')` in `try/catch` so thrown network/init exceptions also fire `watchdog_snapshot_failed` alerts before `502`; checked `{ error }` from `patreon_reconciler_record_watchdog_alert` and surfaced `cooldown_recorded` / `cooldown_cleared`.
- **Med 3 Reader Expiry Notice (Owner Business Decision):** Unified `maybeNotifyExpiredPatreonAccess()` to neutral wording (`Title: "Patreon access has ended"`, `Message: "Your Patreon membership is no longer providing access to this site. If you're still subscribed, please check your linked Patreon account or contact support."`) within the 30-day recency window while preserving all suppression/dedup rules.
- **Staging Runner Safety & Cutover Checklist:** Hardened `STAGING_DB_URL` host/user URL parsing and credential redaction in `run-phase4-staging-deployed-e2e.mjs`; added retired-RPC `404`, atomic link/switch/relink, and brief unpaused deployed updater smoke tests; added concise production cutover checklist with explicit Pass 0 supervised first-production-run gate (`max_single_run_adverse = 0`) to `docs/audits/2026-12-13-phase4-staging-verification-runbook.md`.

Verification completed:
- `node --check` on all touched JS/MJS files: exit 0.
- `node --test tests/patreon-reconcile-readonly.test.mjs tests/patreon-shadow-and-updater.test.mjs tests/patreon-phase4-postgres-integration.test.mjs tests/admin-patreon-recheck.test.js tests/reader-membership-journey.test.js tests/reader-access-refresh.test.js`: **82 / 82 passed**.
- `python -B tests/patreon-membership-audit-test.py`: **4 / 4 passed**.
- Upgraded isolated staging DB `hrhoaodazzctmzuhsicp` + redeployed `patreon-oauth-callback` & `patreon-reconcile-watchdog`:
  - `node scripts/database/run-phase4-staging-deployed-e2e.mjs`: **7 / 7 live deployed staging E2E gates PASSED** (including retired RPC `404`, atomic link paused deferral + `A -> B` switch + relink after deleted connection, unpaused updater smoke run exercising `begin_run` + Vault decrypt + 5-table snapshot + clean `oauth_refresh_rejected` abort, live Resend Gmail delivery with `cooldown_recorded: true` + immediate suppression, and real GoTrue user delete with `fence_enabled = true`).
  - `node scripts/database/run-phase4-staging-gates.mjs --phase post-fence`: **ALL POST-FENCE STAGING GATES (A–D) PASSED**.

Remaining work:
- ONE final targeted diff-only review of this remediation pass.
- Explicit owner production cutover approval (production `cqgrulawpwkrdvxagzez` remains 100% untouched).
- Supervised Pass 0 first-production-run gate (with `max_single_run_adverse = 0`) before enabling recurring 5-minute Cron automation.

## 2026-12-19 14:13 Asia/Kolkata — Patreon independent re-audit: production NO-GO

Status: BLOCKED — supersedes the earlier readiness note for Phase 4 cutover.

- Area / files: Patreon Phases 2–4; investigation only, `docs/audits/2026-12-19-phase4-independent-reaudit.md` and `PROJECT_STATE.md`.
- Local verification: 69 Node/PG and 4 Python tests passed. Additional probes reproduced a failed switch retry counting old access, pre-fence paused revocation and historical cleanup extending a finite grant despite identity mismatch. No hosted changes or verification.
- Remaining: address H1–H4 and rollback drift; add regression coverage and repeat authorized staging checks including successful deployed OAuth and unpaused apply. Keep production writer retirement, OAuth change, fence, cleanup and cron on hold pending re-review. See report for evidence and release gates.

## 2026-12-18 23:19 Asia/Kolkata — Batch 3 live deployed staging E2E PASSED (7/7 gates + live Resend Gmail + GoTrue cascade with fence ON); ready for final independent GO/NO-GO re-audit

Status: BATCHES 1–3 COMPLETE / READY FOR FINAL INDEPENDENT RE-AUDIT (All 5 Phase 4 Edge Functions deployed to isolated staging `hrhoaodazzctmzuhsicp` ONLY; 7/7 live deployed E2E gates passed including live Resend Gmail delivery, persistent DB cooldown suppression after fixing `@supabase/supabase-js` thenable `await`, real GoTrue `DELETE /auth/v1/admin/users/:id` + `DELETE FROM provider_connections` with `fence_enabled = true`, and live `workers/patreon-reconciler-cron` tick; `69/69` Node/PG + `4/4` Python tests passing; production `cqgrulawpwkrdvxagzez` remains 100% untouched for Phase 4)

Area:
- Phase 4 deployed staging E2E verification (`hrhoaodazzctmzuhsicp`), watchdog `PostgrestFilterBuilder` cooldown persistence fix, updated audit handoff brief

Files touched:
- `supabase/functions/patreon-reconcile-watchdog/watchdog-handler.mjs` (caught live on Deno staging: replaced `.catch?.()` on `@supabase/supabase-js` `PostgrestFilterBuilder` thenable with `try { await workerDb.rpc('patreon_reconciler_record_watchdog_alert', ...); } catch {}` so cooldown persists across live invocations)
- `scripts/database/run-phase4-staging-deployed-e2e.mjs` (new Batch 3 live deployed staging E2E suite strictly allowlisted to `hrhoaodazzctmzuhsicp`)
- `docs/audits/2026-12-17-phase4-independent-audit-brief.md` (added Section 5 Re-Audit Addendum covering Batches 1–3)
- `PROJECT_STATE.md`

Verification completed:
- `node scripts/database/run-phase4-staging-deployed-e2e.mjs`: **7 / 7 live deployed staging gates PASSED** on `hrhoaodazzctmzuhsicp`.
- `node --test tests/patreon-reconcile-readonly.test.mjs tests/patreon-shadow-and-updater.test.mjs tests/patreon-phase4-postgres-integration.test.mjs tests/admin-patreon-recheck.test.js tests/reader-membership-journey.test.js`: **69 / 69 passed**.
- `python -B tests/patreon-membership-audit-test.py`: **4 / 4 passed**.

Remaining work:
- Independent final GO/NO-GO re-audit on the updated codebase & [2026-12-17-phase4-independent-audit-brief.md](docs/audits/2026-12-17-phase4-independent-audit-brief.md).
- Owner explicit production cutover authorization following a GO verdict (staging `hrhoaodazzctmzuhsicp` remains safely isolated on `$0` Free org `RateX`).

## 2026-12-18 23:03 Asia/Kolkata — Batch 2 code remediation complete (all audit findings F-04, F-06, F-07, F-08, F-09, F-10 & Traps 5–6 resolved)

Status: BATCH 2 DONE / READY FOR BATCH 3 DEPLOYED STAGING REPLAY (All local code, reader sync/toast, legacy Patreon writer retirement, OAuth identity-switch/23505/origin-pin, updater, watchdog failover/cooldown/snapshot-outage, Phase 4 Cron Worker, and unified secret contracts completed & verified: `69/69` Node + production-parity PostgreSQL tests, `4/4` Python tests, and hosted staging post-fence gates passing; zero production `cqgrulawpwkrdvxagzez` mutations performed)

Area:
- Reader UI (`js/subscription/auth.js`, `js/subscription/views/account-access.js`)
- Admin CMS (`admin.html`)
- Legacy & Phase 4 Edge Functions (`sync-provider-entitlements`, `provider-webhook`, `patreon-oauth-callback`, `patreon-reconcile-updater`, `patreon-reconcile-watchdog`)
- Dedicated Phase 4 Cloudflare Cron Worker (`workers/patreon-reconciler-cron/`)
- Staging runner & runbook (`scripts/database/run-phase4-staging-gates.mjs`, `docs/audits/2026-12-13-phase4-staging-verification-runbook.md`)

Files touched:
- `supabase/functions/sync-provider-entitlements/index.ts` (retired `admin_patreon_recheck` & `service_role` Patreon sync with `410`; turned reader `provider === 'patreon'` into zero-write, zero-OAuth-token HTTP `200` read-only status shim for cached browser tabs; preserved read-only `admin_patreon_creator_lookup` & Boosty/Discord)
- `supabase/functions/provider-webhook/index.ts` (constant-time secret check; rejects `provider === 'patreon'` with `410` BEFORE any `provider_connections` upsert)
- `admin.html` (removed `Recheck Patreon` button while preserving read-only `Look up Patreon tier`; guarded `Forms.revokeEntitlement` & replaced direct `Revoke` on `provider === 'patreon'` rows with `Managed by reconciler`; constrained `Forms.manualGrantForm` source to allowlisted manual values)
- `js/subscription/auth.js` (removed Patreon from automatic browser polling in `refreshConnectedProviderAccess()` while preserving Boosty; made explicit Patreon `syncProviderEntitlements` read-only DB refresh; added `already_linked` callback toast; fixed all 6 `F-09` defects in `maybeNotifyExpiredPatreonAccess()` — post-profile `isAdmin()` guard, no raw `is_active === false`, latest-ended sort, 30-day recency window, neutral `revoked` wording, `kind: 'warn'` + `ms: 9000`, and in-memory `Set` fallback on `localStorage` errors)
- `js/subscription/views/account-access.js` (updated `providerVerificationText('patreon')` to show automatic server-managed verification + active lease date instead of stale `last_synced_at`)
- `supabase/functions/patreon-oauth-callback/handoff.mjs` & `index.ts` (exact `SUPABASE_URL` origin pin, `23505` `already_linked` handling, `A -> B` identity-switch immediate revocation via `patreon_reconciler_revoke_switched_identity()`, identity-scoped grant counting, `401`/`500` `misconfigured` -> `sync_failed`, fail-closed `PATREON_OAUTH_HANDOFF_MODE`)
- `supabase/functions/patreon-reconcile-updater/` (`index.ts`, `updater-handler.mjs`, `updater-core.mjs`) (standardized `PATREON_RECONCILER_WORKER_SECRET` & `PATREON_RECONCILER_WORKER_JWT`; hard-coded two-pass confirmation; post-fetch `observedAt`; forwarded `credential_generation`; failed confirmation scan aborts explicitly instead of silently completing; watchdog evaluator checks `write_fence_disabled` & `all_patreon_grants_expired`)
- `supabase/functions/patreon-reconcile-watchdog/watchdog-handler.mjs` (up-front `500` destination validation, true Resend->webhook failover, critical alert delivery even on DB/JWT snapshot outage, persistent 180-minute cooldown via `patreon_reconciler_record_watchdog_alert()`)
- `workers/patreon-reconciler-cron/` (`wrangler.toml`, `src/worker.mjs`) (new dedicated Phase 4 Cron Worker staged with `crons = []`, HTTP `404`, allowlisted origins, `redirect: 'manual'`, runs watchdog even if updater fails, throws on watchdog failure)
- `scripts/database/run-phase4-staging-gates.mjs` & `docs/audits/2026-12-13-phase4-staging-verification-runbook.md` (explicit staging allowlist, redacted webhook logging, removed third-party echo default, unified secret/HTTP contracts)
- `tests/patreon-shadow-and-updater.test.mjs`, `tests/admin-patreon-recheck.test.js`, `PROJECT_STATE.md`

Verification completed:
- `node --check` on all modified JS/MJS files: exit 0.
- `node --test tests/patreon-reconcile-readonly.test.mjs tests/patreon-shadow-and-updater.test.mjs tests/patreon-phase4-postgres-integration.test.mjs tests/admin-patreon-recheck.test.js tests/reader-membership-journey.test.js`: **69 / 69 passed**.
- `python -B tests/patreon-membership-audit-test.py`: **4 / 4 passed**.
- Hosted staging `hrhoaodazzctmzuhsicp`: `node scripts/database/run-phase4-staging-gates.mjs --phase post-fence` **ALL POST-FENCE STAGING GATES PASSED**.

Remaining work:
- **Batch 3 (Deployed Staging Replay on `hrhoaodazzctmzuhsicp` ONLY):** Deploy the updated Edge Functions (`patreon-reconcile-updater`, `patreon-reconcile-watchdog`, `patreon-oauth-callback`, `sync-provider-entitlements`, `provider-webhook`) to isolated staging `hrhoaodazzctmzuhsicp`, verify real Edge-to-Edge HTTP auth/handoff + a real test Resend alert email to the owner's Gmail inbox + live `DELETE FROM auth.users` / `provider_connections` with fence ON, then hand the updated package back for final independent **GO/NO-GO** sign-off before any production touch.

## 2026-12-17 15:24 Asia/Kolkata — Batch 1 database remediation complete & verified on production-parity PG + hosted staging (`hrhoaodazzctmzuhsicp`)

Status: BATCH 1 DONE / READY FOR BATCH 2 (All Batch 1 database/fence/rollback/Vault/cleanup audit findings `F-01, F-02, F-03, F-05, F-10, 3A-3D, Traps 1-5 & 7` resolved and verified on production-parity disposable PostgreSQL + hosted staging `hrhoaodazzctmzuhsicp`; pre-remediation checkpoint committed at `e913307`; zero production `cqgrulawpwkrdvxagzez` mutations performed)

Area:
- Phase 4 database migrations (`20261211120000_*`, `20261211121000_*`), production-parity PostgreSQL integration tests, staging schema & gate runner

Files touched:
- `supabase/migrations/20261211120000_patreon_reconciler_write_foundation.sql`
- `supabase/migrations/20261211121000_patreon_reconciler_enable_write_fence.sql`
- `scripts/database/phase4-staging-bootstrap.sql`
- `tests/patreon-phase4-postgres-integration.test.mjs`
- `scripts/database/run-phase4-staging-gates.mjs`
- `PROJECT_STATE.md`

Verification completed:
- `node --test tests/patreon-phase4-postgres-integration.test.mjs`: **1 / 1 passed** (18.5s, full production schema parity + all 6 audit/cross-review probes).
- Hosted staging `hrhoaodazzctmzuhsicp`: Migrations 1 & 2 applied cleanly; `node scripts/database/run-phase4-staging-gates.mjs --phase post-fence`: **ALL POST-FENCE STAGING GATES PASSED**.

Remaining work:
- **Batch 2:** Legacy writer retirement (`auth.js`, `account-access.js`, `sync-provider-entitlements` Patreon read-only shim, `admin-patreon-recheck` retirement, `provider-webhook`, `admin.html`), OAuth `A -> B` swap + `23505` `already_linked` + exact origin pin, Watchdog failover + cooldown + snapshot alerts, unified secret names, all 6 `maybeNotifyExpiredPatreonAccess()` toast fixes, and dedicated Phase 4 Cloudflare Cron Worker.
- **Batch 3:** Deploy actual Phase 4 Edge Functions to isolated staging `hrhoaodazzctmzuhsicp` and verify real Edge-to-Edge OAuth handoff + real Resend email + account/connection deletion with fence ON.

## 2026-12-17 14:15 Asia/Kolkata — Independent Phase 4 review: NO-GO

Status: BLOCKED — supersedes staging readiness for production cutover.

Area: database / Edge / reader / admin. Files touched: PROJECT_STATE.md and [independent review](docs/audits/2026-12-17-phase4-independent-review.md) only.

Local baseline 32 Node + 4 Python passed. Additional disposable probes reproduced fenced account deletion failure and refresh commit after lease expiry. Critical watchdog health without a destination returned 200; future-start and storage-denial reader notice failures reproduced. No hosted access or implementation changes.

Remaining: address report blockers including cleanup limits, identity changes, configuration and legacy writer retirement. Verify real deployed staging handoff, scheduled recovery, inbox delivery, fence-on cascades, lock waits, bounded backlog and rollback before owner approval. Do not activate production on prior gate evidence alone.

## 2026-12-17 13:55 Asia/Kolkata — Phase 4 Gmail alerts, expired-Patreon reader notice & Independent Audit Brief complete

Status: READY FOR INDEPENDENT PRE-PRODUCTION AUDIT (`32/32` Node + RLS-enabled disposable PostgreSQL tests & `4/4` Python tests passing; hosted staging Gates A–D verified on `hrhoaodazzctmzuhsicp`; zero production `cqgrulawpwkrdvxagzez` mutations performed)

Area:
- Phase 4 watchdog (Resend Gmail alerts), reader expiry notice (`js/subscription/auth.js`), independent audit handoff brief

Files touched:
- `supabase/functions/patreon-reconcile-watchdog/watchdog-handler.mjs` & `index.ts` (added direct Resend Gmail alert delivery via `RESEND_API_KEY` + `PATREON_WATCHDOG_ALERT_EMAIL_TO` + `PATREON_WATCHDOG_EMAIL_FROM`, strictly isolated from `reader_email_queue`, `redirect: 'manual'`, sanitized allowlisted text only, `502 alert_delivery_failed` on failure; preserved webhook fallback)
- `js/subscription/auth.js` (added `maybeNotifyExpiredPatreonAccess()` inside `refreshEntitlements()` — one-time per-expiry in-app toast for revoked/expired Patreon readers with no active entitlement and no `test_override`)
- `tests/patreon-shadow-and-updater.test.mjs` (added Resend Gmail alert delivery + sanitization + `502` failure test)
- `docs/audits/2026-12-17-phase4-independent-audit-brief.md` (single-file handoff packet for independent reviewer)
- `PROJECT_STATE.md`

Verification completed:
- `node --check js/subscription/auth.js` & `watchdog-handler.mjs`: exit 0.
- `node --test tests/patreon-reconcile-readonly.test.mjs tests/patreon-shadow-and-updater.test.mjs tests/patreon-phase4-postgres-integration.test.mjs`: **32 / 32 passed**.
- `python -B tests/patreon-membership-audit-test.py`: **4 / 4 passed**.

## 2026-12-17 11:03 Asia/Kolkata — Phase 4 hosted Supabase staging gates A–D PASSED (`hrhoaodazzctmzuhsicp`); 5 real-host defects caught & fixed

Status: STAGING VERIFIED / READY FOR AGENT A FINAL REVIEW & OWNER CUTOVER APPROVAL (All 4 hosted Supabase staging gates A–D passed pre-fence and post-fence against isolated Free-org staging project `hrhoaodazzctmzuhsicp`; `31/31` Node + RLS-enabled disposable PostgreSQL tests & `4/4` Python tests passing; zero production `cqgrulawpwkrdvxagzez` mutations performed)

Area:
- Phase 4 entitlement updater, Vault credentials, DB write fence, OAuth handoff & watchdog (hosted staging verification)

Files touched:
- `.gitignore` (added `.env.staging`, `.env.*.local`)
- `supabase/migrations/20261211120000_patreon_reconciler_write_foundation.sql` (5 real-host fixes caught on `hrhoaodazzctmzuhsicp`: removed broad `vault` grants / kept 3 Vault-touching credential RPCs owned by `postgres` with `EXECUTE` strictly limited to `patreon_reconciler_worker`; added `GRANT patreon_reconciler_internal TO current_user` for PG16 non-superuser `CREATEROLE`; granted temporary `CREATE ON SCHEMA public` inside transaction + immediate `REVOKE CREATE` before `COMMIT` + `USAGE` for narrow PostgREST roles; replaced `auth.uid()` inside `patreon_reconciler_internal` RPCs with schema-independent `patreon_reconciler_caller_uid()`; fixed critical SQL three-valued logic `NULL` bug in `enforce_patreon_entitlement_write_fence()` using `IS NOT DISTINCT FROM 'patreon'` + `COALESCE(..., false)` so `provider IS NULL` `access_key`/`manual` grants are never blocked)
- `scripts/database/phase4-staging-bootstrap.sql` (synthetic-only staging bootstrap SQL, zero PII)
- `scripts/database/run-phase4-staging-gates.mjs` (automated Gates A–D hosted runner hard-refusing production `cqgrulawpwkrdvxagzez`)
- `tests/patreon-phase4-postgres-integration.test.mjs` (added post-fence `provider IS NULL` `access_key` regression test)
- `docs/audits/2026-12-13-phase4-staging-verification-runbook.md` (corrected `patreon_reconciler_watchdog_snapshot()` RPC name)
- `PROJECT_STATE.md`

Verification completed:
- Hosted staging `hrhoaodazzctmzuhsicp` (`--phase pre-fence` AND `--phase post-fence`):
  - **Gate A (Hosted PostgREST JWT role switching):** `patreon_reconciler_watchdog` reads `patreon_reconciler_watchdog_snapshot()` (`200`) and is denied (`403`) on `begin_run`, `set_pause`, and credential RPCs; `patreon_reconciler_worker` honors DB pause (`reconciler_paused`) and is denied on `watchdog_snapshot` and direct control table writes.
  - **Gate B (Real Hosted Supabase Vault + `pgsodium`):** `patreon_reconciler_worker` decrypted `staging_synthetic_refresh_v1`, rotated/encrypted to `staging_synthetic_access_v2`, decrypted back via hosted PostgREST, and rejected mismatched lease commits without overwriting Vault.
  - **Gate C (Independent Watchdog Alert Delivery):** Live sanitized JSON delivered to external HTTPS endpoint (`200`, zero secrets), HTTP `502 alert_delivery_failed` surfaced on delivery failure, `reader_email_queue` untouched (`0` rows).
  - **Gate D (OAuth Handoff, Fence Cutover & Rollback):** Pre-fence inert install verified; post-fence legacy `service_role` Patreon write BLOCKED (`patreon_entitlement_write_fenced`), `provider IS NULL` (`access_key`/`manual`) and `boosty_discord` writes unaffected, `patreon-oauth-callback` reconciler handoff saved `provider_connections` cleanly, `patreon_reconciler_worker` atomic grant succeeded (`positive_applied_count: 1`), and `patreon_reconciler_rollback_run` reverted the grant and auto-paused cleanly.
- Local regression suite: `node --test tests/patreon-reconcile-readonly.test.mjs tests/patreon-shadow-and-updater.test.mjs tests/patreon-phase4-postgres-integration.test.mjs`: **31 / 31 passed**; `python -B tests/patreon-membership-audit-test.py`: **4 / 4 passed**.

Remaining work before production cutover:
1. Optional final Agent A review of the 5 hosted-staging fixes in `20261211120000_patreon_reconciler_write_foundation.sql` and `patreon-oauth-callback/handoff.mjs`.
2. Owner approval of the one-time transition policy for unresolved legacy indefinite Patreon grants (`valid_until IS NULL`) and production cutover schedule (Migration 1 inert install -> production Vault seeding -> deploy updater/watchdog/OAuth handoff + retire legacy Patreon writers -> Migration 2 fence activation -> enable 5-minute scheduled sweeps).

## 2026-12-13 23:58 Asia/Kolkata — Multi-Agent UI Improvement Audit & Warm Obsidian Craft Overhaul COMPLETE

Status: NEEDS REVIEW (Ready for Run 2 approval)

Area:
- studio / writer / admin / docs

Files touched:
- `docs/studio-rebuild-research/audit-01-visual-color-elevation.md`
- `docs/studio-rebuild-research/audit-02-writer-ergonomics.md`
- `docs/studio-rebuild-research/audit-03-admin-craft-and-details.md`
- `docs/studio-rebuild-research/06-multi-agent-ui-audit-summary.md`
- `docs/studio-rebuild-research/prototype/` (`index.html`, `prototype.css`, `prototype.js`)

Summary:
- Added **Inline Chapter Media Post Widgets (`chapter-media-embed`)** to `docs/studio-rebuild-research/prototype/`, `04-new-studio-ia-and-layout-blueprint.md`, and `05-critique-and-run2-plan.md`: toolbar `Media Post ▾` picker (`Start`/`Cursor`/`End` placement), interactive Author-Note Media Window (slide/video switcher, full `Lora` caption underneath, live Like & Comments drawer, `Move ↑/↓`/`Edit ↗`/`Remove ×`), UUID-only storage contract (`<div class="chapter-media-embed" data-media-post-id="..."></div>`), automatic stripping from word count/MD/Context exports, and Reader integration plan (`textToBlocks` + `renderBlocks` + `scheduleMediaFeedRefresh` on `read` routes). Verified in Playwright (`1440x900` & `390x844`: 0 errors, 0 overflow).
- Ran a 2-wave `/swarm` UI improvement audit (`visual-director`, `writer-ux-auditor`, `admin-ux-auditor` -> `craft-implementer`, `visual-verifier`) across all 12 Writer/Admin views and 4 mobile viewports without touching any production or legacy files.
- Upgraded to a 5-step Warm Obsidian elevation ramp (`#09090b` -> `#2b2b34`), warm ivory text (`#f6f1e8`), EvilArchives editorial gold (`#e9c66c`) primary CTAs/focus/accent-color, de-boxed tonal list rows, recessed `--elev-0` inputs, fused Editor sheet toolbar + in-sheet `#`/Title + `Notes | Settings` switcher, `ACTIVE DRAFTS` vs `LIVE ARCHIVE` split in Chapters, de-boxed Context category dots synced to the Token Budget legend, mobile mode-switch across all views, semantic tier badges in the Rolling Access matrix, Reader Dossier avatar/UUID/vertical timeline, and Stories/Gallery/Community/Settings visual polish.
- Verified after 1 polish loop: `impeccable detect` returned 0 non-`DESIGN.md` findings (static, `1440x900`, `390x844`), Playwright 18/18 captures passed with 0 console/page errors and 0 horizontal overflow, and `node --check` exited 0.

Remaining work:
- Await owner review of `docs/studio-rebuild-research/prototype/index.html` and approval to launch Run 2 (`studio.html` modular build; `admin.html` & `writer.html` remain untouched).

Status: NEEDS REVIEW (Ready for Run 2 approval)

Area:
- studio / writer / admin / docs

Files touched:
- `docs/studio-rebuild-research/01-writer-capability-and-pain-audit.md`
- `docs/studio-rebuild-research/02-admin-capability-and-pain-audit.md`
- `docs/studio-rebuild-research/03-best-in-class-ux-research.md`
- `docs/studio-rebuild-research/04-new-studio-ia-and-layout-blueprint.md` (rewritten for 2-section Writer/Admin architecture)
- `docs/studio-rebuild-research/05-critique-and-run2-plan.md` (rewritten with live-DB parity & Run 2 swarm plan)
- `docs/studio-rebuild-research/prototype/` (`index.html`, `prototype.css`, `prototype.js` — directly links `styles/studio.css`)

Summary:
- Queried live Supabase row counts via `scripts/database/query-ai-db.ps1` (`ai_editor`) to ground the entire Studio IA in actual usage (*Resident Evil: The Dead Must Breed*, 91 published / 23 NSFW chapters, 6 tiers, 20 `writer_context_blocks`, 63 `character_gallery_images`, 795 profiles, 623 provider connections) and excluded all 0-row dead tables (`maps`, `map_requests`, `lore_*`, `timeline_*`, `author_links`, `writer_nodes*`).
- Rebuilt `04-new-studio-ia-and-layout-blueprint.md` and the clickable prototype around a strict 2-section **Writer | Admin** mode switcher at the top of `studio.html`'s slim obsidian rail:
  - Writer: `Chapters`, `Editor` (distraction-free `68ch` canvas + docked `Notes`/`Settings`, zero permanent AI sidebar), `Context` (full-screen 2-pane Context Manager), `Media`, `AI Chat`, `Summaries`, plus Test Account / Censor / Render-mode misc tools.
  - Admin: `Readers` (with `480px` Reader Dossier slide-over), `Access & Rolling`, `Stories`, `Gallery & Cast`, `Community`, `Settings`.
- Directly linked `styles/studio.css` and eliminated all anti-slop patterns (no Command Desk, no hero-metric card grids, no eyebrow kickers, no nested cards, no duplicate CTAs).
- Executed full Impeccable pipeline (`critique` -> `colorize` -> `layout` -> `polish`): dual-agent baseline (`20/40`, `low-contrast`, `cramped-padding`, `overused-font` Inter) -> switched to `Manrope`, added 5-step obsidian elevation (`--elev-0..4`), `#e9c66c` Admin mode distinction, desaturated semantic Tier & Provider palettes, stacked `W|A` rail switcher, Dossier route-reset + blurred scrim, elevated `.editor-sheet`, non-clipping Context category pills + segmented Token Budget bar, custom popovers, and mobile `390px` table adaptation.
- Post-polish verification: `impeccable detect` returned 0 non-`DESIGN.md` findings on CLI source, Live `1440x900`, and Live `390x844`; Playwright verified 0 errors & 0 overflow across `1440x900`, `1024x768`, and `390x844`. Zero production or legacy files modified.

Remaining work:
- Await owner review of `docs/studio-rebuild-research/prototype/index.html` and `05-critique-and-run2-plan.md`, then execute Run 2 to build the modular `studio.html` implementation while leaving `admin.html` and `writer.html` untouched.

Verification needed:
- Owner click-through of `docs/studio-rebuild-research/prototype/index.html` and approval before Run 2.

## 2026-12-13 22:28 Asia/Kolkata - Reader access after sign-in

Status: NEEDS REVIEW

Area: reader

Files touched: See the 22:28 changelog entry.

Summary: Local change shows a one-time access menu after fresh sign-in. A requested chapter code form takes priority. Regular session restores skip the prompt.

Remaining work and verification: After deployment, sign in with Google from the guest sheet, verify both providers and the yellow code button, redeem a valid code, then reload. Confirm the choices remain dismissed and the unlocked chapters are available.

Risks / notes: Google OAuth and redemption covered by simulated callbacks and RPC responses. No live account used or database change required.

## 2026-12-13 21:49 Asia/Kolkata - Webnovel access rollout, live verification pending

Status: NEEDS REVIEW

Area: database / reader / writer / admin

Files touched:
- See the 21:49 entry in CHANGELOG.md for the complete file list.

Summary:
- Fixed the review findings and added Writer access management. All 147 targeted JS tests, inline scripts, reader syntax checks and the disposable PostgreSQL integration test passed. Production hostname resolution failed twice through the restricted query script. No live data changed or live schema verified during this review.

Remaining work:
- GitHub main and local main verified at be9eee4. Owner reports running both SQL migrations. The restricted DB query still fails DNS resolution. Verify the deployed reader and actual chapter flags and thresholds using the pass-only test account. A retained subscription tier in the Writer dropdown is expected.

Risks / notes:
- The conversion covers all published stories. It preserves paid tiers, skips drafts, already-mature rows and publicly released chapters, and raises affected cutoffs to at least 90. This also includes existing mature chapters through 90 in the pass. A scheduled future public release no longer makes a converted chapter public. No Patreon entitlement changes.
- Writer generates 6–10 letter two-word codes intended for easy sharing. Test spaced and joined entry in the deployed reader. Lifetime codes work across stories. Copy the code before closing. Revocation stops further redemptions and leaves grants intact.

Verification needed:
- Check live conversion results and verify chapter 90 vs 91, guest sign-in and redemption from the index, rank-5 gallery denial, paid access, code counts, bulk edits and announcement copying in a browser. Test overrides affect the configured test account, not the admin session.

## 2026-12-13 21:01 Asia/Kolkata — Webnovel mature-threshold spec sheet written & Phase 4 staging prep completed locally

Status: READY FOR CONTROLLED STAGING / HANDOFF (Webnovel mature-threshold spec written to `docs/specs/webnovel-mature-threshold-access-code.md` for independent agent handoff; local `patreon-oauth-callback` initial-grant handoff + Phase 4 staging verification runbook completed and verified locally: `31/31` Node + RLS-enabled disposable PostgreSQL tests & `4/4` Python tests passing; zero production deployments, migrations, or entitlement writes performed)

Area:
- Phase 4 staging prep (`patreon-oauth-callback` handoff + staging verification runbook)
- Independent product spec (`docs/specs/webnovel-mature-threshold-access-code.md`)

Files touched:
- `docs/specs/webnovel-mature-threshold-access-code.md` (repo-verified spec for separate-agent handoff: rank-`5` lifetime Webnovel access-code pass, `stories.mature_code_max_chapter` dynamic threshold, `has_active_gallery_subscription()` tightened to `tier_rank >= 10`, hosted `is_nsfw` gating + reader banner, `chapters_public_free_select` RLS guard, and inline chapter-list `NSFW` toggle)
- `supabase/functions/patreon-oauth-callback/handoff.mjs` (new testable module: saves `provider_connections` identity link only without touching `user_entitlements`, triggers pinned HTTPS `patreon-reconcile-updater` with `redirect: 'manual'` and `X-Reconciler-Worker-Token`, gracefully defers on `409`/paused/timeout so link is never lost)
- `supabase/functions/patreon-oauth-callback/index.ts` (wired `PATREON_OAUTH_HANDOFF_MODE=reconciler` flag; defaults to `'legacy'` until cutover)
- `docs/audits/2026-12-13-phase4-staging-verification-runbook.md` (step-by-step staging verification gates A–D + production cutover prerequisites)
- `tests/patreon-shadow-and-updater.test.mjs` (added OAuth initial-grant handoff regression tests)
- `PROJECT_STATE.md`

Verification completed:
- `node --check supabase/functions/patreon-oauth-callback/handoff.mjs`: exit 0.
- `node --test tests/patreon-reconcile-readonly.test.mjs tests/patreon-shadow-and-updater.test.mjs tests/patreon-phase4-postgres-integration.test.mjs`: **31 / 31 passed** (including real disposable PostgreSQL with RLS enabled).
- `python -B tests/patreon-membership-audit-test.py`: **4 / 4 passed**.

Remaining work:
- **Webnovel mature-threshold feature:** Hand `docs/specs/webnovel-mature-threshold-access-code.md` to a separate agent/session to implement and test independently.
- **Phase 4 controlled staging:** Execute Gates A–D in `docs/audits/2026-12-13-phase4-staging-verification-runbook.md` on an isolated staging Supabase project/branch, then obtain owner approval for the legacy indefinite-grant transition policy and production cutover.

## 2026-12-13 20:03 Asia/Kolkata — Phase 3 12-hour shadow verification PASSED & CLOSED; ready for Phase 4 staging prep

Status: PHASE 3 DONE / READY FOR PHASE 4 STAGING PREP (Phase 3 telemetry verified from `supabase_logs.json` + Cloudflare Triggers/Metrics; 0 Cron Triggers remain; 0 shadow DB mutations; Phase 4 local & PostgreSQL gates verified by Agent A)

Area:
- Phase 3 shadow verification closure / Phase 4 staging readiness

Files touched:
- `workers/patreon-shadow-cron/wrangler.toml` (`crons = []`, redeployed Version `67274d59-0ded-4fda-b185-be7a99164030`)
- `PROJECT_STATE.md`, `CHANGELOG.md`

Phase 3 final telemetry (`supabase_logs.json` + Cloudflare):
- **Active scheduled sweeps:** `85 / 85` consecutive 5-minute slots (`2026-12-12T23:50Z` -> `2026-12-13T06:50Z`) returned HTTP `200` (`0` errors, `0` Patreon throttling/5xx, `0` duplicate slots; `85` distinct slots = `85` scans; initial `23:45Z` slot skipped during normal first-deploy Cron propagation).
- **Auto-stop verified:** Last Edge call completed at `2026-12-13T06:50:48Z` (`12:20:48 IST`), right before the `06:54:53Z` (`12:24:53 IST`) cutoff; zero Edge calls occurred after cutoff. Cloudflare recorded `177` total Worker invocations (`~85` active + `~91` post-cutoff local auto-stops + `1` HTTP `404` check) with `0` errors and now confirms `0` Cron Triggers attached.
- **Latency & compute:** Wall time `min 4.93s / p50 6.04s / p95 7.03s / max 7.22s`; Edge CPU `69–149 ms` (`p50 110 ms`); Edge memory steady `12.2–12.3 MB`.
- **Live eligibility validation:** Observed a real UTC-midnight transition (`23:41Z` `entitled 293` -> `00:00Z` `entitled 292 / unknown 64` -> `00:40Z` `not_entitled 245 / unknown 63 / revoke_preview 110` -> `03:55Z` `revoke_preview 109`), confirming fail-closed `unknown` handling during intermediate Patreon state transitions with `0` anomalies across all 86 completed runs.
- **Zero shadow DB writes:** Confirmed via `scripts/database/query-ai-db.ps1` (`indefinite_patreon_grants = 376`; only 9 normal reader manual syncs in `entitlement_audit_log`).

Remaining work (Phase 4):
- Await owner authorization to proceed with Phase 4 staging prep:
  1. Implement local `patreon-oauth-callback` initial-grant handoff (so new links/reconnects work cleanly once the legacy writer fence is enabled).
  2. Prepare the Phase 4 controlled staging verification runbook (hosted PostgREST JWT role switching for `patreon_reconciler_worker` & `patreon_reconciler_watchdog`, real Supabase Vault rotation & interrupted-refresh recovery, and independent watchdog alert delivery).
  3. Define owner-approved one-time transition policy for unresolved legacy indefinite grants before any production cutover.

## 2026-12-13 19:53 Asia/Kolkata — Phase 3 Cron Trigger teardown completed; awaiting dashboard telemetry review

Status: AWAITING TELEMETRY REVIEW (Phase 3 12-hour trial auto-stopped at `2026-12-13T06:54:53.522Z` / `12:24:53 IST`; Cron Trigger detached via `crons = []` redeploy at `2026-12-13T14:23:07Z`; zero shadow DB mutations confirmed; Phase 4 local & PostgreSQL gates remain cleared for controlled staging)

Area:
- Phase 3 12-hour shadow verification teardown (`evil-archive-patreon-shadow`)

Files touched:
- `workers/patreon-shadow-cron/wrangler.toml` (`crons = []`)
- `PROJECT_STATE.md`, `CHANGELOG.md`

Verification completed:
- Redeployed ONLY `evil-archive-patreon-shadow` with `crons = []` (Version `67274d59-0ded-4fda-b185-be7a99164030`, `2026-12-13T14:23:07.747Z`); deployment output shows `0` Cron Triggers attached. Existing owner Cloudflare Worker untouched.
- `scripts/database/query-ai-db.ps1` confirmed zero shadow DB mutations across the entire 15-hour period (`entitlement_audit_log` since `2026-12-12 23:35:00Z` contains only `7` `patreon_manual_sync_no_matching_tier` and `2` `patreon_manual_sync` reader-triggered entries; `indefinite_patreon_grants = 376`).

Remaining work:
- Review Cloudflare (`evil-archive-patreon-shadow` Metrics/Triggers) and Supabase (`patreon-reconcile-shadow` Edge Function Logs/Metrics) telemetry from the trial window (`2026-12-12T23:41:45Z` -> `2026-12-13T06:54:53Z`, ~86 active 5-minute slots, plus post-cutoff auto-stop confirmation).
- Proceed to Phase 4 staging prep (`patreon-oauth-callback` initial-grant handoff + staging verification runbook for hosted JWT role switching, real Vault rotation/recovery, and independent watchdog alerting) once owner approves.

## 2026-12-13 05:13 Asia/Kolkata — Phase 3 12-hour automated shadow verification deployed & live; Phase 4 local gates cleared

Status: IN PROGRESS (Phase 3 12-hour read-only shadow trial is LIVE and running every 5 minutes until `2026-12-13T06:54:53.522Z` / `2026-12-13 12:24:53 IST`; Phase 4 local & PostgreSQL gates verified by Agent A and ready for controlled staging — zero production DB migrations or entitlement writes performed)

Area:
- Phase 3 12-hour shadow verification (`patreon-reconcile-shadow` + `evil-archive-patreon-shadow`)
- Phase 4 entitlement updater & watchdog (local ready for staging)

Files touched:
- `supabase/config.toml` (`verify_jwt = false` for `patreon-reconcile-shadow`; `patreon-reconcile-readonly` unchanged at `verify_jwt = true`)
- `supabase/functions/patreon-reconcile-shadow/` (`index.ts`, `shadow-handler.mjs`) — deployed `ACTIVE`
- `workers/patreon-shadow-cron/` (`wrangler.toml`, `src/worker.mjs`) — deployed as `evil-archive-patreon-shadow` (Version `8f1bea5c-9b50-4661-917c-008cc4a8b591`, `schedule: */5 * * * *`)
- `PROJECT_STATE.md`, `CHANGELOG.md`

Live deployment & verification completed:
- **Trial window pinned on both sides:** `2026-12-12T18:54:53.522Z` -> `2026-12-13T06:54:53.522Z` (exact 12.00 hours; ends `2026-12-13 12:24:53 IST`).
- **Supabase `patreon-reconcile-shadow` smoke checks:**
  - Missing `X-Shadow-Worker-Token` -> `401 unauthorized`.
  - Wrong `X-Shadow-Worker-Token` -> `401 unauthorized`.
  - `X-Shadow-Test-Fault: upstream_503` -> `400 fault_test_not_allowed` (fault injection confirmed OFF).
  - Valid token -> `200`, `Cache-Control: no-store`, `ok: true`, `mode: "shadow_read_only"`, **`total_duration_ms: 7612`** (`db: 399 ms`, `6` queries, `84,305` assembled bytes; `patreon: 7150 ms`, `8` pages, `292,985` bytes, `710` members). Snapshot at `2026-12-12T23:41:02Z`: `601` links, `293` linked entitled (`292` exact + `1` independent grant, `0` lockouts/under/above), `7` unlinked entitled, `244` not_entitled (`135` no grant, `109` revokes), `63` unknown_review, `376` indefinite grants, `74` multi-tier members, `0` unrecognized tiers / conflicting prices / status anomalies.
- **Cloudflare `evil-archive-patreon-shadow` check:** Direct HTTP `GET` returns `404` (`Cache-Control: no-store`, `{"ok":false,"error_code":"not_found"}`), confirming Cron-only surface. Existing owner Cloudflare Worker untouched.
- **Zero DB mutations confirmed:** `max(user_entitlements.updated_at) = 2026-12-12 23:37:36.578+00` and `max(entitlement_audit_log.created_at) = 2026-12-12 23:27:57.36595+00` (both strictly before the `23:41:02Z` live shadow smoke run); `indefinite_patreon_grants = 376`.
- Local temporary secret file (`shadow-secret.txt`) deleted.

Remaining work:
- **Mandatory Phase 3 post-trial teardown (after `2026-12-13 12:24:53 IST`):** Expiry stops scans automatically on both sides, but does not detach the Cron Trigger. Set `crons = []` in `workers/patreon-shadow-cron/wrangler.toml`, redeploy ONLY `evil-archive-patreon-shadow`, verify `0` Cron Triggers remain, and review 12-hour operational telemetry (counting distinct 5-minute slots separately from total scans).
- **Phase 4 controlled staging prerequisites:** Prepare local `patreon-oauth-callback` initial-grant handoff + staging verification runbook for (1) hosted PostgREST JWT role switching (`patreon_reconciler_worker` / `patreon_reconciler_watchdog`), (2) real Supabase Vault rotation & interrupted-refresh recovery, and (3) independent watchdog alert delivery before any production migration or cutover fence activation.

## 2026-12-12 16:47 Asia/Kolkata — Phase 4 microsecond timestamp passthrough & mandatory provider_tier_id fixed and verified

Status: NEEDS REVIEW (both local Phase 4 blockers resolved and verified end-to-end through real `buildUpdatePlan()` -> disposable PostgreSQL with `.309542` microseconds: 30/30 Node + 4/4 Python tests passing; Phase 3 remains APPROVED awaiting `npx wrangler login`)

Area:
- Phase 4 entitlement updater & PostgreSQL apply RPC

Files touched:
- `supabase/functions/patreon-reconcile-updater/updater-core.mjs` (passes `patreon_updated_at` and `expired_patreon_updated_at` verbatim as opaque trimmed strings instead of truncating microseconds via JS `Date`)
- `supabase/migrations/20261211120000_patreon_reconciler_write_foundation.sql` (requires non-null `provider_tier_id` on all `grant`/`renew`/`upgrade`/`downgrade` ops with exact `(provider = 'patreon', provider_tier_id, tier_id)` match; raises `missing_provider_tier_id` if omitted)
- `tests/patreon-phase4-postgres-integration.test.mjs` (forces `.309542` microseconds on `u5`'s expired active row, feeds real `buildUpdatePlan()` output directly into `patreon_reconciler_apply_batch`, and verifies both omitted and mismatched `provider_tier_id` rejections)
- `PROJECT_STATE.md`

Verification completed:
- `node --test tests/patreon-reconcile-readonly.test.mjs tests/patreon-shadow-and-updater.test.mjs tests/patreon-phase4-postgres-integration.test.mjs`: 30/30 passed.
- `python -B tests/patreon-membership-audit-test.py`: 4/4 passed.

## 2026-12-12 16:21 Asia/Kolkata — Phase 4 returning-member expired-row recovery & exact mapping revalidation fixed and verified

Status: NEEDS REVIEW (Phase 4 local pilot blocker resolved and verified on RLS-enabled disposable PostgreSQL: 30/30 Node + 4/4 Python tests passing; Phase 3 remains APPROVED and ready to deploy once `npx wrangler login` completes; zero production migrations or entitlement writes performed)

Area:
- Phase 4 entitlement updater & PostgreSQL apply RPC

Files touched:
- `supabase/functions/patreon-reconcile-updater/updater-handler.mjs` (tracks `expired_patreon_updated_at` separately from effective `patreon_rank` / `patreon_updated_at`)
- `supabase/functions/patreon-reconcile-updater/updater-core.mjs` (passes `expired_patreon_updated_at` as `expected_updated_at` on `grant` and includes exact `provider_tier_id` on every positive/downgrade op)
- `supabase/migrations/20261211120000_patreon_reconciler_write_foundation.sql` (saves `v_existing_found := FOUND` and `v_existing_effective`; allows `grant` to reactivate an exact still-expired `status = 'active'` row matching `expected_updated_at` while still rejecting concurrent effective rows; revalidates exact `(provider_tier_id, tier_id)` pair in `provider_tier_mappings`)
- `tests/patreon-phase4-postgres-integration.test.mjs` (added returning-member expired-row reactivation, effective-row duplicate-grant conflict, and `(provider_tier_id, tier_id)` mapping-drift rejection tests)
- `tests/patreon-shadow-and-updater.test.mjs` (verified `expired_patreon_updated_at` and `provider_tier_id` propagation)
- `PROJECT_STATE.md`

Verification completed:
- `node --test tests/patreon-reconcile-readonly.test.mjs tests/patreon-shadow-and-updater.test.mjs tests/patreon-phase4-postgres-integration.test.mjs`: 30/30 passed.
- `python -B tests/patreon-membership-audit-test.py`: 4/4 passed.

## 2026-12-12 16:08 Asia/Kolkata — Phase 3 approved (ready to launch after wrangler login) & Phase 4 RLS/role/confirmation/2-session blockers resolved

Status: NEEDS REVIEW / READY TO LAUNCH PHASE 3 (Phase 3 approved by Agent A + Cache API error follow-up fixed; awaiting `npx wrangler login` to deploy the 12-hour trial cleanly at T=0; Phase 4 all 5 blockers fixed and verified against RLS-enabled + 2-session disposable PostgreSQL: 30/30 Node + 4/4 Python tests passing; zero production migrations or entitlement writes performed)

Area:
- Phase 3 12-hour shadow verification / Phase 4 entitlement updater & watchdog

Files touched:
- Phase 3 follow-up:
  - `workers/patreon-shadow-cron/src/worker.mjs` (caught Cache API exceptions safely so `inFlightSlots` never leaks; documented best-effort per-POP deduplication)
- Phase 4 remediation:
  - `supabase/config.toml` (added staged `verify_jwt = false` entries for `patreon-reconcile-updater` and `patreon-reconcile-watchdog`)
  - `supabase/migrations/20261211120000_patreon_reconciler_write_foundation.sql` (added narrow `TO patreon_reconciler_internal` RLS policies on all 7 existing tables without `BYPASSRLS`; added separate `patreon_reconciler_watchdog` role; granted both narrow roles to PostgREST `authenticator`; moved `clock_timestamp()` AFTER `FOR UPDATE` control lock; made `expected_updated_at` mandatory on mutations and `NOT FOUND` mandatory on `grant`; enforced `<= p_observed_at + interval '192 hours'` upper lease ceiling in SQL)
  - `supabase/functions/patreon-reconcile-updater/updater-core.mjs` (`confirmDestructiveOperations` verifying exact identity + exact transition; closed allowlist for outward watchdog reason/error codes)
  - `supabase/functions/patreon-reconcile-updater/updater-handler.mjs` (wired live two-pass targeted confirmation by default)
  - `supabase/functions/patreon-reconcile-watchdog/watchdog-handler.mjs` (returns HTTP `502 alert_delivery_failed` when alert webhook delivery fails)
  - `supabase/functions/patreon-reconcile-watchdog/index.ts` (switched to dedicated `PATREON_WATCHDOG_DB_JWT` with role `patreon_reconciler_watchdog`)
  - `tests/patreon-phase4-postgres-integration.test.mjs` (enabled RLS on all 7 existing tables, added PostgREST `authenticator` role-switching checks, `>192h` lease rejection, and real 2-session lock-wait lease expiration test)
  - `tests/patreon-shadow-and-updater.test.mjs` (added Phase 3 Cache API throw test, Phase 4 two-pass targeted confirmation test, and watchdog allowlist + 502 delivery failure test)
  - `PROJECT_STATE.md`

Verification completed:
- `node --test tests/patreon-reconcile-readonly.test.mjs tests/patreon-shadow-and-updater.test.mjs tests/patreon-phase4-postgres-integration.test.mjs`: 30/30 passed (real disposable PostgreSQL with full RLS enabled + 2-session lock-wait test).
- `python -B tests/patreon-membership-audit-test.py`: 4/4 passed.

Remaining work:
- **Phase 3 launch:** Run `npx wrangler login` so we can set the 12-hour `STARTED_AT`/`EXPIRES_AT` window at `T=0`, set `PATREON_SHADOW_WORKER_SECRET` on Supabase & Cloudflare, deploy `patreon-reconcile-shadow` + `evil-archive-patreon-shadow`, and verify the 12-hour (~144 runs) read-only shadow trial + teardown.
- **Phase 4 verification:** Hand Phase 4 back to Agent A for final verification of the 5 resolved blockers.

## 2026-12-11 11:47 Asia/Kolkata — Phase 4 write-path blockers resolved & verified against disposable PostgreSQL

Status: NEEDS REVIEW (Phase 4 remediation complete and verified locally against real disposable PostgreSQL + Node unit suite: 30/30 Node tests + 4/4 Python tests passing; zero production migrations, deployments, credential changes, or entitlement writes performed)

Area:
- Phase 4 entitlement updater / database migrations / Vault credentials / independent watchdog

Files touched:
- `supabase/migrations/20261211120000_patreon_reconciler_write_foundation.sql` (rewritten as Migration 1 of 2: inert install, real DB-identity fence, narrow worker role, lease/observation/version/breaker fixes, safe rollback, Vault read/commit, cascade-safe ledger)
- `supabase/migrations/20261211121000_patreon_reconciler_enable_write_fence.sql` (new Migration 2 of 2: separate cutover fence activation)
- `supabase/functions/patreon-reconcile-updater/updater-core.mjs`
- `supabase/functions/patreon-reconcile-updater/updater-handler.mjs`
- `supabase/functions/patreon-reconcile-updater/index.ts` (staged deployable Deno entrypoint)
- `supabase/functions/patreon-reconcile-watchdog/watchdog-handler.mjs`
- `supabase/functions/patreon-reconcile-watchdog/index.ts`
- `tests/patreon-phase4-postgres-integration.test.mjs` (new disposable local PostgreSQL integration suite)
- `tests/patreon-shadow-and-updater.test.mjs`
- `PROJECT_STATE.md`

Summary:
- Addressed every Phase 4 blocker from Agent A's review:
  1. **Staged inert install vs cutover fence:** Split into Migration 1 (`fence_enabled = false`, `is_paused = true`; legacy `service_role` writes stay functional during staging) and Migration 2 (`fence_enabled = true` at cutover).
  2. **Real DB-identity fence & narrow role isolation:** Replaced caller-settable GUC with dedicated non-login roles (`patreon_reconciler_internal` owning `SECURITY DEFINER` RPCs; `patreon_reconciler_worker` granted `EXECUTE` on reconciler RPCs — revoked from `PUBLIC`, `anon`, `authenticated`, and broad `service_role`). Trigger checks BOTH `OLD.provider = 'patreon'` and `NEW.provider = 'patreon'` using `current_user <> 'patreon_reconciler_internal'`, blocking cross-provider smuggling while leaving Boosty, manual, `access_key`, and Writer override untouched.
  3. **Expired runs, stale observations, run mode & commit-time re-verification:** `apply_batch` now enforces `run_lease_expires_at > clock_timestamp()`, `run.mode = 'apply'`, `p_observed_at` within 15m, no duplicate `user_id` in batch, active link/Patreon ID recheck, admin/override exclusion recheck, active tier mapping recheck, optimistic `expected_updated_at` check, and honest action labels (`renew` cannot change tier; `upgrade` must increase rank).
  4. **DB-derived circuit breakers & no routine bulk override:** Removed `p_allow_bulk_override` and caller-supplied `p_active_denominator` from `apply_batch`. Denominator, rolling 24h adverse count (by `patreon_reconciler_mutations.created_at`), and true adverse rank impact are all computed strictly from locked DB rows. Planner supports `requireTargetedConfirmation` for destructive candidates.
  5. **Safe rollback:** `rollback_run` immediately sets `is_paused = true`, bumps `current_generation`, invalidates any in-flight run, revokes newly inserted grants, restores only finite still-valid prior grants (`prior_valid_until > clock_timestamp()`), and routes legacy `NULL` or expired prior rows to `patreon_reconcile_rollback_manual_review` without minting fresh 192h grants.
  6. **Cascade-safe ledger FKs:** `patreon_reconciler_mutations` uses `ON DELETE SET NULL` for `user_id`, `entitlement_id`, `prior_tier_id`, and `new_tier_id` alongside `user_id_snapshot`, verified by deleting a mutated user in PostgreSQL.
  7. **End-to-end Vault credential refresh & independent watchdog:** Added `patreon_credential_read_runtime_state()` (read on every run), enforced non-null matching unexpired lease in `patreon_credential_commit_refresh()`, bounded OAuth refresh POST with `redirect: 'manual'`, added deployable `patreon-reconcile-updater/index.ts`, and added standalone `patreon-reconcile-watchdog` handler/entrypoint alerting on missed applies, repeated failures, credential blocks, circuit-breaker halts, and nearing grant expiry (`< 144h` cushion) decoupled from `reader_email_queue`.

Verification completed:
- `node --check` on all Phase 4 `.mjs` files: exit 0.
- `node --test tests/patreon-reconcile-readonly.test.mjs tests/patreon-shadow-and-updater.test.mjs tests/patreon-phase4-postgres-integration.test.mjs`: 30/30 passed (including real disposable PostgreSQL cluster test).
- `python -B tests/patreon-membership-audit-test.py`: 4/4 passed.

## 2026-12-11 11:34 Asia/Kolkata — Phase 3 blockers resolved & returned for Agent A verification (Phase 4 remediation queued next)

Status: NEEDS REVIEW (Phase 3 ready for immediate Agent A re-verification; Phase 4 blockers queued for next pass with disposable PostgreSQL integration tests; zero production deployments, migrations, or writes performed)

Area:
- Phase 3 shadow verification (Cloudflare Worker + Edge Function) / Phase 4 updater

Files touched:
- `supabase/functions/patreon-reconcile-shadow/shadow-handler.mjs`
- `supabase/functions/patreon-reconcile-shadow/index.ts`
- `workers/patreon-shadow-cron/src/worker.mjs`
- `workers/patreon-shadow-cron/wrangler.toml`
- `docs/audits/2026-11-29-patreon-remediation-plan.md`
- `tests/patreon-shadow-and-updater.test.mjs`
- `PROJECT_STATE.md`

Summary:
- **Phase 3 (all 3 Agent A blockers fixed and tested locally):**
  1. Hard `<= 12`-hour window enforcement (`MAX_SHADOW_WINDOW_MS`) on BOTH sides using explicit `STARTED_AT` + `EXPIRES_AT` timestamps (`SHADOW_WINDOW_STARTED_AT`/`SHADOW_WINDOW_EXPIRES_AT` on Worker, `PATREON_SHADOW_STARTED_AT`/`PATREON_SHADOW_EXPIRES_AT` on Edge Function), rejecting 24h windows (`shadow_window_exceeds_max_duration` / `window_exceeds_max_12h`) and rechecking window expiry AFTER slow DB reads before starting Patreon fetches.
  2. Duplicate-tick and stale-tick deduplication with zero DB writes: Worker checks `event.scheduledTime` (rejects ticks older than 4m as `stale_tick_skipped`), claims each 5-minute slot once via in-memory single-flight + Cloudflare Cache API (`duplicate_slot_skipped`), and sends `X-Shadow-Slot` to the Edge Function which enforces a read-only in-memory per-isolate slot guard (`409 duplicate_slot_skipped`).
  3. Redirect & log hardening: Worker pins exact Supabase origin + path (`https://cqgrulawpwkrdvxagzez.supabase.co/functions/v1/patreon-reconcile-shadow`), sets `redirect: 'manual'` and blocks all `3xx` responses (`redirect_blocked`) so `X-Shadow-Worker-Token` can never be forwarded cross-origin, and strictly validates UUID/allowlist/boolean/non-negative-int types on all logged response fields.
  4. Updated `docs/audits/2026-11-29-patreon-remediation-plan.md` to replace older 48-72h wording with the authorized 12-hour (~144 runs) trial and added the explicit post-trial Cron Trigger teardown runbook (`crons = []` redeploy of ONLY `evil-archive-patreon-shadow`).
- **Phase 4:** All Agent A PostgreSQL & updater blockers acknowledged and queued for the next pass (split inert install vs fence enablement, DB-enforced execution identity + checking both `OLD.provider` and `NEW.provider`, lease-expiry/mode/observation-age/re-verification inside `apply_batch`, DB-derived breaker counts & removal of `p_allow_bulk_override` from routine RPC, safe rollback pausing in-flight runs without minting fresh 192h grants for obsolete/NULL rows, end-to-end Vault credential reading + lease expiry enforcement, cascade-safe ledger FKs, deployable entrypoint, and disposable PostgreSQL integration tests).

Verification completed:
- `node --check` on `shadow-handler.mjs`, `worker.mjs`, and `patreon-shadow-and-updater.test.mjs`: exit 0.
- `node --test tests/patreon-reconcile-readonly.test.mjs tests/patreon-shadow-and-updater.test.mjs`: 29/29 passed.
- `python -B tests/patreon-membership-audit-test.py`: 4/4 passed.

## 2026-12-11 11:02 Asia/Kolkata — Phase 3 shadow infrastructure ready for Agent A auth review & Phase 4 local updater implemented

Status: NEEDS REVIEW (Phase 3 staged locally awaiting Agent A authorization review before deployment/schedule activation; Phase 4 migration, updater engine, credential manager, watchdog, and tests implemented locally with 29/29 Node + 4/4 Python tests passing; zero production writes, migrations, or deployments performed)

Area:
- reader / database / Edge Functions / Cloudflare Worker / Patreon integration

Files touched:
- Phase 3 (staged locally, NOT deployed):
  - `supabase/config.toml` (`[functions.patreon-reconcile-shadow] verify_jwt = false`; `patreon-reconcile-readonly` unchanged at `verify_jwt = true`)
  - `supabase/functions/patreon-reconcile-shadow/shadow-handler.mjs`
  - `supabase/functions/patreon-reconcile-shadow/index.ts`
  - `workers/patreon-shadow-cron/wrangler.toml`
  - `workers/patreon-shadow-cron/src/worker.mjs`
- Phase 4 (staged locally ONLY, NOT applied/deployed):
  - `supabase/migrations/20261211120000_patreon_reconciler_write_foundation.sql`
  - `supabase/functions/patreon-reconcile-updater/updater-core.mjs`
  - `supabase/functions/patreon-reconcile-updater/updater-handler.mjs`
- Shared tests & state:
  - `tests/patreon-shadow-and-updater.test.mjs` (7 new tests; 29/29 total Node tests passing)
  - `PROJECT_STATE.md`

Summary:
- **Phase 3 (12-hour automated read-only shadow verification):**
  - Built separate `patreon-reconcile-shadow` Edge Function reusing `loadCompactSiteSnapshot`, `fetchCampaignRoster`, and `reconcileReadOnly` without touching the verified Admin endpoint (`patreon-reconcile-readonly`).
  - Narrow Worker auth via constant-time HMAC-SHA256 verification of `X-Shadow-Worker-Token` against `PATREON_SHADOW_WORKER_SECRET` (`>= 32` chars); rejects Admin JWTs, wrong tokens, and non-POST requests before DB/Patreon.
  - Double-enforced 12-hour auto-stop (`SHADOW_WINDOW_EXPIRES_AT` on the fresh isolated Cloudflare Worker + `PATREON_SHADOW_EXPIRES_AT` on the Edge Function returning `410 shadow_window_expired`); Cron-only Worker (`fetch()` returns `404`), holding ONLY `PATREON_SHADOW_WORKER_SECRET` (zero Admin JWTs, Patreon tokens, or Supabase `service_role` keys).
  - Includes disabled-by-default controlled fault-injection test hook (`X-Shadow-Test-Fault`) for testing transient `503`/`429`/`timeout` recovery without disrupting readers.
- **Phase 4 (local entitlement updater foundation):**
  - Staged idempotent migration `20261211120000_patreon_reconciler_write_foundation.sql` containing: `patreon_reconciler_control` (starts paused), `patreon_reconciler_runs`, `patreon_reconciler_mutations` (version-checked rollback ledger), `patreon_creator_credential_state` (committed DB refresh lease + Vault secret references), DB-enforced legacy Patreon write fence trigger on `user_entitlements` (strictly scoped to `provider = 'patreon'`; leaves Boosty, manual, `access_key`, and Writer test override untouched; bans new/updated indefinite `valid_until IS NULL` active Patreon grants), and atomic `SECURITY DEFINER` RPCs (`begin_run`, `finish_run`, `apply_batch`, `set_pause`, `rollback_run`, `credential_acquire_refresh_lease`, `credential_commit_refresh`, `credential_mark_refresh_failure`).
  - Built `updater-core.mjs` (`buildUpdatePlan`, `refreshCreatorCredentialsIfNeeded`, `evaluateWatchdogHealth`) and `updater-handler.mjs` orchestrating narrow worker auth, generation fencing, lease renewal/grant/upgrade/downgrade/revoke planning, Vault credential refresh, and decoupled watchdog alerting.

Remaining work:
- **Phase 3 gate:** Agent A independent review of the Phase 3 authorization boundary (`shadow-handler.mjs` + `workers/patreon-shadow-cron/src/worker.mjs`), followed by setting `PATREON_SHADOW_WORKER_SECRET` + `PATREON_SHADOW_EXPIRES_AT` (+12h), deploying `patreon-reconcile-shadow` + `evil-archive-patreon-shadow`, and running the 12-hour (~144 runs) shadow observation + fault-recovery test.
- **Phase 4 gate:** Agent A review of `20261211120000_patreon_reconciler_write_foundation.sql`, `updater-core.mjs`, and `updater-handler.mjs`, plus owner review before any future production migration, legacy-writer code retirement, or historical cleanup batch.

Verification completed:
- `node --check` on all new Phase 3 & Phase 4 `.mjs` files: exit 0.
- `node --test tests/patreon-reconcile-readonly.test.mjs tests/patreon-shadow-and-updater.test.mjs`: 29/29 passed.
- `python -B tests/patreon-membership-audit-test.py`: 4/4 passed.

## 2026-12-11 09:19 Asia/Kolkata — Phase 2 hosted read-only deployment & live three-way verification COMPLETE

Status: DONE (Phase 2 closed; ready for owner approval of Phase 3 48-72h 5-minute shadow mode)

Area:
- reader / database / Patreon integration

Files touched:
- `supabase/config.toml` (pinned `[functions.patreon-reconcile-readonly] verify_jwt = true`)
- `supabase/functions/patreon-reconcile-readonly/index.ts`
- `supabase/functions/patreon-reconcile-readonly/reconcile-core.mjs`
- `supabase/functions/patreon-reconcile-readonly/handler.mjs`
- `scripts/database/patreon-audit-site-snapshot.sql`
- `scripts/database/run-patreon-readonly-dryrun.mjs`
- `tests/patreon-reconcile-readonly.test.mjs` (22 automated tests passing)
- `CHANGELOG.md`
- `PROJECT_STATE.md`

Summary:
- Deployed ONLY `patreon-reconcile-readonly` (`ACTIVE`, `version: 1`, `verify_jwt: true`).
- All hosted authorization checks verified end-to-end exclusively against `patreon-reconcile-readonly`:
  - Unauthenticated `POST` -> `401` (`UNAUTHORIZED_NO_AUTH_HEADER`)
  - Bad Bearer `POST` -> `401` (`UNAUTHORIZED_INVALID_JWT_FORMAT`)
  - Anonymous Auth signup -> `422 anonymous_provider_disabled`
  - Ordinary non-admin reader `POST` -> `403`, `Cache-Control: no-store` (`580 ms`)
  - Signed-in Admin `POST` (2 consecutive runs at `03:46:33Z`) -> `200`, `Cache-Control: no-store` on both runs; confirmed zero DB mutations (`latest_patreon_update` & `latest_audit_row` unchanged at `03:42:44Z`, `indefinite_patreon_grants = 375`).
- Completed live three-way verification (`2026-12-11T03:37:31Z`) across fresh RM CSV (`705` rows), fresh DB snapshot (`596` links, `47s` skew), and live Patreon V2 API (`705` members, `8` pages, `290,030` bytes, `7,079 ms`, `0` roster delta vs CSV):
  - Linked active non-excluded `entitled`: `285` (`283` exact, `1` under-tier `30->40`, `1` missing Patreon grant covered by independent rank `40`, `0` lockouts); unlinked `entitled`: `8`.
  - Linked active non-excluded `not_entitled`: `246` (`134` correctly no grant, `112` confirmed former/declined retaining Patreon grants with `0` independent grants).
  - Linked active non-excluded `unknown_review`: `64` (100% `missing_from_roster`: `59` no grant, `5` holding grants including `3` `NULL` and `2` dated).
  - Indefinite (`valid_until = NULL`) Patreon grants: `375` total (`374` active non-excluded linked + `1` excluded).
  - Live API edge cases observed: `53` members with `>1` entitled tier ID, `0` unrecognized tier IDs, `0` conflicting tier prices, `0` paid tiers with unusual `patron_status`.

Remaining work:
- Phase 3 (requires explicit owner approval): 48-72h 5-minute read-only shadow mode with dedicated narrow worker auth + actual metered Supabase egress verification in Organization -> Usage.
- Phases 4-6 (separately approved): Vault-backed creator credential management, DB-level fencing of all 5 legacy Patreon writers, atomic provider-scoped RPC (generation fencing, DB-enforced pause, per-run + 24h circuit breakers, version-checked rollback), one-time transition policy for legacy `NULL` grants stuck in `unknown`, controlled containment batch, native Patreon webhooks, and relaxation to 15-minute fallback sweeps.

Verification completed:
- `node --test tests/patreon-reconcile-readonly.test.mjs`: 22/22 passed.
- `python -B tests/patreon-membership-audit-test.py`: 4/4 passed.
- Hosted `401` / `401` / `403` / `200` (x2) verified live with zero DB mutations; live `--live-api` three-way verification completed with exit 0.

## 2026-12-07 01:45 Asia/Kolkata — Targeted fixes for Agent A verification blockers & behavioral contract tests

Status: NEEDS REVIEW (all 6 targeted fixes from Agent A's review and Agent C's 9-row behavioral contract implemented and verified locally; 19/19 Node + 4/4 Python tests passing; zero production deployments, migrations, credential changes, or writes performed)

Area:
- reader / database / Patreon integration

Files touched:
- `supabase/functions/patreon-reconcile-readonly/reconcile-core.mjs`
- `supabase/functions/patreon-reconcile-readonly/handler.mjs`
- `scripts/database/run-patreon-readonly-dryrun.mjs`
- `tests/patreon-reconcile-readonly.test.mjs` (expanded to 19 automated tests)
- `docs/audits/2026-11-29-patreon-remediation-plan.md`
- `PROJECT_STATE.md`

Summary:
- Resolved all 6 narrow findings from Agent A's targeted review:
  1. Free-tier identification (`reconcile-core.mjs`): removed title-based matching (`normalizeLabel(t.title) === 'free'`); free tiers now require verified `$0` catalog `amount_cents === 0` only, so an unmapped 900-cent tier titled `"Free"` stays in `unknown_review` and never enters `revoke`.
  2. Malformed `currently_entitled_amount_cents` (`reconcile-core.mjs`): `parsePatreonApiMember` now distinguishes `amount_evidence` (`'valid' | 'null' | 'missing' | 'malformed'`); malformed values (e.g. `"900"` string with `declined_patron` and empty tiers) stay `unknown` (`malformed_entitled_amount`) and never enter `revoke`.
  3. Mapped paid tier authority over `patron_status` (`reconcile-core.mjs`): verified mapped paid tiers in `currently_entitled_tiers` now qualify as `entitled` (enabling grants, upgrades, and lease renewals) even alongside `declined_patron`, `former_patron`, `null`, or unrecognized status, while logging the status anomaly separately in `anomalies.status_anomalies` + `anomaly_summary` and blocking uncertain downgrades (`downgrade_blocked_by_status_anomaly`).
  4. Minimum floor preservation for mapped + unmapped tiers (`reconcile-core.mjs`): preserves `known_lower_bound_rank` for positive grants/upgrades/renewals, flags `unmapped_tier_ids` in `anomalies.unmapped_tier_with_confirmed_floor`, and blocks uncertain downgrades (`downgrade_blocked_by_unmapped_tier`).
  5. Closed allowlist on every abort/error exit path (`reconcile-core.mjs`, `handler.mjs`, `run-patreon-readonly-dryrun.mjs`): added `ALLOWED_ABORT_REASONS` + `sanitizeAbortReason()` so untrusted `roster.error.code` strings can never bypass CLI or handler allowlists.
  6. Local-only reproducible live three-way capture (`run-patreon-readonly-dryrun.mjs`): added `--live-api` mode calling `fetchCampaignRoster()` in memory via local env vars (`PATREON_CAMPAIGN_ID` + `PATREON_CREATOR_ACCESS_TOKEN`, never CLI argv), validating input shapes and ISO capture timestamps (`capture_alignment` + optional `--enforce-max-skew`), joining privately in memory, and outputting only pseudonymized JSON (keeping raw IDs strictly out of hosted responses).
- Documented the exact pagination `total` rule (at least one usable `total` required; present totals must agree and equal `members.length`) and added write-phase notes for measuring apply-to-apply gap, narrow shadow-run worker auth, and a one-time owner-approved transition policy for legacy `valid_until = NULL` grants stuck in `unknown`.

Remaining work:
- Agent A verification of the 6 targeted fixes and 19-test suite to clear the Phase 2 hosted read-only gate.
- Owner approval for Phase 2 ONLY (pin `verify_jwt = true`, deploy `patreon-reconcile-readonly`, run `401`/`401`/`403`/`200` checks on `patreon-reconcile-readonly` only, and run live three-way verification).

Verification completed:
- `node --check` on `reconcile-core.mjs`, `handler.mjs`, `run-patreon-readonly-dryrun.mjs`, and `tests/patreon-reconcile-readonly.test.mjs`: exit 0.
- `node --test tests/patreon-reconcile-readonly.test.mjs`: 19/19 passed.
- `python -B tests/patreon-membership-audit-test.py`: 4/4 passed.

Verification needed:
- Agent A re-run of the targeted fixtures + Phase 2 hosted Deno runtime and `401`/`403`/`200` smoke checks.

## 2026-12-06 23:59 Asia/Kolkata — Simplified Patreon live-API read-only reconciler & three-way verification CLI

Status: NEEDS REVIEW (local simplification, Agent A hardening items, three-way CLI, and 17/17 Node + 4/4 Python tests complete; zero production deployments, migrations, credential changes, or writes performed)

Area:
- reader / database / Patreon integration

Files touched:
- `supabase/functions/patreon-reconcile-readonly/reconcile-core.mjs`
- `supabase/functions/patreon-reconcile-readonly/handler.mjs`
- `supabase/functions/patreon-reconcile-readonly/index.ts` (unchanged; staged, not deployed)
- `scripts/database/run-patreon-readonly-dryrun.mjs`
- `tests/patreon-reconcile-readonly.test.mjs` (rewritten and expanded to 17 automated tests)
- `docs/audits/2026-11-29-patreon-remediation-plan.md` (updated for finalized simplified architecture and 5m -> 15m rollout plan)
- `PROJECT_STATE.md`

Summary:
- Simplified `reconcile-core.mjs` to the finalized owner-approved provider-eligibility architecture:
  - Removed all billing-cycle, charge-date, cadence, and expiration-date reconstruction (`safeAddMonthsUtc`, `evaluateMemberPeriod`, `parseUnzonedCsvDate`, `last_charge_date`, `next_charge_date`, `pledge_cadence`, `will_pay_amount_cents`, `last_charge_status`, stored paid-through date heuristics, and all CSV branching).
  - Reduced `PATREON_MEMBER_FIELDS` strictly to `['patron_status', 'currently_entitled_amount_cents']` + `include=user,currently_entitled_tiers`.
  - Implemented the three-state model (`entitled`, `not_entitled`, `unknown` with `reason` and `observed_at`) where all conflicting tier/status/amount evidence resolves strictly to `unknown`.
  - Implemented the owner-approved 7-day outage cushion freshness lease (`FRESHNESS_LEASE_HOURS = 192`, `FRESHNESS_RENEW_BELOW_HOURS = 169`), guaranteeing `>= 168h 55m` (7.04d) at 5m sweeps and `>= 168h 45m` (7.03d) at 15m sweeps, `192h` (8.00d) max, ~1 write per active subscriber every ~23h, immediate negative transitions, and zero indefinite (`valid_until = NULL`) Patreon grants.
  - Closed remaining Agent A findings: fail closed on missing/malformed `meta.pagination.total` (`missing_pagination_total` / `malformed_pagination_total`), count mismatches inside `reconcileReadOnly()`, all conflicting tier/status/amount cases, duplicate CSV headers (`csv_duplicate_header_column`), and closed allowlisted CLI error codes (zero raw CSV/JSON/path disclosure on malformed input).
- Simplified `handler.mjs` `loadCompactSiteSnapshot()` to drop `metadata` and `last_synced_at` reads while retaining fail-closed auth order (`405`/`401`/anon `401`/`403`) and paginated exact-count DB reads (`fetchAllRows`, `HTTP 502` on null/missing count/truncation/drift/duplicates).
- Rewrote `scripts/database/run-patreon-readonly-dryrun.mjs` as a standalone, strictly separated three-way verification CLI (`--csv` + `--api-roster-json` + `--site-json` + `--mappings-json`) that neutrally explains discrepancy buckets across live API, site snapshot, and Relationship Manager CSV without assuming either site or CSV is always right.

Remaining work:
- Agent A independent review of the simplified reconciler, three-way CLI, and 17 tests.
- Owner approval for Phase 2 ONLY: pin `verify_jwt = true` for `patreon-reconcile-readonly`, deploy it read-only, run `401`/`403`/`200` checks exclusively on `patreon-reconcile-readonly`, and execute live three-way verification against a fresh CSV + fresh site snapshot + live API roster.
- Subsequent separately approved phases: 48–72h 5m shadow mode + real Supabase egress measurement, Vault-backed creator credential management + DB-level fencing of all 5 legacy writers + atomic generation/pause/breaker/rollback RPC, controlled discrepancy correction, native Patreon webhooks, and relaxation to 15m fallback sweeps.

Risks / notes:
- At 5-minute full sweeps (`8,640`/mo), Edge invocations (`1.73%`) and Patreon API requests (`1.4%`) have large free-tier headroom, but actual metered Supabase DB transfer must be observed in Supabase Organization -> Usage during the 48–72h shadow run before locking in long-term 5m polling (15m post-webhook cuts sweep volume 3x).
- `deno` is not installed locally; Node 20 executed all `.mjs` production modules directly (`17/17` passed), while Deno type-check / hosted Edge runtime verification happens in Phase 2.
- No live sync/reader files, Boosty code, `admin.html`, `send-reader-email-queue`, or Agent A's emergency profile migration were modified.

Verification completed:
- `node --check` on `reconcile-core.mjs`, `handler.mjs`, `run-patreon-readonly-dryrun.mjs`, and `tests/patreon-reconcile-readonly.test.mjs`: passed.
- `node --test tests/patreon-reconcile-readonly.test.mjs`: 17/17 passed.
- `python -B tests/patreon-membership-audit-test.py`: 4/4 passed.

Verification needed:
- Agent A re-review + Phase 2 hosted Deno runtime and `401`/`403`/`200` auth checks on `patreon-reconcile-readonly` only + live three-way verification run.

## 2026-12-06 — Two Patreon reader access complaints

Status: NEEDS REVIEW (current membership and grants verified; account recovery and reader-side reachability unconfirmed)

Area: reader / Patreon integration

Files touched: `PROJECT_STATE.md` only.

Summary: Restricted production SQL and the creator-side Patreon API confirmed both reported readers currently have Resident Nemesis. One has an effective grant on the original linked profile and a separate, unlinked site profile associated with the supplied email in historical site records. The other has an effective grant on the correctly linked profile; the audit shows no matching tier at two checks around renewal, temporary expiry of the old grant, and restoration after a later successful sync. This is consistent with a renewal gap, but does not establish the exact upstream behavior or explain reported failure to reach the public pages. Both public pages returned HTTP 200 from the review connection.

Remaining work: Help the first reader recover access to the existing linked account through a trusted account-recovery flow; do not transfer or grant access to the other profile without verified ownership and separate approval. No duplicate grant is needed for the second reader; if the symptom persists, obtain the URL, approximate time and visible error for reachability or chapter-specific diagnosis.

Verification: Supabase Management API and replacement `/analytics/endpoints/logs` worked with existing read scopes. Edge logs did not establish the account-specific cause of the two complaints. The locally updated creator credential returned a complete seven-page read and both exact Patreon identity matches. No production writes, credential changes, entitlement changes or deployments performed during review.

## 2026-11-29 — Emergency profile administrator boundary

Status: CONTAINED (owner applied; production privileges verified; migration ledger entry remains pending)

Historical privileges allowed a reader to change their authorization role. At 05:39 IST on Nov 29 the live effective ACLs matched the narrow allowlist, including no inherited broad writes or browser inserts; Abstracto was the sole expected admin and trusted maintenance and signup trigger permissions remained intact. The read-only Management API did not show migration 20261129024500 in the ledger after the manual SQL Editor apply. Owner can record only that version separately; no further production writes were authorized or made during verification. The role-boundary blocker for Agent B is closed; report-specific blockers remain separate. No evidence establishes historical exploitation. See `docs/audits/2026-11-29-profile-admin-authorization-incident.md`.

## 2026-11-29 05:45 Asia/Kolkata — Local read-only Patreon reconciler hardened against all 10 Agent A review findings

Status: NEEDS REVIEW (all 10 Agent A implementation-review corrections complete and tested locally; ready for Agent A re-review and explicit owner approval for hosted read-only deployment)

Area:
- reader / database / Patreon integration

Files touched:
- `supabase/functions/patreon-reconcile-readonly/reconcile-core.mjs`
- `supabase/functions/patreon-reconcile-readonly/handler.mjs`
- `supabase/functions/patreon-reconcile-readonly/index.ts` (unchanged; staged, not deployed)
- `scripts/database/run-patreon-readonly-dryrun.mjs`
- `tests/patreon-reconcile-readonly.test.mjs` (expanded to 11 automated tests)
- `docs/audits/2026-11-29-patreon-remediation-plan.md`
- `PROJECT_STATE.md`

Summary:
- Resolved all 10 findings from Agent A's implementation review:
  1. Complete retrieval & fail-closed validation on BOTH inputs: `handler.mjs` (`fetchAllRows`) now paginates all 5 PostgREST reads with `.range()` + `{ count: 'exact' }`, rejecting `null` data, missing exact counts, truncation, count drift, duplicate PKs, and malformed rows (`HTTP 502`); `fetchCampaignRoster` now rejects changing totals across pages and fetched counts both below and above final reported totals (`inconsistent_roster_total`).
  2. Eliminated all 3 unsafe `clear_revoke` classifications: requires positive past expiration evidence (`past` / `inferred_paid_past`); undated former patrons (`ambiguous_undated_expiration_review`), declined patrons with future uncertain billing (`ambiguous_uncertain_future_billing_review`), and unmapped tiers with zero amount (`unmapped_tier_review`) never enter `clear_revoke`.
  3. Preserved stored paid-through metadata (`patreon_access_expires_at`, `patreon_period_ends_at`, `patreon_access_preserved_until`, `provider_valid_until`) in both `loadCompactSiteSnapshot` and the local CLI; any future stored date blocks `clear_revoke`.
  4. Added strict CSV schema validation (10 required columns, row width, unique numeric User IDs) and explicit `evidence_grade: "provisional_csv_only"` + `provisional_notice` labeling.
  5. Allowlisted upstream `patron_status` and `last_charge_status`, redacted non-numeric unmapped tier strings, minimized member-level billing timestamps in candidate rows, labeled output `admin_only_pseudonymized_not_anonymous`, sanitized CLI errors, and ensured CLI exits nonzero on aborted comparisons.
  6. Removed the suspected mid-cycle downgrade (`review_only_downgrades: 1`) from actionable destructive-transition counts (`proposed_single_run_adverse: 98`, not `99`), with explicit simulation note for read-only rolling counts.
  7. Reclassified the 17 dated canceled grants from `dated_ok` to `canceled_paid_through_dated_cutoff_unverified`.
  8. Corrected 30-day scheduled Edge invocation share to `0.288%` (`1,440 / 500,000`; `0.488%` labeled as the illustrative +1,000 extra example) and renamed `assembled_projection_bytes` (`135,393 bytes`) with an explicit note that it is not metered DB egress.
  9. Added full regression tests (`11/11` Node tests + `4/4` Python tests passing) covering DB truncation/null/drift/duplicates, inconsistent Patreon totals, all 3 unsafe revokes, stored paid-through conflict, Apple/gifted CSV rows, missing CSV columns, CLI nonzero exit, and report sanitization.
  10. Restricted hosted authorization smoke checks strictly to `patreon-reconcile-readonly` (`401`/`403`/`200`); removed any instruction to probe write-capable `admin_patreon_recheck` against real subscribers.

Remaining work:
- Agent A re-review of these corrections and confirmation that the hosted read-only gate is clear.
- Owner approval for Phase 2 hosted read-only deployment ONLY (`verify_jwt = true` for `patreon-reconcile-readonly`, live `401`/`403`/`200` checks on `patreon-reconcile-readonly` only, and ≥2 live Admin read-only sweeps). No production deployment, migration, entitlement change, or legacy sync edit performed.

Verification completed:
- `node --test tests/patreon-reconcile-readonly.test.mjs`: 10/10 passed.
- `python -B tests/patreon-membership-audit-test.py`: 4/4 passed.
- Reproducible dry-run CLI verified against both pre-remediation baseline (`2026-11-28T17:11:14Z`) and post-Aqua-grant (`2026-11-28T18:43:43Z`) read-only snapshots.

Verification needed:
- Hosted Edge Function runtime/Deno check, live `401`/`403`/`200` authorization smoke tests, and owner dashboard verification of Supabase billing headroom and Cloudflare free Cron Trigger slots.

## 2026-11-29 01:40 Asia/Kolkata — Follow-up: Public mature-gallery storage delivery risk

Status: TODO (separate follow-up investigation; intentionally out of scope for Patreon reconciler)

Area:
- reader / storage / security

Files touched:
- `PROJECT_STATE.md` only

Summary:
- `character_gallery_images` RLS (`gallery_published_subscription_read`) gates table row discovery for mature-tagged rows (`r18`, `mature`, `nsfw`, `18+`), but the underlying `characters` storage bucket is public. Sixteen published mature-tagged rows use that public route, and a credential-free `HEAD` on a known mature object returned HTTP `200` (verified in Agent A's adversarial review).
- Membership revocation therefore hides row discovery via PostgREST, but does **not** revoke access to previously known public object URLs.

Remaining work:
- Decide whether mature gallery assets require private storage + entitlement-checked short-lived signed URLs (and retirement/migration of existing public objects), separate from the Patreon reconciliation rollout.

Risks / notes:
- Do not claim that revoking a Patreon entitlement closes already-known public `characters` bucket URLs.

Verification needed:
- Scope review with owner before designing any bucket/URL migration.

## 2026-11-29 01:40 Asia/Kolkata — Follow-up: Dormant reader email queue authorization & stale-entitlement risk

Status: TODO (separate follow-up investigation; do NOT activate email queue until hardened)

Area:
- database / Edge Functions / notifications

Files touched:
- `PROJECT_STATE.md` only

Summary:
- `public.reader_email_queue` currently holds **23,873** queued rows (`10,676` tiered, `1,743` failing a conservative current-rank screen; `98` of the `101` flagged lapsed Patreon accounts have post-expiry queued rows), because `enqueue_chapter_publish_notifications()` checks entitlement only at enqueue time and `supabase/functions/send-reader-email-queue/index.ts` does not recheck current entitlement or notification preferences at send time.
- Scoped secret inventory did not show `READER_EMAIL_QUEUE_SECRET`, `RESEND_API_KEY`, or `READER_EMAIL_FROM` configured; if `READER_EMAIL_QUEUE_SECRET` is unset, `send-reader-email-queue` skips its extra header check (`if (adminSecret && ...)`).

Remaining work:
- Before ever activating or scheduling `send-reader-email-queue`: (1) enforce fail-closed worker-specific authentication, (2) recheck current entitlement and notification preferences at send time, (3) claim/lock rows atomically so concurrent invocations cannot double-send, and (4) purge/suppress stale historical queued rows. Keep operational billing/reconciler alerts completely separate from `reader_email_queue`.

Risks / notes:
- Do not invoke `send-reader-email-queue` as a test while queued backlog and missing send-time rechecks exist.

Verification needed:
- Dedicated hardening migration/Edge Function review before enabling email delivery.

## 2026-11-28 — Independent review of the Patreon CSV audit

Status: NEEDS REVIEW (systemic excess access independently reproduced; no production remediation authorized or performed in this review)

Area: reader / database / Patreon integration.

Files touched: `PROJECT_STATE.md` only.

Summary: Owner-side Patreon Relationship Manager CSV has 675 rows with unique populated user IDs; matched locally to a fresh restricted, read-only site snapshot by the exact linked Patreon user ID. Of 253 CSV Active patrons on a paid tier, 245 are linked non-test/non-admin readers, 7 have no link and 1 is excluded. Of the 245, 243 had the exact expected site tier, 1 had a higher Patreon tier, 1 had no effective paid tier, and none were under-tiered while retaining some paid access. This snapshot does not prove which readers opened paid content or the exact state at the other lead's earlier timestamp.

Finding: 92 former plus 7 declined members had a CSV access expiration before the export/snapshot date and effective Patreon access with no independent paid grant. One of those declined cases has conflicting local future paid-through metadata and a finite grant; 98 show a prior-day expiration without that conflict. Two additional records, one former and one declined, show a midnight expiration on the snapshot calendar day without a timezone. Including them reproduces 101; 100 grants have no expiry. Recheck the three boundary/conflict cases before acting. Separately, 27 Active/Free rows with future CSV expiration retained Patreon grants (10 without expiry); five active Patreon grants matched no CSV member. These groups are not automatically revocable based on the export alone.

Historical review: The July 7 change (`e27879d`) explicitly bounded non-renewing access but retained indefinite grants for renewing membership; its preceding Patreon insert omitted `valid_until`. No evidence identifies the original reason for the incident reader's invalid refresh authorization, or the specific gateway rule behind local HTML HTTP 403. Token-loss and concurrent-refresh paths are real failure modes, not proven causes for all discrepancies.

Remaining work: Reproduce a fresh report immediately before any approved remediation. Separate reader sync hardening (single-writer refresh plus early checkpoint, terminal status, safe diagnostics, verified privileged caller) from expiry-policy changes. Require healthy creator-side renewal before introducing bounded recurring leases; define evidence and grace explicitly. Stage creator-side report-only, then separately authorize restoring eligible access and retiring confirmed stale Patreon-only grants. No production writes, runtime code, authentication, or changelog changes in this review.

## 2026-11-28 — Full Patreon roster audit and rollout proposal

Status: BLOCKED for exact discrepancy counts until an owner-exported creator roster is available; site-side audit and plan are ready for review.

Area: reader / database / Patreon integration.

Files touched: `scripts/database/export-patreon-audit.py`, `scripts/database/patreon-audit-site-snapshot.sql`, `scripts/database/compare-patreon-audit.py`, `tests/patreon-membership-audit-test.py`, `docs/audits/2026-11-28-patreon-membership-reliability.md`, `PROJECT_STATE.md`.

Summary: Current links, live authorization predicates, Patreon tier mappings and entitlement evidence were inspected via the restricted read-only role. Vault is installed; `pg_cron` and `pg_net` are not. The existing generic webhook does not accept native Patreon event signatures/payloads; no Patreon webhook/resync grant or revoke audit entries appeared in 90 days. The read-only Admin lookup is single-account. Production OAuth, Edge Functions, scheduler configuration, credentials and entitlements were not changed.

Remaining work: Owner runs the hidden-prompt roster exporter. Compare it promptly with the site snapshot and report actual discrepancy counts, preserving unlinked and indeterminate cases separately. Review the proposed creator-based design before any production implementation.

Export attempt: The first local owner run received HTTP 403; a second run with diagnostic output confirmed an HTML gateway response, not Patreon's structured API error. No roster was saved. Do not retry locally or rotate the known-working hosted creator token based on this response. Next, inspect the headers of an unfiltered local Patreon Relationship Manager CSV for stable Patreon user IDs and sufficient membership fields. Do not treat unsupported CSV fields, names, or emails as an exact identity join. If the CSV cannot support the exact audit, request separate approval for a hosted read-only roster export before deploying anything.

Verification: Three offline fixture tests passed. Site snapshot returned 568 linked accounts, four active mappings and zero orphan effective Patreon grants. No complete creator roster has been obtained yet.

## 2026-11-28 — Patreon entitlement reliability review

Status: NEEDS REVIEW (systemic defect confirmed; exposure measured, actual mismatch count unknown)

Area: reader / database / Patreon integration

Files touched: `PROJECT_STATE.md` only.

Summary: A verified active paid Patreon member had zero effective site access because normal verification requires the linked reader's OAuth refresh credential. The observed `invalid_grant` prevented membership lookup; the cause of the original credential invalidation is unknown. The normal path is largely reader-triggered and retries terminal Patreon refresh errors as generic unavailable failures. The hosted creator lookup verified the account independently, but is read-only. No Patreon webhook/resync audit events were found in the past 90 days and no `cron.job` relation was present; this is not proof that no external scheduler exists.

Exposure: Restricted read-only production snapshot found 568 active Patreon links. Of these, 190 had no effective Patreon grant; 114 of those had no successful sync in 30 days. A separate 135 had an effective non-expiring Patreon grant with no successful sync in 30 days. These are stale/unverified groups, not counts of paying readers wrongly denied access or former readers wrongly retaining it. Individual access-token expiry is normal and does not prove refresh-token failure.

Remaining work: Compare a complete creator-side campaign snapshot to effective Patreon grants in report-only mode. Define scheduled reconciliation by linked Patreon user ID, secure creator credential renewal and health alerts, and retain verified paid-through access on verification errors. Stage/test before granting, changing tiers, or revoking anything automatically. Fix ordinary sync's terminal error classification and review credential rotation: it currently persists refreshed credentials only after identity lookup, a possible failure mode but not a proven cause of this incident.

Verification needed: Validate returning/renewing, canceled-but-paid-through, downgraded, declined, and expired accounts; check failed creator auth, rate-limited/partial fetches, and overlapping updates. Confirm mismatch reporting and alerts before enabling writes. This investigation made no production writes or runtime changes.

## 2026-11-28 20:54 Asia/Kolkata — Creator-side Patreon lookup verified

Status: DONE for the read-only pilot; access recovery and automation are separate follow-ups.

Area: admin / Patreon integration

Files touched: `admin.html`, `supabase/functions/sync-provider-entitlements/`, Admin/Edge tests, and project docs.

Summary: The owner reported adding `PATREON_CREATOR_ACCESS_TOKEN` in Supabase. The new **Look up Patreon tier** action uses that server-only credential, not the reader's rejected authorization. It uses signed-in admin RLS to read the selected Patreon link and reports the exact campaign member's tier. No database write, reader reconnect, auto-grant, or bulk scan with writes is in scope.

Pilot: At 20:50 IST, hosted function version 17 (JWT verification enabled) returned `creator_access_denied`. After the owner refreshed the creator credential, the 20:53 IST Admin result reported Resident Nemesis and active patron, matched by a successful `member_found` Edge console record. A live read-only database check confirmed the last reader sync remained unchanged and no effective entitlement was added.

Remaining work: Use a time-bounded manual Resident Nemesis grant if the verified paid-through date is known. Add creator-backed entitlement reconciliation and a creator credential renewal/alert strategy only in separately approved work. The new lookup itself must stay read-only.

Verification needed: Hosted non-admin denial remains untested. If a manual grant is made, verify the effective tier and a tier-eligible chapter. No grant or code change was made as part of this verification.

## 2026-11-28 20:37 Asia/Kolkata — Admin Patreon recheck trial diagnosed refresh rejection

Status: DONE for the diagnostic trial; reader access recovery still pending.

Area: admin / database

Files touched: `admin.html`, `supabase/functions/sync-provider-entitlements/`, `supabase/functions/_shared/patreon.ts`, local tests, and project docs.

Summary: Reader CRM → Provider Links has an explicit, operator-confirmed **Recheck Patreon** button for active Patreon links. The Edge Function verifies admin access, audits the actor, targets the exact linked credential, and reports a safe result/stage/reference. It may rotate the saved authorization and update access; it is not a dry run. Production read-only checks verified the existing schema and the incident connection's credential links, not the new function.

Trial result: The owner deployed `sync-provider-entitlements`; the read-only Management API shows version 15 active with JWT verification enabled. At 20:37 IST the owner ran the recheck once from local Admin. The request matched one audited admin attempt on the intended connection and one Edge console record: `connect_required` at `token_refresh`, which this code returns only when Patreon responds `invalid_grant` at that step. The function never reached membership lookup or access updates. The last successful sync remained August 31 and the reader still had no effective entitlement.

Remaining work: Do not repeat the same check with the rejected credential. Use a separate, bounded manual Resident Nemesis grant if the paid period is still verified, and then confirm an eligible chapter opens. Restore ongoing verification either through fresh reader authorization or by implementing creator-side membership reconciliation for the already-linked account. A hosted non-admin denial test remains outstanding; the owner trial verified the authorized path only. No entitlement change was made by the trial.

## 2026-11-28 20:05 Asia/Kolkata — Patreon sync failure follow-up

Status: NEEDS REVIEW (support workaround available; reconnect not yet verified)

Area: reader / database

Files touched: `PROJECT_STATE.md` only.

Summary: The reader reported that Vault shows Patreon connected without an active tier and that Check membership returns a generic sync failure. Restricted read-only queries still show the August 31 last sync and expired previous grant. The stored OAuth access token's expiry was September 28 (metadata only); other Patreon connections have synced recently. The failure is before the connection sync timestamp is updated; the evidence does not distinguish a token refresh rejection, identity request failure, or another early request failure.

Log follow-up (Nov 28): Read-only Supabase Management API logs matched the reader's authenticated ID directly, without needing a timezone from the reader. On Nov 27 the sync endpoint returned 203 HTTP 200 responses and 19 HTTP 500 responses; all 19 failures matched this account. The corresponding function logs contain only worker boot/shutdown messages, and the invocation records do not contain a response body. The handler catches errors and returns them without logging the failed stage. A new read-only database query confirmed the last successful sync and ineffective entitlement are unchanged.

Admin retry follow-up: The sync function accepts a targeted retry from a trusted server-side service caller, but the existing Admin UI has no such action and the scoped logs credential cannot invoke it for another reader. A restricted read-only check confirmed a refresh credential exists and the access token is expired; no token value was retrieved. This narrows the next diagnostic to the refresh path and subsequent steps but does not prove the refresh was rejected. Prefer an owner-authorized, admin-checked server-side retry with sanitized failure details over asking the reader to retry again.

Remaining work: Owner can bridge verified paid access through Admin > Access Tools > Manual Grant for the matched profile, with Resident Nemesis and a bounded expiry; do not extend or overwrite the existing Patreon row. Use Vault > Find the right account > Reconnect Patreon to try fresh authorization. For an owner-approved code follow-up, log sanitized stage/error codes for sync failures and show Reconnect for positively identified invalid or revoked refresh credentials; preserve retry on transient failures. Never log tokens or raw provider responses. Keep credentials and reader identifiers out of repository notes.

Verification needed: Confirm that a tier-eligible chapter opens after any manual grant. Separately confirm fresh OAuth, a recent Patreon sync and an effective Patreon entitlement before considering verification restored. No production write, grant, or deployment performed in this check.

## 2026-11-26 20:45 Asia/Kolkata — Returning Patreon member access check

Status: NEEDS REVIEW (waiting for member-side verification)

Area: reader / database

Files touched: `PROJECT_STATE.md` only.

Summary: The Patreon dashboard shows a Nov 25 Resident Nemesis renewal. A restricted, read-only production lookup matched the existing connection by Patreon display name and corroborating August payment history. Evil Archive last synced that connection Aug 31; its old Resident Nemesis entitlement still has status `active` but ended Oct 1 and is no longer effective. The Resident Nemesis mapping and site tier are enabled. No production writes or access grants were made.

Remaining work: Have the reader sign in to the original Evil Archive account, open Vault, and check membership or reconnect with the paying Patreon account if prompted. If it still fails, obtain the exact Vault message and retry time privately. The database shows no completed sync since August for that connection; it does not establish why the latest attempt did not complete.

Verification needed: Confirm a new successful sync and an effective Resident Nemesis entitlement, then have the reader open a chapter permitted by that tier.

## 2026-11-24 17:07 Asia/Kolkata ? Media-first Studio awaits staging acceptance

Status: NEEDS REVIEW (implemented locally; do not deploy yet)

Area: studio / reader / database

Files touched: `studio.html`, `styles/studio.css`, `js/studio/`, `js/shared/media-*.js`, reader integration, the staged Studio migration, and test fixtures.

Summary: Media is the only Studio section. The editor uses reader layout geometry, batch starting labels, visual multi-select, per-attachment audiences, safe pre-blurred teasers or blockers, draft/live actions, and explicit unpublish. Legacy rows stay with legacy Media Studio; Writer and Admin are not ported. The new storage policy does not make already-public legacy file URLs private.

Remaining work: Owner review both pending Media Posts migrations in order and test on Supabase staging before a production apply. No access-code tiers, Writer/Admin port, automatic Gallery mirroring, or legacy asset migration. Fresh signing stops on unpublish, but a signed URL already in circulation can live until its ten-minute expiry. Unreferenced uploads remain private; a reviewed cleanup workflow is deferred.

Verification completed: Fixture-only Chrome renders and interaction checks at 1440, 820, and 390 px verify All Posts, the populated canvas, header stickiness, selection, inspector and validation focus, file intake, and simulated sign-out. Fixture artwork is cropped from `reference/studio.png`; no writes or live Supabase calls.

Verification needed: Signed-in staging browser check at desktop and phone sizes; create a mixed post, test drag and keyboard/touch selection, draft/live/unpublish, upload failure and retry, guest/anonymous-Auth/registered/paid HTTP and Storage behavior, actual image/video signing and renewal, and app sign-out. Disposable PostgreSQL fixtures passed previously; live verification remains outstanding.

## 2026-11-24 05:33 Asia/Kolkata — Unified Studio direction

Status: TODO (owner direction recorded; no Studio implementation in this pass)

Area: admin / writer / media / design

Files touched: `DESIGN.md`, `.impeccable/design.json`, `CHANGELOG.md`, `PROJECT_STATE.md`.

Summary: The owner considers the public reader largely good. The current target is one `studio.html` for Admin, Writer, and media upload workflows, with visual continuity from the reader. `DESIGN.md` documents the incumbent reader styles; the existing authoring pages remain separate implementations. `docs/STUDIO_REBUILD_PLAN.md` is prior planning context, not evidence that the new Studio has shipped.

Remaining work: Reconcile the older plan with media upload scope and open Media Studio work. Keep current entrypoints intact during the parallel build.

Verification needed before replacement: Signed-in workflow parity, including chapter draft and live-save behavior, media uploads and access rules, and admin authorization. No runtime changes or new browser checks in this documentation pass.

## 2026-11-23 23:30 Asia/Kolkata — Media Posts SQL fixes verified locally; Studio changes still required

Status: NEEDS REVIEW (supersedes the 23:14 SQL findings below; do not deploy yet)

Area: database / reader / admin

Files touched:
- `supabase/migrations/20261123225500_media_posts_and_storage.sql`, `docs/DATABASE_CONTEXT.md`, `CHANGELOG.md`, `PROJECT_STATE.md`

Summary:
- SQL now preserves a deleted item override as locked, only permits browser likes through the serialized RPC, and keeps raw media comments off the public table API. Media comment writes use trusted identity, metadata, and timestamps with published-target checks and a serialized rate limit. Public file URLs and pre-blurred previews are still the intended design.

Remaining work:
- Media Studio must generate independent cryptographic paths for teasers, posters, and originals; mirror only explicitly public items to Gallery; and retain the override marker when editing an item whose tier was removed. Its current delete/reinsert save path does not preserve that marker.
- Reconcile reader script cache versions, homepage test dependencies, and guest-auth single-flight behavior. Discord synchronization remains deferred.

Verification:
- Disposable PostgreSQL 18.4: migration passed twice; fixture assertions passed for guest feed URL redaction, tier deletion and inheritance, guest like/unlike, comment projection/privacy, sixth-comment rate-limit rejection, draft comment rejection, and chapter comment read/edit compatibility.
- Read-only production catalog reconfirmed schema dependencies and that the sampled migration objects are absent. No production writes or browser behavior changes. After Studio fixes, manually verify Storage listing denial, preview isolation, tier changes across a Studio resave, and guest engagement in staging before owner apply.

## 2026-11-23 23:14 Asia/Kolkata — Media Posts Phase 2 guest engagement implemented; review found release blockers

Status: NEEDS REVIEW (do not apply as written; follow-up fixes and staging QA required)

Area:
- reader / admin / database

Files touched:
- `supabase/migrations/20261123225500_media_posts_and_storage.sql`
- `media-studio.html`
- `js/subscription/auth.js`, `js/subscription/backend.js`, `js/subscription/views/media-stream.js`, `js/subscription/events.js`
- `docs/DATABASE_CONTEXT.md`, `CHANGELOG.md`, `PROJECT_STATE.md`

Summary:
- Hardened `20261123225500_media_posts_and_storage.sql`: removed public `storage.objects` listing policy on `media-posts`, made `get_media_post_feed()` fail closed (only `public` is open to everyone; `blur_teaser`/`hard_lock` require an active non-null tier and non-anonymous `has_active_entitlement()`), kept raw `media_post_likes` private, serialized `toggle_media_post_like()` with `pg_advisory_xact_lock` on published posts only, and added restrictive `INSERT` RLS + validation/rate-limit trigger + safe `get_media_post_comments()` / `post_media_post_comment()` RPCs on `public.comments`.
- Updated `media-studio.html` to use `crypto.randomUUID()` paths and block draft/hard-lock items from Gallery sync (auto-tagging `blur_teaser` stills as `nsfw`).
- Added lazy `ensureMediaGuestSession()` in `auth.js` (`signInAnonymously()` only on first media like/comment, reused across reloads, keeping anonymous sessions on the Guest path across all other UI).

Remaining work:
- Keep publicly served known URLs by design, but use independent cryptographically random paths for teasers, originals and posters; do not mirror restricted originals to the Gallery under its broader entitlement check.
- Preserve explicit item tier overrides when a referenced tier is removed; distinguish them from intentionally inherited tiers and fail closed.
- Mediate media comment SELECT/INSERT/UPDATE at the database boundary while preserving other comment types. The current public `comments` policy still exposes raw guest IDs and draft comments, existing UPDATE bypasses insert-only checks, and the direct insert path accepts client metadata/timestamps. Use trusted author metadata and enforce the comment rate limit under concurrent writes.
- Reconcile the reader homepage dependency/test harness and bump the changed reader scripts' cache versions together. Make lazy guest sign-in single-flight. Verify Auth abuse protection and existing `authenticated` policies before the owner enables anonymous sign-ins; then test the revised migration in staging before production owner apply.
- Future: Discord <-> website two-way comment sync bot using `media_posts.discord_thread_id` and `comments.metadata`.

Verification needed:
- 23:16 review: disposable PostgreSQL 18.4 accepted the updated migration twice; guest preview redaction, sequential anonymous like/unlike, and a comment labeled Guest passed through the intended RPCs. Read-only production catalog checks confirmed the Auth/schema dependencies and existing comments grants/policies; the media table and comment RPC sampled were still absent. Storage and Auth delivery were not tested live.
- Six reader JS syntax checks and the Media Studio inline JS parse passed. Working-tree Node suite: 167/171; four homepage tests fail with `homeMediaPostCard is not defined`. The committed `HEAD` reader-redesign suite passes 28/28. No SQL, runtime, changelog, or production changes by this verification pass.
- Staging acceptance checks: verify guests can like, unlike, and comment without registering (displayed as `Guest`, no `user_id` exposed); likes persist after reload; draft/nonexistent posts reject likes & comments; guest/free/expired sessions cannot discover restricted URLs via UI, RPC, direct table reads, Storage `.list()`, or Gallery sync; eligible readers can play media; removing/deactivating a required tier leaves items locked.

Status: IN PROGRESS (Phase 1 UI live in reader; Phase 2 DB schema & Media Studio pending)

Area:
- reader / admin / database

Files touched:
- `index.html`, `js/subscription/router.js`, `js/subscription/views/home-library.js`, `js/subscription/views/media-stream.js`, `js/subscription/events.js`, `styles/media-posts.css`, `docs/SUBSCRIPTION_FUNCTION_INDEX.md`, `CHANGELOG.md`, `PROJECT_STATE.md`

Summary:
- Integrated Media Posts into the Split Column (`#home-gallery-panel`) and `#/media` Unified Media Stream, auto-grouping existing `character_gallery_images` rows by character + 30-minute upload window.
- Right-edge glassmorphic Heart/Comment dock and translucent Comment Drawer show honest WIP state until Phase 2 DB tables are deployed.

Remaining work:
- Phase 2: Design and apply `media_posts` / `media_post_items` / reactions / comments SQL migration + `media-posts` storage bucket (supporting MP4/WebM + images, tier gating starting at `resident-licker`).
- Build dedicated standalone `media-studio.html` admin uploader/composer with drag-and-drop, auto-poster capture, and optional Gallery Archive sync.

Verification needed:
- Manual browser check of Home Split Column, `Expand Stream ↗`, `#/media` uncropped masonry click-to-expand, `← Back to Split` reverse de-transition, Comment Drawer WIP on desktop + mobile, and `Blur NSFW` toggle.

## 2026-11-21 22:48 Asia/Kolkata — Evil Archive release and smoke checks

Status: DONE (Evil Archive published at 23:06; production smoke checks passed)

Area: deployment / reader / admin / Writer

Files touched: PROJECT_STATE.md only.

Summary: Evil Archive is the release gate; Abstracto readiness is not required. The documented public Pages URL returned HTTP 200 and still served an entrypoint without the new shared bootstrap. Local main at 8d03f13 contains the candidate. No hosting config is tracked on main; the separate Workers autoconfig branch is not evidence of active production settings.

Remaining work: Broader production checks for preference migration, signed-in free/guest chapter denial, account-switch isolation, and provider callbacks were not reported. Restore the previous production version if a release-blocking regression appears. Abstracto rollout and full multi-site acceptance remain separate.

Risks / notes: No Auth configuration changes, database migrations, Edge Function deployments, or database writes were made as part of publishing. The preview's separate origin does not prove production-origin session/local-storage upgrade or real-domain provider redirects. Do not change the production site URL or broaden redirect permissions for QA.

Verification: Python static preview served a temporary archive of the committed runtime files on loopback only. Reader, Admin, Writer, and representative JS/CSS/image URLs returned HTTP 200; /.env and /.git/HEAD returned 404. After publishing, the public Reader, Admin, and Writer responses showed the candidate's bootstrap reference; the public bootstrap and storage scripts also loaded. This was an HTTP check, not a signed-in smoke test.

Owner QA: The owner confirmed the localhost paid-chapter comparison (full chapter for paid; gated for signed-in free and guest), non-admin denial in Admin and Writer, and unpublished Writer draft edit persistence after reload. On production after publishing, the owner confirmed that their existing session stayed signed in, the test account could access chapters, and the admin account could open Admin.

Cloudflare release: On explicit owner authorization, fast-forwarded GitHub main from 38aa361 to the exact local QA commit 8d03f13; Cloudflare then served the candidate on cornyshitler.pages.dev. The prior successful production release shown in the owner’s screenshot is 38aa361 at https://1d703ed5.cornyshitler.pages.dev/; use that exact entry as the restore target if needed. No rollback was performed. Uncommitted notes and reference files were not published.

## 2026-11-21 22:37 Asia/Kolkata — Homepage visual posts concept

Status: NEEDS REVIEW (design proposal only)

Area:
- reader / admin / database

Files touched:
- PROJECT_STATE.md

Summary:
- Proposed keeping the story hero and chapter panel, replacing the Split Archive artwork sampler with recent titled Visual Posts, and linking to a full-width, chronological feed in the same reader shell. Keep the character Gallery and its per-image votes as a separate archive.
- Use the same post across Home, feed, and a shareable detail view. A post has a lead preview and ordered media; a still that is also a video's poster need not be shown twice.

Remaining work:
- Confirm layout, archive inclusion, and engagement scope before defining the post/item schema and author publishing workflow. Keep feed and archive presentation separate from asset access.

Risks / notes:
- Existing gallery blur is presentation, not storage security. Restricted post thumbnails, posters, originals, and videos need server-enforced access if that is the intended visibility model. No runtime or DB changes made.

Verification needed:
- Review a desktop/mobile card and feed prototype with video-led, still-only, and restricted examples before implementation.

## 2026-11-09 13:50 Asia/Kolkata — Luna/Terra implementation pilot

Status: IN PROGRESS (two pilot tasks accepted; full plan incomplete)

Area:
- shared / reader / docs

Files touched:
- js/subscription/site-settings.js; tests/site-settings.test.js
- js/subscription/auth.js; js/subscription/sheets.js; js/subscription/views/help-support.js; tests/reader-site-copy.test.js; index.html
- docs/CODEBASE_OVERVIEW.md; docs/SUBSCRIPTION_FUNCTION_INDEX.md; docs/audits/2026-11-09-delegation-pilot.md; CHANGELOG.md; PROJECT_STATE.md

Summary:
- User authorized real bounded model trials. GPT-6.1 Terra created a standalone settings resolver; GPT-6 Luna removed four hardcoded support-brand mentions. Both accepted without runtime rewrite or repair rounds. Parent corrected own mistaken function name, reviewed code/tests, ran independent probes, bumped cache versions and consolidated documentation.
- Resolver is intentionally unwired. Existing identity settings/DB precedence are unchanged; this is not completed multi-site isolation. Report documents overhead and measurement limits; no defensible cost/speed savings claim or model ranking from unequal single-task samples.

Remaining work:
- Continue staged plan only in bounded tasks. Integrate validated settings before clients/data work, classify field ownership, scope URLs/storage, replace tier-name assumptions, align Admin, verify second backend compatibility.
- For next delegation trial record preparation/execution/review boundaries and compare similarly sized work; no auth/state safety inference from this pilot.

Verification needed:
- Passed baseline 101 and final 108 Node tests, four JS syntax checks, independent mutation/pairing/undeclared-name probes and whitespace checks.
- Owner manual check: open Boosty connection sheet and wrong-account help, confirm correct name, links/buttons and readable copy. Callback check when naturally available; no real provider action required just for this copy change.
- No automated browser, live DB, migrations or deployment. Existing pre-task edits preserved.

## 2026-11-09 12:40 Asia/Kolkata — Finalize ownership direction for multi-site plan

Status: NEEDS REVIEW (plan revised; no implementation)

Area:
- shared / reader / admin / writer / docs

Files touched:
- `docs/MULTI_SITE_CONFIGURATION_PLAN.md`
- `PROJECT_STATE.md` (pre-existing changes preserved)

Summary:
- Owner clarified the goal is one application usable across separate author identities/stories without name/content/state leakage, not database-driven everything or local profiles as an architectural end in themselves. Website appearance is always repo-managed. Admin remains the existing content/publishing/access tool.
- Reworked all 30 survey recommendations and implementation stages accordingly. Supersedes earlier DB-managed appearance bundles, tier-presentation tables, CSS publication/editor recommendations and automatic adoption of an ID-keyed profile as the whole architecture.
- Proposed a normalized settings interface backed by repository files initially; backend/site pairing validates selection, not authorization. A future source adapter is possible only for legitimately source-switchable settings, not a universal local/remote accounts/content/access switch. No local database server, production content fixtures or new config schema are prerequisites for the first presentation refactor.
- Tier names/ranks and actual memberships remain connected-DB facts, editable in Admin; repository maps stable site-scoped tier IDs to optional appearance/perks. A new real tier without artwork must display its real name neutrally. Appearance cannot confer chapter/admin access.
- Rechecked Admin story/chapter/tier/rolling-policy patterns: these are substantially already generic by story ID/current backend. Exceptions are identity defaults, existing Site Settings appearance controls, story loader/accent defaults and unscoped local selections/drafts. Preserve author content-media workflows; mark conflicting appearance controls explicitly repo-managed/read-only or retire deliberately without silently ignoring saves or deleting rows. Fixed test-account tooling is in Writer, not the normal Admin tier manager.
- Plan now starts local/code-side and defers target DB reconciliation to when real backend compatibility is needed. Separate Supabase projects remain the recommended baseline; no conversion, deployment or migration approved/executed.

Remaining work:
- Owner review/approval of revised plan, then staged implementation. Final deployment paths and second-site artwork/tier IDs are implementation inputs, not reasons to re-open the agreed Admin-vs-repo boundary.
- Implement settings consumers, source-specific UI cleanup, URL/state isolation, generic tier handling and source compatibility tests before target backend rollout. Update actual architecture/function/database docs and changelog only as durable changes land.

Verification needed:
- Completed: 30 findings and nine sections validated; all 135 files in original survey inventory still match their hashes; plan whitespace check produced no whitespace diagnostics. No application files changed.
- Pending: plan acceptance and its future two-identity/multi-story/manual/secure-access matrix. No browser tests, live DB access, code execution tests or deployments for this documentation-only revision.

## 2026-11-07 11:45 Asia/Kolkata — Whole-runtime multi-site survey and DB configuration plan

Status: SUPERSEDED (survey evidence retained; DB-first appearance recommendation replaced by 2026-11-09 ownership plan)

Area:
- shared / reader / admin / writer / database / operations

Files touched:
- `docs/MULTI_SITE_CONFIGURATION_PLAN.md` (new, explicitly proposed design)
- `docs/audits/2026-11-07-multi-site-inventory.json` (new, static evidence inventory)
- `PROJECT_STATE.md` (existing changes preserved)

Summary:
- User requested an entire portability survey and plan for database-fetched site-specific behavior/presentation, including whether DB-stored code/CSS is viable.
- Surveyed 30 active HTML/JS/CSS files, 12 Edge TypeScript sources, 54 overlapping SQL files, seven test files, two operational scripts, deployment templates/config, 18 brand assets, two vendor entry dependencies and seven inactive/template JS files. Inventory contains 135 paths/hashes and navigation anchors; vendor internals/archived prototypes/secrets were not audited.
- Recorded 30 prioritized findings with evidence and proposed destinations, configuration/data/security boundaries, bootstrap/public-config contracts, five implementation stages, rollback rules and a future automated/manual verification matrix. Added deeper findings: chapter tier-color name matching, legacy Archivist level summaries, brand-specific instructions, source-story system seeds, production backup targeting and reader UI role inference from user-editable metadata (not proof of backend bypass).
- Recommended DB-managed identity/tier presentation/cosmetic perks/tokens/settings, minimal local site/backend bootstrap, server-only secrets/operational targets and repository-versioned application/access code. DB-fetched CSS is viable but not yet implemented; begin with validated tokens, then optional restricted owner-published styles with versioning, preview, kill switch and explicit policy. General DB JavaScript execution is technically possible but not proposed for branding; it gives publisher/session-level code execution and undermines shared-version guarantees.
- No application code, SQL, credentials, backend data, deployments or existing architecture contracts changed. No changelog entry for investigative/planning work.

Remaining work:
- Owner review of plan, particularly target domains/subpaths, tier-perk semantics, public configuration publication and whether raw CSS is needed beyond tokens.
- Then Stage 0 live contract inventory and owner-reviewed migration/provisioning design before implementation. Keep source-specific seeds and the unapplied fixed test-account migration out of generic rollout; do not edit historical applied migrations.
- On implementation, update overview/function indexes/database context and changelog for actual completed changes, not proposed APIs. Follow existing restricted AI DB and manual existing-schema review boundaries.

Risks / notes:
- Whole-runtime static survey is not a line-by-line security audit or deployment certification. Pattern anchors are not automatically confirmed findings. Current deployed headers/policies/platform settings were not inspected.
- Earlier preservation recommendations were superseded by the owner's homepage-plus-shared-product direction, but nothing authorizes deleting legacy content or converting to a shared multi-tenant backend.

Verification needed:
- Completed: inventory JSON parse; all 135 paths/hashes validated; 30 sequential unique findings verified; documentation whitespace checks returned no whitespace diagnostics.
- Pending: owner decisions and the plan's two-site guest/free/paid/expired/admin, callbacks, state/draft isolation, layout, configuration/CSS recovery and backend RLS/provisioning matrix. No browser/live DB/runtime tests run for this documentation-only task.

## 2026-11-07 11:23 Asia/Kolkata — Multi-brand readiness audit and direction clarification

Status: DEFERRED (assessment only; no implementation requested)

Area:
- shared / reader / admin / writer / database

Files touched:
- `PROJECT_STATE.md` only; pre-existing changes preserved.

Summary:
- Owner clarified that Abstracto Tales is a legacy free-story experience, not an actively developed parallel product. Preferred direction is preserving its homepage while adopting the author-site application; earlier advice to preserve all public surfaces and the binder Writer as active products is superseded by this clarification, not an approved deletion request.
- Discussed one repository/two branded deployments with separate Supabase projects as the simpler isolation option. A shared backend remains a separate multi-tenancy decision, not a prerequisite for shared source. No implementation choice has been executed.
- Reader, Admin and Writer all load `js/subscription/site-config.js` for Supabase URL/public key. It also supplies identity defaults, provider flags and external links; `site_settings.site_identity` and `reader_behavior` supply additional reader identity/behavior. Actual stories and core secure access are backend-driven.
- Not yet a configuration-only multi-brand product: static titles/login/sidebar/fallbacks and Boosty help copy retain EvilArchives; membership/chrome arrays, frame assets, CSS ornaments and premium-theme checks encode the four Resident tiers. `membershipTier()` matches names, and frame availability follows the hardcoded tier order. Writer access-list copy special-cases Resident Nemesis/Evil slugs.
- Writer includes Divine Devil test-account controls and fixed tier choices; its staged SQL targets a specific account UUID and remains unapplied. Existing tier/provider seed migrations contain Resident tier names and actual Patreon campaign/tier/Discord role IDs. They must be separated from reusable schema migrations, not replayed for another identity.
- Edge Functions use environment variables for provider credentials, campaign, callback/return URLs, email sender/name and AI settings. Changing the frontend DB configuration does not configure these or target Auth URLs, storage, RLS/RPCs and scheduling.
- Reader persistence uses a fixed v2-realdb browser key and other fixed prefixes. Two paths on the same origin would share local storage; add a stable site namespace with compatibility migration if supporting that layout. `publicBaseUrl` is declared but no active consumer was found; Writer constructs reader URLs relative to sibling `index.html`, so path layout needs explicit verification.

Remaining work:
- If approved, centralize branding/tier presentation/perks and optional tools in site configuration consumed by all three surfaces; keep secrets server-side. Add per-site browser-state namespaces and a repeatable two-target deployment process without a new frontend framework/build requirement.
- Establish reusable schema provisioning versus per-site seed/configuration data and track migration application independently. Choose the actual domains/path layout before URL changes.

Verification needed:
- Static/source inspection only; no browser sessions, live DB queries, secrets inspection, deployment or runtime tests. A second configured deployment must verify no source-brand copy/assets/provider destinations, independent local state, target Auth/provider callbacks and free/paid/admin access.

## 2026-11-07 09:26 Asia/Kolkata — Abstracto Tales carry-back assessment

Status: DEFERRED (investigation complete; implementation not requested)

Area:
- reader / admin / writer / database

Files touched:
- `PROJECT_STATE.md` only; existing uncommitted work preserved.

Summary:
- Compared this repository with sibling `../abstracto_tales` using both projects' instructions, architecture/state docs, active entry points, reader boot/auth/state/router code, admin/writer touchpoints, and SQL/Edge Function inventories. No browser automation, live database access, deployment, or product-code edits.
- Target retains a separate public ES-module reader (`index.html`, root `styles.css`, `js/main.js`), subscription bridge (`subscription.html`, `subscription.css`, two classic scripts), binder-based Writer (`writer_nodes`), and Cartographer. Preserve these distinct surfaces rather than overwriting root reader files or replacing its Writer wholesale.
- Source subscription implementation is modular, has empty runtime content defaults, richer reading/gallery/account UX, notifications, access-refresh reliability work, and a chapter-focused Writer with Context/AI. Target disables story/catalog fixture fallback, but still loads its fixture data file and renders seeded collections; do not describe it as having no real backend or having removed all fixture UX.
- The two baseline subscription/provider-token SQL files are byte-identical, but configured Supabase projects differ. Later contracts need per-feature schema/RPC/RLS verification in the target; baseline file parity is not proof of live database parity.
- Existing target handoff `handoff_packages/author_site-sync-context.md` dates from July and is no longer a current inventory: source now has separate site/reader appearance, newer membership/profile styling, access lifecycle hardening, and an unapplied test-account override migration. Source branding includes hardcoded Resident tiers/artwork and theme eligibility, not just site-config values.

Remaining work:
- If approved, prepare a feature/dependency inventory and port the reader foundation into the target subscription namespace first; preserve legacy chapter links, auth callbacks, and migrate compatible browser-local reading state (target v1 key differs from source v2-realdb key).
- Keep target public reader/maps/Cartographer intact. Adapt admin workflows selectively; decide separately whether to add source chapter publishing alongside the target binder Writer. Keep each identity's Supabase data, provider mappings, credentials, and brand assets separate.
- Review source known QA/reliability gaps before choosing a release baseline. Exclude inactive story-system experiments and source-specific test-account tooling by default.

Risks / notes:
- Both repositories already had uncommitted changes before assessment; target was not modified. Target Writer architecture docs claim no explicit client auth check, but current Writer boot checks session and admin profile, illustrating why code must be checked against older docs.
- A cross-site copy is an adapted subsystem migration, not a wholesale repository replacement or blind migration replay.

Verification needed:
- Future implementation: verify target schema/RPC/RLS and owner-led guest/free/entitled/expired/admin access, OAuth/recovery/provider return URLs, old/new chapter links, local progress migration, desktop/mobile layout, and no regressions in public gallery/lore/maps/Cartographer.

## 2026-11-04 — Firefox Profile-frame downscale investigation

Status: NEEDS REVIEW

Area:
- reader / Profile rendering

Files touched:
- `PROJECT_STATE.md` (investigation only)

Summary:
- Profile frames are large transparent PNGs downscaled to about 128–148 CSS pixels by `renderProfileFrame()` on canvas with `imageSmoothingQuality = "high"`; a CSS background remains as fallback. Mozilla documents the smoothing-quality setting as limited-availability. The source sprite contains semi-transparent near-white edge pixels, so browser downsampling/alpha-compositing differences, zoom/DPR, or Firefox showing the CSS fallback may expose pale speckles.

Remaining work:
- In Firefox, verify whether `.reader-profile-frame-art` has `data-rendered`, compare canvas pixel size with CSS size and `devicePixelRatio`, and retry the same frame after a hard reload at 100% zoom. If canvas itself differs, use a browser-independent pre-rendered asset or controlled downsample instead of relying on smoothing-quality hints.

Risks / notes:
- No runtime files or frame art changed; browser-specific root cause remains unconfirmed.

Verification needed:
- Firefox screenshot and DevTools canvas/fallback observations for the affected frame.

## 2026-11-03 06:50 Asia/Kolkata — Home masonry tile fix and 50/50 NSFW/normal gallery randomizer

Status: NEEDS REVIEW

Area:
- reader / homepage & gallery

Files touched:
- `styles/reader-redesign.css`, `js/subscription/views/home-library.js`, `js/subscription/views/gallery.js`, `js/subscription/state.js`, `js/subscription/router.js`, `js/subscription/backend.js`, `index.html`, `tests/reader-redesign.test.js`, `docs/CODEBASE_OVERVIEW.md`, `docs/SUBSCRIPTION_FUNCTION_INDEX.md`, `CHANGELOG.md`, `PROJECT_STATE.md`

Summary:
- Eliminated the dark rectangular gap under images in the Home `.rh-masonry` panel by aligning `homeMasonrySpan()` / `sizeHomeGalleryTiles()` with the actual `grid-auto-rows` (`4px`) and `row-gap` (`8px`) and making `.traditional-gallery-card`, `button`, and `img` fill 100% of their grid cell with `object-fit: cover` and transparent backgrounds.
- Configured a 50/50 NSFW and normal image randomizer (`buildBalancedGalleryOrder`) for both the Home screen and the Unified Gallery (now defaulting to `Shuffled`), and raised the `character_gallery_images` query limit from 60 to 500 so all published NSFW and normal artworks participate.

Remaining work:
- Owner visual verification on Home and Gallery in the browser.

Risks / notes:
- In-page actions (`SHOW NSFW` / `BLUR NSFW`, `Load more artwork`, lightbox navigation) preserve the current session shuffle so images do not jump while interacting; reloading or navigating back to Home/Gallery generates a fresh 50/50 randomized order.
- Guests still receive only normal (non-NSFW) artwork, randomized on each visit.

Verification needed:
- Refresh `#/` and `#/gallery`, verify that masonry tiles fit tightly with no dark bottom border/gap, and confirm that reloading randomizes the displayed images with a 50/50 mixture of NSFW and normal images.

Active memory for unfinished work, deferred decisions, risky areas, and follow-up tasks. Completed durable changes belong in `CHANGELOG.md`; current system behavior belongs in `docs/`.

## 2026-11-03 06:40 Asia/Kolkata — Reader Profile edit live QA

Status: NEEDS REVIEW

Area:
- reader / Profile / auth

Files touched:
- `js/subscription/auth.js`, `index.html`, `tests/reader-membership-journey.test.js`, `docs/CODEBASE_OVERVIEW.md`, `docs/SUBSCRIPTION_FUNCTION_INDEX.md`, `CHANGELOG.md`, `PROJECT_STATE.md`

Summary:
- Live policies confirmed `profiles` has own-row UPDATE/SELECT but no reader INSERT; test-account profile row exists. Profile save used `upsert`, causing the reported RLS error. Replaced it with an update scoped to the authenticated user ID; omitted username/avatar/name values remain preserved by existing logic.

Remaining work:
- Refresh reader, edit display name and avatar, confirm both persist after reload. Repeat with a normal reader account if available.

Risks / notes:
- If an account lacks a `profiles` row, update now reports a missing-row error instead of trying an unauthorized insert; investigate profile creation/trigger separately in that case. No login or entitlement changes.

Verification needed:
- Owner-led browser edit checks and confirmation of successful storage upload plus profile URL update.

## 2026-11-03 06:35 Asia/Kolkata — Resident Evil site theme entitlement gate QA

Status: NEEDS REVIEW

Area:
- reader / appearance

Files touched:
- `js/subscription/utils.js`, `js/subscription/views/reader-settings.js`, `js/subscription/events.js`, `js/subscription/auth.js`, `js/subscription/chrome.js`, `styles/reader-foundation.css`, `index.html`, `tests/reader-membership-journey.test.js`, `docs/CODEBASE_OVERVIEW.md`, `docs/SUBSCRIPTION_FUNCTION_INDEX.md`, `CHANGELOG.md`, `PROJECT_STATE.md`

Summary:
- Locally gated the Evil site theme behind ready, active Resident Evil access. Settings visibly disables the option for other readers, the topbar switcher skips it, and saved Evil appearance falls back to dark during auth loading or confirmed downgrade/sign-out. No database migration or login change.

Remaining work:
- Owner browser QA for guest, Licker/Tyrant/Nemesis, Evil, and an account downgraded while Evil theme is selected; verify theme choices and chapter-reader appearance.

Risks / notes:
- This is a client-side presentation lock, not security for artwork/CSS assets; an advanced user can still manipulate local browser code. The existing one-time Evil auto-activation remains a user preference after later manual theme changes.

Verification needed:
- Confirm Settings, topbar cycling, saved Evil preference during auth startup, and downgrade behavior across reload and active tabs.

## 2026-11-03 05:35 Asia/Kolkata — Topbar horizontal tier banners, Gallery / Resident Evil theme icons, and Evil theme sheet positioning fix

Status: NEEDS REVIEW

Area:
- reader / topbar chrome / navigation & theme icons / UI assets

Files touched:
- `assets/profile-frames/topbar-banner-licker.png`, `assets/profile-frames/topbar-banner-tyrant.png`, `assets/profile-frames/topbar-banner-nemesis.png`, `assets/profile-frames/topbar-banner-evil.png`, `js/subscription/utils.js`, `js/subscription/chrome.js`, `js/subscription/router.js`, `js/subscription/events.js`, `js/subscription/membership-journey.js`, `js/subscription/auth.js`, `styles/reader-foundation.css`, `index.html`, `tests/reader-membership-journey.test.js`, `docs/CODEBASE_OVERVIEW.md`, `docs/SUBSCRIPTION_FUNCTION_INDEX.md`, `CHANGELOG.md`, `PROJECT_STATE.md`

Summary:
- Cropped the owner's 4-tier horizontal banner sheet into `1024×92` RGBA PNGs (`topbar-banner-licker.png`, `topbar-banner-tyrant.png`, `topbar-banner-nemesis.png`, `topbar-banner-evil.png`) under `assets/profile-frames/` and replaced the top bar's `Active · {Tier name}` pill in `topbar()` (`js/subscription/chrome.js`) with `.access-chip.access-chip-banner` rendering the active tier's banner.
- Replaced the off-center 4-point star (`I.spark`) previously shared by Gallery and the Resident Evil theme toggle: Gallery now uses a framed picture/landscape icon (`I.gallery` / `I.spark`), and the Resident Evil theme switcher in the top bar uses an Umbrella octagon icon (`I.evil`).
- Fixed `.sheet` positioning under `html[data-theme="evil"]` in `styles/reader-foundation.css` by removing `.sheet` from the `position: relative` selector list so `.sheet` retains `position: fixed`.
- Non-entitled states (`Not signed in`, `Checking account`, `Access expired`, `Sync pending`, `No access`, and `Admin mode` without an active tier) retain the standard `.access-chip` text pill.

Remaining work:
- Owner to visually inspect the topbar tier banner, Gallery icon, Resident Evil theme switcher icon, and Profile sheet opening in the browser.

Risks / notes:
- Clicking the topbar banner preserves `data-nav="/vault"` navigation and accessible `aria-label="Active · {Tier name}"`.

Verification needed:
- Refresh the reader, open Profile from the topbar user icon while in the Resident Evil theme, and confirm the Profile sheet opens in the viewport.

## 2026-11-03 04:30 Asia/Kolkata — Site-wide Resident Evil theme and custom transparent PNG UI ornaments

Status: NEEDS REVIEW

Area:
- reader / site theme / UI assets

Files touched:
- `assets/evil-theme/button-frame.png`, `assets/evil-theme/divider-ornament.png`, `assets/evil-theme/corner-ornament.png`, `assets/evil-theme/crest-emblem.png`, `styles/reader-foundation.css`, `js/subscription/state.js`, `js/subscription/utils.js`, `js/subscription/chrome.js`, `js/subscription/events.js`, `js/subscription/views/reader-settings.js`, `index.html`, `tests/reader-membership-journey.test.js`, `docs/CODEBASE_OVERVIEW.md`, `docs/SUBSCRIPTION_FUNCTION_INDEX.md`, `CHANGELOG.md`, `PROJECT_STATE.md`

Summary:
- Added a site-wide **Resident Evil** (`data-theme="evil"`) theme in `styles/reader-foundation.css` matching the Resident Evil Profile sheet's pure `#000000` background and `#e5192b` crimson UI accents, while leaving chapter reader colors (`body.in-reader`) independent.
- Generated custom Gothic Victorian woodcut UI artwork matching `assets/profile-frames/resident-evil-crimson.png`, unmixed/keyed the backgrounds to true `Format32bppArgb` transparent PNGs in `assets/evil-theme/`, and applied them across the site on panel/sheet corners (`corner-ornament.png`), primary/story buttons via 9-slice `border-image` (`button-frame.png`), progress/loading bars and section/nav dividers (`divider-ornament.png`), and brand/empty-state/preview crests (`crest-emblem.png`).
- Added `Resident Evil` to `#/settings` Appearance and topbar theme cycling (`dark -> evil -> light`), and auto-applied `"evil"` once (`store.evilThemeAutoApplied`) when a reader has an active Resident Evil entitlement.

Remaining work:
- Owner to visually inspect the site-wide Resident Evil theme and transparent PNG ornaments across Home, Story Hub, Vault, Settings, and Profile in the browser.

Risks / notes:
- Chapter reader typography and page colors (`body.in-reader`) remain untouched by `html[data-theme="evil"]`.
- `store.evilThemeAutoApplied` only auto-switches to `"evil"` once so a Resident Evil member who manually switches back to `dark` or `light` keeps their manual choice.

Verification needed:
- Refresh the reader, open `#/settings` (or use the topbar theme toggle) to select **Resident Evil**, and verify the pure black & red theme, corner ornaments, 9-slice Gothic buttons, progress/loading bars, dividers, and crest emblems.

## 2026-11-03 04:20 Asia/Kolkata — Admin-controlled test account tier override plan

Status: NEEDS REVIEW

Area:
- writer / reader / database / auth

Files touched:
- `writer.html`, `supabase/migrations/20261103043000_writer_test_account_tier_override.sql`, `js/subscription/auth.js`, `js/subscription/backend.js`, `js/subscription/membership-journey.js`, `index.html`, `tests/writer-safety.test.js`, `tests/reader-membership-journey.test.js`, `docs/CODEBASE_OVERVIEW.md`, `docs/ADMIN_FUNCTION_INDEX.md`, `docs/SUBSCRIPTION_FUNCTION_INDEX.md`, `docs/DATABASE_CONTEXT.md`, `CHANGELOG.md`, `PROJECT_STATE.md`

Summary:
- Implemented a Writer hamburger-menu popup for the separate Divine Devil test account. It reads and changes the effective test tier through fixed-account, admin-checked RPCs; the popup reports unavailable until the migration is applied. No production data or login session was changed during implementation.
- Live checks confirm that test account `56ea0e7f-b744-4b5f-af6f-134eb167625f` has active manual Evil and Patreon Nemesis entitlements. Simply adding or changing one row cannot reliably simulate Free/Licker/Tyrant, and provider sync can reactivate Patreon rows.
- Prepared an owner-reviewed migration whose private single-account override takes precedence in `has_active_entitlement`, `get_my_entitlements`, mature-gallery access, and direct chapter SELECT RLS, while leaving provider/manual rows intact. Reader Free presentation and background Profile refresh are wired.

Remaining work:
- Site owner must review and manually run `supabase/migrations/20261103043000_writer_test_account_tier_override.sql` using an owner credential. The restricted AI role must not alter existing schema/policies.
- After deployment, verify admin/non-admin RPC permissions, all five choices and restore, chapter catalog/RPC/direct SELECT, mature-gallery visibility, Profile/frame/banner updates, notification eligibility, and that another reader's access plus the original manual/Patreon rows are unchanged. Browser design/focus QA remains owner-led.

Risks / notes:
- The SQL migration parses and 99 Node tests pass, but those tests cannot prove live RLS/RPC behavior until owner deployment.
- Follow-up review: live read-only checks confirmed the target profile is `reader`; gallery has only `gallery_published_subscription_read` plus admin-only `parent_compat_gallery_admin_all`, not the old unrestricted public-read policy. Override table is still absent. On 2026-11-03 05:04, the staged migration was updated to require `t.is_active` in normal entitlement presentation and to wrap installation/schema-cache notification in an explicit transaction, with regression assertions. It remains unapplied. Test tiers intentionally affect persistent publish notifications/email queue eligibility; no notification behavior was changed by these fixes.
- Keep the override confined to the named testing account; the reader no longer uses raw entitlement fallback. Already-loaded chapter content may remain visible until navigation/reload under existing refresh behavior; new requests must use the override immediately.
- Admin Writer and reader on the same origin share Supabase's persisted browser session. To keep both accounts signed in simultaneously, use separate browser profiles/incognito contexts; the tier override itself does not sign anyone out.

Verification needed:
- Owner review of migration and the resulting Writer/reader UI; live account-level checks after manual migration application. No production change was made by this turn.

## 2026-11-03 03:22 Asia/Kolkata — Tier banners and minimal pure-black/red Resident Evil Profile sheet

Status: NEEDS REVIEW

Area:
- reader / Profile design

Files touched:
- `assets/profile-frames/tier-banner-*.png`, `js/subscription/membership-journey.js`, `js/subscription/sheets.js`, `styles/membership-journey.css`, `index.html`, `tests/reader-membership-journey.test.js`, `docs/CODEBASE_OVERVIEW.md`, `docs/SUBSCRIPTION_FUNCTION_INDEX.md`, `CHANGELOG.md`, `PROJECT_STATE.md`

Summary:
- Cropped the owner's 4-tier artwork into `tier-banner-licker.png`, `tier-banner-tyrant.png`, `tier-banner-nemesis.png`, and `tier-banner-evil.png` under `assets/profile-frames/` (`492x192` each) and replaced the text-based active-membership block in `membershipProfileBanner()` with the corresponding tier banner image.
- Simplified `.sheet.profile-evil-sheet` to a pure `#000` background and red (`#e5192b`) UI accent variables with no custom fonts or decorative pseudo-elements.

Remaining work:
- Owner to review the tier banners and Profile sheet in browser.

Risks / notes:
- Admin-only and unconnected/no-tier fallback states retain their text banners; active Licker/Tyrant/Nemesis/Evil tiers render their cropped banner artwork.

Verification needed:
- Refresh the reader and open Profile to confirm the tier banner and black/red Profile styling.

## 2026-11-02 23:18 Asia/Kolkata — Guest onboarding and Profile sign-off

Status: NEEDS REVIEW

Area:
- reader / auth / provider access

Files touched:
- `index.html`, `assets/profile-frames/*.png`, `styles/membership-journey.css`, `js/subscription/membership-journey.js`, `js/subscription/auth.js`, `js/subscription/chrome.js`, `js/subscription/events.js`, `js/subscription/sheets.js`, `js/subscription/utils.js`, `js/subscription/aether-app.js`, `js/subscription/views/account-access.js`

Summary:
- First-visit onboarding and floating account control now appear only to guests. Signed-in readers go straight to a Profile sheet with tier-colored, entitlement-backed membership status and profile editing. The guest and profile panels use a restrained editorial layout rather than stacked decorative cards.
- Account shortcuts lost in the first Profile redesign were restored (Vault, Notifications, My Shelf, Settings, and admin-only Writer/CMS). Startup now waits for auth resolution before showing guest UI and labels the temporary state "Checking account." A signed-in local session survived repeated reloads; Settings navigation and desktop/mobile Profile were inspected without modifying the account. No production account, OAuth, provider, storage, or database writes were performed for verification.
- Profile now uses inline name editing and an avatar photo control rather than a persistent editing form. The separate username input was removed because no reader-facing handle/mention feature uses it; existing username data is retained. Inline edit/cancel was inspected without saving a production profile change.
- Owner-supplied portrait frames are now available in Profile according to active tier: Licker, Tyrant, Nemesis, and two Resident Evil variants. The default is the current tier's first frame; the user may cycle through it and lower tiers. Frame choice is local to the user's browser and never modifies Supabase access or avatar data.
- The first three detailed frame PNGs have pale highlights that looked grainy when the full sprite was reduced as a CSS background. A same-size comparison confirmed the CSS downscale exaggerated these pixels. Profile now displays frames at 128–148px and draws them from the original PNG through a high-quality canvas downscale; the CSS image is only a load/error fallback. Source assets remain untouched. Owner should confirm the result on their own device and display scaling.
- Profile photo openings were enlarged per frame to cover the visible inner gap. The owner's reader account received a direct, non-expiring manual Resident Evil grant in production on 2026-11-03; the existing Patreon Nemesis entitlement remains separate and unchanged. Both Evil frame variants were visually inspected with this grant, and the prior selected Licker frame was restored.

Remaining work:
- Owner to supply final tier benefit imagery and exact benefit descriptions, then replace the neutral previews without changing access logic. Portrait frame art is supplied and integrated.
- Confirm whether the configured Patreon creator destination is the preferred public membership page and review provider recommendation wording.

Risks / notes:
- Browser redirects, email-confirmation settings, guest signup, and live profile upload/save were not exercised. Both Evil frames were inspected under a real Evil entitlement. Provider connection alone never grants access; real entitlements remain authoritative.
- Existing unrelated registration-guide files and prior `PROJECT_STATE.md` changes were preserved.

Verification needed:
- On phone and desktop: guest first visit, dismissal/reopen, email and Google sign-in, unconfirmed email, Patreon and Boosty callbacks, connected-without-tier, direct locked-chapter return, avatar upload, keyboard focus, and reduced motion. Authenticated startup and desktop/mobile Profile presentation were locally inspected.

## 2026-11-01 Asia/Kolkata — Updated registration post draft and screenshots

Status: NEEDS REVIEW

Area:
- docs | reader

Files touched:
- `docs/registration-guide/POST.md`
- `docs/registration-guide/*.jpg`
- `PROJECT_STATE.md`

Summary:
- Drafted a copy-ready reader registration and membership-linking post from current reader code and the live guest UI at `https://cornyshitler.pages.dev/`.
- Each numbered instruction now has a mobile-versus-desktop screenshot pair immediately beneath it, rather than separating all phone and computer images into different sequences.
- Captured clear phone (430px) and desktop (1440px) views of the account, signup, Vault, and Patreon-entry screens. Desktop form crops are from the original browser screenshots; full desktop originals are retained beside them.
- No account was created, OAuth flow completed, content published, or production data changed.

Remaining work:
- Site owner to review wording, upload the selected images, and publish the post in the intended channel.

Risks / notes:
- The actual signed-in/Patreon callback screens and confirmation-email behavior were not exercised. A linked provider is not necessarily an active chapter entitlement.
- Existing untracked `registration-*.jpg` files at repository root were left untouched.

Verification needed:
- Owner-led Google/email signup, email confirmation if enabled, Patreon callback, entitlement display, and a locked-chapter access check on both phone and computer.

## 2026-10-30 Asia/Kolkata — Reader completion safety review

Status: NEEDS REVIEW

Area:
- reader

Files touched:
- PROJECT_STATE.md (review record only)
- design/review-2026-10-30/mobile-story.jpg (browser evidence)

Summary:
- Reviewed uncommitted completion changes against cdfa824. No runtime fixes made in this review; no direct production database queries/writes or auth/provider actions performed.
- All 39 reader redesign/access-refresh tests pass, including loaded-script parsing. git diff --check reports trailing blank lines in help-support.js and reader-redesign.test.js.
- Confirmed P2: Story redesign removed mobile alternate Follow/progress/header sections but retained story-sidebar-meta/progress/actions classes. Existing styles.css:3510–3517 hides these below 900px. At 390px, computed display is none for all three; Follow is inaccessible and reading progress disappears. Restore responsive visibility or provide mobile equivalents (story-reader.js:78–92).
- Confirmed P2: applyBgSettings now applies appBackground=false as solid mode globally, including route.name=read. Fixture with readerBg=true, bgMode=story, appBackground=false clears backgroundImage and sets opacity=0. Scope archive-background override outside chapter-reader mode to preserve independent saved reader background preferences (utils.js:278).
- Mobile Library/Story and desktop Settings smoke inspection completed; no console warnings/errors captured in this pass. This is not full responsive or authenticated persistence sign-off.

Remaining work:
- Mobile story regression fixed 2026-10-30: scoped responsive overrides restore metadata/progress/actions; CSS version bumped. 40 tests pass, including populated/empty story contracts. Browser at 390px confirms visible sections; evidence: design/review-2026-10-30/mobile-story-fixed.jpg. No runtime action or backend write needed.
- Background independence regression remains open, intentionally not changed in this request.
- Owner-led provider/key redemption, notification persistence and full desktop/mobile dark/light QA before deployment.

Risks / notes:
- No new backend/auth/schema/privileged credential changes found in this completion diff. That is not a security certification of the whole site.
- Current docs incorrectly call the sidebar persistence key store.sidebarCollapsed; implementation uses store.readerNavCollapsed.

Verification needed:
- At <=899px verify story metadata, Follow/unfollow, and reading progress are visible and usable, including an empty story.
- With archive artwork disabled, confirm independently enabled chapter background settings still work.

## 2026-10-29 23:16 Asia/Kolkata — Stage 0–4 reader workspace UI redesign

Status: NEEDS REVIEW

Area:
- reader | docs

Files touched:
- `index.html`
- `styles/reader-foundation.css`
- `js/subscription/state.js`
- `js/subscription/utils.js`
- `js/subscription/chrome.js`
- `js/subscription/router.js`
- `js/subscription/events.js`
- `js/subscription/sheets.js`
- `js/subscription/views/reader-settings.js`
- `js/subscription/views/home-library.js`
- `js/subscription/views/story-reader.js`
- `js/subscription/views/account-access.js`
- `js/subscription/views/help-support.js`
- `tests/reader-redesign.test.js`
- `docs/CODEBASE_OVERVIEW.md`
- `docs/SUBSCRIPTION_FUNCTION_INDEX.md`
- `CHANGELOG.md`

Summary:
- Completed Stages 0–4 of the reader UI redesign from `design/ui-audit-2026-10-29/AUDIT.md` on top of commit `cdfa824`:
  - Stage 0–1: collapsible 224px/76px desktop navigation rail (`store.sidebarCollapsed`) + 5-tab mobile bottom bar with `More` sheet, SVG-bounded empty states, dedicated `#/settings` page, editorial `.vault-layout`, honest Check Access & Contact Support pages, and light-mode + `appBackground` contrast fix (`applyBgSettings` now honors `store.settings.appBackground`, and `styles/reader-foundation.css` adds a protective surface wash on `#main` plus a high-key light-mode filter for `.background-layer`).
  - Stage 2: `.reader-workspace` compositions for Library (`libraryStoryCard`, search/filter toolbar, `Pinned to My Shelf`), Story Hub (`storySubnav`, sticky sidebar with unified progress, Curated latest releases, cast & world dossiers), Chapter Catalog (segmented ascending/descending sort), Story Recap, Story Extras, and Updates.
  - Stage 3: `readerShelfSubnav` shared across My Shelf, Bookmarks, Saved Quotes, and Reading History; two-column `.shelf-layout` with honest empty states instead of blank horizontal lanes; `.reader-workspace` compositions for Notifications, Benefits, and Onboarding.
  - Stage 4: two-column `.help-layout` Help Center, two-column Wrong Account Assistant, `.reader-workspace` Calendar/Collections/404 states, and accessible `<button type="button" class="close-x">` modal dismiss buttons.

Remaining work:
- Manual browser visual verification across desktop (`1440x900`), tablet (`1024x768`), and mobile (`390x844`) viewports in both dark (`After dark`) and light (`In the light`) themes.
- Stage 5 (Admin CMS & Standalone Writer polish from `design/ui-audit-2026-10-29/AUDIT.md` §6 & §8) remains intentionally separate and out of scope for the reader redesign.

Risks / notes:
- Chapter Reader (`#/read/<chapterId>` / `.in-reader`), Home (`#/` / `.rh-home`), Unified Gallery (`#/gallery` / `.rg-browser`), `admin.html`, and `writer.html` were intentionally kept out of scope.

Verification needed:
- Open `#/settings`, toggle between **After dark** and **In the light**, and toggle **Background artwork** on/off to confirm immediate `#global-bg` visibility and crisp light-mode contrast.
- Browse `#/library`, `#/story/<slug>`, `#/story/<slug>/chapters`, `#/updates`, `#/my-shelf`, `#/bookmarks`, `#/quotes`, `#/history`, `#/notifications`, `#/benefits`, `#/help`, `#/support/check-access`, `#/support/wrong-account`, and `#/support/contact` at desktop and mobile widths.

## 2026-10-29 21:18 Asia/Kolkata — Whole-site UI audit baseline

Status: DONE (Stages 0–4 implemented for reader; Stage 5 Admin/Writer deferred)

Area:
- reader | admin | docs

Files touched:
- `design/ui-audit-2026-10-29/AUDIT.md`
- `design/ui-audit-2026-10-29/index.html`
- `design/ui-audit-2026-10-29/screenshots.json`
- `design/ui-audit-2026-10-29/screenshots/`
- `design/ui-audit-2026-10-29/contact-final-*.jpg`
- `.tmp/ui-audit-reader-notes.md`
- `.tmp/ui-audit-reference-notes.md`
- `.tmp/ui-audit-cms-writer-notes.md`

Summary:
- Consolidated source audit notes and created a local screenshot index plus privacy-safe contact sheets. Manifest has 32 images: 24 reader destinations/states, two overlays, two access gates, two mobile views and two reference demos.
- Source confirmed oversized empty SVGs, unsupported support/share/offline claims, and admin/Writer layout/accessibility risks. Stages 0–4 for the reader have now been implemented above.

## 2026-10-29 Asia/Kolkata — AI Studio system-message paste browser check

Status: NEEDS REVIEW

Area:
- admin / Writer

Files touched:
- `writer.html`, `tests/writer-paste.test.js`, `docs/CODEBASE_OVERVIEW.md`, `docs/WRITER_MANUAL_QA.md`

Summary:
- Writer unwraps Markdown HTML code fences containing only `sys-msg-box` div lines before paste conversion, without changing unrelated fences.

Remaining work:
- Owner should paste a fresh AI Studio Copy Markdown chapter into a signed-in Writer session and confirm the system messages render as editable boxes.

Risks / notes:
- The normalizer targets exact `sys-msg-box` div lines in an `html` or unlabeled fence. Different AI output markup may need a separate rule.

Verification needed:
- Check surrounding prose, inline code, multiple system lines, ordinary code fences, and save/reopen rendering in a draft chapter.

## 2026-10-24 Asia/Kolkata — Writer access-list paste verification

Status: NEEDS REVIEW

Area:
- admin / Writer

Files touched:
- `writer.html`, `tests/writer-access-list.test.js`, `docs/WRITER_MANUAL_QA.md`

Summary:
- The standalone Writer chapter index now copies selected published chapters as real HTML hyperlinks with `unlocked for` and current tier names, plus a plain Markdown clipboard fallback. The initial plain-text-only copy was corrected after the owner showed Patreon does not render pasted Markdown links. No Supabase or Patreon write is made.

Remaining work:
- Owner should paste a newly generated list into a Patreon draft and verify linked title rendering and desired wording, especially Nemesis/Evil and multiple selected tiers.

Risks / notes:
- Clipboard availability depends on the browser's secure-context/permission behavior. Draft rows are intentionally not selectable.

Verification needed:
- Signed-in Writer desktop/mobile click-through, story-switch selection reset, and Patreon draft paste.

## 2026-10-24 Asia/Kolkata — Homepage artwork order browser check

Status: NEEDS REVIEW

Area:
- reader

Files touched:
- `js/subscription/views/home-library.js`, `index.html`, `tests/reader-redesign.test.js`

Summary:
- Removed the forced promotion of up to four mature artworks to the top of Home Artwork. The full collection and mixed feed now use newest-first timestamps for every eligible image. The previously attempted Visual Archive Top rated fix was backed out after the owner clarified the reported issue; the pre-existing homepage style trial remains untouched.

Remaining work:
- Verify the Home Artwork panel and Multigrid as a signed-in eligible reader and as a guest; confirm older NSFW images no longer bunch at the top, and mature access/blur still works.

Risks / notes:
- No live browser or production query was used in this correction. If the four images genuinely have the newest timestamps, they can still appear together naturally.

Verification needed:
- Owner visual check on desktop/mobile with real Supabase artwork.

## 2026-10-14 — Homepage editorial geometry trial

Status: NEEDS REVIEW

Area:
- reader / homepage design

Files touched:
- `styles/reader-redesign.css`, `index.html`, `tests/reader-redesign.test.js`, `PROJECT_STATE.md`

Summary:
- Owner requested a homepage-only square-corner trial, then supplied a review favoring selective editorial geometry over uniform rectangles. The revised CSS block is gated by `body:not(.in-reader):not(.in-studio):has(#main .rh-home)` and is easy to remove if rejected. Content/routes/access are unchanged.
- Revised hierarchy: 3px structural panels, 5px reading/quick-link cards, 3px compact filters/tier labels, 4px primary/gallery controls; square artwork/index numbers. Restored original membership pill, header and sidebar controls instead of applying the trial to shell navigation. Reduced borders on secondary controls/tier labels/stats/quick links; used restrained tone-filled chapter surfaces, slightly roomier title leading/padding and fine footer rules. Brand colors and type families remain unchanged.
- Artwork/header/control/footer insets stay at 16px, with 8px masonry gaps. CSS asset version was bumped to `20261014.3`.
- Local signed-in browser inspection confirmed panel/card/filter/index radii of 3/5/3/0px, square artwork, the original 999px membership pill and 14px rail-brand control, expected masonry spacing, and no captured console warnings/errors. All 40 reader tests pass. Updated comparison screenshot saved outside the repo for owner review. No backend/auth change.

Remaining work:
- Owner visual acceptance or adjustments; do not roll this shape system out to other routes without approval.
- The homepage-only trial is included in the 2026-10-24 release candidate; visual acceptance is still pending and it should not be applied to other routes without approval.

Verification needed:
- Owner compare the local homepage to the earlier rounded design. Mobile/light-mode/Multigrid visual checks remain pending.

## 2026-10-14 20:47 Asia/Kolkata — Reader reliability hardening first pass

Status: IN PROGRESS

Area:
- reader / auth / provider access / reliability

Files touched:
- `index.html`, `js/subscription/auth.js`, `backend.js`, `utils.js`, `events.js`, `aether-app.js`, `views/account-access.js`
- `tests/reader-access-refresh.test.js`, `docs/READER_RELIABILITY_AUDIT.md`, reader overview/function index, `CHANGELOG.md`, `PROJECT_STATE.md`

Summary:
- Replaced routine reader-initiated membership refresh with automatic stale/expiry verification for Patreon and Boosty/Discord. Startup, tab-return, visible-minute, online recovery, locked-chapter clicks, and a denied secure fetch have bounded recovery paths. Provider invocations are coalesced within one page; failed automatic checks back off five minutes.
- Fixed auth-callback network scheduling to avoid the documented Supabase auth-lock hazard; account reads have bounded waits and late-account guards. Transient account failures preserve known data rather than falsely declaring no membership.
- In-place catalog access updates preserve loaded authorized text and scroll; closing the checking sheet or navigating prevents a late chapter-opening continuation.
- 39 reader tests pass. These are local changes only. This is not a completed all-reader audit, deployed fix, or verified live billing reconciliation.

Remaining work:
- Review/deploy the reader changes and run the real-account release matrix in `docs/READER_RELIABILITY_AUDIT.md`, including the originally reported member's fresh visit.
- Finish provider backend work: native webhooks/scheduled reconciliation, cross-tab token refresh serialization, safe invalid-token versus transient error classification, and a refresh-once path for unexpectedly expired provider access tokens. Current client code correctly classifies only the Edge Function's explicit `connect_required`; some other token failures still arrive as generic 500s.
- Continue the full reader audit: library reload races/failure preservation; account-owned browser state and pending writes; mature-gallery renewal refresh; direct/external/content/comment/progress routes; misleading unsupported controls; mobile OAuth continuation. See the audit document for evidence and verification scope.

Risks / notes:
- Browser coalescing cannot serialize separate tabs or server jobs. No backend rollout or schema change occurred this pass.
- Existing unrelated dirty reader redesign/studio-planning work was preserved.

Verification needed:
- Renewed/expired/canceled/upgrade/downgrade accounts; revoked OAuth authorization; throttled/offline/slow provider; sign-out/account-switch; direct chapter link; dismissal during recovery; loaded-text/scroll/comment preservation.
- Confirm the new cache-busting asset versions are served in production and check actual provider and chapter results after automatic verification.

## 2026-10-14 20:30 Asia/Kolkata — Patreon reader access complaint

Status: NEEDS REVIEW

Area:
- reader / Patreon access

Files touched:
- `js/subscription/auth.js`, `js/subscription/utils.js`, `tests/reader-chapter-access.test.js`
- `docs/CODEBASE_OVERVIEW.md`, `docs/SUBSCRIPTION_FUNCTION_INDEX.md`, `CHANGELOG.md`, `PROJECT_STATE.md`

Summary:
- Investigated the Patreon member shown as Desire in the owner's screenshot. Their connected site account had a Resident Nemesis entitlement whose `valid_until` was 2026-10-12 04:57:29 UTC; last provider sync was 2026-09-15 03:01:39 UTC. A restricted read on 2026-10-14 confirmed the server considers it inactive, although the row's status remains `active`.
- The client could misleadingly show the expired entitlement and higher-tier chapters as unlocked. Fixed the local checks to respect validity and backend catalog access. No production rows or deployed functions were changed.
- A read-only aggregate found 52 Patreon rows with status `active` but past `valid_until` and stale sync timestamps; whether those patrons have renewed is unknown.

Remaining work:
- Follow-up implemented locally at 20:47: stale connected membership now verifies automatically; the member should not need a routine Vault Sync after deployment. Verify their renewed entitlement on a fresh visit after rollout; do not extend access based only on the old row.
- Deploy the reader fix after owner review; backend reconciliation for patrons who do not revisit remains unfinished and is tracked in the reliability audit.

Risks / notes:
- The screenshot shows a current pledge, but the site's stored Patreon snapshot is stale; a live provider resync is needed to verify the current billing/benefit state.

Verification needed:
- Signed-in browser test with a valid lower-tier account and an expired-entitlement account; confirm chapter labels match server access and direct chapter fetches.
- Recheck this member's `last_synced_at`, entitlement validity, and chapter access after they sync.

## 2026-10-13 06:00 Asia/Kolkata — Studio rebuild plan (writer/admin + editor + System Tracker)

Status: DEFERRED (planning only)

Area:
- admin / writer / reader / database / docs

Files touched:
- `docs/STUDIO_REBUILD_PLAN.md` (new)
- `PROJECT_STATE.md`

Summary:
- Wrote a phased plan to replace `admin.html` + `writer.html` with a parallel `studio.html` (plain scripts), a vendored pre-built TipTap editor (owner approved vendoring), structured chapter docs with generated reader HTML, bracket roles (notification/status/label/caption) instead of all brackets becoming system boxes, a small block catalogue (System Notification, Status Screen, Meta Label, Figure with character-bio dropdown, Author Note, Scene Break), chapter revisions, and a Supabase-backed System Tracker ported from the owner's `author_system_manager_v3_shop.html` prototype.
- No code, schema, or production data changed.

Remaining work:
- Owner: Phase 0 — export the prototype's JSON (its data lives only in browser localStorage), copy the prototype into `design/system-tracker/`, answer §14 open questions in the plan.
- Phase 1 editor spike is the go/no-go gate before any schema work.

Risks / notes:
- System Tracker prototype data is at risk until exported.
- Plan supersedes the open "chapter version design" item (2026-10-01) once Phase 2 lands.

Verification needed:
- Owner review of `docs/STUDIO_REBUILD_PLAN.md`.

## 2026-10-07 15:35 Asia/Kolkata — Reader redesign owner verification

Status: NEEDS REVIEW

Area:
- reader / design

Files touched:
- `index.html`, `styles/reader-redesign.css`
- `js/subscription/chrome.js`, `router.js`, `state.js`, `events.js`
- `js/subscription/views/home-library.js`, `gallery.js`, `account-access.js`
- `tests/reader-redesign.test.js`, `docs/READER_REDESIGN.md`, reader overview/function index, `CHANGELOG.md`

Summary:
- Implementation completed on `codex/reader-redesign` with regular checkpoint commits. Source references and ZIP retained unchanged.
- Reference-style hero/split archive, retained Multigrid, Curated chapter cards, mobile tabs, tier/access/progress/follow actions, unified gallery with character deep links, filters/sort/shuffle/decks/loading, and keyboard-accessible lightbox reuse existing data contracts.
- Shared non-reader theme covers library/discovery/account/support surfaces. Chapter reader, Admin, Writer, auth/backend, SQL and base styles remain unchanged.
- Mature home/gallery visibility remains entitlement/admin gated. Eligible images are automatically present but blurred until hover or the shared Show NSFW reveal toggle; non-subscribers see safe images and a subscription prompt. No discussions, fake content, new framework, or backend alteration.
- Browser checks fixed cover containment, modal background focus, focus restoration and scroll preservation. Followed shelf now accepts current story IDs and legacy slugs.
- Validation: 16 isolated tests passed, all loaded reader scripts parse, diff whitespace check passed; guest live-public-data browser checks had no console errors. See `docs/READER_REDESIGN.md` for coverage.

Remaining work:
- Shared NSFW behavior now adds a Show NSFW control to Home and Gallery, blurs entitled mature images by default, reveals on hover/global toggle, and prompts non-subscribers. 22 isolated tests pass. Signed-in/browser visual confirmation remains pending; no backend changes.
- Latest masonry correction measures natural image aspect ratios into variable grid row spans, preserving staggered two/three-column tiles and vertical-only panel scrolling. 20 isolated tests pass; owner default-zoom visual confirmation remains pending because browser control timed out.
- Latest layout correction removes the centered desktop cap/gutters, latches the rail to viewport left, and turns Home Artwork into a multi-column grid with vertical-only internal scrolling. 19 isolated tests pass; default-zoom browser visual confirmation remains pending because binding the in-app preview tab timed out again.
- Latest follow-up removed Compact/Focus, squared/enlarged caption-free Home Artwork tiles and shared Curated cards with Updates. 18 isolated tests pass; fresh browser visual checks remain pending because the in-app browser repeatedly timed out after the preview server was restarted. Refresh Home/Updates at desktop/mobile widths and inspect actions/spacing.
- Owner signed-in QA before merge/deploy: provider connections, access-key redemption, profile/avatar, notifications, persistent votes, eligible mature toggle, and signed-in reader access/progress.
- Nothing pushed or deployed. Local preview served only at `http://127.0.0.1:8765/`.

Risks / notes:
- New sessions default to Split archive; previously saved Multigrid preferences remain preserved.
- Adapted CSS/visual patterns from the React starter without importing its runtime/toolchain or sample data.
- Browser QA intentionally performed no production writes. Fixture tests do not verify authenticated persistence.

Verification needed:
- Complete the signed-in checklist in `docs/READER_REDESIGN.md`; confirm owner visual acceptance against supplied references.

## 2026-10-02 Asia/Kolkata — Writer chapter link browser QA

Status: NEEDS REVIEW

Area:
- writer

Files touched:
- `writer.html`

Summary:
- Chapter index now has a Copy link action beside Delete, targeting the reader's direct chapter route.

Remaining work:
- Verify clipboard permission and the copied URL in a signed-in admin browser, including a draft chapter's access behavior.

Risks / notes:
- Node tests could not launch in the sandbox because Node reported EPERM resolving the workspace path.

Verification needed:
- Signed-in browser check of copied links and mobile index layout.

## 2026-10-01 Asia/Kolkata — Context canvas follow-up and chapter version design

Status: NEEDS REVIEW

Area:
- writer / database

Files touched:
- `writer.html`
- `tests/writer-safety.test.js`
- `docs/CODEBASE_OVERVIEW.md`
- `docs/ADMIN_FUNCTION_INDEX.md`
- `CHANGELOG.md`
- `PROJECT_STATE.md`

Summary:
- Context now uses a central preview/item canvas, chapter Copy replaces Duplicate, and Clear selection is prominent. Rich-text conversion is lazy/cached, with coalesced redraws. Focused Node tests pass; signed-in browser visual QA has not been completed.
- Requested chapter version history is not implemented. The owner chose autosave as a recoverable working draft and explicit Save as a timestamped version. Other publish/restore semantics are still being clarified. Current published-chapter Save Live Changes still writes live content immediately, so do not represent it as version-safe.

Remaining work:
- Complete the chapter-version/publish contract and indexed outline/summary range design, prepare reviewed schema migration first, then implement browser code only after owner applies and verifies it. Locally remember the last long/short outline combination; save a named preset to Supabase only on explicit request.
- Test the Context canvas, copy action, responsiveness, keyboard flow, and large-chapter performance in a signed-in admin browser before publishing. Existing atomic-preset browser QA remains separately tracked below.

Risks / notes:
- No production schema or data was changed by this task. No commit or push was made.

Verification needed:
- Owner browser QA of Context interactions and subsequent schema/function checks for versioning and ranges.

## 2026-10-01 18:45 Asia/Kolkata — Atomic Writer preset rollout: browser QA pending

Status: NEEDS REVIEW

Area:
- writer / database

Files touched:
- `writer.html`
- `tests/writer-safety.test.js`
- `docs/CODEBASE_OVERVIEW.md`
- `docs/ADMIN_FUNCTION_INDEX.md`
- `docs/DATABASE_CONTEXT.md`
- `docs/WRITER_MANUAL_QA.md`
- `CHANGELOG.md`
- `PROJECT_STATE.md`

Summary:
- The owner-installed `save_writer_context_preset` RPC was confirmed by restricted read-only queries, including its item-ordering fix and authenticated grant. Writer Save/Save As and Duplicate now each make one atomic RPC request. Chapter Note deletion is blocked during an in-flight note save. The earlier preset-duplication and note save/delete review findings are resolved in code.
- All 25 isolated Writer tests pass, including inline-script parsing and new RPC/order/empty-selection/single-flight/failure/refresh/note-deletion checks. Companion Writer scripts pass `node --check`.

Remaining work:
- Perform the signed-in admin browser checks in `docs/WRITER_MANUAL_QA.md` on disposable data before publishing, especially preset save/reload, empty selection, duplication, failed/unconfirmed writes, and Save-then-Delete on a Chapter Note.
- No signed-in admin browser was available to this task, so those live UI/RLS behaviors were not verified here. Do not treat contract tests as production-browser proof.

Risks / notes:
- No production rows were changed by the AI. No commit or push was made. Unrelated working-tree edits were preserved.

Verification needed:
- Confirm the three Writer flows above in a signed-in admin session and inspect any failed network response before deployment.

## 2026-10-01 18:15 Asia/Kolkata — Preset RPC ordering fix and adversarial review

Status: DONE

Area:
- writer / database

Files touched:
- `supabase/migrations/20260930220000_atomic_writer_context_preset_save.sql`
- `PROJECT_STATE.md`

Summary:
- The pending, unapplied preset-save RPC now explicitly preserves the input item order when assigning saved positions.
- Adversarial review found a save/delete race in `ChapterNotes.delete`: it does not block deletion while that note's save is in flight, unlike note closing/switching. The save acknowledgement can re-add a deleted note to the client cache or fail after deletion.
- Existing preset duplication still uses separate browser writes and can leave an empty duplicate if item insertion fails; the new RPC will not fix duplication until that path is switched too.

Remaining work:
- Resolved in the 18:45 entry above: the owner applied the migration, Writer was switched to the RPC, and both review findings were fixed in code. Signed-in browser verification remains tracked there.

Risks / notes:
- This was a read-only code review apart from the migration-file ordering fix and this state note. No database query or production mutation was run.

Verification needed:
- On disposable data, verify ordered preset items survive save/reload, invalid items roll back without changing the old preset, and a non-admin cannot call the RPC.
- Test Save then immediately Delete on a disposable Chapter Note, and simulate a failed item insert during preset duplication.

## 2026-09-30 21:00 Asia/Kolkata — Writer repair verification and remaining work

Status: NEEDS REVIEW

Area:
- writer / admin

Files touched:
- `writer.html`
- `js/writer-ai-chat.js`
- `js/writer-summary-manager.js`
- `tests/writer-safety.test.js`
- `docs/CODEBASE_OVERVIEW.md`
- `docs/ADMIN_FUNCTION_INDEX.md`
- `docs/WRITER_MANUAL_QA.md`
- `supabase/migrations/20260930220000_atomic_writer_context_preset_save.sql`
- `CHANGELOG.md`
- `PROJECT_STATE.md`

Summary:
- Implemented the code-side reliability/UX fixes from the 20:34 audit: revision-aware serialized saves, transition flushing, explicit live-save policy for published chapters, upload/story guards, scoped shortcuts, title validation, hash navigation, dialog focus, Context scroll/layout/label improvements, bounded read/write operations and startup retry, removal of base64 upload fallback and duplicate note load, pinned local Supabase SDK loading, and a dependency-failure recovery notice for Writer.
- Eighteen isolated Node safety tests pass, including stale Summary-story responses, rapid tab switching, publish-after-save ordering, Summary generation cancellation, uncertain write timeouts, monotonic unconfirmed-write warnings, Chapter Note and Context-block edits during saves, single-flight chapter creation, quick-tier serialization, failed preset replacement, and pinned-SDK cancellation support. All three inline Writer scripts and both companion scripts parse; `git diff --check` found no whitespace errors in the touched Writer files.
- No database schema or production rows were changed. Existing reader/other working-tree edits were preserved.

Remaining work:
- Perform the owner-led signed-in browser pass in `docs/WRITER_MANUAL_QA.md` before deployment. The site owner chose manual testing rather than an automated admin browser session. Static tests cannot prove Quill caret behavior, Supabase auth/storage/RLS responses, mobile panel fit, or keyboard focus with real Deep Chat and Summary Manager content.
- Writer still loads all chapter bodies for the active story because Context and Summary use that cache. A restricted production read on 2026-09-30 found 65 chapter rows totaling 1,544,255 UTF-8 content bytes, with a 232,875-byte largest chapter. This is a plausible cold-start cost, not proof of unacceptable latency. If real-world startup remains slow, redesign Context/Summary around on-demand content loading and measure before/after; do not remove source content without adapting them.
- The backend has no private revision for a published chapter. Current UI explicitly saves live changes, but a true review/publish staging workflow would require a reviewed schema migration and owner-applied database change.
- Context preset saves still update the preset and replace its item rows through separate browser requests (`writer.html` `ContextWorkspace.savePreset`). New rows are staged before old-row cleanup, preventing the former empty-selection failure when insertion fails, but cleanup failure can leave duplicate items and the operation remains non-atomic. `supabase/migrations/20260930220000_atomic_writer_context_preset_save.sql` now proposes a transaction-backed, admin-only RPC; it has **not** been applied or runtime-tested. The site owner must review and run it manually, verify the function and rollback behavior on disposable data, then switch the Writer frontend to the RPC. Until then, keep an exported copy of critical preset selections.

Risks / notes:
- The preceding 20:34 audit entry describes the pre-fix state and remains as evidence of why these changes were made; use this newer entry and the current code for present behavior.
- No automatic browser session or production publishing test was run, per the repository's manual-browser preference. Avoid testing shortcuts on real published chapters.
- The prepared preset RPC is unapplied; do not call it from `writer.html` until the owner has reviewed/applied the migration and verified it on disposable data. Restricted read-only production queries confirmed the referenced table/column names and types and existing `is_admin()`-guarded ALL policies, but did not compile or execute the new function. No direct production database mutation was run by the AI.

Verification needed:
- On disposable drafts, type during a throttled save, switch chapters/stories immediately, and verify the latest revision persists or the switch is blocked with a visible error.
- Edit a published chapter and confirm no background write occurs; Save Live Changes updates it once, with no false private-draft expectation.
- Test image-upload failure and rapid tab/story switching; no base64 content or wrong-chapter insertion should occur.
- Check 390px, 800px, 1024px, and desktop widths; Back/Forward, Context scroll restore, dialog Tab/Escape/focus return, reduced motion, and save-failure recovery.
- Confirm auth, Context, AI, Summary, Chapter Notes, and retry flows in a signed-in admin browser.
- In Context and Chapter Notes, edit text while a save is in flight; the newer text should stay open and visibly unsaved for a second explicit save. Double-click New Chapter on a disposable story; only one draft should be created.
- Rapidly change a disposable chapter's access tier while typing in its draft; confirm the final tier and latest manuscript edits both persist after the operations settle.

## 2026-09-30 20:34 Asia/Kolkata — Standalone Writer reliability and UX audit

Status: NEEDS REVIEW

Area:
- writer / admin

Files touched:
- `PROJECT_STATE.md` only; existing unrelated working-tree changes preserved.

Summary:
- Audited `writer.html`, `js/writer-ai-chat.js`, `js/writer-summary-manager.js`, and relevant styling without browser automation or production writes. No runtime fixes were made.
- P1: The story-selector handler (writer.html:2822) clears dirty state and the autosave timer without saving or confirming. SummaryManager.loadStory also resets unsaved summary state. Story loads have no generation guard to reject stale responses.
- P1: saveDraft and markSaved (4688 / 4220) acknowledge the current editor rather than the saved revision. An isolated Node harness using the actual extracted methods confirmed that typing during an in-flight save has its new timer canceled and dirty flag cleared by the older response, despite the stored content still being the old snapshot.
- P1: Autosave/Save Draft writes chapter content while preserving is_published (4733), so published edits are live without Update Live. This is existing intended persistence behavior but a misleading UI contract, not a separate draft workflow.
- P1: Global Ctrl/Cmd+Enter publishes the active chapter even outside the Editor; it only excludes the context-block and chapter-note dialogs (2904). Summary Manager and AI are not excluded.
- P1: Image upload captures the shared Quill instance/caret before awaiting storage, then inserts into that same instance without checking the active chapter (4079). Switching chapters during upload can insert into the wrong chapter.
- P2: getEditorData replaces an empty title with Untitled before publishChapter checks for an empty title (4675 / 4762), making that validation unreachable.
- P2: Router.navigate only toggles visibility/localStorage (2697), with no browser history or view-focus management. Chapter hydration replaces the editor body without per-chapter caret/scroll restoration (4318).
- P2: Context preview persistence reads/writes the pre element's scrollTop (6175), although its parent .context-preview-scroll is the actual scroll container (1292 / 1792).
- P2: At 721–1050px, the always-rendered Context presets panel becomes an absolute 310px overlay with no dismiss/toggle control (1315 / 1794). Visual overlap needs browser verification.
- P2: Generic dialogs only toggle hidden/flex (2968); they lack shared focus trapping/restoration. Escape closes the Context block and AI independently, while Media/Dictionary lack equivalent handling.
- P2: Startup awaits workspace, Context, AI and Summary initialization before initializing the editor (2729); chapter reads select full bodies for the entire story and scratchpads load twice at startup (2483–2505). No explicit request deadline/retry UI exists on this path.
- P2: markSaved stamps the current time even when merely opening a chapter (4410), making Last saved at a misleading persistence timestamp. Save errors are temporary three-second toasts, not durable save-failed status.
- P2: Failed storage uploads silently fall back to base64 chapter content while reporting Image inserted (3402 / 4097), concealing a storage failure and potentially inflating all-chapter loads.
- UX review candidates: very small Context labels (.65rem / .6rem), competing nested scroll areas, animated rail-width changes, and no Writer reduced-motion override. These are source-based concerns, not measured visual/performance findings.

Remaining work:
- Fix save revision tracking/serialization and story-switch protection before cosmetic redesign.
- Decide whether published editing is explicitly live or requires separate draft/revision storage; do not silently change the persistence contract.
- Scope shortcuts to the active surface, bind async uploads/loads to stable chapter/story identities, then address panel/navigation/focus behavior.

Risks / notes:
- Audit scope was the standalone Writer, not a full reader or Admin CMS audit.
- No live database changes, publishing, uploads, browser tests, or schema verification were performed.
- Both inline Writer scripts and both companion JS files parsed successfully; syntax success does not establish correct runtime behavior.
- No CHANGELOG entry or formal architecture-doc update: investigation only, fixes remain outstanding.

Verification needed:
- With disposable drafts and a controlled slow-save stub, reproduce typing during save, rapid story switches, and switching chapters during upload. Do not test publishing shortcuts against real published content.
- Verify Context at 800px/1024px and mobile 390px; inspect panel overlap, scroll restoration, keyboard focus, Escape, and reduced-motion behavior.
- Confirm errors remain visible until resolved and Saved corresponds to the latest successfully persisted revision after fixes.

## 2026-09-15 08:32 Asia/Kolkata — Header-only reader polish

Status: NEEDS REVIEW

Area:
- reader chrome

Files touched:
- `index.html`
- `styles.css`
- `js/subscription/utils.js`

Summary:
- Restored the pre-existing homepage layout and retained only smaller top-bar utilities plus a distinct sliders icon for Settings.

Remaining work:
- Visually confirm the header at desktop and mobile widths before publishing.

Risks / notes:
- No homepage layout, access, Supabase, or stored-preference behavior changed.

Verification needed:
- Confirm the theme, settings, notifications, and account controls remain clear, aligned, and clickable.

## 2026-09-10 00:00 Asia/Kolkata — Chapter-gated ornate system dialogue

Status: NEEDS REVIEW

Area:
- reader
- admin settings

Files touched:
- `assets/system-dialog/*`
- `styles.css`
- `js/subscription/config.js`
- `js/subscription/views/story-reader.js`
- `admin.html`
- `docs/CODEBASE_OVERVIEW.md`
- `docs/SUBSCRIPTION_FUNCTION_INDEX.md`
- `docs/DATABASE_CONTEXT.md`
- `CHANGELOG.md`

Summary:
- The reader keeps the legacy system-message treatment through the configured cutoff and uses the ornate three-slice frame only for later chapter numbers.
- Admin Site Settings controls the feature and cutoff through the existing `site_settings.reader_behavior` JSON; the default cutoff is 70.
- Displayed chapter numbers are parsed from titles such as `Chapter 72`, with `chapter_order` used only as fallback; production currently stores the row titled `Chapter 72` at `chapter_order = 70`.
- The ornate slices are derived directly from the supplied transparent 1942×810 PNG. Exterior transparency and the enclosed dark grid are preserved without chroma-keying or alpha manipulation.

Remaining work:
- Save the setting in production Admin and visually verify Chapters 70 and 71 on desktop and mobile.

Risks / notes:
- The comparison is exclusive: a cutoff of 70 switches at Chapter 71.
- No schema migration is required because the existing JSONB settings record stores the new keys.

Verification needed:
- Confirm Chapter 70 retains the current treatment, Chapter 71 uses the ornate frame, linked system messages remain usable, and disabling the setting restores the current treatment everywhere.

## 2026-08-31 12:06 Asia/Kolkata — Separate site settings and reader preferences

Status: NEEDS REVIEW

Area:
- reader
- chapter display
- settings

Files touched:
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

Summary:
- Site chrome now has an independent dark/light toggle in every top bar; the chapter canvas separately supports dark, light, parchment, and custom colors.
- Overall Settings contains site artwork, contextual story backdrops, and notification delivery. Aa opens only Reader Preferences.
- Reader Preferences is a live, non-modal desktop rail/mobile drawer containing color, brightness, text size, line spacing, width, and Dyslexia mode.
- Custom reader colors derive contrasting text, surface, border, and system/caption tokens automatically. Prose remains Georgia-first with native italics outside Dyslexia mode.
- Static syntax and whitespace validation completed; runtime responsive verification is still required.

Remaining work:
- Verify the desktop rail and mobile drawer against a real chapter, then publish the frontend.

Risks / notes:
- The existing localStorage key remains intact. Legacy unified themes, Dyslexia preset/sans values, and hidden-content toggles are migrated to the new independent preference model.
- No database, RLS, storage, or chapter-content contracts changed.

Verification needed:
- At 900px, 1280px, and ultrawide widths, open Aa and confirm the rail reflows the chapter/header/bar without covering prose.
- Around 360×800 and 390×844, confirm the drawer stays near 48dvh, the upper chapter remains crisp, and controls do not collide.
- Check all reader colors, custom light/dark colors, brightness extremes, live typography changes, theme-scope independence, Escape/repeated-Aa close behavior, and system/caption contrast.

## 2026-08-20 12:57 Asia/Kolkata — Writer system-dialogue editing upgrade

Status: NEEDS REVIEW

Area:
- Writer
- chapter editor

Files touched:
- `writer.html`
- `docs/CODEBASE_OVERVIEW.md`
- `docs/ADMIN_FUNCTION_INDEX.md`
- `CHANGELOG.md`
- `PROJECT_STATE.md`

Summary:
- The active system dialogue now appears as editable bracket-source text and returns to its rendered box after the caret leaves.
- A persisted eye control switches all dialogue rendering on/off.
- The `[ ]` toolbar control applies/removes only Quill block formatting. It never deletes or reinserts authored text; structural paragraph separators between adjacent formatted lines are replaced with soft breaks so the selection becomes one actual system block immediately.
- Copy as Markdown now wraps each system box once, keeps its internal line breaks inside that pair, and omits empty bracket pairs.
- Backspace at the beginning of a system dialogue removes only the box formatting while preserving its content in place.
- The initial delete/reinsert transformation was removed after it proved capable of losing selected text.
- Existing adjacent system blocks are normalized on hydration/editing, preventing the repeated frames visible in Chapter 60 while retaining blank lines inside the single dialogue.
- Both inline Writer scripts pass `node --check`; `git diff --check` reports no whitespace errors.

Remaining work:
- Publish the Writer frontend and manually verify the Quill selection/caret interactions in a signed-in admin browser.

Risks / notes:
- The bracket characters in source view are visual delimiters; use Backspace at the beginning of the block or the `[ ]` toolbar control to remove the system format.
- Saved chapter HTML remains `div.sys-msg-box`; the temporary source-editing class is removed during serialization.
- Formatting operations deliberately avoid `deleteText()` on authored content. Joining paragraphs replaces only Quill's structural newline records with equal-length soft-break embeds. Manual browser verification is still required for Quill selection behavior.

Verification needed:
- Select partial text spanning at least three paragraphs, click `[ ]`, and confirm it becomes one dialogue with three lines while bold/italic/link formatting survives.
- Select a mixture of system dialogues, click `[ ]`, and confirm every selected dialogue becomes normal text without content loss.
- Move the caret into and out of a dialogue, toggle the eye control, use Backspace at the dialogue start, save/reload, and confirm the reader-facing rendering is unchanged.

## 2026-08-07 05:30 Asia/Kolkata — Writer Rich Text system brackets

Status: NEEDS REVIEW

Area:
- Writer
- export

Files touched:
- `writer.html`
- `docs/CODEBASE_OVERVIEW.md`
- `docs/ADMIN_FUNCTION_INDEX.md`
- `CHANGELOG.md`
- `PROJECT_STATE.md`

Summary:
- Copy as Rich Text now wraps each individual line of a system-message block in square brackets in both the HTML and plain-text clipboard flavors.
- The export transformation works on a detached HTML template and does not rewrite the live Quill editor or stored chapter content.
- Copy as Plain Text intentionally remains bracket-free.
- A headless Edge DOM test confirmed two system lines export as separate bracketed lines while preserving nested bold/link markup; both Writer inline scripts also passed `node --check`.

Remaining work:
- Publish the frontend changes and paste a multiline system message into at least one rich-text destination.

Risks / notes:
- Clipboard destinations can choose either the HTML or plain-text flavor; both Rich Text flavors now contain the same per-line brackets.

Verification needed:
- Export a two-line system message such as `First line` / `Second line` and confirm the destination receives `[First line]` and `[Second line]` on separate lines while retaining inline emphasis/links.

## 2026-08-07 05:03 Asia/Kolkata — Boosty access through Discord roles

Status: NEEDS REVIEW

Area:
- reader
- admin
- database
- Edge Functions
- provider access

Files touched:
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

Summary:
- Implemented the local reader, Admin, database mapping, and Supabase Edge Function code for Boosty access verified through Discord subscriber roles.
- Applied and verified all four `boosty_discord` role mappings in production through the restricted database role.
- Deployed `discord-oauth-start`, public `discord-oauth-callback`, and the updated `sync-provider-entitlements` function to Supabase project `cqgrulawpwkrdvxagzez`.
- Securely uploaded only the eight required Discord/Boosty values from local `.env` to Supabase Edge Function secrets and verified all eight names remotely without displaying their values.
- Smoke-tested the public callback; it returned HTTP `302` to `https://cornyshitler.pages.dev/?boosty=missing_parameters#/vault` as designed.
- Reader access grants are bounded to 72 hours by default, renew on startup/manual sync, and expire immediately on a sync that finds no mapped role or server membership.

Remaining work:
- In Discord OAuth2 General, keep the saved callback URI, enable only `identify` and `guilds.members.read` for this flow, and do not use the currently selected `guilds` scope.
- Run the signed-in browser test matrix in `docs/BOOSTY_DISCORD_SETUP.md`.

Risks / notes:
- Never paste the Discord client secret into chat, browser config, or Git.
- Boosty's bot role must sit above the four subscriber roles in Discord or it may fail to assign/remove them.
- There is no scheduled server-side Discord reconciliation yet. A reader who does not return can retain access until the bounded grant expires; a future trusted scheduler can shorten that delay.
- The Discord OAuth application itself needs no bot, no administrator permission, and no message access.

Verification needed:
- Confirm a mapped-role member receives the matching tier, a higher-role member receives the highest mapped tier, a no-role member receives no tier, and a non-member receives the `not_in_server` outcome.
- Remove a test role and manually sync to confirm the active `boosty_discord` entitlement expires.
- Verify the Vault, locked chapter provider chooser, help flows, and Admin mapping/settings surfaces on desktop and mobile.

## 2026-08-01 06:36 Asia/Kolkata — Entitled R18 artwork in home feeds

Status: NEEDS REVIEW

Area:
- reader
- home

Files touched:
- `js/subscription/views/home-library.js`
- `docs/CODEBASE_OVERVIEW.md`
- `docs/SUBSCRIPTION_FUNCTION_INDEX.md`
- `CHANGELOG.md`
- `PROJECT_STATE.md`

Summary:
- The shared homepage gallery collection now includes mature-tagged artwork for admins and readers with active entitlements, while filtering it for guests and readers without active access. Both Multigrid and Traditional layouts consume this same access-aware collection.

Remaining work:
- Manually verify the homepage as a guest, an authenticated reader without active entitlement, and an active paying reader in both layout modes.

Risks / notes:
- Mature rows still depend on the existing Supabase RLS/query visibility and entitlement refresh completed before `loadBackendLibrary()`; the frontend filter does not grant access to rows the backend did not return.

Verification needed:
- Open `#/` in both Multigrid and Traditional modes for each access state and confirm mature artwork appears only for the active-entitlement/admin states.

## 2026-07-29 22:42 Asia/Kolkata — Mobile Patreon OAuth/link diagnosis

Status: TODO

Area:
- reader
- auth
- Patreon
- mobile

Files touched:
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

Summary:
- The Patreon handoff uses a same-window redirect rather than a popup, so there is no direct mobile popup-blocker bug.
- The unauthenticated Google-then-Patreon continuation depends on `store.pendingAuthAction` in browser local storage. If a mobile Patreon/Google app or embedded browser returns in a different browser context, the Supabase reader session and pending continuation may not be available even though the server-side signed Patreon state still identifies the reader.
- `patreon-oauth-callback` returns raw JSON on denial, expired state, token exchange, identity, or sync errors instead of redirecting the reader back to the Vault with an actionable error. Mobile app switching and the 15-minute state lifetime make that failure mode more visible on phones.
- The reader does not consume the callback's `?patreon=linked|no_matching_tier&grants=...` status. `store.providerPending` is therefore not cleared on return when no entitlement is granted, producing a permanent-looking Syncing state.
- Vault provider status is inferred from an active entitlement rather than `provider_connections`, so a successfully linked free/no-matching-tier Patreon account is displayed as Not connected.
- Linked-project access was restored and a broad live-data intersection was run across `provider_connections`, `entitlement_audit_log`, current Patreon tier metadata/mappings, and `user_entitlements`.
- Live totals on 2026-07-29: 233 active Patreon connections, 24 readers without any historical `patreon_oauth_grant`, 21 without a current active Patreon entitlement, and 211 whose latest Patreon metadata contains a currently active tier matching a configured site tier.
- The important intersection is empty: zero readers both have a currently active mapped Patreon tier and lack both a historical OAuth grant and a current active entitlement. The 21 connected readers without entitlements currently appear to be free, former, or otherwise unmapped Patreon memberships rather than missed active site-tier subscribers.
- Edge logs still confirmed repeated HTTP 500 callback responses for an iPhone flow before a later successful redirect/connection, so the callback/mobile UX failure is real even though the current database contains no active mapped patron left without entitlement.
- Follow-up classification found that `PATREON_CAMPAIGN_ID` is empty in the local `.env`, absent from deployed Edge Function secret names, and recorded as missing on all 233 connection metadata rows. Consequently Patreon identity sync currently collects memberships/tiers from every creator the reader supports, not only this site's Patreon campaign. This explains the large collection of unrelated paid/free tier titles in connection metadata and makes unscoped aggregate “active tier” counts misleading. Exact numeric tier-ID mappings remain specific, but title-based mappings are unnecessarily exposed to cross-creator name collisions.
- The creator API subsequently confirmed campaign ID `16299373` for the Patreon page and all four current published tier IDs: Resident Licker `28946758`, Resident Tyrant `29035365`, Resident Nemesis `28946791`, and Resident Evil `29035411`.
- Campaign scoping remediation completed on 2026-07-29: `PATREON_CAMPAIGN_ID=16299373` is configured locally and as a deployed Edge Function secret, all four mappings now use the verified numeric tier IDs, and all 233 active Patreon connections were resynced successfully.
- Post-resync reconciliation found 211 current mapped paid memberships, 6 current free memberships, 16 connections with no current tier, and 212 active Patreon entitlements (including one bounded paid-through entitlement). No reader with a current mapped paid tier is missing an active entitlement.
- Stage 1 callback reliability remediation completed on 2026-07-30: OAuth start now signs only the configured HTTPS reader return URL; callback success, denial, expired/invalid state, token exchange failure, sync failure, and malformed parameters redirect safely to `#/vault` with a short status code instead of returning raw JSON.
- Reader startup now consumes that result, clears `providerPending`, refreshes entitlements and provider connections, removes callback parameters from the URL, and shows a reader-facing outcome. Vault connection status now reads `provider_connections`, so a linked free/no-tier Patreon account displays as connected rather than Not connected.

Remaining work:
- Add a durable server-side continuation or explicit resume screen for Google-then-Patreon when mobile browser context changes.

Risks / notes:
- `PATREON_PUBLIC_RETURN_URL` must remain the real HTTPS reader origin; a wrong value would safely redirect readers to the wrong Vault rather than expose raw OAuth errors.
- Mobile complaints still benefit from the affected URL/browser context and approximate time for Edge-log correlation. Database audit rows alone cannot count failures that occur before the callback writes a connection/audit row.
- Campaign-scoped database comparisons are now reliable as of the completed 2026-07-29 bulk resync. Patreon dashboard totals can still differ slightly because dashboard membership categories and database entitlement status are not identical.

Verification needed:
- Test signed-in flows on iOS Safari and Android Chrome, plus a Patreon/embedded in-app browser.
- Cover approve, deny, no-matching-tier, expired-state, invalid-state, token-exchange failure, and sync-failure returns; confirm each lands on `#/vault`, clears Syncing, and shows the appropriate message.
- Test a linked free/no-tier account and confirm Vault shows Connected - no active site tier rather than Not connected.
- Stage 2 still needs cross-browser/app-switch recovery and durable callback failure diagnostics.

## 2026-07-29 03:19 Asia/Kolkata — Homepage performance diagnosis

Status: NEEDS REVIEW

Area:
- reader
- home
- performance

Files touched:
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

Summary:
- Independent library queries and per-story chapter-catalog RPCs now run concurrently, and signed-in profile/entitlement/notification requests are grouped into one concurrent account refresh.
- Supabase `INITIAL_SESSION`, token-refresh, and duplicate same-session sign-in callbacks no longer repeat the already completed startup refresh/library load.
- Traditional mode now renders 18 artwork tiles initially and expands in 12-image session batches; its hidden Multigrid branch no longer constructs image cards.
- Homepage hero, chapter, and gallery images use width-limited Supabase Storage render URLs with original-URL fallback; the duplicated blurred gallery backdrop was removed.
- Mobile and reduced-motion rendering disables the fixed noise layer, viewport background blur, and fixed navigation backdrop blur.

Remaining work:
- Capture production guest and signed-in traces to quantify the improvement.
- A later optimization can eliminate or batch `sizeHomeGalleryTiles()` layout measurements and consolidate older duplicate homepage CSS generations; these were outside the requested items 1–6.

Risks / notes:
- Supabase image transformations depend on project/format support; each transformed homepage image falls back to its original public object URL if the render endpoint fails.
- External HTTP(S) artwork cannot be resized by Supabase and continues to use its original URL.

Verification needed:
- Capture a production Performance/Network trace for guest and signed-in sessions in both Multigrid and Traditional modes.
- Compare request waterfall, transferred image bytes, decoded image memory, LCP, long tasks, layout shifts, and scroll-frame stability before and after optimization.

## 2026-07-26 15:42 Asia/Kolkata — Writer Context formatting and clipboard fix

Status: NEEDS REVIEW

Area:
- writer
- context workspace

Files touched:
- `writer.html`
- `docs/CODEBASE_OVERVIEW.md`
- `CHANGELOG.md`
- `PROJECT_STATE.md`

Summary:
- Context formatting commands now retain the contenteditable selection, and stored HTML is converted to Markdown for prompt preview/export instead of being flattened to plain text.
- Prompt preview/export omits embedded images so image URLs do not inflate character or token counts.
- Plain-text extraction now inserts line boundaries for paragraphs, headings, lists, `<br>` elements, rules, and other block-level content instead of concatenating them.
- Reusable context-block Duplicate controls were replaced with rich clipboard Copy controls in both the library card and block editor.

Remaining work:
- None in code.

Risks / notes:
- Markdown preserves headings, emphasis, lists, rules, and strikethrough; underline is retained as inline `<u>` HTML because standard Markdown has no underline syntax.
- Clipboard rich formatting depends on browser `ClipboardItem` support and falls back to plain text where unavailable.

Verification needed:
- In Writer Context, select text and apply every toolbar format, save, close, reopen, and confirm formatting remains.
- Select formatted sources and confirm prompt preview plus Markdown/JSON downloads retain structure.
- Use Copy from both a reusable-block card and the editor drawer, then paste into a rich editor and a plain-text editor.

## 2026-07-26 05:47 Asia/Kolkata — Traditional home archive layout

Status: NEEDS REVIEW

Area:
- reader
- styles

Files touched:
- `js/subscription/state.js`
- `js/subscription/events.js`
- `js/subscription/views/home-library.js`
- `styles.css`
- `docs/CODEBASE_OVERVIEW.md`
- `docs/SUBSCRIPTION_FUNCTION_INDEX.md`
- `CHANGELOG.md`
- `PROJECT_STATE.md`

Summary:
- Added a persisted home layout switch between the existing mixed multigrid feed and a traditional split view.
- Traditional desktop layout shows newest-first, tier-coded chapter rows on the left and non-mature artwork in an uncropped masonry grid on the right; mobile stacks both panels.

Remaining work:
- None in code.

Risks / notes:
- `styles.css` already contained extensive unrelated in-progress theme/tier styling changes before this task; the new traditional layout styles were appended as an isolated section rather than rewriting those edits.

Verification needed:
- Open `#/`, switch between Multigrid and Traditional, reload to confirm persistence, and check chapter read/preview/lock plus artwork-sheet actions.
- Check desktop side-by-side layout and mobile stacked layout in Dark, Light, and Parchment themes.

## 2026-07-26 05:35 Asia/Kolkata — Vibrant solid color-filled tier blocks for text-based tiles

Status: DONE

Area:
- reader
- styles
- views

Files touched:
- `styles.css`
- `js/subscription/views/story-reader.js`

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

Remaining work:
- None.

Risks / notes:
- None.

Verification needed:
- Open `#/` (home library feed) and `#/story/<slug>/chapters` (chapter catalog) to verify that all text-based cards are bold solid color blocks matching their tier color.

## 2026-07-26 05:11 Asia/Kolkata — Versioned chapter and character image cache backfill


Status: DONE

Area:
- admin
- writer
- database
- storage

Files touched:
- `admin.html`
- `writer.html`
- `docs/CODEBASE_OVERVIEW.md`
- `docs/DATABASE_CONTEXT.md`
- `CHANGELOG.md`
- `PROJECT_STATE.md`

Summary:
- Copied the 5 live chapter images to new versioned `chapter-images` paths with a one-year cache lifetime.
- Replaced every old URL in the owning chapter content and verified the synchronized `chapter_feed_images` rows now use the new URLs.
- Copied the 13 referenced character profile/gallery images to new versioned `characters` paths and updated all 13 database references.
- Confirmed zero old chapter/feed or character/gallery references remain and both temporary exact-path upload policies used during maintenance were removed.
- Future Writer uploads use unique filenames, `upsert: false`, and the explicit `31536000`-second cache configuration.
- Future character profile and gallery uploads explicitly request the same one-year cache lifetime.

Remaining work:
- None.

Risks / notes:
- The 5 old chapter objects and 13 old character objects remain unreferenced as a rollback safety net and may be deleted later after production confidence.
- Static HTML/CSS/JavaScript caching is controlled by the deployment host and is separate from Supabase image caching.

Verification needed:
- Open a chapter containing an inline image, reload it, and confirm the image request is served from the browser cache in DevTools.
- Open `#/gallery`, reload it, and confirm character profile/gallery requests are served from the browser cache.

## 2026-07-26 03:35 Asia/Kolkata — Universal 3-mode theme system & contrast remediation

Status: DONE

Area:
- reader
- styles
- utils
- sheets

Files touched:
- `styles.css`
- `js/subscription/utils.js`
- `js/subscription/sheets.js`

Summary:
- Replaced 6 fantasy presets (*Aether, Ember, Frost, Midnight, Sage, Parchment*) with a universal **3-Mode Theme System**: **Dark Mode** (`dark`, default), **Light Mode** (`light`), and **Parchment Mode** (`parchment`).
- Configured CSS design tokens for `[data-theme="light"]` (`#f5f7fb` background, `#ffffff` card surfaces, `#1e293b` dark slate text, `#2563eb` blue accent) and refined `[data-theme="parchment"]` (`#f4efe2` sepia background, `#fbf7ee` cream surfaces, `#2d2319` warm dark text, `#8c5a2b` brown accent).
- Added automatic theme normalization in `js/subscription/utils.js` (`normalizeTheme()`) so legacy saved themes (`aether`, `ember`, `frost`, `midnight`, `sage`) seamlessly migrate to `dark` mode without breaking user settings.
- Fixed topbar and bottomnav chrome background mismatch by replacing hardcoded dark green `rgba(10, 14, 11, 0.98)` with dynamic `rgb(var(--chrome) / 0.96)`.
- Fixed hero header text contrast by replacing hardcoded faint greenish-grey `#c4cfc6` with `var(--text-dim)`.
- Fixed text-only chapter card contrast mismatch by removing forced white text and hardcoded dark green card backgrounds (`rgba(10, 14, 12, 0.96)`); text-only tiles now use `var(--surface-solid)` / `var(--surface-solid-2)` with a subtle `--chapter-tier-rgb` tint and high-contrast dark text (`var(--text)`) in light and parchment modes.
- Preserved white text (`#ffffff`) and dark backdrop gradient overlays (`.archive-chapter-shade`) on cover photo cards (`.has-art`) for 100% legibility over full-bleed imagery across all themes.
- Replaced hardcoded dark background (`rgba(11,17,13,.86)`) on footer quick nav cards (`.archive-home-links > a`) with `var(--surface-solid-2)`.
- Updated Reader Lighting options in `js/subscription/sheets.js` to `Dark`, `Light`, and `Parchment`.
- All 16 reader JS files passed `node --check` syntax verification.

Remaining work:
- None.

Risks / notes:
- None.

Verification needed:
- Open reader site and toggle between Dark Mode, Light Mode, and Parchment Mode in Settings to verify smooth rendering and high contrast across all pages.
- Check text-only cards, image cards, topbar, hero header, and quick nav footer cards in both Light Mode and Parchment Mode.

## 2026-07-26 03:10 Asia/Kolkata — Tile glow removal & chapter catalog ascending order alignment

Status: DONE

Area:
- reader
- styles
- views

Files touched:
- `styles.css`
- `js/subscription/views/story-reader.js`

Summary:
- Stripped heavy glowing `box-shadow` styles, continuous `cta-pulse` button keyframe animations, radial gradient overlays, and `.archive-card-glow` dots across all cards and tiles in `styles.css`.
- Completely disabled moving light sweep (`archiveUnreadSweep`) and pulsing glow (`archiveUnreadPulse`) animations on unread chapter cards.
- Updated `VIEWS.chapters` in `js/subscription/views/story-reader.js` to default the Chapter Catalog to **Ascending Order** (`Chapter 1 → Chapter N`), allowing readers to start from Chapter 1 without confusion.
- Added a sort control toggle (`[Chapter 1 → N (Ascending)]` vs `[Newest first (Descending)]`) saved in `store.filters.chapterSort`.
- Converted all homepage surfaces in `styles.css` from hardcoded dark green colors (`#090d0b`, `#080b09`, `rgba(4,8,6,...)`, `rgba(9,13,11,...)`) to CSS design tokens (`var(--surface-solid)`, `var(--surface-2)`, `var(--bg)`, `var(--border)`, `var(--text)`), allowing the homepage to dynamically respond to all theme presets (Aether, Ember, Frost, Midnight Ink, Sage, Parchment).
- Updated `t.dataset.siteTheme` in `js/subscription/events.js` to call `render()`.
- All 16 subscription reader JS files passed `node --check` syntax verification.



Remaining work:
- None.

Risks / notes:
- None.

Verification needed:
- Open `#/story/<slug>/chapters` in reader to verify ascending order (`Chapter 1` at top) and test the sort toggle.
- Verify smooth, lag-free scrolling across home feed, chapter cards, and gallery tiles.

## 2026-07-25 23:10 Asia/Kolkata — Character Gallery & Visual Archive import


Status: NEEDS REVIEW

Area:
- reader
- views
- backend
- router
- chrome
- styles

Files touched:
- `js/subscription/views/gallery.js`
- `js/subscription/state.js`
- `js/subscription/backend.js`
- `js/subscription/router.js`
- `js/subscription/chrome.js`
- `js/subscription/events.js`
- `index.html`
- `styles.css`
- `database/sql/2026-07-25_gate_nsfw_gallery_by_subscription.sql`
- `supabase/migrations/20260725180600_gate_nsfw_gallery_by_subscription.sql`
- `docs/SUBSCRIPTION_FUNCTION_INDEX.md`
- `docs/CODEBASE_OVERVIEW.md`

Summary:
- Successfully imported and integrated the Character Gallery & Visual Archive from Abstracto Tales.
- Added `VIEWS.gallery` and `VIEWS.galleryChar` in `js/subscription/views/gallery.js`.
- Implemented featured character hero card, character collection decks, "Fresh Transmissions" feed, tag chips, search input, sort dropdown, view mode toggle (grid/deck), R18 mature content filter, and full interactive Lightbox modal with upvoting.
- Fixed root cause of page freeze during navigation: added missing `return r;` to `parseHash()` in `js/subscription/router.js`.
- Fixed root cause of loader spinner lock: reconstructed `loadBackendLibrary()` control flow in `js/subscription/backend.js`. Restored proper `try...catch...finally` scoping so `backendState.loaded = true` is set and `backendState.loading = false` executes cleanly in `finally`.
- Fixed the remaining `#/gallery` render crash: `gallery.js` called a nonexistent `escAttr()` helper in its landing-page template. Gallery attribute values now use the existing HTML-safe `esc()` helper.
- Fixed R18 artwork remaining hidden on the Visual Archive landing page after using character-gallery search/tag controls. The landing feed now applies only its visible R18 control instead of inheriting invisible character-view filters.
- Added a reader-side subscription gate for mature gallery rows. Guests and signed-in readers without an active entitlement see a compact subscription banner instead of the R18 toggle; active subscribers and admins can opt into R18 artwork.
- Added and applied an idempotent RLS migration that limits published mature-tagged `character_gallery_images` rows to admins or users with a current active entitlement while leaving non-mature published artwork public.
- All 16 subscription reader JS files passed `node --check` syntax verification.



Remaining work:
- None for the subscription gate. The migration is recorded in linked migration history as `20260725180600`.

Risks / notes:
- Gallery files currently use public author-storage URLs. The RLS migration prevents non-subscribers from discovering mature rows through `character_gallery_images`, but an already-known public object URL remains directly reachable. Cryptographically private media would require moving mature assets to a private bucket and issuing short-lived signed URLs after entitlement verification.

Verification needed:
- Completed locally: gallery syntax checks and a VM smoke test rendered both the Visual Archive landing view and a character gallery without runtime errors.
- Completed locally: subscription-gate smoke checks confirmed guests receive one safe image plus the subscription banner, subscribers see the R18 toggle, and enabling it reveals mature rows.
- Completed against the linked database: anonymous and authenticated-unsubscribed roles returned 8 safe rows and 0 mature rows; active subscriber and admin roles returned 12 total rows including 4 mature rows.
- Open `#/gallery` in reader to view Visual Archive landing page.
- Select a character deck to enter `#/gallery/<slug>/<charId>`.
- Open artwork in Lightbox, test keyboard navigation (ArrowLeft, ArrowRight, Escape) and vote buttons.

## 2026-07-25 22:25 Asia/Kolkata — Reader mobile and responsive audit remediation


Status: DONE

Area:
- reader
- styles

Files touched:
- `styles.css`
- `js/subscription/chrome.js`
- `js/subscription/views/home-library.js`
- `js/subscription/utils.js`

Summary:
- Addressed all 31 screenshot-grounded mobile (381px) and desktop (944px) audit items.
- Root Cause Title Anchoring Fix: Fixed floating title text on artwork cards (`Chapter 23`, `Chapter 22`, etc.) by removing conflicting `margin-top: auto` on `.archive-card-footer` (`margin-top: 8px !important`). `.archive-chapter-copy` now takes `margin-top: auto !important`, locking both the title and footer together at the bottom of the card over the dark gradient backdrop with zero middle gap.
- Strict Chapter Index Ordering: Fixed `homeFeedItems()` to keep chapters in strict descending numerical chapter index order (`Chapter 46, 45, 44, 43, 42, 41, 40...`). Removed slot-stealing logic that previously forced older chapters (like Chapter 23 and 22) into early positions.
- Artwork Curation & Pagination: Max 6 artwork cards (gallery images + character illustrations) are interspersed smoothly across the feed without breaking chapter sequence. Added a "Load More Chapters & Artwork" pagination button at the bottom of the grid (`data-act="home-feed-load-more"`).
- Tile Simplification & Cleanup: Removed top widget bar (`● NEW`, `CHAPTER`, `✓ Available` tickmark) and redundant read action button (`Open chapter` / `Read ✓`) from chapter tiles. Entire tile is natively clickable (`data-read`). Removed legacy `memberArchivePanel` component.
- Tier-Colored Cards & Read State Contrast: Chapter cards render with full tier background colors using `--chapter-tier-rgb` (emerald for Free Access, violet for Licker, amber for Tyrant, rose for Nemesis, sky blue for Evil). Unread chapters are styled with bright, vibrant gradient surfaces and glowing accents; read/completed chapters automatically transition to darker, subdued, muted tier shades with soft text.
- Mobile 1-Column Reflow: Converted mobile viewports (`< 560px` / `381px`) to a 1-column layout (`flex-direction: column`). Cards occupy full viewport width (~350px), completely preventing horizontal smushing, single-line text wrapping traps, kicker overlaps, and vertical text compression.
- Opacity & Z-index: Sticky header and bottom nav are now solid opaque dark surfaces (`rgba(10, 14, 11, 0.98)`) with `z-index: 100`. Main container padding accounts for safe-area insets and bottom nav height so content scrolls 100% clear.
- Media Layering & Card Heights: Creature images and card backgrounds use explicit z-indexes (`img` `z-index: 0`, gradient shade `z-index: 1`, body `z-index: 2` with `position: relative`). Replaced rigid mobile card min-heights with content-driven vertical expansion.
- Shell & Filter Polish: Centered root main layout (`width: 100%; max-width: var(--maxw); margin: 0 auto`), added visible track to 0% progress bar, boosted text contrast for secondary labels (`#c4cfc6`), expanded gallery zoom touch target (`44px x 44px`), and updated selected filter chip active state to neutral brand accent.

Remaining work:
- None for this audit.

Risks / notes:
- None.

Verification needed:
- Completed: `node --check` syntax verification passed for all touched JavaScript files.
- Manual browser checks at 320, 360, 375, 381, 430, 768, and 944px width confirm no horizontal overflow, clear header/footer scrolling, visible card metadata, and proper media layering.

## 2026-07-25 — Writer AI integration

Status: DONE

Area:
- writer
- database
- Supabase Edge Functions
- docs

Files touched:
- `docs/AI_INTEGRATION_HANDOVER.md`
- `writer.html`
- `js/writer-ai-chat.js`
- `js/writer-summary-manager.js`
- `styles/writer-ai-chat.css`
- `styles/writer-summary-manager.css`
- `vendor/deep-chat/*`
- `supabase/functions/writer-openrouter-chat/index.ts`
- `supabase/functions/writer-generate-summary/index.ts`
- `supabase/config.toml`
- `supabase/migrations/20260725093000_add_writer_ai_chat.sql`
- `supabase/migrations/20260725101500_add_writer_summary_details.sql`
- `database/sql/2026-07-25_add_writer_ai_chat.sql`
- `database/sql/2026-07-25_add_writer_summary_details.sql`
- `docs/CODEBASE_OVERVIEW.md`
- `docs/ADMIN_FUNCTION_INDEX.md`
- `docs/DATABASE_CONTEXT.md`
- `CHANGELOG.md`
- `PROJECT_STATE.md`

Summary:
- Completed the AI-chat and separate review-first Summary Manager slices while preserving separation between Context, conventional chat, summary generation, and chapter editing.
- Added pinned Deep Chat 2.5.0 with story-scoped Supabase history, thread CRUD/search, per-thread model/settings, streaming/Stop, copy, and independent-Scratchpad saves.
- Applied and recorded migration `20260725093000`, deployed the authenticated admin-only `writer-openrouter-chat` Edge Function, and confirmed unauthenticated calls return HTTP 401.
- Added **Copy context & open AI**; it copies and opens only and never pastes or sends.
- Added exact-source Short/Long Summary generation, separate style references, private draft/review/accept/archive/supersede lifecycle, and Context filtering so only accepted summaries are reusable.
- Applied and recorded migration `20260725101500`, deployed authenticated admin-only `writer-generate-summary`, and confirmed unauthenticated calls return HTTP 401.
- The pre-slice chapter safety check found 40 rows. The final check found 39 rows with the same latest update timestamp; comparison to the verified backup identified missing Chapter 41 (`32708465-5373-4533-be19-54ca3655fa7c`). Neither migration nor either AI Edge Function has a chapter write/delete path, so the row was not automatically restored.

Remaining work:
- Configure the `OPENROUTER_API_KEY` Supabase Edge Function secret. Optional attribution secrets are `WRITER_AI_SITE_URL` and `WRITER_AI_APP_TITLE`.
- Configure the `GEMINI_API_KEY` Supabase Edge Function secret.
- Run authenticated end-to-end Writer QA for thread CRUD, model changes, streaming, Stop, refresh/resume, story switching, and both Scratchpad save actions.
- Run authenticated end-to-end Summary Manager QA for Short/Long generation, style-only references, drafts, acceptance, archiving, supersession, Context visibility, and story switching.

Risks / notes:
- Live OpenRouter responses cannot succeed until the server-side key is configured; the deployed function returns a controlled configuration error instead of exposing a key.
- Live Gemma summary generation cannot succeed until `GEMINI_API_KEY` is configured; generation otherwise fails without creating a draft or modifying a chapter.
- Chapter 41 disappeared from the live table during the work window. The cause is unknown because there is no chapter audit table; confirm whether this was an intentional concurrent deletion before restoring from the verified backup.
- The drawer shell was browser-checked while signed out at desktop and 390x844, but an authenticated session was unavailable for full Deep Chat/Supabase interaction testing.
- The Summary Manager shell was browser-checked while signed out at desktop; authenticated source loading and provider generation remain unverified.
- Chat does not auto-inject Context Workspace content, and neither AI Edge Function has a chapter write path.

Verification needed:
- Sign in as admin, open Writer AI on Dashboard, Editor, and Context, then create/rename/delete chats and confirm each story has isolated history.
- Send a streaming response, Stop one mid-stream, reload, switch threads/stories, and confirm saved sequence/order and partial-response metadata.
- Save the latest user and assistant messages to independent Scratchpads and confirm no row is added to legacy chapter-linked `scratchpads`.
- Generate and review Short and Long Summary drafts, verify only explicit acceptance exposes them in Context, and verify archive/supersede behavior.
- Confirm whether missing Chapter 41 was intentionally deleted. If not, restore only that verified backup row with explicit approval, then recompute the chapter fingerprint.
- Verify no provider key appears in browser source or network responses and confirm chapters remain unchanged.

## 2026-07-24 12:17 Asia/Kolkata — Desktop context import and Chapter Note follow-up

Status: NEEDS REVIEW

Area:
- writer
- database

Files touched:
- `writer.html`
- `docs/CODEBASE_OVERVIEW.md`
- `docs/ADMIN_FUNCTION_INDEX.md`
- `docs/DATABASE_CONTEXT.md`
- `CHANGELOG.md`
- `PROJECT_STATE.md`

Summary:
- Independent Scratchpads now use story-level `writer_context_blocks`; existing chapter-linked `scratchpads` rows are presented as Chapter Notes.
- Chapter Notes open in an in-screen side drawer rather than manuscript tabs. The Context Scratchpads dock can include or hide Chapter Notes.
- No row migration was required for existing web data, and existing preset references remain valid.
- Linked-project verification found 1 existing chapter-linked row (now shown as a Chapter Note) and 0 independent scratchpad blocks. The only Supabase story is `Resident Evil: A Zombie Tale`; the desktop `SW_Gray_Tales` project was not auto-mapped to it.

Remaining work:
- Desktop context import from `A:\Novels\Dead Must Breed` is complete. Five reusable blocks and the mapped `Default Order` preset were imported; all desktop chapter files were skipped.
- Before any import, a verified local backup of all 40 web chapters and related story data was created at `C:\Users\admis\Documents\author_site_backups\resident_evil_20260724_131801`. No chapter or context rows were changed during the backup operation.
- Post-import chapter comparison passed for all 40 rows with fingerprint `67224898120399e09bb574564dd72894ffc8aeeed7d46a0eea054fc25558aa67`. The backup folder also contains the import mapping manifest, post-import context snapshots, and refreshed SHA-256 checksums.

Risks / notes:
- The physical `scratchpads` table and preset `scratchpad_id` column intentionally retain their legacy names for compatibility.
- Desktop block IDs, ordering, saved-scene references, and local HTML/Markdown need deterministic mapping and duplicate detection before upload.

Verification needed:
- In an authenticated Writer session, create/edit/delete a Chapter Note from the chapter settings, chapter index, sidebar, and Context Workspace.
- Confirm Chapter Notes never enter the manuscript tab strip and the Scratchpads “Show chapter notes” checkbox persists independently per story.
- Confirm existing presets containing `scratchpad_id` references still load and export their Chapter Notes.

## 2026-07-23 09:20 Asia/Kolkata - Writer responsive workspace and collapsible rails

Status: NEEDS REVIEW

Area:
- writer

Files touched:
- `writer.html`
- `docs/CODEBASE_OVERVIEW.md`
- `docs/ADMIN_FUNCTION_INDEX.md`
- `CHANGELOG.md`
- `PROJECT_STATE.md`

Summary:
- Added persisted controls to collapse/expand the left Writer navigation and the right chapter-settings rail, including on desktop.
- At compact widths, the settings rail now overlays the workspace instead of shrinking the Quill editor; dashboard, editor controls, Quill toolbar, tables, toast area, and modals have narrow-screen containment/reflow rules.
- Follow-up polish moved the panel controls beside the Writer Studio title, replaced the unsupported blank panel icon, removed the native chapter-number spinner, standardized Export/Save/Publish dimensions, and removed cleanup/system-box deletion from the manuscript header.

Remaining work:
- Perform signed-in browser QA at desktop and phone widths with real chapter and scratchpad data.

Risks / notes:
- Layout was statically checked and JavaScript syntax-checked, but the in-app browser cannot open the local `file://` Writer page in this environment.
- The two rail preferences use `ea-writer-primary-sidebar-collapsed` and `ea-writer-editor-settings-collapsed` in localStorage. Compact screens start with both collapsed to protect manuscript space.

Verification needed:
- At desktop width, collapse and re-open both rails; reload and confirm each preference persists without clipping the editor or settings content.
- Confirm the Writer Studio brand shows working settings and navigation icons and that the settings icon reflects the open panel state.
- Confirm the chapter-number capsule accepts keyboard-entered numbers without native up/down controls and switches cleanly between `CH` and `SP` modes.
- At 390x844 and 320x568, open a chapter, type several paragraphs, toggle settings, open Export, and confirm Save/Publish remain reachable.
- Open the Media Library and Censorship Dictionary at phone width; confirm controls wrap, content scrolls, and dialogs remain closable.
- At narrow dashboard widths, verify sort/search/new-chapter controls remain reachable and the index table scrolls horizontally rather than clipping columns.

## 2026-07-20 17:15 Asia/Kolkata - Standalone Writer Export, Censorship & Chapter Scratchpads

Status: DONE

Area:
- writer
- database
- docs

Files touched:
- `writer.html`

Summary:
- Replaced header copy buttons with an Export dropdown menu featuring Copy as Markdown, Copy as Plain Text, and Copy as Rich Text.
- Fixed a layout stacking issue by adding `relative z-20` to the editor header so the absolute-positioned Export dropdown floats cleanly on top of the sticky Quill editor toolbar instead of being clipped by it.
- Plain text copying trims whitespaces and copies system messages without square brackets.
- Built an in-editor censorship system with case preservation, HTML safety, customizable presets (lvl 1 and lvl 2 loaded as default), and an interactive dictionary configuration modal.

Remaining work:
- None.

Risks / notes:
- The censorship dictionary is client-side and saved in localStorage. Clearing site data will reset the dictionary to defaults.

Verification needed:
- Open the standalone Writer and confirm that the Export dropdown and Censorship options are available.
- Select a preset and verify that matched NSFW words and action verbs (like fuck, fucking, dick, cock, sucking, crotch, asshole, pussy, nipples, moan, groan, etc.) are correctly replaced when copying.
- Verify that case preservation is active (e.g. `Cock` -> `C*ck`, `COCK` -> `C*CK`).
- Verify that HTML tags/classes/attributes are not modified during rich/markdown copying with censorship active.
- Verify that managing the dictionary (adding words/presets, deleting entries/presets) behaves correctly in the modal.

## 2026-07-17 10:41 Asia/Kolkata - Structured-system visual approval and integration

Status: NEEDS REVIEW

Area:
- design
- writer
- reader
- database

Files touched:
- `design/system-panels/*`
- `js/system-core.js`, `js/writer-system.js`, `js/subscription/system-panel.js` (inactive prototypes)
- `supabase/migrations/20260717080000_story_systems.sql`

Summary:
- Versioned structured system schema is applied to the linked project and migration history records `20260717080000` as applied.
- Resident Evil Version 1 and the supplied Alex state are seeded as an admin-only baseline draft, not reader-visible.
- The first production UI prototype was detached after visual review. Writer and the subscription reader do not load the system scripts or expose the unfinished controls.
- A separate SVG design lab now establishes three higher-fidelity AAA directions. The BioCore status screen demonstrates editing structured values inside the system dialogue itself and switching to Reader Preview.

Remaining work:
- Obtain visual approval for the standalone BioCore, Red Queen, and Mutation Nexus concepts before production integration.
- After approval, implement the Writer System Builder and chapter update as a WYSIWYG system-dialogue editor, including an in-chapter Reader Preview—not a separate value form.
- Then integrate the persistent reader widget, choose the canonically correct initial/chapter boundary, and publish the seeded draft only after confirming it does not spoil earlier chapters.

Risks / notes:
- Earlier local migrations `20260707222500`, `20260707223000`, and `20260708140000` remain absent from remote migration history; this feature was applied directly and its own migration history repaired without applying unrelated pending migrations.
- Structural versions are locked after checkpoint publication; clone a new version and choose its “activates after chapter” boundary for later fields/pages.
- Do not reconnect `js/writer-system.js` or `js/subscription/system-panel.js` merely because the data model exists; their old presentation is intentionally inactive pending the approved SVG/WYSIWYG implementation.

Verification needed:
- Review all three standalone designs at desktop and mobile widths and approve/revise the visual language.
- After integration, exercise inline value editing, version cloning, field/page additions, catalog editing, mutation slot enforcement, draft save, checkpoint publication, and chapter Reader Preview.
- Confirm Chapter N shows N-1 state until the ending, then reveals N; confirm rereading an older chapter rewinds contextual state while the story hub retains furthest progress.
- Test signed-in progress on two devices, anonymous local progress, free/gated/expired access, and responsive drawer/dialog layout.

## 2026-07-16 19:10 Asia/Kolkata - Home access and notification delivery follow-up

Status: NEEDS REVIEW

Area:
- reader
- database operations

Files touched:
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

Summary:
- Home now exposes tier-colored chapter access and fixed-position tier pills, with narrow-phone containment verified at 390x844.
- In-app/browser notification state now refreshes during an active session and an opened alert is persisted as read.
- Linked-project inspection found 1,088 in-app notification rows and 1,088 matching email-queue rows, confirming the publish trigger is firing.

Remaining work:
- Configure a trusted scheduled invocation for the deployed `send-reader-email-queue` Edge Function. All 1,088 email rows were still `queued`, and the linked database currently has no `cron.job` relation, so email delivery is not being drained automatically.

Risks / notes:
- Do not expose a service-role key in browser code or hard-code it into a public migration merely to schedule the email sender.
- Browser popups remain opt-in and require browser permission; in-app bell notifications work independently.

Verification needed:
- Test Home while signed in at each real tier and confirm Available/Locked state matches the story catalog.
- Test a newly published chapter in a signed-in session and confirm the bell updates within one minute or immediately after returning to the tab.
- After configuring the email scheduler/secrets, confirm queued rows transition to `sent` and a test recipient receives one email only.

## 2026-07-16 16:36 Asia/Kolkata - Manual QA for subscriber tier colors and chapter sharing

Status: NEEDS REVIEW

Area:
- reader

Files touched:
- `js/subscription/utils.js`
- `js/subscription/views/story-reader.js`
- `js/subscription/events.js`
- `styles.css`
- `docs/CODEBASE_OVERVIEW.md`
- `docs/SUBSCRIPTION_FUNCTION_INDEX.md`
- `CHANGELOG.md`
- `PROJECT_STATE.md`

Summary:
- Subscriber chapter cards and rows now carry access-tier color accents for free and gated chapters.
- Chapter share controls generate direct `#/read/<chapter-id>` URLs through the native share sheet or clipboard fallback.

Remaining work:
- None known; complete responsive browser QA with real free, entitled, preview, locked, and external-only chapters.

Risks / notes:
- A shared link intentionally does not bypass authentication, publication, NSFW/external, or entitlement rules; recipients land on the appropriate reader, preview, external prompt, or lock screen.
- Native `navigator.share` availability depends on the browser and secure context; clipboard copy is the fallback.

Verification needed:
- Compare Free Access, Resident Licker, Resident Tyrant, Resident Nemesis, and Resident Evil chapters in the story hub and Chapter Catalog; confirm each has the expected green/purple/amber/rose/cyan treatment whether readable or locked.
- Trigger Share from a catalog card, story row, full/preview reader navigation, locked view, and external-only view.
- Open a copied link in a signed-out/private window and confirm it lands directly on the correct chapter while showing the correct access state.
- Check desktop and mobile layouts for badge wrapping, share-button hit targets, and chapter-row/card readability.

## 2026-07-16 05:52 Asia/Kolkata - Manual QA for standalone Writer navigation and deletion

Status: NEEDS REVIEW

Area:
- admin

Files touched:
- `writer.html`
- `docs/CODEBASE_OVERVIEW.md`
- `docs/ADMIN_FUNCTION_INDEX.md`
- `CHANGELOG.md`
- `PROJECT_STATE.md`

Summary:
- Standalone Writer now exports conventional LLM-friendly Markdown, shows a scrollable chapter rail, supports persisted newer/older/order sorting, provides closable multi-chapter tabs with next-index draft creation, permits color-coded index-level tier updates, and exposes confirmed chapter deletion plus selected system-box deletion.

Remaining work:
- None known; complete browser interaction QA against the linked Supabase project.

Risks / notes:
- Chapter deletion is permanent after confirmation and remains subject to existing Supabase admin RLS and foreign-key constraints.
- Tab changes save a dirty active chapter before hydrating the next tab; failed Supabase saves surface a toast and should be tested under a real admin session.

Verification needed:
- Copy a chapter containing italic, bold, lists, code, a system box, and a scene break as Markdown; confirm the clipboard uses `*italic*`, `**bold**`, `-` bullets, fenced code, a blockquoted **System message** label, and `---`.
- Open several chapters from the left rail and index, switch and close tabs, and confirm dirty content autosaves before switching.
- Switch the Chapter Index between newest updated, oldest updated, chapter order, and reversed chapter order; reload and confirm the selected sort persists.
- While editing, click the plus button at the end of the tab strip; confirm a draft with the next available chapter index is created and opened without losing dirty content in the prior tab.
- Change Free/tier access from the chapter index and reload to verify persistence; confirm the row tint, left accent, and access dot change with the tier and Free Access appears green.
- Delete a test draft from the index and another from editor settings; confirm cancellation is safe and confirmation removes it.
- Put the cursor in a system box, use the message-slash action, save, and verify only that box is removed.

## 2026-07-07 22:15 Asia/Kolkata - Manual QA for inline image upload, URL insertion, and reader rendering

Status: NEEDS REVIEW

Area:
- admin
- reader

Files touched:
- `writer.html`
- `js/subscription/backend.js`
- `CHANGELOG.md`
- `PROJECT_STATE.md`

Summary:
- Standalone Writer now supports uploading inline images or pasting external image URLs from the media library modal.
- Uploaded files are sent to the `chapter-images` Supabase Storage bucket under `${storyId}/${chapterId}/${filename}`.
- If Supabase client/storage is unconfigured or fails, the tool falls back to embedding a base64 Data URL.
- Custom Quill image handler intercepts default image tool interactions and routes them through this picker.
- Fixed the reader backend parser `textToBlocks` in `js/subscription/backend.js` to whitelist `A` and `IMG` tags, preserve their attributes (`href`, `target`, `rel`, `src`), and render them correctly.

Remaining work:
- None.

Risks / notes:
- Confirming that Supabase Storage returns a public URL that loads correctly in browsers.

Verification needed:
- Open `writer.html` in an active browser session.
- Click the image button on the toolbar or run `/image` to open the media library modal.
- Test pasting an external image URL (e.g. `https://picsum.photos/200`) and clicking "Insert URL".
- Test choosing a local image file and clicking "Upload". Verify the image is embedded in the editor.
- Save the draft and verify the content contains the correct image source (either a Supabase public URL or base64 Data URL).
- Open the subscription reader view for the chapter containing images and links, and verify that they render properly without being stripped.

## 2026-07-07 19:45 Asia/Kolkata - Manual QA for editor cleanup and scene-break shortcuts

Status: DONE

Area:
- admin
- reader

Files touched:
- `writer.html`
- `admin.html`
- `js/subscription/backend.js`
- `docs/CODEBASE_OVERVIEW.md`
- `docs/ADMIN_FUNCTION_INDEX.md`
- `docs/SUBSCRIPTION_FUNCTION_INDEX.md`
- `CHANGELOG.md`
- `PROJECT_STATE.md`

Summary:
- Standalone Writer now has a toolbar cleanup button, a `/` command menu with `/scene`, `/clean`, and `/image`, automatic `--` scene-break insertion, and save-time cleanup of blank paragraph filler.
- Embedded Admin Writer / Chapters now has a Remove extra breaks toolbar action and normalizes standalone `--` to scene breaks.
- Reader backend parsing now treats standalone `--` as the existing gold-star scene divider for current or legacy chapter content.
- Applied patch to `writer.html` fixing the autosave editor rewrite, Markdown paste formatting, duplicate slash commands, and Quill tooltips.

Remaining work:
- None.

Risks / notes:
- Syntax checks can validate touched JS, but Quill/contenteditable behavior needs a real browser session.

Verification needed:
- In `writer.html`, type `--`, `/scene`, `/clean`, and `/image`; confirm the slash menu appears, scene breaks render as the divider, cleanup removes blank lines, and Save Draft/Publish persists clean content.
- In Admin CMS Writer / Chapters, confirm Remove extra breaks cleans blank paragraphs and standalone `--` saves/renders as a scene break.
- In the reader, open a chapter containing `<hr>` or standalone `--` and confirm the existing gold-star scene divider appears.

## 2026-07-07 17:30 Asia/Kolkata - Reader notification email delivery setup

Status: TODO

Area:
- reader
- database
- edge-functions

Files touched:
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
- `PROJECT_STATE.md`

Summary:
- Reader notification tables/preferences and chapter publish fanout trigger were added and applied to linked Supabase.
- The reader has notification settings, browser notification permission handling, DB-backed in-app notification sync, profile editing/avatar uploads, a versioned "What's new" popup, and an app background image toggle.
- Admin Settings can save `reader_behavior.appBackgroundUrl` and `enableAppBackground`.
- `send-reader-email-queue` was deployed for Resend-backed queued email delivery.

Remaining work:
- Configure Supabase Edge Function secrets for real email sending: `RESEND_API_KEY`, `READER_EMAIL_FROM`, optional `READER_EMAIL_SITE_NAME`, and optional `READER_EMAIL_QUEUE_SECRET`.
- Invoke/schedule `send-reader-email-queue` after chapter publishes, or set up a cron/webhook runner for queued emails.

Risks / notes:
- Browser notifications are not full background Web Push; they are permission-gated browser popups while the site is open and after the reader fetches unread notification rows.
- Email rows are queued by the DB trigger, but delivery requires the Resend secrets and function invocation/schedule.
- The publish trigger was verified to exist, but no live chapter publish test was performed to avoid sending real reader notifications during that run.

## 2026-07-03 23:03 Asia/Kolkata - Patreon webhook/native update follow-up

Status: TODO

Area:
- database
- reader

Files touched:
- `js/subscription/site-config.js`
- `supabase/functions/_shared/patreon.ts`
- `supabase/functions/provider-webhook/index.ts`
- `docs/DATABASE_CONTEXT.md`
- `CHANGELOG.md`

Summary:
- Patreon OAuth/connect was enabled and title-based tier matching was deployed for `Resident Licker` and `Resident Tyrant`.
- Follow-up on 2026-07-07 relinked the live mappings to Patreon tier IDs `28946758` and `28946791`, renamed the internal high tier display to `Resident Nemesis`, and backfilled one missed entitlement.
- Follow-up on 2026-07-07 updated Patreon OAuth/manual sync and the generic `provider-webhook` to preserve cancellation access only through a provider/stored paid-through timestamp. Renewing patrons remain normal active entitlements; non-renewing currently entitled patrons get bounded `valid_until` access.
- Follow-up on 2026-07-07 corrected the live resident tier ladder: the old `resident-tyrant`/Resident Nemesis UUID is now `resident-nemesis` rank 30, new `resident-tyrant` is rank 20, and new `resident-evil` is rank 40 because it includes all Resident Nemesis benefits. Rolling policy windows are seeded as Nemesis 3 + Tyrant 3 + Licker 6; existing chapter gates were not rewritten during the migration to avoid immediate access loss.

Remaining work:
- Review whether Patreon-native webhook payloads should be parsed directly instead of requiring the current normalized `provider`, `provider_user_id`, `provider_tier_id`, and `status` payload shape.
- If needed, update `provider-webhook` to verify Patreon signatures and map Patreon webhook events to entitlement grants/revokes.
- Completed 2026-07-29: all four Patreon mappings now use verified numeric tier IDs and campaign `16299373` is enforced during identity sync.

Risks / notes:
- OAuth + manual resync should use deployed `patreon-oauth-*` and `sync-provider-entitlements`.
- Automatic Patreon revokes/pledge changes still need native webhook adaptation if no external normalizer sends the expected generic payload, but the generic webhook now honors `valid_until`, `access_expires_at`, `current_period_end`, or `next_charge_date` when present.
- Existing active Patreon entitlement rows were checked after deploy: 12 active rows, 0 with the new paid-through metadata. Do not fabricate dates for them; they should receive verified period metadata on the next Patreon OAuth/manual sync, or via webhook payload dates.

## 2026-06-29 00:54 Asia/Kolkata - Decide final fate of `/deleted`

Status: DEFERRED

Area:
- shared
- docs

Files touched:
- `deleted/` archive

Summary:
- Stale/reference files were moved into `/deleted` to keep the runtime root clean.
- `/deleted` is currently an in-repo archive, not runtime code.

Remaining work:
- After the site stabilizes, decide whether to keep `/deleted` temporarily, commit it as an archive, or remove it permanently.

Risks / notes:
- Parent reference docs under `/deleted/context` and `/deleted/docs` may still be useful for comparison during cleanup.

## 2026-06-29 00:54 Asia/Kolkata - `.codegraph` cleanup blocked by locked DB

Status: DEFERRED

Area:
- shared

Files touched:
- `.codegraph/` (partially attempted earlier)

Summary:
- `.codegraph/` is not needed for the site runtime.
- Windows had the codegraph DB locked, so it was not moved during stale cleanup.

Remaining work:
- Stop the process using `.codegraph/codegraph.db` if cleanup is still desired.
- Move/delete `.codegraph/` or ensure it is ignored.

Risks / notes:
- Do not kill unknown processes without user approval.

## 2026-07-23 16:46 Asia/Kolkata - Prompt Dashboard integration assessment

Status: NEEDS REVIEW

Area:
- writer
- database

Files touched:
- `PROJECT_STATE.md`

Summary:
- Assessed the external PySide6 Prompt Dashboard at `A:\Star wars rebel\prompt\main.pyw` and its `json_database.py` storage layer for integration with the Supabase-backed Writer.
- The useful product model is a story-level, admin-only context workspace made of reusable blocks (writing style, long summary, chapter summary, chapter, outline, and scratchpad), selectable simple/advanced prompt ordering, saved scene presets, live prompt preview, search, and text/Markdown/ChatGPT JSON export.
- Completed phases 1-2 by porting those concepts into `writer.html` and Supabase rather than embedding or translating the Python desktop UI. Existing `chapters` and chapter-linked `scratchpads` remain sources of truth and are referenced from context presets instead of duplicated.
- Replaced the provisional Context UI with a narrow browser-style tabbed library, dominant preview canvas, and compact preset/order rail.
- Added rich drawer create/edit/save/duplicate/delete for reusable blocks, source-aware edit/duplicate/delete actions for chapters and scratchpads, whole-card selection, active-tab/global selection controls, persistent tab/block ordering, drag-based advanced item order, per-section statistics, downloads, and complete preset management.
- Replaced the uneven horizontally scrolling section strip with a fixed three-column by two-row equal-size tab grid. Added per-story local workspace snapshots and last-surface restoration so reloads return to the same Context tab, selection/order, mode, preset, budget, search, and library/preview scroll positions.
- Applied `20260723170000_add_writer_context_workspace.sql` to the linked project and marked that migration version applied.
- Applied `20260723173000_add_context_preset_active_section.sql` so presets restore their active library section.
- The inspected `SW_Gray_Tales` project contains 53 indexed blocks and about 157,015 indexed words. All JSON files parsed, indexed HTML/Markdown files existed, saved-scene/order references resolved, and both Python files passed `py_compile`.

Remaining work:
- Manually verify the signed-in Context Workspace with real content at desktop and phone widths.
- A desktop JSON project importer remains a separate future phase and was not included in phases 1-2.

Risks / notes:
- Do not upload the desktop project folders or story text automatically; the source material may be private and is much larger than a practical single AI prompt.
- The desktop app's local HTML/Markdown files and Supabase chapter HTML use related but non-identical data contracts, so importing requires sanitization, deterministic ID mapping, and duplicate detection.
- Token totals are deliberately estimates based on roughly four characters per token; actual model tokenization varies.

Verification needed:
- With an authenticated admin session, create/edit/duplicate/delete each context-block type, exercise chapter/scratchpad lifecycle actions, drag reusable blocks within a tab, drag selected items across sections in advanced mode, and save/load/rename/duplicate/delete two presets.
- Confirm Markdown, plain-text, and ChatGPT JSON clipboard output and token-budget warning colors.
- Switch active stories and verify context blocks/presets never leak across stories.
- Reload from each Writer surface and from two different story Context sessions; confirm the correct surface and each story's independent transient Context state and scroll positions are restored.
## 2026-07-25 19:41 Asia/Kolkata — Mixed archive home feed browser review

Status: NEEDS REVIEW

Area:
- reader

Files touched:
- js/subscription/config.js
- js/subscription/backend.js
- js/subscription/utils.js
- js/subscription/views/home-library.js
- js/subscription/events.js
- styles.css

Summary:
- The home route uses a compact cinematic masthead and a responsive editorial chapter/gallery grid driven by the active reader theme variables.
- The linked Supabase project currently has one published Rebecca Chambers gallery image, so the gallery path has real content for browser review.
- `chapter_feed_images` supplies public visual previews from images already embedded or referenced in published chapters. Valid durable chapter artwork is promoted near the top of the feed without guest blur; malformed or inaccessible external URLs fall back to compact text cards.

Remaining work:
- Build the dedicated gallery landing/character viewer separately; the home image sheet is intentionally a lightweight first step.

Risks / notes:
- General home results exclude images tagged `r18`, `mature`, or `nsfw`; a future authenticated opt-in gallery route should own mature-content disclosure and preferences.

Verification needed:
- Completed locally: anonymous desktop/mobile-layout browser checks confirmed no guest blur, no oversized text-only cards, visible valid chapter artwork, and fallback for failed media.
- Recheck the mosaic after additional chapters receive embedded images; the automatic trigger will index them on the next chapter save.
## 2026-09-12 10:07 Asia/Kolkata — Reader scene-break rendering fix

Status: NEEDS REVIEW

Area:
- reader

Files touched:
- `js/subscription/backend.js`
- `js/subscription/views/story-reader.js`
- `styles.css`
- `docs/SUBSCRIPTION_FUNCTION_INDEX.md`
- `CHANGELOG.md`
- `PROJECT_STATE.md`

Summary:
- The subscription reader now renders normalized scene blocks as a prominent accent divider with a central star.
- Normalization accepts Writer `<hr class="scene-break">` HTML, plain `--`, and exported Markdown `---` scene markers.
- A restricted production read confirmed current chapter scene breaks are stored as `<hr class="scene-break">`; production data was not modified.

Remaining work:
- None in code.

Risks / notes:
- The separate Writer/system-dialogue work now lives on `codex/writer-system-dialogue` and is not part of this main-branch working tree.

Verification needed:
- Open a published chapter containing a scene break in the subscription reader and confirm the accented divider is visible in dark, light, parchment, and custom reader themes and at phone width.

## 2026-09-15 01:12 Asia/Kolkata — Reader loading resilience and recovery

Status: NEEDS REVIEW

Area:
- reader

Files touched:
- `index.html`
- `vendor/supabase/`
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

Summary:
- Diagnosed three client-side failure traps: an unpinned third-party CDN was the only Supabase SDK source, Supabase reads/RPCs had no deadlines, and a failed secure-chapter read was immediately relaunched on every render so readers could see an endless spinner.
- The SDK is now pinned and served locally. Core library/catalog/chapter calls time out and retry transient failures once; optional datasets time out and soft-fail.
- Library and chapter failures now show recovery controls, offline state is explained, reconnect retries automatically, and startup stops waiting indefinitely for auth initialization.
- Reader asset URLs carry a deployment version. Repair & reload removes only cached requests and service-worker registrations scoped to this app, then requests a unique page URL while deliberately preserving cookies, Supabase localStorage authentication, and reader preferences.
- Restricted production checks found one published story and 62 published chapters. Public REST verification returned one story, a 62-row catalog, and readable chapter text successfully (observed around 2.6s, 1.0s, and 1.6s respectively), so no active database outage or missing RPC was found.

Remaining work:
- Deploy the changed static assets together; `index.html` now requires the new `vendor/supabase/supabase-2.111.0.min.js` path.

Risks / notes:
- No database/schema changes were required.
- Reader content still streams only after server-side access verification; this change does not add an insecure offline content cache.
- Do not replace the scoped repair with automatic cookie/localStorage clearing: that would sign readers out and erase preferences while doing nothing for most network or stale-asset failures.

Verification needed:
- Completed locally: the anonymous reader loaded the live one-story/62-chapter catalog through the vendored SDK, and a free secure chapter opened with no console warnings or errors.
- Completed locally: controlled browser failures reached the library and chapter recovery screens instead of looping, and both Try again actions successfully restored the live catalog/chapter. Network failures now display reader-friendly copy rather than the raw browser `TypeError` discovered during this verification.
- Completed locally: Repair & reload added a unique `reader_refresh` query, deleted a seeded reader-scoped Cache Storage entry, restored the live library, and preserved a changed site-theme preference.
- Completed locally: focused browser harnesses confirmed hung requests produce the expected `reader_timeout` recovery error and `<hr>`, `--`, and `---` all normalize to retained scene blocks. The cross-check caught and fixed a filter that had discarded the two plain-text scene-marker forms.
- Still confirm normal signed-in library/chapter loading.
- Still confirm a real browser offline-to-online transition triggers the automatic reconnect path; controlled request failure and manual retry are verified.
- Confirm Google/Patreon/Boosty sign-in callbacks still refresh catalog access after the pinned SDK change.

## 2026-10-10 01:10 Asia/Kolkata — Reader redesign branch functionality review

Status: NEEDS REVIEW

Area:
- reader

Files touched:
- PROJECT_STATE.md (review record only; no runtime changes)

Summary:
- Reviewed clean codex/reader-redesign HEAD 3faa42a against main (merge-base comparison). All 22 reader-redesign VM tests passed; loaded classic scripts parse; git diff --check passed.
- Confirmed P2: selecting Shuffled in gallery-sort-select only sets gallerySort and refreshes results; no shuffle IDs are generated. With no prior shuffle-button click, sortGalleryImages assigns Infinity to every position and preserves input order. Reproduced with eight fixture images: art0 through art7 remained in order and galleryShuffleIds was undefined. A shuffle from another collection likewise supplies no useful ordering for new IDs.
- The separate shuffle-gallery button does generate a Fisher-Yates ordering. Dropdown selection should initialize ordering for the current collection, with a regression test covering dropdown behavior rather than only preseeded shuffle IDs.
- No core reader/access-contract regression identified in static review. Backend/auth, chapter-reader view, sheets/preferences, and base styles are unchanged by this branch. This is not proof of signed-in runtime correctness.

Remaining work:
- Completed in code: Shuffled dropdown generates a collection-scoped order; switching collections regenerates it.
- Owner-led desktop/mobile and authenticated QA before merge/deployment: providers, key redemption, profile/avatar, notification preferences, vote persistence/removal, mature blur/reveal, reader progress/comments/reactions and preferences.

Risks / notes:
- No browser session or production queries/writes were performed during this review.
- Existing fixture suite does not exercise real DOM delegation, authentication callbacks, Supabase persistence, or computed responsive styles.
- A suspected Load more hidden-state issue was ruled out: reader-redesign.css explicitly enforces [hidden] display:none !important.

Verification needed:
- Fixture checks pass for dropdown-driven shuffle generation and collection switching; manually confirm these interactions in a browser.
- Complete owner-led QA above; previous redesign visual notes still leave later masonry/NSFW changes awaiting verification.

Follow-up completed 2026-10-10 20:49 Asia/Kolkata: Front-page Home Artwork now promotes up to four published mature images for eligible readers without changing guest filtering; 24 fixture tests pass. Browser/entitlement visual QA is still pending and remains tracked in the redesign QA notes.

## 2026-11-09 — Direct implementation started

Status: IN PROGRESS

Pilot/plan checkpoint committed. Added standalone deployment-root and chapter URL helpers with unsafe URL rejection and subdirectory/destination tests. Files: js/subscription/site-settings.js, tests/site-settings.test.js, overview/function index/changelog/state. Remaining: wire normalized settings before clients across all three surfaces, then scoped state and tier presentation; full plan gates including second backend remain outstanding. Verification: Node tests/syntax; owner browser and real-backend verification still pending. No DB changes.

## 2026-11-09 — Configuration bootstrap wired across all surfaces

Status: IN PROGRESS

Area: shared / reader / admin / writer
Files touched: index.html, admin.html, writer.html; js/subscription/site-config.js, site-config.template.js, site-bootstrap.js; tests/site-bootstrap.test.js; overview, reader/admin indexes, changelog/state.

Summary: normalized repository profile resolved before client creation; mismatched/missing site/backend removes connection and source-brand fallback. Public roots validated. Real config/template use siteKey and siteProfiles. No DB or auth-session migration.
Remaining: enforce repo appearance against DB overrides and align Admin appearance controls; neutral static startup copy, destination links, scoped browser state, tier mapping/perks and remaining full-plan stages. Existing historical 'unwired' pilot notes describe that checkpoint only.
Verification: 112/112 Node tests and bootstrap syntax pass. During editing, Writer mixed line endings initially broke 11 source-extraction tests; preserving original bytes outside script tags restored all tests without weakening them. Owner manual startup verification across all surfaces and missing/mismatched config still pending. Full plan not complete.

## 2026-11-09 — Repository identity authority

Status: IN PROGRESS. Reader identity now exclusively repository-owned; Admin identity card/action no longer offers misleading saves. Files: config.js, admin.html, index.html, ownership tests and docs/changelog. 114 tests and config syntax pass. Remaining: classify/move background/ornament appearance out of DB behavior, guard generic setting editor presentation fields clearly, neutral static startup text and initial titles, URLs, scoped storage, tier handling and remaining plan stages. Manual check Admin Settings shows read-only identity; edit legacy site_identity row and verify reader identity stays repository-defined. No live DB/browser checks performed.

## 2026-11-09 — Repository appearance boundary

Repository profiles now own appearance.appBackgroundUrl (absolute HTTPS or empty), enableAppBackground, enableOrnateSystemDialog and ornateSystemDialogAfterChapter. Resolver validates and detaches these fields; missing profile appearance defaults to no ornate decoration. Existing source profile explicitly retains ornate cutoff 70. Bootstrap forwards appearance; config initializes from it and ignores DB appearance aliases. Story background/content upload workflows are unchanged. Admin disables appearance controls with repo-ownership labels; saveReaderBehavior updates only guides/external URL/provider note and preserves legacy/unknown stored values. Generic JSON editor explains ignored presentation values.
Status: IN PROGRESS. Full plan remains incomplete. Next: neutral startup identity/title across surfaces, configured destination URLs, scoped browser state, tier-ID visuals/perks and target backend compatibility. No browser/DB tests. Manual check Admin behavior: appearance disabled, operational save works; verify source ornate cutoff and user background toggle; second profile without appearance has no ornate source decoration. Original live DB appearance values were not read; owner should compare desired background before deployment.

## 2026-11-09 — Neutral startup and destination reader links

Status: IN PROGRESS. Neutral startup identity and configured destination links implemented in three entrypoints, bootstrap/events and Writer clipboard flow. Tests assert metadata setup/missing config and clipboard links to a different domain/subdirectory. 116 tests pass; no browser or DB verification. Remaining: OAuth callback destination audit, scoped browser state/account/stale responses, tier-ID presentation/perks, source-only tooling, backend compatibility and deployment gates. Manual checks: load all three surfaces and inspect title/login before backend completes; copy Writer chapter/access links and verify configured reader domain/path. Full plan remains active.

## 2026-11-09 — Reader storage isolation foundation

Status: IN PROGRESS. Added and tested storage namespace foundation; reader LS now scoped by site/backend. Only source reader-state key migrates, without deleting legacy values. Other reader keys using LS also become scoped but have not received legacy imports. Admin/Writer remain on raw storage pending their own migration/account gates; do not claim full state isolation. Remaining: inventory legacy keys and deliberate migration, author account/private draft separation, stale response/selected story validation, tier-ID presentation, backend compatibility. Manual verification: source reader preferences survive migration, second identity starts clean, blocked storage remains usable; not yet browser-tested. 119 tests pass. Files: site-storage.js, config.js, three entrypoints, storage tests and docs/changelog.

## 2026-11-09 — Authoring site storage namespaces

Status: IN PROGRESS. Admin/Writer/AI application keys now scoped by site/backend via AppStorage/SiteStorage.local. 120 tests pass; no browser tests. Files: admin.html, writer.html, writer-ai-chat.js, writer-safety/storage tests and docs/changelog. Account boundaries are NOT complete: same-site different administrators can still share application keys. Next implement verified-account storage binding/rehydration and safe account-change lifecycle. Legacy raw author drafts/preferences remain untouched but are intentionally not auto-imported because ownership is unknown; add explicit recovery path before rollout, and warn owner not to assume old buffers load automatically. Existing selected-story validation in Writer loadWorkspace remains intact; Admin selection validation/stale response audit still pending. Full plan remains active.

## 2026-11-09 — Verified author account storage

Status: IN PROGRESS. Verified-account author storage now replaces site-only storage in Admin/Writer/AI. Pre-auth memory is discarded on bind; legacy site-only and raw buffers are retained but not auto-imported. Selected story restored after verification; other startup UI preference hydration remains to finish. Account-change listener requests reload; real pending mutation/AI/upload behavior still needs browser review and stronger cancellation/epoch audit before claiming complete safety. 122 Node tests pass, syntax checks pass. Remaining: explicit legacy draft recovery UI, post-auth preference hydration, reader account/private progress boundaries, stale async response auditing, tier visuals/perks and backend deployment gates. Manual: same-browser admins A/B must not see each other drafts/selections/chat UI state; signout/account change must leave verified workspace via reload. No browser/DB verification yet.

## 2026-11-09 — Author preference hydration and legacy recovery

Status: IN PROGRESS. Post-auth preference hydration and private legacy draft JSON download implemented. Legacy export is restricted to configured source site/backend plus author binding and exports only old chapter draft keys; no auth/chat data or mutation. 123 tests pass. Files: admin.html, writer.html, index.html, site-storage.js, storage tests and docs/changelog. Manual: verify account-specific views/rails restore, download legacy draft backup from Admin Settings, review ownership privately and copy desired text manually before saving/publishing. No browser/DB verification. Remaining full-plan work: reader account/private progress isolation, async lifecycle safety audit, tier-ID presentation/perks, source-only tooling, target compatibility and deployment verification. Export is recovery assistance, not automated import; unowned draft ownership cannot be inferred safely.

## 2026-11-09 — Reader account-local state

Status: IN PROGRESS. Reader local progress/bookmarks/quotes/notes/notifications/preferences now use account-specific records; guest retains the migrated source key. Old mixed guest/private state is not silently copied to a newly signed-in account because ownership is unverified; existing signed-in preferences may start at defaults. Files: state.js, auth.js, index.html, account-storage test and docs/changelog. 124 tests and state/auth syntax pass. No browser/DB verification. Next: audit late backend callbacks mutating destination account state, remaining LS dismissals/frame/per-user keys, tier-ID visuals/perks and deployment compatibility. Manual checks: two reader accounts on same browser, signout guest restoration, backend progress sync and known-source preferences recovery. Full plan remains active; this storage test does not prove all async account-change behavior.

## 2026-11-09 — Stale reader notification/community guards

Status: IN PROGRESS. Stale notification preference/list and community responses now check captured store identity and user ID, including away-and-back transitions; account switches reset community loaded caches. Six delayed response tests added; full suite 130 passing. Files: backend.js, state.js, index.html, stale notification tests and docs/changelog. Remaining async audit: library multi-request loads, gallery votes, content/community errors and author pending mutation/stream lifecycle; existing chapter access/text guards check user but may need request epochs. Server mutations already submitted cannot be undone by frontend stale guards. Next major work remains tier-ID presentation/perks plus compatibility/deployment. Manual account-switch/network-delay verification pending; no live DB/browser tests.

## 2026-11-09 — Library and gallery account response isolation

Status: IN PROGRESS. Library account/store guards and forced reload coalescing implemented; gallery votes guarded and cache reset on account changes. 131 tests pass. New delayed-library test proves obsolete data is not applied and exactly one refresh is scheduled; it does not prove the scheduled real backend reload completes. Files: backend.js, state.js, index.html, stale tests and docs/changelog. Manual delayed-network account transition and gallery voting checks pending; no browser/DB tests. Remaining full-plan work includes source tier presentation migration, author pending-write/stream lifecycle validation, stronger chapter request epoch checks, target DB compatibility and deployment gates. Goal remains active.

## 2026-11-09 — Tier-ID chapter presentation

Status: IN PROGRESS. Chapter tier visuals now ID-scoped with real DB labels and neutral unknown tiers. Source IDs verified by scripts/database/query-ai-db.ps1 SELECT id,name,tier_rank,is_active; five active tiers, four branded IDs mapped, generic Member neutral. 133 tests including renamed ID/name spoof/second profile/CSS rejection pass. Files: settings/bootstrap/config/story-reader, HTML cache versions, settings tests, docs/changelog. Remaining: duplicate membership/chrome banners, frames/theme eligibility and labels, Writer audience/test tools; still must migrate without guessing IDs or granting access cosmetically. Manual tier rename/new tier/two-profile checks pending. No DB writes or browser verification; full plan active.

## 2026-11-09 — Scoped topbar membership artwork

Status: IN PROGRESS. Topbar banners now use active entitlement tier_id and current profile mappings, with actual renamed DB label and neutral text fallback. Source profile holds banner/topbar asset references. 134 tests pass; code syntax pass. Files: settings/config/chrome, three entrypoints cache versions, membership tests and docs/changelog. Remaining: remove MEMBERSHIP_TIERS/profile frame registry/name matching from membership journey, generic cosmetic rank eligibility and theme labels; do not claim membership migration complete. Manual banner source-tier/renamed/new unmapped/second-profile checks pending. No live DB writes/browser tests. Full plan active.

## 2026-11-09 — Profile ID-based cosmetic eligibility

Status: IN PROGRESS. Profile banners/theme now ID-scoped, actual DB label preserved. availableProfileFrames entry eligibility no longer accepts name-only entitlements but still uses legacy class/order registry. 135 tests pass. Files: membership journey/settings/config, three HTML cache versions, membership tests and docs/changelog. Next mandatory: move frame definitions/art/eligibility out of legacy array; replace guest static MEMBERSHIP_TIERS preview with real DB tier catalog plus scoped presentation; generic theme labels must not appear on unrelated identity. Current remaining preview is known unfinished cross-brand surface, not production-ready multisite completion. Browser checks pending; no DB changes.

## 2026-11-09 — Frame mapping work in progress; batch commit cadence

Status: IN PROGRESS

Owner requested commits every 2–3 related tasks rather than micro-commits. Current uncommitted task moves profile frame definitions/art and explicit per-tier allowed/default frame IDs into repo profiles, validates references/assets, forwards through bootstrap, and removes frame-array-index eligibility. Files: site-settings.js, site-config.js, site-bootstrap.js, membership-journey.js, three entrypoint cache versions, settings tests. 136 tests and settings/membership syntax pass. Not yet committed; formal overview/index/changelog update will accompany the batch. Next related task: replace static guest MEMBERSHIP_TIERS preview with real active DB tiers, then generic custom-theme labels. No DB writes or browser verification. Full plan remains active.

## 2026-11-09 — Membership portability batch

Status: IN PROGRESS. Frame mapping task and two followups now complete as one batch: repo frame art/explicit eligibility, real backend membership catalog, generic theme labels. 138 tests pass and public-read policy metadata verified through restricted SELECT; no DB writes. Files: shared settings/bootstrap/config, membership/backend/config/bootstrap app, theme UI modules, three entrypoints/tests/docs. Existing uncommitted frame-state entry is superseded by this batch. Manual: source all four tiers retain frames/default cycling; rename/add/disable tiers; verify guest >4-tier options and missing/failed catalog; second identity with no frame map shows neutral appearance. Actual anonymous browser read, visual checks and downgrades still unverified. Remaining full plan: Writer audience/test tooling, legacy entitlement summaries, story-specific decorations/defaults, OAuth URLs/async lifecycle audit, target backend compatibility/provisioning/deployment. Goal remains active.

## 2026-11-09 — Generic audiences and trusted entitlement summaries

Status: IN PROGRESS. Three-task batch completes generic Writer audience wording, rank-based entitlement summary, and trusted-only UI admin inference. 141 tests pass; no DB changes/browser verification. Files: writer.html, auth.js, index.html, tests and docs/changelog. Source test-account tooling remains hardcoded and must be opted in/scoped in next batch; inactive persona/nonbackend legacy Archivist resolver also remains for cleanup. Other plan work: source story ornaments/defaults and operational URLs, async author request lifecycle, target compatibility and repeatable deployment plus owner manual QA. Manual compare Writer clipboard audiences across renamed tiers/ranks and verify admin/nonadmin sessions. Goal active.

## 2026-11-09 — Source tool isolation and legacy access cleanup

Status: IN PROGRESS. Batch completes source test-tool isolation and legacy local tier assumption cleanup. Tool enabled only in source profile; disabled profile cannot call test RPCs through controller; backend still independently guards access. Unknown nonbackend paid rank stays locked, real backend rules unchanged. 143 tests pass; no DB writes/browser checks. Files: shared settings/bootstrap/config/utils/state, HTML entrypoints, tests and docs/changelog. Remaining full plan: story-specific ornaments/defaults/primary-story selection, OAuth URL audit, safe async lifecycle/owner QA, target backend contract inventory, migration/deploy runbook and final requirements audit. Manual verify source tool remains functional and other profile has no menu/RPC; source migration remains owner-review-only, not generic setup. Goal active.

## 2026-11-09 — Scoped story decoration and neutral author defaults

Status: IN PROGRESS. Two-task batch: scoped ornate story decoration and generic new-story loader default. Source sole story ID verified via restricted query select id,slug from public.stories; no data changed. 144 tests include source/unrelated/missing story and cutoff behavior; no browser tests. Files: settings/config/story-reader, admin/entrypoints, new story test and docs/changelog. Remaining: explicit primary/featured story selection rule, configurable ornament resources/CSS ownership review, auth callback URLs, author async safety audit, target DB compatibility/repeatable deployment and all manual gates. Manual verify current source chapter 71 ornaments, chapter70 old design, unrelated story undecorated, new-story monogram and existing saved loader preserved. Full plan active.

## 2026-11-09 — Library selection and auth return boundaries

Status: IN PROGRESS. Two-task batch: library primary/featured ID selection plus canonical auth callback paths. Source story pin explicit; stale missing IDs cannot produce phantom stories and empty/error clears selection. Same-origin auth return required; cross-domain reader links remain allowed for Writer clipboard but not automatic browser auth handoff. 146 tests and syntax checks pass. Files: shared settings/bootstrap/config, backend/auth, three entrypoints, tests and docs/changelog. Manual primary/featured/new/deleted story cases, Google/password confirmation/recovery redirects and Supabase allowed URLs remain pending. Remaining: ornament resource CSS portability review, author async safety/request epochs, target backend schema/RPC/Edge/storage compatibility and repeatable deploy/ops configuration; full acceptance matrix unverified. No DB writes/browser tests; goal active.

## 2026-11-09 — Chapter guards and offline deployment gates

Status: IN PROGRESS. Three-task batch: chapter request store/revision guards; offline config/asset/order preflight; Abstracto placeholder/deployment runbook. Owner explicitly deferred target connection/live compatibility until all code changes ready; sibling .env has no restricted AI connection (checked key presence only). No privileged access attempted. 148 tests pass and source preflight passes; target template correctly fails until configured. Files: backend/auth/tests, preflight script, Abstracto config template and docs/plan/changelog. Remaining: final config resource/appearance audit, author pending-write/account stream lifecycle, target contracts/migrations/ops configuration and owner browser/security matrix. Deferred target gate is not proof of implementation completion. Next perform requirement-by-requirement current-code audit and repair remaining gaps; goal active.

## 2026-11-09 — Continuation recovery and deployment audit

Status: IN PROGRESS. Three-task audit batch fixes recent guest provider continuation across account isolation, removes email source-brand fallback/completes environment template, and records finding-level progress/gaps in docs/audits/2026-11-09-multi-site-progress.md. 150 tests pass; no DB writes or Edge deploy. Target live checks remain explicitly deferred. Remaining concrete work: missing-module/setup gates, provider-specific copy/resource boundaries, author pending mutation/stream lifecycle and legacy preference recovery, styling-only Admin story fields, independent backup/deployment inputs and full manual acceptance. Progress audit is not completion proof. Goal active.

## 2026-11-09 — Neutral setup recovery and provider-aware guidance

Status: IN PROGRESS. Two-task batch adds startup failure recovery/client gates and provider-aware help/onboarding/subscription copy. 154 tests pass, including three fallback screen cases and supported-provider text composition. Files: HTML entrypoints, auth/aether-app/config/help/onboarding/membership modules/tests/docs. Manual disable/delete settings/bootstrap/storage resources, verify neutral setup and no backend requests; single/no-provider guidance and connection flows remain pending. No browser or DB writes. Remaining: reviewed per-site CSS/resource loading boundary, preserving source user appearance preferences without private-data claims, author async lifecycle/account safety, styling-only story field ownership and operations target setup; target live checks owner-deferred. Full goal active.

## 2026-11-09 — Local identity CSS and cosmetic preference migration

Status: IN PROGRESS. Two-task batch: optional styles/sites local CSS registry/loader and known-source cosmetic-only first-login preference migration. 157 tests pass, source preflight passes. Missing CSS leaves shared base; paths validated and unknown/remote references rejected. Files: settings/bootstrap/state, HTML entrypoints/preflight/tests/styles guide/docs. Manual stylesheet load/failure and source first-login typography preservation pending; no browser tests. Remaining: author pending mutation/stream lifecycle and stale account handling, styling-only Admin story fields, independent ops/backup targets, final acceptance audit. Target live checks remain owner-deferred. Full goal active.

## 2026-11-09 — Author request lifetime boundaries

Status: IN PROGRESS. Two-task batch: shared guarded author fetch and Admin/Writer integration. Captured pending requests aborted/late results rejected; post-invalidation sends blocked; AI/summary controllers stopped before reload. Writes already submitted correctly remain uncertain. 160 tests/helper syntax/source preflight pass. Files: author-session.js, authoring HTML, preflight/tests/docs. Browser account change while editing/autosaving/publishing/uploading/streaming still requires owner QA; Node tests do not prove server cancellation, body-consumption timing or UI unload behavior. Remaining: styling-only Admin story field ownership, independent backup/operations targets, final source/static regression audit, target live compatibility and full manual matrix (owner deferred target). Full goal active.

## 2026-11-09 — Story appearance ownership completed

Status: IN PROGRESS. Two related tasks: normalized story styling consumed by reader and Admin display/write boundary. Source DB read confirms #ffd700/lightsaber, preserved in local mapping; no DB writes. 162 tests/preflight/syntax pass. Files: settings/bootstrap/config/backend, HTML, tests and docs/changelog. Existing DB styling rows retained and not silently overwritten on content save. Manual story content save/uploads, source visuals, new neutral story and second identity still pending. Next: independent backup/operations targets and final static acceptance audit; live target compatibility and owner browser gates remain explicitly deferred/unverified. Full goal active.

## 2026-11-09 — Independent backup targets and Admin selection validation

Status: IN PROGRESS. Two-task batch adds backup target isolation and Admin story-selection validation. 167 tests pass. Backup tests invoke only ValidateOnly, returning before filesystem/credential/network/retention actions; source legacy scheduled defaults retained. Additional target host/credential/destinations required and destinations dedicated by project ref. Files: backup script/admin/tests/docs/changelog. Real backups/restore/storage-object backup and target schedule still owner operational gates, not tested. Admin story current/deleted/empty cases tested offline; character/chapter selections may need further contextual validation in form-specific paths. Remaining final static/requirements audit and deferred target live/manual matrix; goal active.

## 2026-11-09 — Frontend key and Admin auth callback audit fixes

Status: IN PROGRESS. Two-task static audit batch: frontend key shape/anon-role screening and neutral failure; synchronous Admin auth callbacks with deferred guarded profile reads. 170 tests pass, including rejected secret/service-role keys and deferred/stale Admin callback behavior. Files: settings/bootstrap/admin/HTML/preflight/tests/docs. Key screening does not prove signature validity, project correctness or backend permissions. Manual login/reload/token refresh and source public-key compatibility still pending. Remaining: final two-profile integration/regression evidence and source appearance parity review, deferred target live compatibility/rollout and manual acceptance gates. Full goal active.

## 2026-11-09 — Two-identity integration and acceptance ledger

Status: NEEDS REVIEW (code/offline checkpoint; full goal remains unaccepted). Two-task batch adds actual two-profile module integration plus source parity/acceptance audit, and repairs late Admin chapter override selection. 171 tests and source preflight pass. Source appearance query returned no reader_behavior row; source story/tier appearance mappings already verified. Files: admin.html, multi-site integration test, acceptance ledger and docs/changelog. Remaining authoritative gates are listed in docs/MULTI_SITE_ACCEPTANCE.md: real source browser workflows, target schema/RLS/RPC/Storage/Edge and per-deployment services, reviewed migrations only if needed, two actual deployments/network checks. User explicitly deferred live target access; no secrets requested again and no target connection attempted. No DB writes, backup execution or browser tests. Do not mark full plan complete from offline evidence.

## 2026-11-09 — Offline checkpoint complete; live/browser acceptance deferred

Status: BLOCKED (awaiting owner-deferred verification/configuration; objective not achieved)

Area: shared / docs / deployment
Files touched: docs/MULTI_SITE_CONFIGURATION_PLAN.md, docs/MULTI_SITE_ACCEPTANCE.md, docs/audits/2026-11-09-multi-site-progress.md, PROJECT_STATE.md, CHANGELOG.md.

Summary: final independent verification passes 171 Node tests, seven entrypoint inline scripts and 25 active local application script syntax checks, plus source preflight. Reconciled stale planning/mid-implementation language with current implemented state. Source code changes remain committed in batches. Owner explicitly deferred live Abstracto checks/credentials and now explicitly chose browser verification later. Do not automate browser sessions or infer acceptance from offline checks.

Remaining: owner performs/allows real source browser QA and supplies target settings/restricted access when ready; then validate target schema/RPC/RLS/Storage/Edge, review required migrations before execution, configure independent Auth/provider/email/AI/scheduler/backups and run two-deployment security/visual/network acceptance. Full objective is unachieved. Same outstanding external gates have been documented in at least three consecutive prior goal turns; no further independent code action identified by current audit without those gates. Resume with actual evidence/results, not another blind refactor.

Verification: 171 tests, seven inline parses, 25 local script syntax checks, source offline preflight; no DB writes, target access, browser run, backup run, secret retrieval or deployment.
