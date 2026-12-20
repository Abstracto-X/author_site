# 05 — Design Critique, Live-DB Parity Verdict & Run 2 Build Plan

**Scope:** Ruthless anti-slop & visual craft audit, live-database-grounded capability & safety parity verdict, and collision-free **Run 2 Build Plan** for the unified 2-section `Writer | Admin` `studio.html`.  
**Inputs Verified:** `01-writer-capability-and-pain-audit.md`, `02-admin-capability-and-pain-audit.md`, `04-new-studio-ia-and-layout-blueprint.md`, `styles/studio.css`, `.agents/skills/impeccable/reference/craft-floor.md`, and `docs/studio-rebuild-research/prototype/` (`index.html`, `prototype.css`, `prototype.js`).

---

## 1. Live-DB-Grounded Capability & Safety Parity Verdict

### 1.1 Parity Verdict: **PASS (100% Active Capability Parity, 0% Broken Safety Contracts)**

Cross-checking `04-new-studio-ia-and-layout-blueprint.md` and the v2 prototype against `01-writer-capability-and-pain-audit.md`, `02-admin-capability-and-pain-audit.md`, and live production table counts confirms **complete coverage** of every active Writer, Admin, and Media Studio capability for *Resident Evil: The Dead Must Breed* (`mature_code_max_chapter = 91`), with all **0-row dead tables** cleanly omitted (`maps`, `map_requests`, `map_request_items`, `lore_entries`, `lore_categories`, `timeline_events`, `timeline_event_characters`, `author_links`, `writer_nodes`, `writer_node_links`) and `admin.html`'s redundant inline `Views.chapters` retired:

