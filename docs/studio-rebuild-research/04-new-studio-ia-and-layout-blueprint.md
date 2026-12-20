# 04 — New Studio Information Architecture & Spatial Layout Blueprint

**Scope:** Ground-up Information Architecture, 2-Section Mode Model (`Writer` ↔ `Admin`), Hash Routing, Multi-Viewport Spatial Wireframes (`1440px`, `1024px`, `800px`, `390px`), Workflow Before/After Analysis, Live Database Ground Truth Mapping, and Neutral Obsidian Design Grammar for the unified `studio.html`.  
**Inputs:** `01-writer-capability-and-pain-audit.md`, `02-admin-capability-and-pain-audit.md`, `styles/studio.css`, and `.agents/skills/impeccable/reference/craft-floor.md`.  
**Explicit Exclusions:** Retired `admin.html` inline `Views.chapters` editor, plus all **0-row dead tables** (`maps`, `map_requests`, `map_request_items`, `lore_entries`, `lore_categories`, `timeline_events`, `timeline_event_characters`, `author_links`, `writer_nodes`, `writer_node_links`). Zero Tailwind CDN, zero FontAwesome, zero build step.

---

## 1. Live Database Ground Truth

Every label, count, tier, and workflow in the rebuilt Studio maps directly to active production tables:

- **Active Story:** *Resident Evil: The Dead Must Breed* (`mature_code_max_chapter = 91`)
- **Manuscripts:** `chapters` — **91 published**, **23 NSFW**, plus active drafts and `scratchpads` (**5** chapter notes).
- **Access Tiers (`reader_access_tiers`, 6 rows):** `Resident Evil` (rank 40), `Resident Nemesis` (rank 30), `Resident Tyrant` (rank 20), `Resident Licker` (rank 10), `Mature Access Pass` (rank 5, `webnovel-pass` excluded from chapter tier dropdowns), `Free` (rank 0).
- **Context & AI:** `writer_context_blocks` (**20** total: `writing_style` 6, `chapter_summary` 5, `scratchpad` 4, `long_summary` 3, `outline` 2), `writer_context_presets` (**2** presets / **12** items), `writer_test_account_tier_override` (**1**).
- **Media & Cast:** `media_posts` (**2** posts / **9** items), `character_gallery_images` (**63** under `Rebecca Chambers`), `characters` (**1**), `story_wallpapers` (**1**).
- **Readers, Access & Community:** `story_access_policies` (**1**), `profiles` (**795**), `user_entitlements` (**813**), `provider_connections` (**623**: 602 `patreon`, 21 `boosty_discord`), `entitlement_audit_log` (**1,407**), `access_keys` (**3**), `chapter_reactions` (**1,060**), `comments` (**71**).

---

## 2. Locked 2-Section Architecture (`Writer` ↔ `Admin`)

Rather than inventing an artificial Command Desk or bundling dead world-building tabs, the unified `studio.html` uses `styles/studio.css`'s exact collapsible obsidian rail (`64px` icon-only / `204px` expanded via `.rail-expanded`) with a **`Writer | Admin` mode switcher** directly below the `EA` monogram.

```text
┌───────┬──────────────────────────────────────────────────────────────────────┐
│  EA   │  Sticky View Header (68px) — Title, Inline Counts, Inspector, CTA    │
├───────┼──────────────────────────────────────────────────────────────────────┤
│Writer │                                                                      │
│Admin  │  Active Workspace Canvas                                             │
│───────│  (Full-width Table, 68ch Prose Editor, 2-Pane Context/AI/Summary,    │
│  Nav  │   Media Mosaic, or Admin Directory + 480px Slide-Over Dossier)       │
│  (6)  │                                                                      │
│───────│                                                                      │
│ Misc  │                                                                      │
└───────┴──────────────────────────────────────────────────────────────────────┘
```

### Design Guardrails (Anti-Slop Contract)
1. **No Command Desk / Bento Home:** Launching Studio opens directly into `Chapters` (`#/writer/chapters`), where 90% of daily serial work starts.
2. **No Hero-Metric Stat Grids:** Counts (`91 · 23 NSFW`, `795 profiles`, `63 images`) live quietly inline in headers or segmented tabs—never in big-number KPI cards.
3. **No Eyebrow Kickers or Nested Cards:** Headings stand on their own; borders and surfaces use one clean elevation step (`--bg: #111113`, `--surface: #18181b`, `--surface-raised: #222226`).
4. **No Permanent AI Sidebar in Editor:** The manuscript editor is a pure `68ch` writing surface (`Lora`, `#e4e4e7`, `1.8` line-height). `Context`, `AI Chat`, and `Summaries` are dedicated full-screen 2-pane views.
5. **No Blocking Modals for Routine Work:** `Access & publishing`, `Chapter Settings`, `Chapter Notes`, and `Reader Dossier` use docked inspectors (`380px`) or slide-over drawers (`480px`). Zero native `prompt()` or `confirm()`.

