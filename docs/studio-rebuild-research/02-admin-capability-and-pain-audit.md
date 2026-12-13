# 02 — Admin CMS & Media Studio Capability and Pain Audit

**Scope:** Deep first-principles capability inventory, usage-frequency classification, and cross-surface coupling/pain audit of `admin.html` (excluding its retired inline `Views.chapters` editor) and the staged Media-first Studio (`studio.html`, `js/studio/shell.js`, `js/studio/media-model.js`, `js/studio/media.js`).  
**Sources verified:** `admin.html`, `studio.html`, `js/studio/shell.js`, `js/studio/media-model.js`, `js/studio/media.js`, `docs/ADMIN_FUNCTION_INDEX.md`, `docs/DATABASE_CONTEXT.md`, `tests/media-first-studio.test.js`, `tests/admin-patreon-recheck.test.js`, plus targeted cross-surface checks against `writer.html`.

---

## 1. Admin & Media Capability Inventory

> **Explicitly excluded:** `admin.html`'s inline `Views.chapters` / `Forms.saveInlineChapter` / `Forms.chapterForm` editor, which is retired in favor of `writer.html`. Note only where other admin surfaces still couple to `chapters` (e.g., Rolling Access recalculation and Community lookups).

### 1.1 Stories & Rolling Access (`admin.html`)

| Capability | Entry / Functions | Tables / RPCs / Storage | Key Mechanics & Guardrails |
|---|---|---|---|
| **Dashboard** | `Views.dashboard`, `DB.getStats` | `stories`, `chapters`, `characters`, `lore_entries` | Shows 4 count cards, 6 quick-action tiles, and the 5 most recent stories (`Forms.storyForm` on row click, `Views.render('chapters')` on Writer button). Note: `DB.getStats()` fetches `SELECT *` on all four tables just to count `.length`. |
| **Stories CRUD** | `Views.stories`, `Forms.storyForm`, `Forms.saveStory`, `Forms.deleteStory`, `DB.getStories/getStory/saveStory/deleteStory` | `stories`, buckets `covers` (max 2200px WebP q0.84) & `backgrounds` (max 3200px WebP q0.84) | Edits `title`, `slug`, `genre`, `status`, `short_description`, `synopsis`, `cover_image_url`, `background_image_url`, `world_title`, `is_published`, and `mature_code_max_chapter` (Webnovel mature access-code cutoff). **Repo-managed appearance boundary:** `theme_color` and `loader_theme` are populated from `ADMIN_SITE_CONFIG.storyPresentation[id]` and rendered `disabled`—`saveStory()` omits legacy appearance columns. `deleteStory()` counts child rows across 6 tables (`chapters`, `characters`, `timeline_events`, `lore_entries`, `maps`, `story_wallpapers`) before confirming cascade delete. |
| **Rolling Access** | `Views.rollingAccess`, `Forms.saveRollingPolicy`, `Forms.recalculateRollingNow`, `DB.getStoryAccessPolicy/getStoryAccessPolicies/saveStoryAccessPolicy/recalculateStoryAccess` | `story_access_policies`, `reader_access_tiers`, `chapters` | Per-story `enabled` toggle + `rules.windows` (`[{tier_id, count}]`). Excludes `webnovel-pass` from tier inputs and recalculation. Sorts tiers descending by `tier_rank`, applies windows to newest published non-NSFW chapters (`chapter_order` desc), and sets older non-NSFW published chapters to `required_tier_id = null` (free). Renders a Live Matrix preview. **Side effect:** `recalculateStoryAccess()` loops over `updates` and issues one `UPDATE chapters` per row from the browser (non-transactional). |

### 1.2 Story Extras (`admin.html` → `Views.storyExtras`)

Story Extras is a secondary hub (`Views.storyExtras`) linking to 7 world-building/media sub-views:

| Capability | Entry / Functions | Tables / Storage | Key Mechanics & Guardrails |
|---|---|---|---|
| **Characters** | `Views.characters`, `Forms.characterForm/saveCharacter/deleteCharacter`, `DB.getCharacters/getCharacter/saveCharacter/deleteCharacter` | `characters`, bucket `characters` (`maxDimension: 1800`, `quality: 0.84`, `cacheControl: '31536000'`) | Story-scoped roster (`name`, `role_title`, `biography`, `profile_image_url`). Unique path uploads with 1-year browser cache. |
| **Gallery Images** | `Views.gallery`, `Forms.galleryImageForm/saveGalleryImage/setGalleryImagePublished/deleteGalleryImage`, `DB.getStoryGalleryImages/saveGalleryImage/deleteGalleryImage` | `character_gallery_images`, bucket `characters` (`maxDimension: 2560`, `quality: 0.85`, `cacheControl: '31536000'`) | Story-scoped via `characters!inner(id, name, story_id)`. Supports multi-file upload, character filter, search (caption/character/tags), interactive tag autocomplete (`UI.initTagAutocomplete`), **Published vs. Hidden Pool** split (`is_published`), and **NSFW / R18 structural tag** (`image_tags` includes `'NSFW'`; reader RLS gates `r18`/`mature`/`nsfw`/`18+` via `has_active_gallery_subscription()` requiring `tier_rank >= 10`). |
| **Wallpapers** | `Views.wallpapers`, `Forms.wallpaperForm/saveWallpaper/deleteWallpaper`, `UI.setAdminWallpaper`, `DB.getWallpapers/saveWallpaper/deleteWallpaper` | `story_wallpapers`, bucket `backgrounds` (`maxDimension: 3200`, `quality: 0.84`) | Multi-file upload (`image_url`, `label`). Also exposes a one-click `Set Admin Background` button (`UI.setAdminWallpaper`) stored in `AppStorage`. |
| **Lore Encyclopedia** | `Views.lore`, `Forms.loreForm/saveLoreEntry/deleteLoreEntry`, `DB.getLoreCategories/getLoreEntries/saveLoreEntry/deleteLoreEntry/cleanOrphanedCategories` | `lore_entries`, `lore_categories`, bucket `lore` (`maxDimension: 2400`, `quality: 0.84`) | Story-scoped entries with `title`, `slug`, `description`, `image_url`, and free-text `category` input that auto-creates `lore_categories` rows by slug. Every save/delete runs `DB.cleanOrphanedCategories()` which fetches all `lore_categories` and `lore_entries.category_id` and deletes unused categories. |
| **Timeline** | `Views.timeline`, `Forms.timelineForm/saveTimelineEvent/deleteTimelineEvent`, `DB.getTimelineEvents/saveTimelineEvent/deleteTimelineEvent` | `timeline_events`, `timeline_event_characters` | Story-scoped chronological events (`event_date`, `title`, `description`, `event_order`) with multi-checkbox character linking (`timeline_event_characters` delete-all + re-insert on save). |
| **Maps** | `Views.maps`, `Forms.mapForm/saveMap/deleteMap`, `DB.getMaps/saveMap/deleteMap` | `maps`, bucket `maps` (`convertToWebp: false` to preserve map resolution/sharpness) | Story-scoped map image (`map_name`, `image_url`, `is_primary`). |
| **Map Requests (Moderation)** | `Views.mapRequests`, `Forms.viewMapRequest/approveMapRequest/rejectMapRequest/deleteMapRequest`, `DB.getMapRequests/getRequestItems/updateRequestStatus/approveMapRequest/deleteMapRequest` | `map_requests`, `map_request_items`, `map_nodes`, `map_edges`, `map_changelog` | Global (non-story-filtered) queue of community cartographer proposals (`pending` / `approved` / `rejected`). `viewMapRequest` displays proposed `ADD`/`UPDATE`/`DELETE` items for `NODE` and `EDGE` entities + rejection feedback input. `approveMapRequest` sequentially upserts/deletes `map_nodes`/`map_edges`, writes `map_changelog` rows, and marks the request `approved`. |

### 1.3 Access Tools (`admin.html` → `Views.access`)