| Mode & Route | Preserved Live Capabilities & DB Contracts | Live Ground Truth |
|---|---|---|
| **Auth & Isolation** | `DB.requireAdmin()` (20s deadline, `profiles.role === 'admin'`), `AuthorSession.fetch` request-lifetime guard, `SiteStorage.author` account/site scoping, dependency/setup alert gates. | `profiles` (795) |
| **Writer → `Chapters`** (`#/writer/chapters`) | Full-width chapter index, inline tier popover (excludes `webnovel-pass`), 1-click NSFW toggle, `.studio-bulk` floating batch pill (`Copy access list` HTML+MD, `Mark/Clear NSFW`, `Set tier`), docked `Access & publishing` inspector (`mature_code_max_chapter`, 2-word `webnovel-pass` `access_keys`, Test Account link). | `chapters` (91 published / 23 NSFW), `reader_access_tiers` (6), `access_keys` (3) |
| **Writer → `Editor`** (`#/writer/editor`) | Pure `68ch` Lora prose canvas, `36px` multi-chapter tab bar, Quill 1.3.6 `SystemMessageBlot` / `SoftBreakBlot` / `SceneBreakBlot`, live caret bracket-source editing, persisted render/source toggle (`ea-writer-system-message-rendering`), `mergeAdjacentSystemMessageBlocks()`, selection combine/unwrap, start-of-block Backspace unwrap, `.sys-msg-caption` red links, AI Studio `html` fence unwrap, `--` scene break, `/scene` `/clean` `/image`, `chapter-images` upload (zero base64 fallback), MD/Rich/Plain export + Censorship dictionary, non-blocking `Notes` (`scratchpads`) & `Settings` inspectors, Focus Mode (`Cmd+\`). | `scratchpads` (5) |
| **Writer → `Context`** (`#/writer/context`) | 2-pane Context Manager: 6 sections, lazy Turndown MD cache, drag-reorder, `32,000` token budget, `Simple | Advanced` pill, `Prompt Preview | Assembly Order | Edit Item`, `Active Preset ▾` popover (`save_writer_context_preset` atomic RPC), `Copy Prompt` split-button (MD / Plain / JSON / `Copy & Open AI Chat`). | `writer_context_blocks` (20), `writer_context_presets` (2 / 12 items) |
| **Writer → `Media`** (`#/writer/media`, `#/media`) | `media_posts` + `studio-media` private bucket + `save_studio_media_post` optimistic concurrency + organic masonry canvas + `Preview as` + Quick Look + marquee + 10-min signed URL renewal + Gallery Archive Sets. | `media_posts` (2 / 9 items) |
| **Writer → `AI Chat`** (`#/writer/ai`) | Dedicated 2-pane Deep Chat 2.5.0 + `writer-openrouter-chat` SSE streaming, Stop/abort (`{ stopped: true }`), story-scoped `writer_ai_chat_threads` & `messages`, 24h OpenRouter model cache (8s deadline), explicit context only (never auto-injected), `Save to Scratchpad`. | `writer_ai_chat_threads`, `writer_ai_chat_messages` |
| **Writer → `Summaries`** (`#/writer/summaries`) | Dedicated 2-pane Summary Manager: `writer-generate-summary` (Gemma 4 26B/31B, 120s abort), Stop generation, `Short | Long` generator, chapter range selector, gap/overlap/stale-source warnings, `draft -> accepted -> archived` lifecycle (`writer_summary_details`). | `writer_summary_details` (5 short / 3 long) |
| **Admin → `Readers`** (`#/admin/readers`) | Searchable directory (server-pushed UUID queries eliminating `limit(100)` blind spots) → `480px` **Reader Dossier Slide-Over** (Entitlements + Manual Grant/Revoke, `patreon` & `boosty_discord` connections, `admin_patreon_creator_lookup` `"No access changed."`, `admin_patreon_recheck` with `request_id`, Key Redemptions, Unified Audit Timeline). | `profiles` (795), `user_entitlements` (813), `provider_connections` (623: 602 Patreon / 21 Boosty), `entitlement_audit_log` (1,407) |
| **Admin → `Access & Rolling`** (`#/admin/access`) | Segmented tabs: `Rolling Policy` (`story_access_policies` + Live Matrix + single-flight `Recalculate Now`), `Tiers & Mappings` (`reader_access_tiers` + `provider_tier_mappings`), `Access Keys` (`access_keys` SHA-256 + manual grant). | `story_access_policies` (1), `reader_access_tiers` (6), `access_keys` (3) |
| **Admin → `Stories`** (`#/admin/stories`) | Active story metadata, `covers`/`backgrounds` WebP uploads, `mature_code_max_chapter`, read-only repo-managed `theme_color` & `loader_theme`, cascade delete preview. | `stories` (1) |
| **Admin → `Gallery & Cast`** (`#/admin/gallery`) | Segmented tabs: `Gallery (63)` (`Published | Hidden Pool`, NSFW tag toggle, multi-upload drop bar, tag autocomplete), `Characters (1)`, `Wallpapers (1)`. | `character_gallery_images` (63, `Rebecca Chambers`), `characters` (1), `story_wallpapers` (1) |
| **Admin → `Community`** (`#/admin/community`) | Reader comments (jump-to-Reader Dossier + inline 2-step delete) + chapter reaction totals. | `comments` (71), `chapter_reactions` (1,060) |
| **Admin → `Settings`** (`#/admin/settings`) | Read-only repo identity, `reader_behavior` merge (`site_settings`), 6-card `ADMIN_SITE_CONFIG` provider flags, opt-in `Test Account` RPCs, Author Profile (`author` bucket 1024px WebP), raw JSON editor, `Export Legacy Local Drafts`. | `site_settings`, `writer_test_account_tier_override` (1) |

### 1.2 Safety Invariant Verification
- **Sticky `State.saveOutcomeUncertain` (`writer_save_uncertain`):** Triggered on 30s `runWriterMutation` abort/timeout; renders a non-dismissible red banner in `.studio-main` blocking all writes and story switches until manual copy & reload.
- **Published Chapter Protection:** `is_published === true` never autosaves; only explicit **Save live changes** or Publish/Unpublish mutates live rows. Drafts debounce autosave at 1,500ms.
- **Revision-Aware Saves:** `State.editRevision`, `ChapterNotes.revision`, and `ContextWorkspace.blockEditRevision` prevent stale saves from clearing dirty state.
- **Single-Flight & Stale-Response Locks:** Preserved for `saveInFlight`, `chapterCreateInFlight`, `editorTransitionInFlight`, `ChapterNotes.saveInFlight`, `presetSaveInFlight`, `duplicateInFlight`, `patreonRechecksPending`, and `App.flushPendingEdits()`.

---

## 2. Anti-Slop & Visual Craft Verification Summary

Served the repo root via local Python HTTP server so `../../../styles/studio.css` resolved directly at `/docs/studio-rebuild-research/prototype/index.html` and audited all **12 routes** + interactive states in Chromium via Playwright at **`1440x900` desktop** and **`390x844` mobile**.

### 2.1 Mechanical & Visual Audit Results
- **Console / Page / Network Errors:** `0` console errors, `0` page errors, `0` failed requests (`status >= 400`).
- **Design System Inheritance:** `document.body` background verified as `rgb(17, 17, 19)` (`#111113`) directly from `styles/studio.css`.
- **Layout & Overflow:** `12/12` desktop routes `1440 === 1440` (`overflow: false`); `12/12` mobile routes `390 === 390` (`overflow: false`).

### 2.2 Impeccable Pipeline Results (`critique` → `colorize` → `layout` → `polish`)
- **Baseline Dual-Agent Critique (`20 / 40`):** Assessment A identified `W | A` rail clipping, Dossier route-leak across Admin views, `390px` mobile table clipping, native `<select>`s, Editor tab mid-word truncation, and flat monochrome tier/provider hierarchy. Assessment B flagged `low-contrast` on `#ch-search` (`3.8:1`), `cramped-padding` on `.rail-mode-switch`, and `overused-font` (`Inter`).
- **Colorize, Layout & Polish Fixes Applied:**
  - Replaced `Inter` with `Manrope` (`DESIGN.md` interface font) + raised placeholder contrast (`#9ca3af`, `> 4.5:1`).
  - Added 5-step atmospheric obsidian luminance elevation (`--elev-0` `#0a0b0e` → `--elev-4` `#282c38`), EvilArchives editorial gold (`#e9c66c`) Admin mode indicator, and desaturated semantic Tier & Provider pills (`Resident Evil` `#e06c75`, `Resident Nemesis` `#d98a5f`, `Resident Tyrant` `#e9c66c`, `Resident Licker` `#75e7c7`, `Mature Access Pass` `#d4a373`, `Free` `#9cb898`; `Patreon` vs `Boosty / Discord`).
  - Stacked `.rail-mode-switch` vertically in collapsed `64px` rail mode; reset Dossier state on `navigate()` + added blurred dark scrim; elevated `.editor-sheet`, `.table-shell`, and `.docked-inspector`; fixed Context category pills & segmented proportional Token Budget bar; replaced native `<select>`s with custom popovers; fixed mobile `390px` `Chapters` and `Readers` tables.
- **Post-Fix Verification:** `impeccable detect` returned **0 non-`DESIGN.md` findings** across CLI source, Live `1440x900`, and Live `390x844`; Playwright verified **0 console/page errors** and **0 horizontal overflow** across `1440x900`, `1024x768`, and `390x844`.
- **Banned Anti-Slop Check:**
  - `0` eyebrow kickers above headings.
  - `0` hero-metric stat card grids or 2x2 symmetrical bento dashboards.
  - `0` nested cards, `0` triple-stacked headers, `0` duplicate `+ New` buttons.
  - `0` permanent AI sidebars inside `Editor`.
  - `0` empty 0-row tables (`Maps`, `Map Requests`, `Lore`, `Timeline`, `Author Links` cleanly omitted) and `0` fake fantasy names (`Crimson Veil`).
- **Interactive States Verified:** Chapters bulk checkbox selection -> `.studio-bulk` floating pill; Editor System Box source/rendered toggle; Context `Prompt Preview | Assembly Order (7) | Edit Item` + `Active Preset ▾` popover; Admin Readers -> `480px` Reader Dossier slide-over.

### 2.2 Polish Loops Executed & Verified
1. **Polish Loop 1:**
   - Fixed mobile horizontal overflow on `#/writer/chapters` (`510 -> 390`) and `#/writer/editor` (`400 -> 390`) by adding `overflow-x: auto; max-width: 100%` on `.table-shell`, `min-width: 0` on `.ws-pad`, wrapping `.studio-heading`/`.studio-actions`, and constraining `.editor-title-input`/`.editor-tab-bar`/`.editor-toolbar-wrap` at `<= 720px`.
   - Fixed `#/writer/context` preset popover overlap by adding `[hidden]` to closed `.studio-popover` elements and raising `.studio-header` (`z-index: 40`) / `.studio-popover.is-open` (`z-index: 100`).
2. **Polish Loop 2:**
   - Fixed remaining `#/admin/readers` mobile header overflow (`468 -> 390`) by overriding `studio.css`'s `.studio-heading > :not(h1) { flex: none; }` with `.studio-header .studio-heading > .header-meta-inline { flex: 0 1 auto; min-width: 0; max-width: 100%; white-space: normal; overflow-wrap: anywhere; }`.

---

## 3. Clean, Modular Run 2 Build Plan

### 3.1 Zero-Build Architecture & Exact File Ownership

Run 2 preserves the repo's strict **zero-build plain browser JS/CSS** constraint (no React/Vue, no bundler, no Tailwind CDN, no FontAwesome).

#### Stylesheets (`styles/`)
- `styles/studio.css` *(updated)* — Neutral Obsidian tokens, `.studio-shell`, collapsible `64px`/`204px` rail with `Writer | Admin` switcher, sticky `68px` header, `.studio-bulk` floating pill, `.studio-dossier` (`480px`), responsive `1440px`/`1024px`/`800px`/`390px` rules, mobile bottom nav.
- `styles/studio-writer.css` *(new)* — Chapter table, `68ch` Lora Quill canvas, System Box render/source states, Focus Mode (`Cmd+\`), docked `380px` inspectors (`Access & publishing`, `Notes`, `Settings`), 2-pane `Context` / `AI Chat` / `Summaries` layouts, preset/export popovers.
- `styles/media-posts.css` *(retained)* — Organic masonry canvas, Quick Look, marquee selection.

#### JavaScript Modules (`js/studio/`)
- `js/studio/studio-state.js` *(new)* — Central `StudioState`, `SiteStorage.author` key helpers, `saveOutcomeUncertain` sticky lock, single-flight flags, revision counters.
- `js/studio/studio-db.js` *(new)* — Unified Supabase client wrapper (`AuthorSession.fetch`), `runWriterMutation` (30s abort), `withWriterDeadline` (20s/8s/120s), shared Story/Tier/Chapter/Context/Supporter/Gallery/Settings queries & RPCs.
- `js/studio/studio-router.js` *(new)* — Hash router for the locked 2-section routes (`#/writer/chapters`, `#/writer/editor`, `#/writer/context`, `#/writer/media`, `#/media`, `#/writer/ai`, `#/writer/summaries`, `#/admin/readers`, `#/admin/access`, `#/admin/stories`, `#/admin/gallery`, `#/admin/community`, `#/admin/settings`) + `App.flushPendingEdits()` navigation guard.
- `js/studio/writer-editor.js` *(new)* — Quill 1.3.6 blots (`SystemMessageBlot`, `SoftBreakBlot`, `SceneBreakBlot`, `MediaPostEmbedBlot`), toolbar `Media Post ▾` picker (`/media` slash command + `Start`/`Cursor`/`End` insertion), caret bracket-source editing, `mergeAdjacentSystemMessageBlocks()`, paste handler, `chapter-images` upload (zero base64), MD/Rich/Plain export + Censorship dictionary (stripping `.chapter-media-embed` from text/MD/Context exports).
- `js/studio/writer-workbench.js` *(new)* — `Notes` (`scratchpads`) & `Settings` chapter inspectors, `Context` 2-pane engine + `save_writer_context_preset` RPC, `AI Chat` Deep Chat + OpenRouter SSE, `Summaries` Gemma 4 SSE/JSON.
- `js/studio/media-model.js` *(retained)* & `js/studio/media.js` *(updated to mount inside `#/writer/media` & `#/media`)*.
- `js/studio/views/chapters.js` *(new)* — `Chapters` table, `.studio-bulk` pill, `Access & publishing` inspector.
- `js/studio/views/editor.js` *(new)* — `Editor` view orchestration, multi-chapter tabs, Focus Mode, draft autosave vs. explicit `Save live changes`.
- `js/studio/views/context.js`, `js/studio/views/ai.js`, `js/studio/views/summaries.js` *(new)* — Dedicated 2-pane Writer views.
- `js/studio/views/readers.js` *(new)* — `Readers` directory + `480px` Reader Dossier Slide-Over (`admin_patreon_creator_lookup`, `admin_patreon_recheck`, grants/keys/audit).
- `js/studio/views/access.js` *(new)* — `Access & Rolling` (`Rolling Policy` + Live Matrix + single-flight `Recalculate Now`, `Tiers & Mappings`, `Access Keys`).
- `js/studio/views/stories.js`, `js/studio/views/gallery.js`, `js/studio/views/community.js`, `js/studio/views/settings.js` *(new)* — Remaining active Admin views.
- `js/studio/shell.js` *(updated)* — Thin bootstrap: dependency gate, `DB.requireAdmin()`, `AuthorSession` binding, rail/mode-switcher/header init, router start.

### 3.2 Exact `<script>` Load Order in `studio.html`
1. External CDN libs: `vendor/supabase/supabase-2.111.0.min.js`, `quill@1.3.6`, `marked`, `turndown`, `deep-chat@2.5.0`.
2. Site foundation: `js/subscription/site-config.js`, `js/subscription/site-settings.js`, `js/subscription/site-bootstrap.js`, `js/subscription/site-storage.js`, `js/author-session.js`, `js/admin-site-config.js`, `js/shared/media-layout.js`, `js/shared/media-storage.js`.
3. Studio core: `js/studio/studio-state.js`, `js/studio/studio-db.js`, `js/studio/studio-router.js`.
4. Media & Writer engines: `js/studio/media-model.js`, `js/studio/media.js`, `js/studio/writer-editor.js`, `js/studio/writer-workbench.js`.
5. Writer views: `js/studio/views/chapters.js`, `js/studio/views/editor.js`, `js/studio/views/context.js`, `js/studio/views/ai.js`, `js/studio/views/summaries.js`.
6. Admin views: `js/studio/views/readers.js`, `js/studio/views/access.js`, `js/studio/views/stories.js`, `js/studio/views/gallery.js`, `js/studio/views/community.js`, `js/studio/views/settings.js`.
7. Bootstrap (last): `js/studio/shell.js`.

### 3.3 Phased Collision-Free Run 2 Swarm Roster

| Phase | Agent Name | Workspace | Owned Files (Strict Disjointness) |
|---|---|---|---|
| **Phase 1: Core & CSS** | `studio-core` | `share` | `styles/studio.css`, `styles/studio-writer.css`, `js/studio/studio-state.js`, `js/studio/studio-db.js`, `js/studio/studio-router.js` |
| **Phase 1 Gate** | `p1-verifier` | `inherit` | Read-only `node --check` + safety-contract unit tests on Phase 1 core |
| **Phase 2: Parallel Views** | `writer-builder` | `share` | `js/studio/writer-editor.js`, `js/studio/writer-workbench.js`, `js/studio/views/chapters.js`, `js/studio/views/editor.js`, `js/studio/views/context.js`, `js/studio/views/ai.js`, `js/studio/views/summaries.js` |
| **Phase 2: Parallel Views** | `media-gallery-builder` | `share` | `js/studio/media.js`, `js/studio/views/gallery.js` |
| **Phase 2: Parallel Views** | `admin-ops-builder` | `share` | `js/studio/views/readers.js`, `js/studio/views/access.js`, `js/studio/views/stories.js`, `js/studio/views/community.js`, `js/studio/views/settings.js` |
| **Phase 3: Integration & QA** | `studio-integrator` | `share` | `studio.html`, `js/studio/shell.js`, `docs/CODEBASE_OVERVIEW.md`, `docs/ADMIN_FUNCTION_INDEX.md`, `CHANGELOG.md` |
- **Phase 3 Gate:**
  - `qa-verifier` (`inherit`) — Runs all Node & Playwright test suites.
- **Reader Inline Embed Integration (Run 2 bounded extension):**
  - `reader-media-embed` (`share`) — `js/subscription/backend.js` (`textToBlocks` `media_post` parsing + `scheduleMediaFeedRefresh` on `read`), `js/subscription/views/story-reader.js` (`renderBlocks` Author-Note Media Window), `js/subscription/views/media-stream.js` (shared tile/like/comment drawer hooks), `styles/media-posts.css` (theme-aware `.chapter-media-embed` styling), plus optional owner-reviewed SQL migration `get_media_posts_by_ids(p_ids uuid[])`.

### 3.4 Automated Node + Playwright Test Plan
- **Preserved Contract Suites (must pass 100%):**
  - `node --test tests/writer-safety.test.js`
  - `node --test tests/writer-access-list.test.js`
  - `node --test tests/writer-mature-access.test.js`
  - `node --test tests/writer-paste.test.js`
  - `node --test tests/media-first-studio.test.js`
  - `node --test tests/admin-patreon-recheck.test.js`
  - `node --test tests/author-session.test.js tests/site-storage.test.js`
- **New Run 2 Suites (created by `qa-verifier` / `studio-integrator`):**
  - `tests/studio-parity-and-safety.test.js` — verifies `studio.html` `<script>` load order, `runWriterMutation` 30s `writer_save_uncertain` lock, `is_published` no-autosave guard, `save_writer_context_preset` & `save_studio_media_post` RPC wiring, `.chapter-media-embed` stripping on MD/Plain/Context export, and zero `prompt()`/`confirm()` calls.
  - `tests/reader-media-embed.test.js` — verifies `textToBlocks()` `div.chapter-media-embed[data-media-post-id]` parsing, fail-closed gating when a post is unpublished/locked, and `scheduleMediaFeedRefresh()` coverage on `read` routes.
  - `tests/studio-layout-browser.py` — Playwright check at `1440x900` and `390x844` across all 12 `Writer | Admin` routes verifying `0` console/page errors, `0` horizontal overflow (`scrollWidth === innerWidth`), Focus Mode, Context preset popover, and Reader Dossier slide-over.
