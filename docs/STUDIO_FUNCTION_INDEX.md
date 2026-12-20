# Studio Function Index (`studio.html` + `js/studio/*`)

Unified Obsidian-themed Author Studio consolidating Writer, Media Studio, and Admin CMS operations into a single static classic-script browser entrypoint (`studio.html`) backed directly by Supabase (zero build step, zero mock DB fallbacks, zero native `alert`/`confirm`/`prompt`, zero `Inter` font).

Legacy `admin.html` and `writer.html` remain intact on disk as preserved backup entrypoints.

---

## Stylesheets (load order)

| File | Scope |
|---|---|
| `https://cdn.quilljs.com/1.3.6/quill.snow.css` | Quill 1.3.6 base theme (external CDN, matching `writer.html`) |
| `styles/studio.css` | Warm Obsidian & Editorial Gold shell, rail, mode switcher, sticky header, modals, dossier, Media Studio selectors, responsive breakpoints (`1100px`/`1020px`/`860px`/`720px`) |
| `styles/studio-writer.css` | Writer Chapters, Quill Editor (`68ch` Lora), Context Manager, AI Chat, and Summaries styles |
| `styles/studio-admin.css` | Admin Readers CRM & Dossier, Access & Rolling Policy, Stories, Gallery & Cast, Community, and Settings styles |

---

## Script load order & core modules

1. **Site config & session lifetime:** `js/subscription/site-config.js`, `site-settings.js`, `site-bootstrap.js`, `site-storage.js`, `js/author-session.js`
2. **SDK & editor deps:** `vendor/supabase/supabase-2.111.0.min.js`, Quill 1.3.6, `marked`, `turndown`, `vendor/deep-chat/deepChat.bundle.js` (ES module)
3. **Shared media helpers:** `js/shared/media-layout.js`, `js/shared/media-storage.js`
4. **Core, auth, router, views, polish, bootstrap:**