| Capability | Entry / Functions | Tables / RPCs | Key Mechanics & Guardrails |
|---|---|---|---|
| **Reader Tiers** | `Forms.accessTierForm/saveAccessTier/deleteAccessTier`, `DB.getAccessTiers/saveAccessTier/deleteAccessTier` | `reader_access_tiers` | CRUD for internal tiers (`name`, `slug`, `description`, `tier_rank`, `is_active`). |
| **Provider Mappings** | `Forms.providerMappingForm/saveProviderMapping`, `DB.getProviderMappings/saveProviderMapping` | `provider_tier_mappings` | Maps external IDs (`patreon` tier IDs, `boosty_discord` Discord role IDs, plus legacy dropdown options `kofi`, `paypal`, `discord`, `manual`) to internal `tier_id`. Excludes `webnovel-pass` from selectable internal tiers. |
| **Access Keys** | `Forms.accessKeyForm/saveAccessKey/revokeAccessKey`, `DB.getAccessKeys/saveAccessKey/updateAccessKey` | `access_keys` | Generates random code via `Utils.generateAccessCode()`, hashes with `Utils.sha256Hex()` client-side, stores `key_hash` + 4-char `key_prefix`, `tier_id`, `label`, `campaign`, `max_uses`, `entitlement_duration_days`, `valid_until`. One-time plaintext copy warning. Supports `status = 'revoked'`. |
| **Manual Grants** | `Forms.manualGrantForm/saveManualGrant/revokeEntitlement`, `DB.findProfileForAccess/getEntitlements/saveEntitlement/updateEntitlement` | `profiles`, `user_entitlements` | Looks up reader by UUID, exact `username`, or `display_name` `ilike`; inserts `user_entitlements` row (`source`, `tier_id`, `status: 'active'`, `valid_until`, `metadata.note`). Revoke sets `status: 'revoked'` and `valid_until: now()`. Note: `Views.access` renders the same entitlements table & grant/revoke buttons also found in `Views.readers`. |

### 1.4 Reader CRM & Community (`admin.html`)

| Capability | Entry / Functions | Tables / Edge Functions | Key Mechanics & Guardrails |
|---|---|---|---|
| **Reader CRM Console** | `Views.readers` | `profiles`, `user_entitlements`, `provider_connections`, `access_key_redemptions`, `entitlement_audit_log` | 4 sub-tabs: **Readers & Grants** (`readers`), **Provider Links** (`providers`), **Key Redemptions** (`redemptions`), **Audit Log** (`audit`). Shared `State.readerSearch` filter; clicking a reader's "Focus" button or name link sets `State.readerSearch = user_id` and switches to `readers`. Unscoped queries are capped at `limit(100)`; exact UUID search pushes `.eq('user_id', readerId)` to the server for `user_entitlements` and `provider_connections` (verified in `tests/admin-patreon-recheck.test.js`). |
| **Admin Patreon Recheck** | `Forms.recheckPatreon` | Edge Function `sync-provider-entitlements` (`provider: 'admin_patreon_recheck'`) | Shown on active `patreon` rows in Provider Links. Requires `window.confirm()`, guards concurrent clicks with `State.patreonRechecksPending`, sends `admin_recheck_connection_id`, renders sanitized stage/status messages + `request_id` reference (never raw server error strings), and mutates Patreon entitlement if Patreon responds. |
| **Admin Patreon Creator Lookup** | `Forms.lookupPatreonTier` | Edge Function `sync-provider-entitlements` (`provider: 'admin_patreon_creator_lookup'`) | Shown alongside Recheck Patreon. Read-only lookup using server-side creator token (`PATREON_CREATOR_ACCESS_TOKEN` + `PATREON_CAMPAIGN_ID`); reports Patreon's current tiers & `patron_status` (`active_patron` / `declined_patron` / `former_patron`) with `"No access changed."` and `request_id` reference. |
| **Community** | `Views.community`, `DB.getCommunityComments`, `DB.getReactionTotals` | `comments` (limit 150), `chapter_reactions` (limit 1000), `stories`, `chapters`, `profiles` (limit 100) | Read-mostly moderation/overview view. Lists recent comments with reader link (jumps to CRM search), story/chapter link (`index.html#/read/<id>`), and Copy Comment ID button (no delete/hide comment button in UI). Aggregates `chapter_reactions` client-side by `chapter_id:reaction`. |

### 1.5 Site Settings & Author Profile (`admin.html`)

