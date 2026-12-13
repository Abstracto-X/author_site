# Audit 03 — Admin Operator Console Craft, Density, Micro-Details & Cross-App Consistency

**Scope:** Admin views (`#admin/readers`, `#admin/access`, `#admin/stories`, `#admin/gallery`, `#admin/community`, `#admin/settings`), Slide-Over Dossier (`#studio-dossier`), micro-detail tokens, and `390px` mobile ergonomics.
**Inspected Sources:**
- Baseline screenshots: `09-admin-readers-dossier.png` through `14-admin-settings.png`, `m01-chapters.png` through `m04-readers.png`
- Prototype implementation: `docs/studio-rebuild-research/prototype/prototype.js` (L1480–1974), `docs/studio-rebuild-research/prototype/prototype.css`, and base `styles/studio.css`

---

## Executive Summary

The Admin prototype establishes a solid obsidian palette (`--elev-0` through `--elev-4`) and gold mode accent (`--brand: #e9c66c`), but currently reads like a **wireframe form/list wrapper** rather than a high-craft operator console:

1. **Critical Mobile Navigation Trap:** Only `renderReadersView()` (`prototype.js:1492`) renders `.header-mobile-mode` (`Writer` switcher). On `≤ 720px` viewports where `.rail-mode-switch` is hidden (`prototype.css:1407`), an operator on Access, Stories, Gallery, Community, or Settings has **no way to switch back to Writer mode**.
2. **Broken Color Coding in Live Chapter Matrix (`10`):** `renderAdminAccessView()` (`prototype.js:1586`) renders `.tier-badge-btn` without `data-tier="..."` or `.tier-dot`, turning all 14 matrix rows flat grey instead of tier-coded.
3. **Dossier Scope Confusion & Border Soup (`09`):** `Provider Connections (602 Patreon · 21 Boosty)` displays **global** site totals inside a **single reader's** dossier (`prototype.js:1913`), while nested `.dossier-row` boxes inside `.inspector-section` create repetitive border soup.
4. **Bare Form & Placeholder Density (`11`–`14`):** Stories lacks cover/background visual previews, Gallery triples up on `NSFW` indicators while blurring placeholder text into an unreadable smudge, Community lacks reader avatars/chapter pills/reaction bars, and Settings mixes read-only repo config with raw JSON without visual hierarchy.
5. **Radius & Button Hierarchy Drift:** 8+ inconsistent border radii (`4px` to `16px` + `999px`) and overuse of solid-white `.btn.story` for secondary inline actions (`Grant`, `Recalculate Now`) dilute primary CTAs.

---

## 1. Readers & Dossier (`09-admin-readers-dossier.png`, `m04-readers.png`)

### Current Gaps
- **Wide Empty-Gap Table (`prototype.js:1507–1536`):** `Reader` (`<strong>display_name</strong>`) and `Username` (`@username`) occupy separate columns, leaving wide horizontal dead space on desktop and forcing awkward 3-line pill wrapping on `390px` mobile (`m04` rows for Jill Valentine and Claire Redfield).
- **Missing Quick Filters (`prototype.js:1498–1504`):** `.filter-bar` only has `#reader-search` (`width: 320px`) and a static helper sentence. Filtering 795 profiles by provider (`Patreon 602` / `Boosty 21` / `Unlinked`) or tier requires manual text search.
- **No Active-Row Selection State:** Clicking a row opens `#studio-dossier`, but the underlying table row does not receive `.is-selected` (`prototype.css:502`), breaking spatial context.
- **Flat Dossier Header (`prototype.js:1880–1886`):** Plain `<h2>` + truncated UUID text with no avatar, no effective-tier hero badge, and no click-to-copy UUID affordance.
- **Border Soup & Mis-scoped Copy (`prototype.js:1888–1932`):**
  - Every item in Entitlements, Provider Connections, Key Redemptions, and Audit Log uses `.dossier-row` (`background: var(--bg); border: 1px solid var(--line)`), creating boxes-inside-boxes.
  - `Provider Connections (602 Patreon · 21 Boosty)` (`L1913`) and `Audit Log (1,407 total)` (`L1929`) show **global** counts inside an **individual** reader's drawer.
  - `Grant` uses `.btn.story` (bright white primary CTA), visually overpowering `Revoke` and the drawer header.