---

## 3. Hash Route Hierarchy (`#/...`)

| Hash Route | Mode | View | Primary Purpose |
|---|---|---|---|
| `#/writer/chapters` (default) | Writer | **Chapters** | Full-width 91+ chapter workspace, inline tier/NSFW, bulk `.studio-bulk` pill, `380px` Access & Publishing inspector. |
| `#/writer/editor` / `#/writer/editor/:id` | Writer | **Editor** | Pure `68ch` Quill manuscript editor, `36px` multi-chapter tab bar, obsidian formatting bar, System Box render/source, `Notes` / `Settings` inspector. |
| `#/writer/context` | Writer | **Context** | 2-pane Context Manager: `340px` block library (6 categories) + `1fr` `Prompt Preview` / `Assembly Order` / `Edit Item`, `32,000` token bar, preset popover, `Copy Prompt` split-button. |
| `#/writer/media` & `#/media` | Writer | **Media** | Existing `studio.html` Media-first Studio (`All Posts` mosaic, density switcher, organic masonry canvas, `Preview as`, Quick Look). |
| `#/writer/ai` | Writer | **AI Chat** | 2-pane Obsidian Deep Chat: `260px` story-scoped threads + `1fr` streaming chat, model/temp/max-tokens popover, `Save to Scratchpad`. |
| `#/writer/summaries` | Writer | **Summaries** | 2-pane Summary Manager: `280px` summary library + `1fr` `Short | Long` generator, chapter range selector, warnings, `Save Draft / Accept / Archive`. |
| `#/admin/readers` | Admin | **Readers** | Searchable directory of 795 profiles -> click row opens `480px` **Reader Dossier Slide-Over**. |
| `#/admin/access` | Admin | **Access & Rolling** | Segmented tabs: `Rolling Policy` (+ live chapter matrix & Recalculate), `Tiers & Mappings` (6 tiers + Patreon/Boosty), `Access Keys` (3 keys + grant). |
| `#/admin/stories` | Admin | **Stories** | Active story editor (*Resident Evil: The Dead Must Breed*), covers/backgrounds, `mature_code_max_chapter`, read-only repo appearance boundaries. |
| `#/admin/gallery` | Admin | **Gallery & Cast** | Segmented tabs: `Gallery (63)` (Rebecca Chambers masonry + Hidden Pool + NSFW tag), `Characters (1)`, `Wallpapers (1)`. |
| `#/admin/community` | Admin | **Community** | Reader comments (71, jump-to-Dossier + delete) and chapter reaction totals (1,060). |
| `#/admin/settings` | Admin | **Settings** | Read-only repo identity, `reader_behavior` toggles, Author Profile, raw `site_settings` JSON, `Export Legacy Local Drafts`. |

---

## 4. Detailed View Specifications & Spatial Wireframes

### 4.1 Writer Mode (6 Views + Misc Rail Tools)

#### 1. `Chapters` (`#/writer/chapters`)
```text
┌────┬───────────────────────────────────────────────────┬─────────────────────┐
│ EA │ Chapters  91 · 23 NSFW   [Access & publishing] [+ New chapter]          │
│────┼───────────────────────────────────────────────────┼─────────────────────┤
│ W|A│ [All | Published | Drafts | NSFW] [Search...] [⇅] │ ACCESS & PUBLISHING │
│ ☰* │ ───────────────────────────────────────────────── │ Webnovel Cutoff     │
│ ✎  │ ☐  91  Ch. 91: ...  [Live] [Resident Evil▾] [NSFW]│ [-] [91] [+] [Save] │
│ ▤  │ ☐  90  Ch. 90: ...  [Live] [Resident Evil▾] [ ]   │                     │
│ 🖼  │ ☐  89  Ch. 89: ...  [Live] [Resident Nem. ▾] [ ]   │ Lifetime Codes      │
│ ✦  │ ☐  88  Ch. 88: ...  [Live] [Resident Nem. ▾] [NSFW]│ Max uses [1] [Gen]  │
│ ◧  │                                                   │ •••••• (3 active)   │
│────│        [ .studio-bulk floating bottom pill ]      │                     │
│ Misc│   [N selected | Copy access list | NSFW | Tier]  │ [Test Account →]    │
└────┴───────────────────────────────────────────────────┴─────────────────────┘
```
- **Clean Charcoal Table:** Zero rainbow full-row tints. Tabular `Ch.`, title + note indicator, `Live`/`Draft` pill, click-to-change Tier popover badge, 1-click NSFW toggle pill, word count, updated date, subtle hover actions (`Copy link`, `Add note`, `Delete`).
- **Floating Bulk Pill (`.studio-bulk`):** Checking published rows slides up the exact bottom pill (`Copy access list`, `Mark NSFW`, `Clear NSFW`, `Set tier`, `Clear`).