| Capability | Entry / Functions | Tables / Storage | Key Mechanics & Guardrails |
|---|---|---|---|
| **Reader Identity (Read-Only)** | `Views.settings`, `Forms.saveSiteIdentity` | `js/subscription/site-config.js` (`siteProfiles`) | Displays `siteName`, `pageTitle`, `siteTagline`, `metaDescription` as `readonly` inputs. `saveSiteIdentity()` is a retired no-op toast explaining repo ownership. |
| **Subscription Behavior Defaults** | `Views.settings`, `Forms.saveReaderBehavior`, `DB.upsertSettingByKey` | `site_settings` (`setting_key = 'reader_behavior'`) | Saves only operational fields: `enableReaderGuides`, `globalExternalUrl`, `providerNote` (merging with existing JSON so unknown/legacy keys are preserved). Appearance fields (`enableAppBackground`, `appBackgroundUrl`, `enableOrnateSystemDialog`, `ornateSystemDialogAfterChapter`) are `disabled` and repo-managed via `siteProfiles`. |
| **Provider Flags Display** | `Views.settings` | `ADMIN_SITE_CONFIG.providers` / `features` / `auth` | Read-only 6-card status grid (`Patreon Provider`, `Patreon Connect`, `Boosty Provider`, `Boosty Discord`, `Google Sign-in`, `Access Keys`) with a button linking to `Access Tools`. |
| **Legacy Generic JSON Settings** | `Views.settings`, `Forms.settingForm/saveSetting/deleteSetting` | `site_settings` | Raw JSON editor (`setting_key` + JSON `setting_value`) with warning that identity/appearance keys are ignored by the reader. |
| **Legacy Draft Backup Export** | `Forms.exportLegacyDrafts` | `SiteStorage.legacyDrafts()` | Downloads unscoped browser localStorage chapter drafts as `private-legacy-drafts.json` for manual review. |
| **Author Profile & Links** | `Views.profile`, `Views.editProfile`, `Views.saveProfile`, `Forms.authorLinkForm/saveAuthorLink/deleteAuthorLink` | `profiles` (`role = 'admin'`), `author_links`, bucket `author` | Edits admin `display_name`, `bio`, `avatar_url` (max 1024px WebP q0.84) and manages `author_links` (`platform_name`, `url`, `icon_url` max 512px, `note`). |

### 1.6 Media-First Studio (`studio.html` + `js/studio/*`)

| Capability | Entry / Functions | Tables / RPCs / Storage | Key Mechanics & Guardrails |
|---|---|---|---|
| **Auth & Session Gate** | `StudioShell.start` (`js/studio/shell.js`) | `profiles`, `AuthorSession` | Checks `SITE_CONFIGURATION_STATUS.ok`, non-anonymous session, and `profiles.role === 'admin'`. Binds `AuthorSession` lifetime; invalidates and hides workspace on auth state change. |
| **All Posts Mosaic & Gallery Archive Bridge** | `loadPosts`, `loadGalleryArchiveGroups`, `renderPosts` (`js/studio/media.js`) | `media_posts`, `media_post_items`, `character_gallery_images`, `MediaLayout.compactMosaic`, `MediaStorage.signFeed` | Paginated (`pageSize = 24`) mosaic of `media_posts` filtered by `All` / `Published` / `Drafts`, with grid density (`compact` / `medium` / `large`). Merges in up to 300 published `character_gallery_images` grouped into read-only **Gallery Set** cards (30-min time window, max 9/group). Legacy non-`studio_managed` `media_posts` link out to `media-studio.html`. |
| **Media Canvas & Selection** | `renderCanvas`, `reflow`, `selectTile`, `StudioMedia.select`, marquee `pointerdown/move/up` | `MediaLayout.solveOrganicMasonry`, `StudioMedia` (`js/studio/media-model.js`) | Uncropped organic masonry canvas with whole-canvas drag-and-drop (`<= 100 MB/file`, `<= 60` attachments/post, JPEG/PNG/WebP/GIF/MP4/WebM). Supports click, Shift-range, Ctrl/Cmd-toggle, coarse-pointer toggle, multi-select mode, gap marquee selection, right-click context menu (`studio-ctx-menu`), and Quick Look (`Space` / double-click). |
| **Client-Side Asset Prep & Audience Preview** | `prepare`, `videoFrame`, `blurAsset`, `prepareLocalTeasers`, `StudioMedia.appearance` | Canvas / Video DOM APIs | Extracts image dimensions, captures video poster JPEG (`900px` max) + duration, and generates `320px` blurred JPEG teasers (`blur(12px)`) for `nsfw` items. **Preview as** toggle (`Author` / `Guest` / `Signed-in` / `Paid`) previews original vs. blurred teaser vs. hard-lock blocker (`nsfw-extreme`). |
| **Atomic Upload & Save** | `put`, `save` (`js/studio/media.js`) | Private bucket `studio-media`, RPC `save_studio_media_post`, `MediaStorage.signFeed` | Uploads originals (`<post_id>/original/<uuid>.<ext>`), video posters (`poster/<uuid>.jpg`), and NSFW teasers (`teaser/<uuid>.jpg`) to private `studio-media` bucket, then atomically persists header + ordered items via `save_studio_media_post(p_id, p_expected, p_post, p_items)` with optimistic concurrency (`updated_at`). Auto-renews 10-minute signed URLs every 60s when `>= 480s` old. |
| **Post Details Inspector** | `setInspector`, `#post-settings` | `stories` (published only), `reader_access_tiers` (excluding `free`) | Collapsible right/bottom inspector for `title` (required), `story_id` (required to publish), `caption`, and single post-wide `required_tier_id` (applied to all `paid` attachments). |