| File | Lines | Global API | Purpose |
|---|---|---|---|
| `js/studio/icons.js` | 80 | `window.StudioIcons` | Inline SVG icon registry (`svg`, `has`, `names`); zero FontAwesome CDN. |
| `js/studio/studio-ui.js` | 533 | `window.StudioUI` | DOM builder (`h`), escaping, date formatters, toasts, popovers, custom Obsidian dialogs (`confirm`/`prompt`/`alert`), and client-side WebP conversion (`convertImageToWebp`). |
| `js/studio/studio-state.js` | 270 | `window.StudioState` | Reactive central store, `SiteStorage.author`-scoped persistence keys, revision counters, single-flight mutation locks, sticky `saveOutcomeUncertain` lock + banner updater, and event emitter (`on`/`off`/`emit`). |
| `js/studio/studio-db.js` | 1419 | `window.StudioDB` | Unified Supabase data & safety layer (`init`, `getClient`, `withWriterDeadline`, `runWriterMutation`, stories/tiers/chapters/scratchpads, `writer_context_blocks` using `block_type`, `writer_context_preset_items` ordered by `position`, atomic `save_writer_context_preset`, `getMediaPostsLookup` signing first-item `preview_url`, `getGalleryImagesLookup`, `admin_patreon_creator_lookup`, Patreon Phase 4 write fence, retired `recheckPatreon`, UUID/username/display_name-only `searchProfiles`, 2-word SHA-256 `createTwoWordAccessKey`, storage uploads). |
| `js/studio/shell.js` | 227 | `window.StudioShell` | Admin session gate (`$`, `show`, `gate`, `notice`, `start`, `signInWithPassword`), built-in Obsidian email/password login form, `AuthorSession.fetch` lifetime guard, 20s auth/profile deadlines, `SiteStorage.bindAuthor(user.id)`, and `onAuthStateChange` lockdown hiding all panes on session loss. |
| `js/studio/studio-router.js` | 233 | `window.StudioRouter` | Locked 2-section hash router (`DEFAULT_ROUTE = '#/writer/chapters'`, `registerView`, `parseHash`, `navigate`, `setMode`, `start`, `getCurrentRoute`, `updateChrome`), `#/media` deep-link aliasing, dirty `isDirty()`/`flush()` guard, and uncertain-write lock guard. |
| `js/studio/media-model.js` | 99 | `window.StudioMedia` | Attachment content label (`sfw`/`nsfw`/`nsfw-extreme`) & audience (`public`/`registered`/`paid`) resolver, Access Key & rank-aware `appearance(item, viewer, itemTierRank, viewerRank)` preview logic, selection range/toggle logic, and minimum/per-item tier helpers (`tierRank`, `inferBaseTierId`, `resolveItemTier`, `setItemTier`, `applyBaseTierChange` with floor-clamping and lower-override rejection). |
| `js/studio/media.js` | 795 | `window.StudioMediaView` | Adapted Media Studio (`init`, `mount`, `unmount`, `isDirty`, `flush`): `media_posts` mosaic (with mixed-tier summary label), Gallery Archive Sets, private `studio-media` uploads, video poster + 320px blurred NSFW teaser, organic masonry, marquee select, Quick Look, right-click menu, 10-min signed URL renewal (gated by `mounted`), `Minimum gating tier (default)` selector including `Mature Access Pass (Access Key · Rank 5)`, higher per-item tier overrides (`#bulk-tier`, `#pop-tier`, `#ctx-tier-list`, `.is-tier-override` `↑` badge), `Access Key` preview mode, and atomic `save_studio_media_post` RPC preserving per-item `required_tier_id`. |
| `js/studio/writer-editor.js` | 2280 | `window.StudioWriterEditor` | Quill 1.3.6 custom blots (`SystemMessageBlot`, `SoftBreakBlot`, `SceneBreakBlot`, dual-kind 1-row `MediaPostEmbedBlot` supporting `data-media-post-id` and `data-gallery-ids`/`data-gallery-label` with `36×26` inline mini preview thumbnails), inline `/` slash commands (`/media`, `/gallery`, `/scene`, `/image`, `/clean` with `Enter`/`Tab` navigation), visual thumbnail modals (`openMediaPostPickerModal`, ordered multi-select `openGalleryPickerModal` with numbered badges & in-place `Edit ↗`), live caret bracket editing, `ea-writer-system-message-rendering` toggle, `mergeAdjacentSystemMessageBlocks`, AI Studio `html` code-fence unwrap, immutable `chapter-images` upload (no base64 fallback), 3-format exports stripping `.chapter-media-embed`, and `openCensorModal()`. |
| `js/studio/writer-workbench.js` | 492 | `window.StudioWriterWorkbench` | Patreon HTML+Markdown access-list formatter (`tests/writer-access-list.test.js` parity), `mature_code_max_chapter` & 2-word `webnovel-pass` key helpers, lazy Turndown Markdown cache stripping embedded images & `.chapter-media-embed`, OpenRouter 24h model cache, `scratchpads` save/delete lock+revision helpers, and `openTestAccountModal()`. |
| `js/studio/ui-polish.js` | 281+ | `window.openStudioTileContextMenu`, `window._studioMultiSelectMode` | Rail collapse toggle (`ea-studio-rail-expanded`), sliding segmented thumbs synced to hidden `<select>` controls, grid density switcher, bulk popovers (including `bulk-tier`), Quick Look overlay, tile context menu (including `tier` per-item override action dispatching `change` on `#bulk-tier`), and `Ctrl+S`/`Esc`/`Space`/`Delete` shortcuts. |
| `js/studio/studio-boot.js` | 281 | *(none — bootstrapper)* | Loaded last. Validates globals, runs `StudioShell.start()`, initializes `StudioState`, `StudioDB`, censorship dictionary, warms `StudioMediaView.init(session)`, hides `#studio-shell-header` on self-headed Writer views to prevent double headers, wires `W`/`A` & mobile mode switchers, rail misc tools (`Test Account`, `Censorship`, `System boxes`, `Live Reader`, `Collapse`), diagnostic `writer_save_uncertain` toast, and starts `StudioRouter`. |

---

## Route registry (`js/studio/views/*.js`)

