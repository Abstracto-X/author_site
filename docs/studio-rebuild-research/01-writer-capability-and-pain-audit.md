# 01 — Writer Capability, Safety Contract & UX Friction Audit

**Scope:** Deep archaeology of `writer.html` (7,787 lines), `js/writer-ai-chat.js` (728 lines), `js/writer-summary-manager.js` (668 lines), `js/author-session.js` (48 lines), `js/subscription/site-storage.js` (74 lines), `docs/WRITER_MANUAL_QA.md`, `docs/ADMIN_FUNCTION_INDEX.md`, and `tests/writer-*.test.js`.  
**Purpose:** Establish the non-negotiable capability & safety contract that any ground-up Studio rebuild must preserve, and brutally diagnose why the current Writer feels like a **3/10** fragmented tool despite strong underlying engineering.

---

## Part 1: Capability & Safety Contract Inventory

Grouped by **underlying author capability** (not legacy UI tabs). Every symbol, table, RPC, bucket, storage key, and invariant below was directly verified in source.

### 1.1 Auth, Session Lifetime & Storage Isolation

| Primitive / Symbol | Contract & Behavior | Source |
|---|---|---|
| `DB.requireAdmin()` | Verifies `CONFIGURED_SUPABASE` (`SITE_CONFIGURATION_STATUS.ok === true`), calls `supabaseClient.auth.getSession()` (20s deadline), queries `profiles` (`id, role, display_name, username`) and requires `role === 'admin'`. | `writer.html:2789-2815` |
| `AuthorSession` (`window.AuthorSession.fetch`) | Passed as `global.fetch` to `supabase.createClient`. `bind(user.id)` locks the page session to one admin UUID. `onAuthStateChange` calls `AuthorSession.invalidate()`, aborts `AIChat.abortController` and `SummaryManager.generationAbortController`, and reloads the page if `nextSession?.user?.id !== session.user.id`. In-flight non-GET/HEAD/OPTIONS requests throw `writer_save_uncertain`; reads throw `author_session_changed`. | `js/author-session.js:1-48`, `writer.html:2534, 2797-2806` |
| `SiteStorage.author` (`AppStorage`) | Namespaces all keys under `author-site:v1:<encodeURIComponent(siteKey)>:<encodeURIComponent(supabaseUrl)>:account:<encodeURIComponent(accountId)>:<key>`. Before `bindAuthor(session.user.id)`, reads/writes hit an isolated in-memory `Map` only (zero private persistent reads pre-auth). Account mismatch throws `account_change_requires_reload`. | `js/subscription/site-storage.js:4-59`, `writer.html:2529, 2798` |
| Dependency & Config Gates | If `SITE_CONFIGURATION_STATUS?.ok !== true`, `SiteStorage`, or `AuthorSession` is missing, renders a dependency-free `Site setup required` `<main role="alert">`. If `Quill`, `supabase`, `marked`, `TurndownService`, or `tailwind` fails to load, renders a full-page `Writer could not start` overlay naming the missing globals + `Reload Writer`. Startup failure in `UI.init()` renders an inline `Retry Writer` button. | `writer.html:57-100, 3110-3121` |

#### `SiteStorage.author` Key Inventory

| Key Pattern | Owner | Purpose |
|---|---|---|
| `ea-admin-last-story-id` | `DB`, `State`, `UI` | Last active story UUID (shared key name with `admin.html`, account/site-scoped). |
| `ea-writer-current-view` | `Router`, `DB`, `State` | Last top-level view (`dashboard` \| `editor` \| `context`). |
| `ea-writer-chapter-sort` | `Dashboard`, `DB`, `State` | Chapter index sort (`chapter-asc`, `newest`, `oldest`, `chapter-desc`). |
| `ea-writer-primary-sidebar-collapsed` | `UI`, `State` | Left navigation rail collapsed boolean. |
| `ea-writer-editor-settings-collapsed` | `UI`, `State` | Right chapter-settings rail collapsed boolean. |
| `ea-writer-system-message-rendering` | `Editor`, `State` | Global toggle for rendered system boxes vs bracket source (`'false'` disables). |
| `ea-writer-editor-session:<storyId>` | `persistEditorSession` / `restoreEditorSession` | JSON `{ activeChapterId, openChapterIds, activeTabType }` per story. |
| `ea-censor-dictionary` | `App.initCensorship` | JSON array of `{ word, replacement, presets[] }` censorship rules. |
| `ea-censor-presets` | `App.initCensorship` | JSON array of preset names (defaults: `['None', 'lvl 1', 'lvl 2']`). |
| `ea-censor-active-preset` | `App.initCensorship` | Active export censorship preset name. |
| `ea-writer-context-active-section` | `ContextWorkspace` | Active library tab (`writing_style`, `long_summary`, etc.). |
| `ea-writer-context-dock-order` | `ContextWorkspace` | JSON array of section keys for prompt assembly order. |
| `ea-writer-context-session:<storyId>` | `ContextWorkspace` | Per-story snapshot: `{ mode, activeSection, sectionOrder, selected, order, activePresetId, tokenBudget, searchQuery, libraryScroll, previewScroll, showChapterNotes }`. |
| `ea-writer-ai-drawer-state` | `AIChat` | JSON `{ open, width }` for AI drawer persistence. |
| `ea-writer-ai-active-thread:<storyId>` | `AIChat` | Last opened thread UUID per story. |
| `ea-writer-ai-openrouter-models` | `AIChat` | 24-hour cached OpenRouter text model catalog `{ savedAt, models }`. |