---

## 2. Usage Frequency & Cross-Surface Coupling Matrix

| Workflow / Surface | Frequency | Current Owner(s) | Coupled Surfaces & Tables |
|---|---|---|---|
| **Chapter drafting, AI chat, summaries, Context presets** | **Daily** | `writer.html` | `chapters`, `scratchpads`, `writer_context_blocks`, `writer_context_presets`, `stories` |
| **Media drops (art/video batches, NSFW/tier gating)** | **Daily / Weekly** | `studio.html` (staged) + `admin.html` (`Views.gallery`) | `media_posts`, `media_post_items`, `studio-media` bucket, `character_gallery_images`, `characters` bucket |
| **Chapter access & Webnovel cutoff / pass codes** | **Daily / Weekly** | `writer.html` (`AccessPanel`) + `admin.html` (`Views.rollingAccess`, `Forms.storyForm`, `Views.access`) | `stories.mature_code_max_chapter`, `chapters.required_tier_id`, `chapters.is_nsfw`, `story_access_policies`, `access_keys` |
| **Reader support & Patreon/Boosty troubleshooting** | **Weekly** | `admin.html` (`Views.readers` + `Views.access`) | `profiles`, `user_entitlements`, `provider_connections`, `access_key_redemptions`, `entitlement_audit_log`, `sync-provider-entitlements` |
| **Community monitoring (comments & reactions)** | **Weekly** | `admin.html` (`Views.community`) | `comments`, `chapter_reactions`, `chapters`, `stories` |
| **Story Bible & World-building (Characters, Lore, Timeline, Maps, Wallpapers)** | **Occasional** | `admin.html` (`Views.storyExtras` → 7 sub-views) | `characters`, `lore_entries`, `lore_categories`, `timeline_events`, `timeline_event_characters`, `maps`, `story_wallpapers` |
| **Map Request moderation** | **Occasional** | `admin.html` (`Views.mapRequests`) | `map_requests`, `map_request_items`, `map_nodes`, `map_edges`, `map_changelog` |
| **Story creation/metadata, Tiers, Provider Mappings, Author Profile, Site Settings** | **Occasional / Setup** | `admin.html` (`Views.stories`, `Views.access`, `Views.settings`, `Views.profile`) | `stories`, `reader_access_tiers`, `provider_tier_mappings`, `site_settings`, `profiles`, `author_links` |
| **Patreon recheck / Creator lookup / Legacy draft export / Emergency key revoke** | **Emergency** | `admin.html` (`Views.readers`, `Views.access`, `Views.settings`) | `sync-provider-entitlements`, `access_keys`, `user_entitlements`, `SiteStorage.legacyDrafts()` |

---

## 3. Broken Workflow Seams & Pain Audit

### Seam 1: Story Bible Assets Are Completely Isolated from Writing & AI Context
- **What happens today:** Characters, Lore Entries, Timeline Events, and Maps live in `admin.html` under `Views.storyExtras` (7 separate modal-driven CRUD tables). Meanwhile, `writer.html` has its own Context Workspace (`writer_context_blocks`, `writer_context_presets`, `scratchpads`) and AI Chat (`js/writer-ai-chat.js`).
- **The break:** `writer.html` never queries `characters`, `lore_entries`, `timeline_events`, or `maps`. To give the AI or Summary Manager character bios or world lore, the author must manually copy-paste them from `admin.html` into `writer_context_blocks`, creating two diverging sources of truth.
- **Extra friction:** `DB.cleanOrphanedCategories()` scans all `lore_categories` and `lore_entries` globally on every single lore save/delete—fine at small scale, fragile if stories grow. `Forms.saveTimelineEvent()` deletes and re-inserts all `timeline_event_characters` rows non-atomically.