### Actionable Upgrades
1. **Stacked Identity Column:** Merge `Reader` and `Username` into one `Reader` column:
   - `30px` circular initials avatar (`LK`, `JV`, `AW`, `CR`, `BB`) with subtle tier-tinted border (`1px solid`),
   - Stacked `display_name` (`font-weight: 600`) over `@username` (`font: 500 11.5px var(--mono); color: var(--muted)`).
   - Add `.is-selected` to the active row while `#studio-dossier` is open, plus a subtle right-aligned chevron (`›`) column.
2. **Provider & Tier Filter Pills:** Add a compact segmented filter (`All`, `Patreon`, `Boosty`, `None`) and a tier filter popover in `.filter-bar` beside `#reader-search`.
3. **Elevated Dossier Hero Header:**
   - `40px` initials avatar + `display_name` + **Effective Tier hero badge** (`.tier-badge-btn[data-tier="..."]`) + `@username` + copyable UUID chip (`8a1f02b4…` with copy icon).
4. **De-boxed Dossier Sections:**
   - **Entitlements:** Keep carded rows for active entitlements (with calm outlined/danger-ghost `Revoke`), separated by a `1px` hairline from the inline `+ Grant entitlement` row (using a gold-tinted `.btn.gold` or `.btn.ghost` instead of solid white `.btn.story`).
   - **Provider Diagnostics:** Rename heading to `Provider Connection` (drop global `602/21` counts). Stack provider pill + live status indicator on top, with `Look up Patreon tier` and `Recheck Patreon` in a full-width 2-column action row below.
   - **Audit Timeline:** Replace bordered `.dossier-row` cards with a **vertical timeline rail** (`2px` left line, `6px` node dot, timestamp in `var(--mono)`, message in `var(--text-soft)`). Show per-reader event count (`2 events`) rather than global `1,407 total`.

---

## 2. Access & Rolling (`10-admin-access.png`)

### Current Gaps
- **Bare Rolling Inputs (`prototype.js:1566–1578`):** `Tier Window Rules` renders 4 full-width number inputs (`40`, `30`, `20`, `10`) stacked over empty space with a bright white `Recalculate Now` button. There is no visual representation of how the windows overlap or what chapter range each tier covers.
- **Unstyled Matrix Badges (`prototype.js:1580–1589`):** `Live Chapter Matrix (Ch. 91 → 78)` renders `.tier-badge-btn` **without** `data-tier` or `.tier-dot`, so all 14 chapters show identical grey pills (`Resident Evil · NSFW`, `Resident Nemesis`, `Resident Tyrant`).
- **Tiers & Mappings (`prototype.js:1593–1613`) & Access Keys (`prototype.js:1614–1636`):**
  - Tiers table uses plain bold text instead of tier-colored badges and shows bare `—` for unmapped IDs.
  - Access Keys table has no `+ Generate Key` CTA, renders `Tier` as plain text, and shows `3 / 10` uses without a visual utilization bar.

### Actionable Upgrades
1. **Visual Tier-Window Bars:**
   - Pair each tier rule with a compact numeric input (`76px`, `var(--mono)`) on the right and a **proportional horizontal coverage bar** below using each tier's signature color (`#e06c75`, `#d98a5f`, `#e9c66c`, `#75e7c7`), annotated with computed coverage (`Ch. 52 → 91 · 44% of published`).
   - Demote `Recalculate Now` from solid white `.btn.story` to a secondary/gold action, paired with a `Last calculated` timestamp.
2. **Color-Coded Live Chapter Matrix:**
   - Pass `data-tier="${esc(tier.slug)}"` and `<span class="tier-dot"></span>` to every `.tier-badge-btn` in the matrix.
   - Split `NSFW` out into its own compact `.nsfw-pill` (`var(--bad-soft)`) so tier colors remain pure.
   - Format `Ch. 91` in a fixed-width `var(--mono)` prefix and add subtle tier-window boundary headers (`Resident Evil Window`, `Resident Nemesis Window`).