---

### 1.2 Supabase Schema, RPCs, Edge Functions & Storage Inventory

| Surface / Capability | Resource Type | Name / Path | Operations |
|---|---|---|---|
| **Auth & Admin Gate** | Table | `public.profiles` | `SELECT (id, role, display_name, username)` |
| **Story & Tier Catalog** | Table | `public.stories` | `SELECT *`, `UPDATE (mature_code_max_chapter, updated_at)` |
| | Table | `public.reader_access_tiers` | `SELECT *` (excludes `webnovel-pass` from chapter tier dropdowns) |
| **Manuscripts** | Table | `public.chapters` | `SELECT *`, `INSERT`, `UPDATE` (full save + `updateChapterFields` for `required_tier_id`/`is_nsfw`), `DELETE` |
| **Chapter Notes** | Table | `public.scratchpads` | `SELECT *` (by `chapter_id IN (...)`), `INSERT`, `UPDATE`, `DELETE` |
| **Inline Chapter Images** | Storage Bucket | `chapter-images` | `upload(path, file, { cacheControl: '31536000', upsert: false, contentType })` + `getPublicUrl(path)` |
| | Storage Path | `<storyId>/<chapterId>/<safeBase>-<uuid>.<ext>` | Max 4 MB; `image/png`, `image/jpeg`, `image/webp`, `image/gif`; **zero base64 fallback**. |
| **Context Workspace** | Table | `public.writer_context_blocks` | `SELECT *`, `INSERT`, `UPDATE`, `DELETE` (`block_type`: `writing_style`, `outline`, `scratchpad`, `chapter_summary`, `long_summary`) |
| | Table | `public.writer_context_presets` | `SELECT *`, `UPDATE (name)`, `DELETE` |
| | Table | `public.writer_context_preset_items` | `SELECT *` (`in('preset_id', presetIds)`) |
| | RPC | `public.save_writer_context_preset` | Atomic single-transaction preset + ordered `p_items` upsert/replace (`p_preset_id, p_story_id, p_name, p_mode, p_section_order, p_token_budget, p_active_section, p_items`). |
| **Summary Manager** | Table | `public.writer_summary_details` | `SELECT *`, `INSERT`, `UPDATE`, `UPSERT (onConflict: 'context_block_id')` |
| | Edge Function | `functions/v1/writer-generate-summary` | `POST` with admin Bearer JWT + `apikey`; Gemma 4 26B/31B (`gemma-4-26b-a4b-it`, `gemma-4-31b-it`). |
| **Writer AI Chat** | Table | `public.writer_ai_chat_threads` | `SELECT *`, `INSERT`, `UPDATE`, `DELETE` |
| | Table | `public.writer_ai_chat_messages` | `SELECT *`, `INSERT` (ordered by `sequence`) |
| | Edge Function | `functions/v1/writer-openrouter-chat` | `POST` SSE streaming with admin Bearer JWT + `apikey`; returns `X-Generation-Id`. |
| | External API | `https://openrouter.ai/api/v1/models?output_modalities=text` | `GET` public model catalog (8s deadline, 24h local cache). |
| **Access & Publishing** | Table | `public.access_keys` | `SELECT`, `INSERT` (`key_hash`, `key_prefix`, `tier_id`, `max_uses`, `entitlement_duration_days: null`), `UPDATE (status: 'revoked')` |
| | RPC | `public.get_writer_test_account_tier` | Reads effective/normal tier for `CONFIG.writerTestAccount.accountEmail` (opt-in). |
| | RPC | `public.set_writer_test_account_tier` | Sets or clears (`selected_slug: null`) test tier override (opt-in). |

