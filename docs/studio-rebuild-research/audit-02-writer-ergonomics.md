# Audit 02 — Writer Ergonomics, Editorial Craft, Layout Proportions & Chrome Reduction

**Scope:** All 6 Writer views (`Chapters`, `Editor`, `Context`, `Media`, `AI Chat`, `Summaries`) across desktop (`01`–`08`) and mobile (`m01`–`m03`) baseline captures, audited against `docs/studio-rebuild-research/prototype/prototype.css`, `docs/studio-rebuild-research/prototype/prototype.js`, and `styles/studio.css`.

**Goal:** Elevate the Writer studio from a functional prototype with stacked chrome, flat spreadsheet tables, and box-heavy sidebars into a calm, cohesive, luxury editorial workspace where all 6 views share one disciplined elevation, proportion, and interaction standard.

---

## Executive Summary of Cross-View Issues

1. **Vertical Chrome Tax (especially `Editor` & mobile):** `Editor` (`03`, `m02`) stacks three separate top bands (`studio-header` + `editor-tab-bar` + `editor-toolbar-wrap`), consuming ~162px on desktop and ~290px on mobile (`m02`) before prose begins.
2. **Box-on-Box Visual Noise (`Context` & `Summaries`):** `Context` (`05`, `m03`) nests bordered category tiles inside a bordered sidebar above bordered item cards. `Summaries` (`08`) uses the same heavy bordered cards for an 8-item list.
3. **Asymmetric / Unanchored Right Panes (`AI Chat`, `Summaries`, `Media`):** `AI Chat` (`07`) and `Summaries` (`08`) left-align `max-width: 820px` content inside a wide fluid `.pane-right`, leaving ~300px+ of dead void on the right at 1440px. `Media` (`06`) leaves ~65% of the viewport empty with 2 placeholder-heavy cards.
4. **Low-Contrast Action Affordances (`Chapters`):** `.row-hover-actions` defaults to `opacity: 0.25`, making Copy / Note / Delete icons nearly invisible at rest, while mobile (`m01`) hides columns `n+4` and drops row actions altogether.

---

## 1. Chapters (`01-writer-chapters.png`, `02-writer-chapters-access.png`, `m01-chapters.png`)

### Baseline Diagnosis
- **Flat 15-row spreadsheet feel (`01`, `02`):** Drafts (`#93`, `#92`) and Live chapters (`#91`–`#79`) render in one undifferentiated `<tbody>` (`prototype.js` L662–719). Only a small gray `Draft` vs green `Live` `.status-pill` distinguishes unpublished work-in-progress from the live archive.
- **Awkward column gaps & misaligned numbers:** `.studio-table` has `width: 100%` with no `<colgroup>` or explicit column widths (`prototype.js` L811–824). At 1440px (`01`), `Title` stretches excessively while `Tier`, `NSFW`, `Words`, and `Updated` float with uneven gaps. `.col-num` cells (`Words`, `Updated`) are left-aligned rather than right-aligned.
- **Near-invisible row actions:** `.row-hover-actions` (`prototype.css` L682) sets `opacity: 0.25`, rendering Copy, Note, and Trash icons barely legible against `--elev-2` (`#171920`).
- **Disconnected filter bar & mobile stacking (`m01`):** `.filter-bar` sits outside `.table-shell` and wraps into 3 separate rows on 390px (`studio-seg`, full-width search, sort dropdown). Worse, `@media (max-width: 720px)` hides `.studio-table th:nth-child(n+4), td:nth-child(n+4)` (`prototype.css` L1436–1441), which completely removes row actions (`Actions` is column 9) on mobile.
- **Inspector squeeze (`02`):** Opening the `380px` `Access & publishing` inspector compresses the 9-column table so `#93` and `#92` titles wrap to 2 lines, and `Webnovel Cutoff · Resident Evil: The Dead Must Breed` wraps awkwardly inside the inspector.

### Actionable Upgrades
1. **Separate Drafts from Live Archive:**
   - When `chapterFilter === 'all'`, render a subtle group divider row (`Active Drafts · 2` / `Live Archive · 91`) or apply a `border-left: 2px solid var(--brand)` + `--elev-3` subtle row tint to unpublished draft rows so in-progress chapters are immediately scannable.