3. **Tiers & Keys Polish:**
   - In **Tiers & Mappings**, render `Tier Name` with `.tier-badge-btn[data-tier="..."]` and style `Patreon Tier ID` / `Boosty Discord Role` as copyable monospace chips (muted `Unmapped` pill when empty).
   - In **Access Keys**, add `+ Generate Key` in `.studio-actions` or `.filter-bar`, render `Tier` with `.tier-badge-btn`, and add a `4px` inline usage bar under `3 / 10`.

---

## 3. Stories (`11`), Gallery & Cast (`12`), Community (`13`), Settings (`14`)

### Stories (`11-admin-stories.png`, `prototype.js:1642–1680`)
- **Current Gap:** Two plain form cards with text-only bucket paths (`covers/re-dead-must-breed-cover.webp`, `backgrounds/arklay-lab-bg.webp`) and disabled inputs for `Theme Color` (`#b91c1c`) and `Loader Theme` (`umbrella-biohazard`).
- **Upgrades:**
  - Add a **Cover (`2:3`) + Background (`16:9`) visual preview strip** inside `Media & Repo-Managed Appearance` above the path inputs.
  - Replace disabled `<input>` boxes for `Theme Color` and `Loader Theme` with **read-only repo-lock chips**: a `#b91c1c` color swatch chip + `umbrella-biohazard` monospace badge tagged `Repo-managed`.
  - Add inline context on `Webnovel Mature Cutoff` (e.g., `91 / 91 published chapters`).

### Gallery & Cast (`12-admin-gallery.png`, `prototype.js:1683–1766`)
- **Current Gap:**
  - Tiles render dark placeholder boxes with centered monospace text; `.gallery-thumb-art.is-nsfw` blurs the text itself (`filter: blur(8px)`), looking muddy rather than intentionally veiled.
  - **Triple NSFW redundancy:** `NSFW` appears as `.gallery-nsfw-flag` (top-right), inside `tags` text (`Rebecca Chambers, NEST, NSFW`), and as `.nsfw-toggle-pill` in the footer.
  - **Uneven Footer Height:** Tag wrapping (`Arklay` wrapping to line 2 on `#01/#02/#04/#05` while `#03` stays 1 line) misaligns footer controls across the grid.
- **Upgrades:**
  - Replace `filter: blur(8px)` on text with a clean **frosted NSFW veil** (`backdrop-filter: blur(6px)` + subtle eye-off icon), and remove the duplicate top-right `.gallery-nsfw-flag` when the footer `.nsfw-toggle-pill` is already visible.
  - Add a **hover/focus action scrim** (`Preview`, `Hide/Publish`) on `.gallery-thumb` and an index/format chip (`#01 · WEBP`).
  - Enforce single-line tag truncation (`text-overflow: ellipsis; white-space: nowrap`) so all tile footers align horizontally.
  - Pair **Characters** (`L1743`) with a `3:4` portrait preview card, and **Wallpapers** (`L1753`) with `16:9` thumbnail previews + `Active` badge.

### Community (`13-admin-community.png`, `prototype.js:1769–1822`)
- **Current Gap:** Comments use generic `.dossier-row` boxes with raw `Leon Kennedy on Ch. 91 · 2h ago` text; `Chapter Reaction Totals` is a flat 4-row list with no visual scale.
- **Upgrades:**
  - **Comment Cards:** Add `28px` reader initials avatar, a styled `Ch. 91` mono pill, relative timestamp, and compact action cluster (`Dossier` + `Delete` icon/button with inline confirm). Add a chapter filter dropdown (`All chapters`) above the list.
  - **Reaction Totals:** Add a **proportional horizontal bar** (`height: 4px`, subtle `--brand` fill) scaled to the top chapter (`164` = 100%) so engagement spikes are immediately scannable.

### Settings (`14-admin-settings.png`, `prototype.js:1825–1860`)
- **Current Gap:** `Repo Identity` + `Reader Behavior` share one panel, while `Author Profile` + `Raw site_settings JSON` + `Export Legacy Local Drafts` share the other, with no visual separation between read-only, editable, and raw/utility controls.
- **Upgrades:**
  - Render `Repo Identity` as clean read-only key-value rows with a `Repo-managed` badge (instead of disabled inputs).
  - Visually separate `Raw site_settings JSON` + `Export Legacy Local Drafts` into an **Advanced / Diagnostics** sub-card (`background: var(--elev-1); border-top: 1px solid var(--line)`) with a `Valid JSON` status indicator and `Format` / `Copy` micro-actions.