---

### 1.3 Safety, Concurrency & Failure-Recovery Invariants

Every invariant below is tested in `tests/writer-safety.test.js` and must be preserved in any rebuild:

1. **Draft Autosave vs. Live Explicit Save (`Editor.scheduleAutosave`, `App.saveDraftOnce`):**
   - Unpublished chapters (`!is_published`) and scratchpads debounce autosave at **1,500 ms**.
   - Published chapters (`is_published === true`) **never autosave** (`scheduleAutosave()` returns early; `saveDraft({ silent: true })` refuses and toasts an error). Only explicit **Save Live Changes** (`saveDraft()` without `silent`) or `publishChapter()`/`unpublishChapter()` mutates a live row. There is no separate revision/draft table for published chapters.
2. **30-Second Unconfirmed Mutation Deadline (`runWriterMutation`):**
   - All chapter, chapter-note, context-block, preset RPC, access-key, and test-account writes attach an `AbortController` with a **30,000 ms** timeout wrapped in `withWriterDeadline(..., 31000)`.
   - On abort/timeout, throws an error with `code = 'writer_save_uncertain'` (`"Save unconfirmed — verify first"`).
   - **Sticky lock:** Once `State.saveOutcomeUncertain === true`, autosave, `saveDraft`, `publishChapter`, `unpublishChapter`, `createNewChapter`, `deleteChapter`, `quickSetChapterTier`, `quickToggleChapterNsfw`, `AccessPanel.bulk`, `ChapterNotes.save/delete/close`, and `ContextWorkspace.saveBlock/deleteBlock/savePreset/duplicatePreset/duplicateItem` are **all blocked** until the user copies their work and reloads. Neither a later `Editor.markSaved()` nor a subsequent definite failure can clear `saveOutcomeUncertain`.
3. **20-Second Read Deadlines (`withWriterDeadline`):**
   - Admin session/profile, workspace, chapter index, scratchpads, Context Workspace, Summary Manager, AI Chat threads/messages, access keys, and test-account reads fail after **20,000 ms** instead of hanging forever.
   - OpenRouter model catalog has an **8,000 ms** deadline; Summary generation has a **120,000 ms** request abort + **30,000 ms** JSON-parse deadline.
4. **Revision-Aware Acknowledgements (`State.editRevision`, `ChapterNotes.revision`, `ContextWorkspace.blockEditRevision`):**
   - Every keystroke increments the revision counter. When a save resolves, if the revision changed while the write was in flight, the UI **must not** mark the buffer `Saved`: chapter autosave reschedules (`scheduleAutosave()`), while Chapter Notes and Context Blocks remain open, `dirty = true`, and display `"Unsaved newer edits — save again"`.
5. **Single-Flight & Serialized Mutation Locks:**
   - `State.saveInFlight`: serializes `saveDraft`, `publishChapter`, `unpublishChapter`, `quickSetChapterTier`, `quickToggleChapterNsfw`, and `AccessPanel.bulk` so concurrent tier/NSFW changes cannot be overwritten by an in-flight draft save.
   - `State.chapterCreateInFlight`: single-flight guard preventing double-clicks on **New Chapter** from inserting duplicate drafts.
   - `State.editorTransitionInFlight`: serializes rapid chapter-tab switches (`openEditorForChapter` loops `while (State.editorTransitionInFlight)`).
   - `App.flushPendingEdits()`: retries `saveDraft({ silent: true })` up to 4 times before story/chapter transitions, staying put if edits fail or keep mutating.
   - `ChapterNotes.saveInFlight`: blocks `ChapterNotes.delete()` and `ChapterNotes.close()` while a note save is running.
   - `ContextWorkspace.presetSaveInFlight` & `duplicateInFlight`: single-flight guards on preset RPCs and item duplication.