2. **Tighten Column Rhythm & Numeric Alignment:**
   - Add explicit column widths via `<colgroup>` / column classes: Checkbox `40px`, `Ch.` `56px`, `Title` `minmax(240px, 1fr)`, `Status` `84px`, `Tier` `176px`, `NSFW` `76px`, `Words` `84px`, `Updated` `116px`, `Actions` `108px`.
   - Set `text-align: right` on `Words` and `Updated` headers and cells (`font-variant-numeric: tabular-nums`).
   - Truncate overly long titles gracefully inside `.ch-title-cell` when the inspector is open (`min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;`) so rows stay a uniform `44px` height.
3. **Fix Resting Action Visibility & Mobile Actions:**
   - Raise `.row-hover-actions` resting opacity from `0.25` to `0.65` (brightening to `1` on `:hover` / `:focus-within`).
   - On `<= 720px`, render compact action buttons (or a `⋯` row menu) inside `.mobile-row-meta` so Copy / Note / Delete remain reachable on mobile.
4. **Cohesive Filter Toolbar:**
   - Dock `.filter-bar` visually with `.table-shell` (e.g., `margin-bottom: 10px` with matching `border-radius: 10px` controls), and on `<= 720px` place Search (`flex: 1`) + Sort (`flex: none`) on a single row beneath the filter segmented control.
5. **Crisp `Access & publishing` Inspector (`02`):**
   - Trim `.ws-split-inspector.has-inspector` inspector width from `380px` to `340px` so the table retains breathing room.
   - Shorten the cutoff heading to `Webnovel Cutoff` with the story title as muted subtext; align `Max uses` inline (`80px` input + `Generate code` button) and style the `Test Account Override` button as a clean footer utility row with a tier color dot.

---

## 2. Editor (`03-writer-editor.png`, `04-writer-editor-notes.png`, `m02-editor.png`)

### Baseline Diagnosis
- **3-band stacked top chrome (`03`, `m02`):**
  1. `.studio-header` (`<` | `91` | `Protocol Omega` | `Saved` | `Export ▾` | `Notes` | `Settings` | `Save live changes`) — wraps into **3 rows** on mobile (`m02-editor.png`).
  2. `.editor-tab-bar` (`36px` tall, `--chrome`).
  3. `.editor-toolbar-wrap` (`position: sticky; top: var(--header-height);` with a floating `.obsidian-toolbar` pill inside a `58px` full-width bar).
  - Total top chrome before prose: **~162px on desktop, ~290px on mobile**. Additionally, `.editor-toolbar-wrap` uses `top: var(--header-height)` (`prototype.css` L786), which ignores the `36px` `.editor-tab-bar` above it.
- **Disconnected Chapter `#` & Title:** Putting `#` (`editor-ch-capsule`) and `Title` (`editor-title-input`) inside `.studio-header` crowds the top bar and forces multi-row wrapping on narrow viewports (`m02`).
- **Flat System Box affordance (`03`, `04`):** `.sys-msg-box` (`prototype.css` L903–920) renders `[BIO-TELEMETRY: ...]` and `[WARNING: ...]` as plain uppercase strings inside bordered boxes, with no visual header, icon/tag, or interactive cue despite `.prose-footer-meta` advertising `Click System Box for source`.
- **Notes / Settings Inspector (`04`):** `.docked-inspector` (`380px`) has a full-width white `Save note` button that feels overly heavy for a secondary utility action, and switching between `Notes` and `Settings` requires clicking separate buttons in `.studio-header`.

### Actionable Upgrades
1. **Eliminate the 3-Band Stack — Fuse Toolbar into `.editor-sheet`:**
   - Remove `.editor-toolbar-wrap` completely. Dock `.obsidian-toolbar` directly inside the top edge of `.editor-sheet` as `.editor-sheet-toolbar` (`position: sticky; top: var(--header-height); border-bottom: 1px solid var(--line); background: var(--elev-2); border-radius: 14px 14px 0 0; padding: 8px 20px;`), turning the elevated paper sheet into a self-contained editorial instrument.
   - Make `.editor-tab-bar` a sleek `32px` strip (`padding: 0 var(--frame)`), or collapse inactive tabs cleanly on mobile into a compact chapter switcher pill.