### Seam 2: Access Control Is Split Across Four Disconnected Surfaces
- **What happens today:**
  1. **Webnovel cutoff** (`stories.mature_code_max_chapter`) is editable in *both* `admin.html` (`Forms.storyForm`) and `writer.html` (`AccessPanel`).
  2. **Lifetime `webnovel-pass` codes** are managed in `writer.html` (`AccessPanel`), while **general tier access keys** are managed in `admin.html` (`Views.access` → `Forms.accessKeyForm`).
  3. **Rolling Access** (`story_access_policies` + `recalculateStoryAccess`) lives only in `admin.html` (`Views.rollingAccess`). `writer.html` never runs `recalculateStoryAccess` when publishing a chapter—so publishing a new chapter in `writer.html` leaves the rolling tier windows stale until the author opens `admin.html` and clicks **Recalculate now** (or saves a chapter in the retired `admin.html` editor).
  4. **Per-chapter overrides** (`required_tier_id`, `is_nsfw`, `public_release_at`) live in `writer.html`, while `admin.html`'s `recalculateStoryAccess()` overwrites `required_tier_id` on all non-NSFW published chapters via sequential client-side `UPDATE` calls (no transaction, no lock against concurrent `writer.html` edits).

### Seam 3: Gallery vs. Media Posts Split (Three Generations of Media)
- **What happens today:**
  - `admin.html` (`Views.gallery`) writes public-bucket URLs to `character_gallery_images` (`characters` bucket, 1-year cache), gated only by RLS on `image_tags` (`NSFW`/`R18`)—so known URLs remain public.
  - Legacy `media-studio.html` (referenced in `studio.html`'s `renderPosts` for `studio_managed = false` rows) owns older `media_posts` in the `media-posts` bucket.
  - Staged `studio.html` writes private `studio-media` bucket assets via `save_studio_media_post()` for `studio_managed = true` rows, and *also* pulls in `character_gallery_images` as read-only time-grouped "Gallery Set" cards.
- **The break:** An author uploading character art in `admin.html` cannot use `studio.html`'s organic masonry, video support, private `studio-media` signing, or blurred teaser pipeline; conversely, `studio.html` has no character-tagging or `character_gallery_images` write path, and restricts post-level `required_tier_id` to a single tier across all `paid` attachments in a post. Also, `studio.html` links back to `admin.html` and `writer.html` with no unified shell state.

### Seam 4: Reader Troubleshooting & Entitlements Split Across CRM Sub-Tabs and Access Tools
- **What happens today:**
  - **Manual Grants & Revokes** appear identically in *two* places: `Views.access` (Access Tools) and `Views.readers` (Readers & Grants tab).
  - Troubleshooting a single reader's access requires bouncing across **4 CRM sub-tabs** (`Readers & Grants`, `Provider Links`, `Key Redemptions`, `Audit Log`) inside `Views.readers`, plus `Access Tools` if you need to inspect the key's campaign/limits or provider tier mappings.
  - Unscoped CRM queries (`getReaderProfiles`, `getEntitlements`, `getProviderConnections`, `getAccessRedemptions`, `getEntitlementAuditLog`) cap at `limit(100)`—only `getEntitlements(readerId)` and `getProviderConnections(readerId)` push UUID filtering to the server. Searching by username/email/display name beyond the most recent 100 rows silently misses older readers in `Redemptions` and `Audit Log`.
  - `Views.readers` exposes `Recheck Patreon` and `Look up Patreon tier` for `patreon` connections, but has **no** equivalent admin diagnostic/recheck action for `boosty_discord` connections.

### Seam 5: Incomplete Moderation & Legacy Monolith Overhead
- **Community (`Views.community`):** Loads `comments` (150) and `chapter_reactions` (1000) and loops `await DB.getChapters(story.id)` sequentially for every story just to build a title lookup. It provides a "Copy ID" button and a reader link, but **no delete/hide comment action** in the UI despite `comments` RLS granting `is_admin()` full `UPDATE`/`DELETE`.
- **Map Requests (`Views.mapRequests`):** No story filter, no visual diff/coordinate preview on the map image (just a flat list of `ADD`/`UPDATE`/`DELETE` item labels), and `approveMapRequest` issues sequential unbatched writes to `map_nodes`/`map_edges`/`map_changelog`.
- **Site Settings (`Views.settings`):** Mixes operational `reader_behavior` toggles with read-only repo-managed identity/appearance fields, a raw JSON `site_settings` table editor, and an emergency `exportLegacyDrafts()` button—creating cognitive clutter for infrequent tasks.
- **Monolith & State Coupling (`admin.html`):** All views, forms, DB calls, and inline CSS live in a single 5,814-line file with `onclick="..."` string interpolation, global `State` proxy mutations, and full-container `innerHTML` re-renders on every search keystroke (`gallery` debounced 160ms) or tab switch.