6. **Stale-Response Guards & Cross-Story Isolation:**
   - `State.storyLoadRevision`, `ContextWorkspace.loadRevision`, `AIChat.loadRevision`, `AIChat.threadLoadRevision`, `SummaryManager.loadRevision`, and `SummaryManager.generationRevision` discard late responses after a newer story/thread/generation starts.
   - Switching stories (`#story-selector` change) is **blocked** if any of `ContextWorkspace.blockEditorDirty`, `blockSaveInFlight`, `duplicateInFlight`, `presetSaveInFlight`, `ChapterNotes.dirty`, `ChapterNotes.saveInFlight`, `SummaryManager.dirty`, `SummaryManager.generating`, `AIChat.isStreaming`, `State.imageUploadInFlight`, `State.chapterCreateInFlight`, or `State.tierUpdateInFlight` is active. On load failure, rolls back to `previousStoryId` and reloads its workspace.
   - `window.beforeunload` prompts if any dirty or in-flight flag is set.
7. **Image Upload Guard (`Editor.insertInlineImageFile`):**
   - Captures `uploadStoryId`, `uploadChapterId`, `uploadTabType` before upload; if the user switches chapters/stories mid-upload, refuses to insert the URL into the wrong chapter. Never falls back to base64 `data:` URLs on upload failure.

---

### 1.4 Manuscript Editor & Quill System-Message Contract

1. **Custom Quill Blots (`writer.html:2942-2998`):**
   - `SystemMessageBlot` (`blotName: 'system-message'`, `tagName: 'div'`, class `sys-msg-box`).
   - `SoftBreakBlot` (`blotName: 'soft-break'`, `tagName: 'span'`, class `sys-soft-break`). Intentionally **not** registered as `'break'` so Quill's internal empty-line placeholder isn't broken.
   - `SceneBreakBlot` (`blotName: 'scene-break'`, `tagName: 'hr'`, class `scene-break`).
2. **Live Bracket-Source Caret Editing (`refreshSystemMessageEditingState`):**
   - When `State.systemMessageRenderingEnabled` is true, placing the caret inside a `.sys-msg-box` adds `.sys-msg-editing` to that box and its contiguous `.sys-msg-box` siblings, revealing bracket-source styling while editing; moving the caret away restores the rendered box. `.sys-msg-editing` and group classes (`sys-msg-group-single|start|middle|end`) are stripped on save (`cleanChapterEditorHtml`).
3. **Persisted Render/Source Toggle (`toggleSystemMessageRendering`):**
   - Toolbar eye button toggles `.system-box-rendering-off` on `quill.root` globally and persists to `ea-writer-system-message-rendering`.
4. **Structural Merging (`mergeAdjacentSystemMessageBlocks`):**
   - Replaces structural `\n` between adjacent `.sys-msg-box` lines with `soft-break` embeds via `quill.updateContents(change, 'silent')` so live editor and saved HTML (`<br>` in `cleanChapterEditorHtml`) contain **one** unified `div.sys-msg-box`.
5. **Selection Combine / Unwrap / Keyboard Mechanics:**
   - `wrapSelectionAsSingleSystemMessage(range)` formats selected lines as `system-message: true` without deleting/reinserting authored text.
   - `unwrapSystemMessageLines(lines)` removes only the `system-message` format and transient classes—never calls `deleteText()`.
   - `Enter` inside a `.sys-msg-box` inserts `soft-break`; `Tab` exits the box into a new unformatted paragraph; `Backspace` at `offset === 0` of a `.sys-msg-box` unwraps the block's formatting without deleting text; typing `[text]` on a normal line auto-converts it to a system box.
   - `updateSystemMessageVariants()` toggles `.sys-msg-caption` (red styling) whenever a `.sys-msg-box` contains `a[href]`.