| Hash Route | Mode | File | Key Capabilities |
|---|---|---|---|
| `#/writer/chapters` | Writer | `views/chapters.js` | Default route. Full-width chapter index, story selector, search/sort/filter, inline tier popover (excludes `webnovel-pass`), 1-click NSFW toggle, `.studio-bulk` floating pill (`Copy access list`, `Mark/Clear NSFW`, `Set tier`), docked `380px` `Access & publishing` inspector, single-flight `+ New chapter`. |
| `#/writer/editor` / `#/writer/editor/<id>` | Writer | `views/editor.js` | 36px tab bar, `68ch` Lora Quill canvas, Focus Mode (`Cmd+\`/`Ctrl+\`), Draft 1.5s autosave vs. Published explicit `Save live changes`, `editRevision` stale-ack guard, `isDirty()`/`flush()` router guard, toolbar `Media Post` & `Gallery` visual picker buttons (plus `/media` & `/gallery` slash triggers with cursor restoration), Export split-button, docked `Notes` (`scratchpads`) & `Settings` inspectors. |
| `#/writer/context` | Writer | `views/context.js` | 2-pane Context Manager, 6 sections + chapter-linked notes (uses `block_type`), lazy MD cache, drag-and-drop reorder, `32,000` token bar, `Simple | Advanced`, `Prompt Preview | Assembly Order | Edit Item`, atomic `save_writer_context_preset` RPC, `Copy Prompt` split-button. |
| `#/writer/media` (`#/media`, `#/media/<id>`) | Writer | `js/studio/media.js` | Unified Media Studio library, new/edit post masonry canvas, viewer preview modes, attachment bulk pill, post-settings inspector. |
| `#/writer/ai` | Writer | `views/ai.js` | 2-pane AI Chat mounting `<deep-chat>` when defined with Obsidian streaming fallback, `writer-openrouter-chat` SSE + Stop/abort, 24h model cache (8s deadline), story-scoped thread/message CRUD, Copy & Save to Scratchpad (never auto-injects Context). |
| `#/writer/summaries` | Writer | `views/summaries.js` | 2-pane Summary Manager calling `writer-generate-summary` (Gemma 4 26B/31B, 120s deadline, Stop/abort), `Short | Long` toggle, gap/overlap/stale-source/unsaved-manuscript warnings, `draft -> accepted -> archived` lifecycle. |
| `#/admin/readers` (`#/admin/readers/<id>`) | Admin | `views/readers.js` | Server-side UUID/username/display_name search (no `profiles.email`), tier/provider filters, Load more pagination, `480px` Reader Dossier slide-over (`#studio-dossier`), manual non-Patreon grant/revoke, Patreon Phase 4 write fence + read-only `admin_patreon_creator_lookup`, unified audit timeline. |
| `#/admin/access` | Admin | `views/access.js` | Rolling Policy CRUD + live chapter matrix preview + single-flight `Recalculate Now`, Tiers & Mappings CRUD (`patreon`/`boosty_discord`), SHA-256 2-word Access Keys generator & revoke. |
| `#/admin/stories` | Admin | `views/stories.js` | Story cards & metadata modal, `covers`/`backgrounds` WebP upload (`cacheControl: '31536000'`), `mature_code_max_chapter`, `is_published`, read-only repo-managed theme/loader chips, exact cascade-count delete confirmation. |
| `#/admin/gallery` | Admin | `views/gallery.js` (`window.StudioGalleryView`) | Segmented `Gallery | Characters | Wallpapers` tabs with live counts, multi-file WebP drop upload (`characters`/`backgrounds` buckets), NSFW/R18 tag normalization, pool filter (`Published`/`Hidden Pool`/`All`), inline edits, lightbox preview, Wallpaper preference (`ea-studio-wallpaper-pref`). |
| `#/admin/community` | Admin | `views/community.js` | Comments moderation with batched profile/chapter lookups, Jump to Reader Dossier, copy ID, 2-step delete; Reactions tabular aggregates. |
| `#/admin/settings` | Admin | `views/settings.js` | Read-only repo identity/appearance from `SUBSCRIPTION_SITE_CONFIG`, `site_settings.reader_behavior` merge save, 6-card provider flags overview, Test Account override, Author Profile + 1024px WebP avatar upload, raw `site_settings` JSON CRUD, `Export legacy local drafts`. |