---

## 4. Micro-Details, Cross-App Consistency & Mobile (`m01`–`m04`)

### Micro-Detail Mismatches
1. **Border Radius Drift (`prototype.css` & `styles/studio.css`):**
   - Currently 8+ radii coexist: `4px`, `6px` (`.note-indicator`), `7px` (`.tier-badge-btn`, `.icon-btn`, `.rail-mode-switch button`), `8px` (`.btn.sm`), `9px` (`.btn`, `.search-input-wrap input`, `.dossier-row`), `10px` (`.rail-mode-switch`, `.studio-seg`), `12px` (`.table-shell`, `.gallery-tile`), `14px` (`.admin-panel`), `16px`, and `999px` (`.status-pill`, `.provider-pill`).
   - **Standardize to a 4-step scale:** `6px` (micro-badges/tags), `8px` (buttons, inputs, segmented thumbs), `12px` (tables, cards, panels, modals), `999px` (semantic status/provider/NSFW pills). Note: `.tier-badge-btn` (`7px`) sits directly beside `.provider-pill` (`999px`) in `09`/`m04`; align `.tier-badge-btn` to `999px` or `6px` consistently.
2. **Primary CTA Overuse:** `.btn.story` (solid `#ffffff`) is used on inline panel actions (`Grant` in `09`, `Recalculate Now` in `10`) as well as page-level `Save` buttons. Reserve solid white `.btn.story` for **one primary header CTA per view**; use `.btn.gold` or `.btn.ghost` for secondary/panel actions.
3. **Missing `:focus-visible` Rings:** `.search-input-wrap input:focus` (`prototype.css:453`) sets `outline: none` without a `:focus-visible` ring; `.tier-badge-btn`, `.nsfw-toggle-pill`, `.icon-btn`, and clickable `tr[data-action="open-reader-dossier"]` lack keyboard focus indicators.

### Mobile `390px` Ergonomics (`m01`–`m04`, `@media (max-width: 720px)`)
1. **Mobile Mode-Switch Trap (Critical):**
   - `.rail-mode-switch` is hidden at `≤ 720px` (`prototype.css:1407`), but `.header-mobile-mode` is **only** rendered in `renderReadersView()` (`prototype.js:1492`).
   - **Fix:** Render `.header-mobile-mode` (`Writer` / `Admin`) in **all** Writer and Admin headers (or place a compact mode toggle inside the bottom nav / app monogram menu) so mobile operators are never stranded.
2. **Header & Toolbar Vertical Bloat (`m01`, `m02`, `m03`):**
   - `m01` (`Chapters`): Header + segmented filter + search + sort consume ~310px before row 1. Combine search + sort on one row and tighten header padding.
   - `m02` (`Editor`): Header wraps into 3 rows (~180px) and the formatting toolbar wraps into 3 rows, leaving < 40% viewport for prose. **Fix:** Collapse `Export`, `Notes`, `Settings` into a single `⋯` overflow menu on `≤ 720px`, and make `.editor-toolbar` a single horizontally scrollable strip (`flex-wrap: nowrap; overflow-x: auto`).
   - `m03` (`Context`): Header wraps into 3 rows with `Copy Prompt ▾` orphaned on row 3. Place `+ New item` and `Copy Prompt ▾` on a balanced 2-column action row.
3. **Readers Table Wrapping (`m04`):**
   - At `≤ 720px`, `.readers-table` hides columns `3+` (`prototype.css:1438`), keeping `Reader` and `Username` side-by-side. This squeezes `Reader` and causes `Jill Valentine` and `Claire Redfield` badges to wrap onto 3 lines while `Leon` and `Ada` stay on 2 lines.
   - **Fix:** Adopting the **stacked identity cell** (`Name` + `@username` in column 1) and hiding `Username` on mobile gives rows full `358px` width so every row stays a uniform 2-line height.
4. **Touch Targets (`≤ 720px`):** `.btn.sm`, `.studio-seg button`, and `.tier-badge-btn` (`28px–32px`) fall short of `44px` minimum tap targets on touch screens; bump interactive row/button min-height to `40px–44px` inside `@media (max-width: 720px)`.