6. **Paste & Scene-Break Normalization:**
   - `handleSystemMessagePaste` (capture phase) intercepts multiline plain-text paste inside a `.sys-msg-box` and inserts `soft-break` embeds instead of letting Quill split blocks.
   - `unwrapFencedSystemMessageHtml` unwraps AI Studio-style ` ```html ` fences whose non-empty lines are **all** `<div class="sys-msg-box">...</div>` before `marked.parse()`; mixed or unrelated fences remain code blocks.
   - Standalone `--` on a line (live input, Markdown paste, or `cleanChapterEditorHtml`) becomes `<hr class="scene-break">`.
   - Slash commands on empty/matching lines: `/scene`, `/clean` (`removeExtraLineBreaks()`), `/image` (`openMediaLibrary()`).
7. **Export & Censorship (`App.copyAsMarkdown`, `copyAsPlainText`, `copyAsRichText`, `Censor`):**
   - **Markdown:** Turndown with `*` em, `**` strong, `-` list, fenced code, `---` scene break, single `[...]` wrapping each `.sys-msg-box` (empty boxes omitted).
   - **Rich Text:** `formatSystemMessagesForRichExport()` wraps **each line** inside `.sys-msg-box` in `[...]` for external paste compatibility (`text/html` + `text/plain`).
   - **Plain Text:** `quill.getText().trim()` without brackets.
   - **Censorship:** Case-preserving regex replacement applied at export time using local dictionary/presets (`None`, `lvl 1`, `lvl 2`, custom).

---

### 1.5 Chapter Notes, Context Workspace, AI Chat, Summary Manager & Access

- **Chapter Notes (`ChapterNotes`):** Stored in `public.scratchpads` (`chapter_id, title, content`). Opened in `#chapter-note-drawer` modal overlay. Explicit **Save** button (no autosave), live word/token count, dirty-check on close/switch, `saveInFlight` lock blocking delete/close.
- **Context Workspace (`ContextWorkspace`):** 6 sections (`writing_style`, `long_summary`, `chapter_summary`, `chapter`, `outline`, `scratchpad`). Lazy Turndown Markdown conversion cached in `markdownCache` (omits `<img>`), debounced search (80ms), `requestAnimationFrame`-coalesced preview redraw, live token budget (`Math.ceil(chars / 4)` vs configurable budget), drag-reorder within section (`writer_context_blocks.sort_order`) and across selected items in `advanced` mode, atomic `save_writer_context_preset` RPC, copy/download as `.md`, `.txt`, or ChatGPT `{ role: 'system'|'user', content }[]` JSON.
- **AI Chat (`AIChat`):** Deep Chat 2.5.0 web component in `#writer-ai-drawer` (resizable 420px..viewport-80px). Story-scoped `writer_ai_chat_threads` + `writer_ai_chat_messages`. Model/temperature/max_tokens auto-save (350ms debounce). Streams SSE from `writer-openrouter-chat`, supports `Stop` (persists partial output with `{ stopped: true }`), auto-titles `'New chat'` from first user message, and saves latest user/assistant message to `writer_context_blocks` (`block_type: 'scratchpad'`). Context is **never** injected automatically.
- **Summary Manager (`SummaryManager`):** Full-screen modal `#summary-manager`. Supports `short` (from exact saved chapters) and `long` (from exact accepted Short Summaries). Live warnings for: unsaved manuscript, empty sources, out-of-range selections, chapter gaps, short-summary overlaps/gaps, stale source snapshots (`updated_at` newer than snapshot), and setting/source drift after generation. Calls `writer-generate-summary` (Gemma 4 26B/31B), supports `Stop generation`, and enforces `draft -> accepted -> archived` lifecycle (editing an accepted summary creates a new draft; `Accept` optionally archives a `supersedes_summary_id`).
- **Access & Publishing (`AccessPanel`, `Dashboard`, `TestAccount`):**
  - Chapter index inline tier `<select>`, `NSFW` toggle button, `Use threshold` button, and published-only checkboxes revealing **Copy access list (N)** (`text/html` + `text/plain` grouped highest tier rank down to `everyone`, descending chapter order, refuses unavailable mature chapters above cutoff without paid tier).
  - `AccessPanel` `<dialog>`: per-story `stories.mature_code_max_chapter` cutoff, bulk NSFW mark/clear on selected published chapters, site-wide 2-word lifetime `access_keys` (`tier_rank = 5` `webnovel-pass`, 6–10 letters, SHA-256 hashed, 4 collision retries, revoke).
  - `TestAccount`: opt-in hamburger menu / AccessPanel link for `CONFIG.writerTestAccount` (`get_writer_test_account_tier` / `set_writer_test_account_tier`).

---

## Part 2: Brutal 3/10 UX Failure & Workflow Friction Audit

### 2.1 Top 8 Recurring Jobs-to-be-Done (JTBD) Friction Breakdown