2. **Integrate Chapter `#` & Title into the Sheet:**
   - Move `ed-ch-num` and `ed-ch-title` out of `.studio-header` and place them at the top of `.prose-column` inside `.editor-sheet` as an editorial header block (muted mono `CHAPTER 91` eyebrow + borderless display title input).
   - Keep `.studio-header` lean: `< Back` + compact chapter breadcrumb + `Saved` pill on the left; `Export ▾`, `Inspector` (or `Notes` / `Settings`), and `Save live changes` on the right. On mobile (`m02`), this stays cleanly within 1–2 compact rows.
3. **Refine System Box Craft:**
   - Add a `3px` left accent border (`border-left: 3px solid var(--sys-blue)` / `var(--sys-crimson)`), a subtle uppercase mono micro-label or `<>` source-toggle affordance on hover/focus (`Click for source`), and a crisp focus-within ring so System Boxes read as intentional, interactive telemetry modules.
4. **Polish Docked `Notes` / `Settings` Inspector (`04`):**
   - Add a `Notes | Settings` segmented toggle inside `.inspector-head` when the inspector is open so authors can flip between continuity notes and tier/NSFW settings in place.
   - Replace the full-width white `Save note` button with a compact right-aligned `Save note` button paired inline with `18 est. tokens · Dec 11, 2026`.

---

## 3. Context (`05-writer-context.png`, `m03-context.png`)

### Baseline Diagnosis
- **Left-pane wall-of-boxes (`05`, `m03`):** `.pane-left` (`340px`) stacks a bordered search input, a `2x3` grid of 6 bordered `.cat-pill` boxes, and a vertical list of bordered `.context-card-row` cards. Every item has its own `1px solid var(--line)` border and `--surface` fill, creating heavy visual clutter (especially on `m03`, where the entire screen is stacked boxes).
- **Disconnected Token Budget & Tabs (`05`):** `.token-budget-box` is a standalone card, `.studio-seg` (`Prompt Preview | Assembly Order (10) | Edit Item`) floats below it, and `<pre class="preview-pre">` sits below that.
- **Unexplained Token Bar Colors:** `.token-track` (`prototype.js` L1185–1200) renders gold (`.seg-style`), mint (`.seg-short`), coral (`.seg-long`), amber (`.seg-scratch`), and blue (`.seg-chapters`) segments, but **no legend** explains what each color means, and `outline` blocks have no segment color defined at all.

### Actionable Upgrades
1. **Replace `2x3` Bordered Grid with Calmer Source Navigation + Synced Color Dots:**
   - Replace `.cat-pills` (`grid-template-columns: repeat(2, 1fr)` of bordered boxes) with a clean, borderless 2-column or compact list nav where each category has a `7px` color dot synced directly to the Token Budget bar:
     - `Writing Style` (`#e9c66c` Gold)
     - `Short Summaries` (`#75e7c7` Mint)
     - `Long Summaries` (`#d98a5f` Coral)
     - `Scratchpads` (`#d4a373` Amber)
     - `Outlines` (`#a78bfa` Violet — add `.seg-outline` to `.token-track`)
     - `Chapters` (`#60a5fa` Blue)
   - Active category uses a subtle `--elev-3` pill fill without heavy outer borders.
2. **De-box `.context-card-row` Items:**
   - Remove the `1px solid var(--line)` card border and `--surface` background from resting `.context-card-row` items. Use clean hairline list rows (`padding: 7px 10px; border-radius: 8px;`) with a subtle `--elev-2` hover state and right-aligned mono token count (`30 tok`), increasing scannable density and eliminating the box-on-box feel on both desktop (`05`) and mobile (`m03`).
3. **Unify Right-Pane Token Budget + View Tabs Header:**
   - Merge `.token-budget-box` and the `Prompt Preview | Assembly Order (10) | Edit Item` tab bar into one unified `.context-stage-bar` card/header: top row shows `Token Budget` + `11,840 / 32,000 (37%)` + compact color-dot legend; middle is `.token-track`; bottom edge docks the view tabs cleanly.