#### 2. `Editor` (`#/writer/editor`)
```text
┌────┬───────────────────────────────────────────────────┬─────────────────────┐
│ EA │ ← [#91] [Chapter Title...]  Saved  [Export▾][Notes][Settings][Save live]│
│────┼───────────────────────────────────────────────────┼─────────────────────┤
│ W|A│ [Ch. 91 ×] [Ch. 90 ×] [+]                         │ CHAPTER NOTES (or   │
│ ☰  ├───────────────────────────────────────────────────┤ SETTINGS)           │
│ ✎* │ [B][I][U][H2][❝][Sys][👁][—][Clean][📷][Focus ⌘\] │ Title: [          ] │
│ ▤  │ ───────────────────────────────────────────────── │                     │
│ 🖼  │        68ch Lora Prose Column (#e4e4e7, 1.8)      │ Explicit [Save Note]│
│ ✦  │                                                   │ 142 words · 190 tok │
│ ◧  │        ┌─────────────────────────────────────┐    │                     │
│────│        │ Blue / Crimson System Message Box   │    │ (Toggles cleanly    │
│ Misc│        │ (Live caret bracket-source toggle)  │    │  with Settings)     │
└────┴───────────────────────────────────────────────────┴─────────────────────┘
```
- **Pure Writing Surface:** No permanent AI sidebar. Focus Mode (`Cmd+\`) collapses rail, tab bar, and inspector.
- **Sticky Save Safety:** Preserves Draft 1.5s autosave vs. Published explicit `Save live changes`, plus `Save unconfirmed` sticky lock banner if a 30s mutation times out.

##### Inline Chapter Media Post Widgets (`chapter-media-embed`)
Allows the author to drop any `media_posts` entry directly into a chapter (at **Chapter Start**, **Cursor**, or **Chapter End**) so it renders inside the chapter as an **Author-Note Media Window** with interactive images/videos, full caption text underneath, and live Like + Comments controls:
- **Storage Contract (UUID-Only, Fail-Closed):** Chapter HTML stores only `<div class="chapter-media-embed" data-media-post-id="<uuid>" contenteditable="false"></div>`—never baking expiring `studio-media` signed URLs or private captions into `chapters.content`. Unpublishing or re-gating the post in Studio immediately updates/redacts every chapter that embeds it.
- **Studio Editor UX:** `MediaPostEmbedBlot` (Quill `BlockEmbed`) + toolbar `Media Post ▾` picker (and `/media` slash command) with `Start / Cursor / End` placement, non-editable live preview card (`Move ↑/↓`, `Edit ↗`, `Remove ×`), and automatic stripping during word-count, Copy as Markdown/Plain/Rich, and Context Manager assembly.
- **Public Reader UX (`index.html`):** `textToBlocks()` parses `div.chapter-media-embed[data-media-post-id]` into `{ t: "media_post", postId }`; `renderBlocks()` renders the Author-Note Media Window styled with `--read-card`/`--read-border`/`--read-fg` across Dark, Light, Sepia, and Evil themes, complete with interactive slide/video switcher, per-item `blur_teaser`/`hard_lock` gating, full `Lora` caption underneath, live `toggle_media_post_like()` heart button, and `mp-comment-drawer` comment button. `scheduleMediaFeedRefresh()` extends to `route.name === "read"` so signed URLs renew automatically while reading.
- **Backend Note:** Hydrates directly from `get_media_post_feed()` for recent posts; an optional idempotent SQL RPC `get_media_posts_by_ids(p_ids uuid[])` is recommended in Run 2 so chapters embedding older posts (>40 ago) always hydrate fail-closed.

#### 3. `Context` (`#/writer/context`)
- **Sticky `68px` Header:** `Active Preset ▾` popover (Save / Save as / Rename / Duplicate / Delete), `Simple | Advanced` segmented pill, `+ New item`, and primary white **Copy Prompt** split-button (`Copy Markdown` + popover for `Plain Text`, `ChatGPT JSON`, `Download .md/.txt/.json`, `Copy & Open AI Chat`).
- **Left Pane (`340px`):** Search + category pills (`Writing Style (6)`, `Short Summaries (5)`, `Scratchpads (4)`, `Long Summaries (3)`, `Outlines (2)`, `Chapters (91)`) + `Select all / Clear` + selectable drag-reorder cards.
- **Right Pane (`1fr`):** `Prompt Preview` | `Assembly Order` | `Edit Item` segmented tabs with linear token-budget bar (`32,000`), per-section breakdown, drag-reorder, and rich block editor.

#### 4. `Media` (`#/writer/media` & `#/media`)
- Preserves `studio.html` Media-first Studio (`All Posts` mosaic with `media_posts` + `Gallery Sets`, density switcher, and opened-post organic masonry canvas with `Preview as`, Quick Look, marquee select, and `Post Details` inspector).

#### 5. `AI Chat` (`#/writer/ai`)
- Dedicated full-screen 2-pane view: left story-scoped threads (`260px`) + `New chat` | right Obsidian Deep Chat conversation, model/temp/max-tokens popover, `Copy response`, `Save input/response to Scratchpad`.

#### 6. `Summaries` (`#/writer/summaries`)
- Dedicated full-screen 2-pane view: left summary library (`280px`) + `New summary` | right `Short | Long` segmented pill, source chapter range selector, warnings, `Generate / Stop`, `Save Draft / Accept / Archive`.

#### Writer Misc Tools (Rail Footer / Popover)
- `Test Account` tier override (`writer_test_account_tier_override`), `Censorship Dictionary` (`None`, `lvl 1`, `lvl 2`, custom rules), `System-box render` preference, `Live Reader` link, `Collapse rail`.

---

### 4.2 Admin Mode (6 Active Views)

1. **`Readers` (`#/admin/readers`):** Searchable directory of 795 profiles -> click row opens `480px` **Reader Dossier Slide-Over** (Active Entitlements, Manual Grant/Revoke, Patreon + Boosty/Discord connections with `Look up Patreon tier` & `Recheck Patreon`, Key Redemptions, Audit Log).
2. **`Access & Rolling` (`#/admin/access`):** Segmented tabs: `Rolling Policy` (tier window rules + live chapter matrix + Recalculate), `Tiers & Mappings` (6 tiers + Patreon/Boosty role mappings), `Access Keys` (3 keys + manual grant).
3. **`Stories` (`#/admin/stories`):** Active story editor (*Resident Evil: The Dead Must Breed*), covers/backgrounds, `mature_code_max_chapter`, read-only repo-managed appearance boundaries.
4. **`Gallery & Cast` (`#/admin/gallery`):** Segmented tabs (`Gallery (63)` | `Characters (1)` | `Wallpapers (1)`): Tobto-style masonry grid for `Rebecca Chambers`, `Published | Hidden Pool` filter, NSFW tag toggle, multi-upload drop bar, tag autocomplete.
5. **`Community` (`#/admin/community`):** Reader comments (71, jump-to-Reader Dossier & delete) + chapter reaction totals (1,060).
6. **`Settings` (`#/admin/settings`):** Read-only repo identity, `reader_behavior` toggles, Author Profile, raw `site_settings` JSON, `Export Legacy Local Drafts`.

---

## 5. Responsive Breakpoints (`1440px`, `1024px`, `800px`, `390px`)

- **`1440px` (Desktop):** `64px` (or `204px` expanded) rail + full workspace + docked `380px` inspector or `480px` Reader Dossier slide-over.
- **`1024px` (Laptop):** `64px` collapsed rail; `340px` docked inspector or overlay drawer; 2-pane Context/AI/Summaries shrink left pane to `260px`.
- **`800px` (Tablet):** `64px` collapsed rail; inspectors (`Access & publishing`, `Notes`, `Settings`, `Reader Dossier`) slide over from the right edge so prose/tables keep full width.
- **`390px` (Mobile):** Rail converts to `58px` bottom navigation bar with `Writer | Admin` quick toggle in the `60px` top header; 2-pane views stack/toggle cleanly; tables condense secondary columns; zero horizontal overflow (`scrollWidth === innerWidth`).

---

## 6. Before-vs-After Workflow Gains

| Job-to-be-Done | Legacy (`writer.html` + `admin.html`) | Unified 2-Section Studio |
|---|---|---|
| **Manage 91 chapters, tiers & NSFW** | 4 split places (`Dashboard`, `Editor`, `AccessPanel`, `admin.html` Rolling) | Single `Chapters` workspace + `.studio-bulk` pill + docked `Access & publishing` inspector |
| **Write prose + edit Chapter Note** | Blocking `#chapter-note-drawer` modal covers manuscript | Pure `68ch` `Editor` + non-blocking side-by-side `Notes` inspector |
| **Assemble Context & copy to AI** | 3 view switches + manual clipboard + `prompt()` dialogs | Dedicated 2-pane `Context` manager with `32,000` token bar + `Copy & Open AI Chat` |
| **Troubleshoot a Patreon/Boosty reader** | 4 CRM sub-tabs + `limit(100)` blind spots + `Access Tools` | Search 795 profiles -> `480px` **Reader Dossier** with Entitlements, Connections, Keys & Audit |
| **Delete comment / moderate community** | Read-only `Views.community`, no delete button | `Community` view with jump-to-Dossier & inline 2-step Delete |