| # | Recurring Author Job | Current Path & Friction | Clicks / Mode-Switches / Modals |
|---|---|---|---|
| **1** | **Draft a new chapter with AI context & system boxes** | Open Writer -> Wait for Dashboard -> Click `New Chapter` -> Switch to `Context Workspace` view -> Select/verify preset -> Click `Copy context & open AI` -> Paste into Deep Chat -> Read response -> Close/collapse AI drawer -> Switch back to `Active Editor` -> Paste/write, toggle `[text]` / `--` -> Wait for autosave. | **7+ clicks, 3 top-level view switches, 1 drawer, 2 manual clipboard transfers** |
| **2** | **Review & edit a Chapter Note while writing prose** | In `Active Editor`, open Right Settings Rail (if collapsed) -> Scroll to Chapter Notes -> Click note chip -> Full-screen modal `#chapter-note-drawer` **covers the manuscript** -> Edit -> Click Save -> Close modal to see prose again. You **cannot** read the manuscript and edit its note side-by-side. | **3–4 clicks, 1 blocking modal (`#chapter-note-drawer`)** |
| **3** | **Generate a Short Summary after finishing a chapter arc** | Leave Editor or open Sidebar -> Click `Summary Manager` -> Full-screen backdrop `#summary-manager` covers everything -> Set start/end chapter -> Pick model -> Click `Generate` -> Wait (no streaming, up to 120s) -> Review in plain `<textarea>` -> Click `Accept` -> Click `confirm()` native browser dialog -> Close Summary Manager -> Switch to `Context Workspace` to verify it appeared. | **6+ clicks, 1 full-screen modal, 1 native `confirm()`, 1–2 view switches** |
| **4** | **Publish a chapter & post Patreon/Discord access links** | In `Active Editor`, open Right Settings -> Set tier & NSFW -> Click `Publish` -> Switch to `Chapter Index` (`#dashboard`) -> Find chapter row -> Check published checkbox -> Click `Copy access list (1)` in header. (If mature cutoff needs bumping: click `Access & publishing` -> `<dialog>` -> step/save -> close -> re-check). | **6–10 clicks, 1–2 view switches, 1 `<dialog>` if cutoff changes** |
| **5** | **Save an AI brainstorming output into reusable Context** | In `Writer AI` drawer -> Click `Save response to Scratchpad` -> Native `window.prompt('Scratchpad title:')` -> Saved as `writer_context_blocks` (`scratchpad`) -> To edit or include it in a preset, close/shrink AI drawer -> Switch to `Context Workspace` -> Click `Scratchpads` tab -> Find block -> Click pen icon -> Opens in `Item Content` tab. | **5+ clicks, 1 native `prompt()`, 1 drawer, 1 view switch** |
| **6** | **Edit a Context Block (outline/style) while chatting with AI** | Switch to `Context Workspace` -> Select tab -> Click pen icon on block -> `Item Content` tab replaces `Prompt Preview` -> Edit in bare `contenteditable` (`execCommand` bold/italic only, no Quill/Markdown) -> Click Save -> Switch back to `Prompt Preview` tab to check token budget -> Click `Copy context & open AI` -> Paste manually. | **6+ clicks, 2 canvas tab switches, 1 clipboard copy/paste** |
| **7** | **Create & share a Webnovel lifetime access code** | Switch to `Chapter Index` -> Click `Access & publishing` -> `<dialog>` opens -> Click `Generate code` -> Copy code from readonly input -> Close `<dialog>` -> Native `confirm()` if you forgot to copy -> Paste externally. | **4–5 clicks, 1 `<dialog>`, 1 potential `confirm()`** |
| **8** | **Test reader access for a chapter just published** | Click tiny hamburger icon (`#writer-main-menu-toggle`) in sidebar brand (or open `Access & publishing` -> click `Preview as reader`) -> `#modal-test-account` opens -> Select tier -> Click Save -> Open separate browser tab to `index.html` -> Reload reader tab. | **4–5 clicks, 1–2 modals, external tab switch** |

---

### 2.2 Structural UX Flaws a Ground-Up Rebuild Must Eliminate

1. **Three Disconnected Top-Level Views + Two Giant Overlays (`#dashboard`, `#editor`, `#context` + `#writer-ai-drawer` + `#summary-manager`):**
   - Authoring a serial chapter requires bouncing between *Index*, *Editor*, *Context*, *Summary Modal*, and *AI Drawer*. Context assembly, summarization, and AI chat are **writing-time tools**, yet they live in separate rooms from the manuscript.
2. **Manual Clipboard Tax Between Context Workspace and AI Chat:**
   - `ContextWorkspace` exists primarily to feed AI prompts, and `AIChat` lives right inside Writer—yet `AIChat.copyContextAndOpen()` literally copies Markdown to the OS clipboard and tells the user *"Paste it into chat when you are ready."* There is zero one-click context attachment or live context pill inside AI Chat.