---

## 4. Media (`06`), AI Chat (`07`), & Summaries (`08`)

### Media (`06-writer-media.png`)
- **Baseline Diagnosis:** With 2 posts, `.studio-card-grid` leaves ~65% of the viewport empty. Inside each card, `.mp-mosaic.layout-lead-2` renders flat dark boxes with centered monospace labels (`Medbay Flashlight`, `Cryo Pod 01`) and no aspect/type/NSFW indicators or hover states.
- **Upgrades:**
  - Add a subtle tonal gradient + corner micro-badge (`IMG` / `VID`, `NSFW` if flagged) inside `.mp-m-cell` so media mosaics read as visual thumbnails rather than wireframes.
  - Add a subtle hover lift (`border-color: var(--control-line)`) on `.studio-card`, and when `< 4` posts exist, render a clean dashed `+ New media post` ghost card in the grid to balance the layout and provide a direct creation affordance.
  - Align `.studio-tools.studio-library-tools` spacing/heights identically with `.filter-bar` in `Chapters`.

### AI Chat (`07-writer-ai.png`)
- **Baseline Diagnosis:**
  - `.two-pane-shell.narrow-left` (`270px`) shows 2 bare single-line thread titles at the top of an empty sidebar.
  - `.chat-stream` and `.chat-composer` (`max-width: 820px`) are left-aligned inside `.pane-right`, leaving a wide empty column on the right at 1440px and a large vertical void between the 2nd message and the bottom-pinned composer.
  - User and assistant `.chat-bubble` cards look nearly identical and both expose `Copy` + `Save to Scratchpad` (`prototype.js` L1384–1387).
- **Upgrades:**
  - Center `.chat-stream` and `.chat-composer` (`margin: 0 auto; width: min(100%, 780px);`) so the reading column feels balanced at 1440px.
  - Enrich `.thread-row` with a muted secondary line (model short name + message count, e.g. `gemma-4-31b · 2 msgs`).
  - Visually distinguish user prompts from model responses: keep user messages compact (`Copy` only, subtle `--elev-3` surface), and style assistant responses as clean editorial blocks with `Copy`, `Save to Scratchpad`, and `Insert in Editor`.

### Summaries (`08-writer-summaries.png`)
- **Baseline Diagnosis:**
  - Left pane (`270px`) renders 8 identical `.context-card-row` bordered boxes with no grouping between `Short` (5) and `Long` (3).
  - Right pane (`max-width: 820px`) is left-aligned with dead space on the right, and places a `Short | Long` switcher in the right pane even though the left list already shows both types.
- **Upgrades:**
  - Group the left sidebar into `Short Summaries (5)` and `Long Summaries (3)` using the same borderless list-row style as `Context`, with a small status dot (`accepted` green, `draft` amber, `archived` muted).
  - Center the right-pane column (`margin: 0 auto; width: min(100%, 780px);`) and replace the redundant `Short | Long` toggle with a clear `Generate` range bar (`Generate [Short ▾] for Ch. [88] – [91]`) above the `.warn-banner` and active summary card.

---

## Priority Implementation Checklist

1. **P0 — Editor Chrome Reduction (`prototype.css`, `prototype.js`):** Fuse `.obsidian-toolbar` into the top of `.editor-sheet`, move `#` + Title into `.prose-column`, and add `Notes | Settings` tab switching inside `.docked-inspector`.
2. **P0 — Chapters Table & Actions (`prototype.css`, `prototype.js`):** Add explicit column widths + right-aligned `.col-num`, separate Drafts vs Live rows, raise `.row-hover-actions` opacity to `0.65`, and expose row actions on mobile.
3. **P1 — Context & Summaries De-boxing (`prototype.css`, `prototype.js`):** Replace `2x3` bordered `.cat-pills` and bordered `.context-card-row` cards with borderless list rows + Token Budget color dots; unify the right-pane Token Budget + Tabs header.
4. **P1 — AI Chat, Summaries, & Media Proportions (`prototype.css`, `prototype.js`):** Center `780px` reading/editing columns in `AI Chat` and `Summaries`, differentiate user vs AI bubbles, and add visual polish + creation card balance in `Media`.