3. **Modal-Blocked Side-by-Side Workflows (Chapter Notes & Summary Manager):**
   - `#chapter-note-drawer` is a centered `aria-modal="true"` dialog that hides the manuscript you are taking notes on. `#summary-manager` is a full-viewport backdrop that hides both the manuscript and Context Workspace. Both belong in a **non-blocking split pane / inspector** or integrated studio dock.
4. **Native Browser `prompt()` / `confirm()` Epidemic:**
   - `writer.html`, `writer-ai-chat.js`, and `writer-summary-manager.js` use **15+ blocking native `prompt()` and `confirm()` calls** (renaming presets, duplicating presets, creating/renaming/deleting AI threads, thread overflow menu `"Type R to rename or D to delete"`, unpublishing, deleting chapters/notes/blocks, accepting summaries, revoking codes). Native dialogs break dark-mode visual craft, cannot be styled, and block the entire browser tab.
5. **Two Different Rich Editors With Incompatible Capabilities:**
   - Chapters use **Quill 1.3.6** with custom blots, Markdown paste, and system-box tooling. Context Blocks and Chapter Notes use raw `<div contenteditable="true">` with deprecated `document.execCommand()` (`bold`, `italic`, `underline`, `ul`)—no Markdown paste, no scene breaks, no clean serialization. Summary Manager uses a plain `<textarea>`.
6. **Fragmented Access & Publishing Controls:**
   - Chapter access lives in **four** places: (1) Dashboard row inline `<select>` + `NSFW` button, (2) Editor right-rail settings cards, (3) `Access & publishing` `<dialog>` (cutoff, bulk NSFW, lifetime codes), and (4) Hamburger menu `TestAccount` modal—plus Rolling Access in `admin.html`.
7. **Fake `Cmd+K` Shortcut & Weak Keyboard Ergonomics:**
   - `Cmd+K` (`writer.html:3335`) just navigates to `#dashboard` and focuses `#dash-search` (or `#context-search`). There is no real command palette for jumping to chapters, toggling drawers, running `/scene`, exporting, or switching stories.
8. **Full-DOM `innerHTML` Re-renders & 7,787-Line Monolith Coupling:**
   - `Dashboard.render()`, `renderSidebarChapters()`, `ContextWorkspace.render()`, and `SummaryManager.render()` rebuild entire `innerHTML` trees on minor state changes, losing focus/scroll if not manually patched around. All HTML, CSS, state, and controllers sit in one 7,787-line file, making incremental UX polish brittle.

---

## Part 3: Non-Negotiable Preservation Checklist for the Rebuild

Any ground-up Studio rebuild targeting `writer.html` capabilities **must** preserve:
- [ ] **Save contract:** Unpublished autosave (1.5s) vs. Published explicit **Save Live Changes** (never autosaves).
- [ ] **Uncertain-write lock:** 30s `runWriterMutation` deadline -> `writer_save_uncertain` -> blocks all subsequent writes/autosaves/navigations until reload.
- [ ] **Single-flight & revision guards:** `saveInFlight` shared across draft/publish/tier/NSFW/bulk, `chapterCreateInFlight`, `editorTransitionInFlight`, `editRevision` checks on save ack, `AuthorSession.fetch` + `SiteStorage.author` account/site scoping, and `loadRevision` stale-response drops.
- [ ] **Full Quill system-message suite:** `SystemMessageBlot`, `SoftBreakBlot`, `SceneBreakBlot`, live caret bracket-source editing, persisted render/source toggle, `mergeAdjacentSystemMessageBlocks()`, selection combine/unwrap without `deleteText()`, start-of-block Backspace unwrap, red `sys-msg-caption` on links, AI Studio `html` fence unwrap on Markdown paste, `--` scene breaks, `chapter-images` upload with zero base64 fallback, and all 3 export formats + censorship presets.
- [ ] **Atomic & lifecycle-safe backend contracts:** `save_writer_context_preset` RPC, `writer_summary_details` Draft/Accept/Archive lifecycle + gap/overlap/stale warnings, `writer-openrouter-chat` + `writer-generate-summary` Edge Functions with Stop/abort, `access_keys` 2-word SHA-256 lifetime codes, Patreon HTML+MD Access List clipboard, and opt-in `TestAccount` RPCs.
