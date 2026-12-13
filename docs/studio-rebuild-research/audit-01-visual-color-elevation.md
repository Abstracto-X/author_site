# Audit 01 — Visual, Color, Elevation, Typography & Brand Craft

**Owner:** `visual-director`  
**Scope:** Full visual/aesthetic audit of all 18 baseline screenshots (`01`–`14` desktop, `m01`–`m04` mobile) against `DESIGN.md`, `styles/studio.css`, `docs/studio-rebuild-research/prototype/prototype.css`, and `.agents/skills/impeccable/reference/craft-floor.md`.

---

## 1. Executive Diagnosis: Why the Prototype Still Feels Developer-Assembled

The current prototype (`prototype.css`) inherits `styles/studio.css`'s neutral charcoal skeleton and layers an `--elev-0`..`--elev-4` ramp on top, but three structural visual flaws keep it looking boxy, flat, and wireframe-like:

1. **Perceptually Flat Elevation Ramp (`--elev-1` vs `--elev-2`)**:  
   `--elev-1: #111216` (canvas) and `--elev-2: #171920` (panels) differ by only ~2.5% relative luminance. Because surfaces don't separate by tone, almost every container falls back to `1px solid var(--line)` or `1px solid var(--control-line)` to be visible.
2. **Nested 1px Border Clutter ("Box-Inside-a-Box")**:  
   Panels have 1px borders, cards inside panels have 1px borders, inputs/rows inside cards have 1px borders, and buttons inside rows have 1px borders—up to 4 concentric rounded rectangles (`02-writer-chapters-access.png`, `05-writer-context.png`, `07-writer-ai.png`, `08-writer-summaries.png`, `10-admin-access.png`, `13-admin-community.png`, `m03-context.png`). Furthermore, `.docked-inspector`, `.table-shell`, and `.editor-sheet` combine **both** a 1px border **and** a wide drop shadow ("ghost card" anti-pattern in `craft-floor.md`).
3. **Generic Monochrome Chrome & Unstyled Browser Surfaces**:  
   - The `EA` monogram and primary CTAs (`+ New chapter`, `Save live changes`, `Copy Prompt`, `Generate`, `Save story`) are stark `#ffffff` blocks with `#111113` text—reading like a default Next.js/Linear template rather than **EvilArchives** (`#e9c66c` editorial gold + warm obsidian).
   - Native checkboxes in `05-writer-context.png` and `m03-context.png` render in browser-default bright blue (`#3b82f6`).
   - Segmented controls (`All | Published | Drafts | NSFW`, `Simple | Advanced`, `Short | Long`, `Rolling Policy | Tiers & Mappings | Access Keys`) lack the sliding `.seg-thumb` pill from `styles/studio.css`, rendering as flat text links inside a bordered box.
   - Disabled/read-only inputs (`11-admin-stories.png`, `14-admin-settings.png`) use `opacity: 0.55`, dropping text contrast below WCAG AA 4.5:1.

---

## 2. Screenshot-by-Screenshot Visual Defect Map

| Screenshot | Specific Visual / Craft Defects Observed |
|---|---|
| `01-writer-chapters.png` | `All \| Published \| Drafts \| NSFW` segmented bar has no visible active pill background—`All` only looks slightly brighter white. Dates (`Dec 13, 2026`) use `JetBrains Mono` unnecessarily. Stark white `EA` badge & `+ New chapter` button lack EvilArchives warmth. |
| `02-writer-chapters-access.png` | `.docked-inspector` has both a 1px border and a heavy drop shadow, containing 3 stacked lifetime-code boxes each with its own 1px border and bordered `Copy` button. `Test Account Override` button at bottom sits as a wide, flat bordered bar. |
| `03-writer-editor.png` | `.editor-sheet` uses the exact same `--elev-2` (`#171920`) and 1px border as routine tables. `.editor-tab.is-active` has a 3-sided border with a gold bottom line that clashes with the tab bar's bottom border. `.prose-column h2` is set in `Manrope` instead of editorial serif. |
| `04-writer-editor-notes.png` | `.docked-inspector` `Note Title` and `Scratchpad` inputs are raised (`--elev-3` `#20232c`) inside an `--elev-2` panel instead of recessed, making inputs look like floating pills. |
| `05-writer-context.png` & `m03-context.png` | **Highest border density in the app.** 6 bordered category pills + 6 bordered item rows + browser-default blue checkboxes + bordered token budget card + un-pilled `Simple \| Advanced` and `Prompt Preview \| Assembly Order` bars + bordered `<pre>` block. On `m03-context.png`, this reads as stacked wireframes. |
| `06-writer-media.png` | Placeholder art cells (`Medbay Flashlight`, `Cryo Pod 01`) use `JetBrains Mono` centered text on flat `#141417` boxes, and the outer card has a 1px border around an inner 3-cell mosaic where each cell has no tonal separation from the card. |
| `07-writer-ai.png` | `.chat-composer` at bottom is a bordered box wrapping a `<textarea>` that *also* has a border/background mismatch. Message bubbles (`.chat-bubble`) look identical to generic bordered cards rather than an editorial dialogue stream. |
| `08-writer-summaries.png` | Left pane uses bordered cards for every list item instead of clean tonal/hairline rows. Right pane stacks a bordered `Source check` banner over a bordered editor card over a bordered textarea. `Short \| Long` toggle has no active thumb. |
| `09-admin-readers-dossier.png` & `m04-readers.png` | `Boosty` provider pill uses indigo/blue (`rgba(99, 102, 241, 0.14)` / `#93c5fd`), introducing an off-brand indigo hue. Dossier audit log rows use `.dossier-row` with full 4-sided 1px borders inside a bordered slide-over. |
| `10-admin-access.png` | Right panel (`Live Chapter Matrix`) renders 14 stacked `.dossier-row` boxes, each with a 4-sided 1px border + inner bordered tier badge, inside a bordered `.admin-panel`. |
| `11-admin-stories.png` | Two huge bordered `.admin-panel` cards with `opacity: 0.55` on `Theme Color` and `Loader Theme` read-only inputs—failing 4.5:1 contrast. |
| `12-admin-gallery.png` | `Published (56) \| Hidden Pool (7)` has no active pill thumb. Placeholder thumbs use `JetBrains Mono` labels. `NSFW` badge appears both on the thumbnail top-right *and* in the card footer, creating redundant red pill noise. |
| `13-admin-community.png` | `Reader Comments` and `Chapter Reaction Totals` each wrap bordered sub-cards inside a bordered `.admin-panel`. `142 reactions` is set in `JetBrains Mono` ("monospace as a costume"). |
| `14-admin-settings.png` | `Repo Identity (Read-only)` inputs (`EvilArchives`, `Dark Serial Fiction...`) are dim grey-on-grey (`opacity: 0.55`). `Export Legacy Local Drafts` button stretches full-width as a flat bordered bar. |
| `m01-chapters.png` & `m02-editor.png` | On `m02-editor.png`, the obsidian toolbar wraps onto 3 rows inside a 1px bordered box, and the header wraps into 3 stacked rows (`< 91 Protocol Omega` / `Saved` / `Export Notes Settings` / `Save live changes`). |

---

## 3. Concrete CSS Token Upgrades (Warm Obsidian & Editorial Gold)

Replace the flat slate ramp and generic white/indigo defaults in `.studio-host` with a **warm atmospheric obsidian** ramp (slight warm-charcoal undertone `#09090b` → `#26252b`, zero blue/purple cast) and **EvilArchives editorial gold** (`#e9c66c`), ensuring WCAG AA ≥ 4.5:1 across all text, muted labels, placeholders, and read-only fields.

### 3.1 Luminance Elevation & Surface Tokens

```css
.studio-host {
  color-scheme: dark;

  /* Typography */
  --ui: 'Manrope', system-ui, -apple-system, sans-serif;
  --prose: 'Lora', Georgia, serif;
  --serif: 'Cinzel', Georgia, serif;
  --mono: 'JetBrains Mono', ui-monospace, SFMono-Regular, monospace;

  /* 5-step Warm Atmospheric Obsidian Ramp (clear perceptual steps, zero purple/cyan) */
  --elev-0: #09090b;   /* Deepest chrome: rail, tab bar, recessed inputs */
  --elev-1: #101014;   /* Workspace canvas */
  --elev-2: #18181d;   /* Primary panels, tables, editor sheet */
  --elev-3: #212128;   /* Interactive cards, hover states, table headers */
  --elev-4: #2b2b34;   /* Active pills, popovers, tooltips, raised controls */

  --chrome: var(--elev-0);
  --bg: var(--elev-1);
  --surface: var(--elev-2);
  --surface-raised: var(--elev-3);
  --surface-elevated: var(--elev-4);

  /* Text Hierarchy (all >= 4.5:1 on --elev-1 and --elev-2) */
  --text: #f6f1e8;          /* Warm ivory ink (16.4:1 on --elev-1) */
  --text-soft: #d5d0c7;     /* Secondary copy (11.8:1 on --elev-1) */
  --muted: #9b978f;         /* Warm stone muted (6.3:1 on --elev-1, 5.4:1 on --elev-2) */
  --placeholder: #8a867e;   /* >= 4.7:1 on --elev-0 and --elev-1 */

  /* EvilArchives Brand Anchor (Editorial Gold + Crimson Restraint) */
  --brand: #e9c66c;
  --on-brand: #18140a;      /* 10.9:1 contrast on #e9c66c */
  --brand-soft: rgba(233, 198, 108, 0.12);
  --brand-border: rgba(233, 198, 108, 0.34);

  /* Primary CTA = Editorial Gold (replaces stark #ffffff Vercel-clone CTA) */
  --accent: var(--brand);
  --on-accent: var(--on-brand);
  --accent-hover: #f1d483;
  --accent-soft: var(--brand-soft);

  /* Semantic Status (calibrated for dark obsidian) */
  --good: #75e7c7;          /* EvilArchives archive mint (DESIGN.md positive) */
  --good-soft: rgba(117, 231, 199, 0.12);
  --warn: #f0b44c;
  --warn-soft: rgba(240, 180, 76, 0.13);
  --bad: #f07178;
  --bad-soft: rgba(240, 113, 120, 0.14);

  /* Borders & Specular Highlights (used sparingly — never stacked) */
  --line: rgba(246, 241, 232, 0.07);
  --control-line: rgba(246, 241, 232, 0.13);
  --inset-hi: inset 0 1px 0 rgba(255, 250, 240, 0.06);
  --inset-recess: inset 0 1px 2px rgba(0, 0, 0, 0.45);
  --shadow-float: 0 16px 40px rgba(0, 0, 0, 0.52);
}
```

### 3.2 Browser Surfaces & Native Controls (`craft-floor.md` compliance)

```css
.studio-host {
  accent-color: var(--brand);
  scrollbar-color: rgba(246, 241, 232, 0.16) transparent;
}
.studio-host :is(input, textarea) { caret-color: var(--brand); }
.studio-host ::selection {
  background: rgba(233, 198, 108, 0.28);
  color: var(--text);
}
.studio-host ::placeholder {
  color: var(--placeholder);
  opacity: 1;
}
.studio-host :is(a, button, input, select, textarea, [tabindex]):focus-visible {
  outline: 2px solid var(--brand);
  outline-offset: 2px;
}
```
*Why:* Eliminates browser-default blue checkboxes in Context (`05`, `m03`), sets the text caret and selection to editorial gold, and replaces harsh white focus outlines with `--brand`.

### 3.3 Story-World & Provider Pill Palette Discipline

- **Keep** `.sys-msg-box` blue (`#3b82f6` / `rgba(30, 58, 138, 0.24)`) and `.sys-msg-caption` crimson (`#ef4444` / `rgba(127, 29, 29, 0.26)`) inside the prose editor—these are diegetic Resident Evil terminal/warning boxes.
- **Fix** `.provider-pill[data-provider="boosty_discord"]`: replace indigo `rgba(99, 102, 241, 0.14)` / `#93c5fd` with warm amber-copper (`color: #f0b44c; background: rgba(240, 180, 76, 0.12); border-color: rgba(240, 180, 76, 0.30);`) so it harmonizes with Patreon's muted rose (`#fda4af` / `rgba(244, 63, 94, 0.12)`) and never triggers `ai-color-palette` neon-indigo flags.
- **Fix** `.token-seg.seg-chapters`: replace `#60a5fa` with `#a8a29e` (warm stone) or `#8b9bb4` (muted slate) so the Token Budget bar stays within the obsidian/gold/mint/terracotta family.

---

## 4. Luminance-First Separation & Border Restraint Rules

Follow `craft-floor.md`: **"Declare elevation once, border or shadow."**

1. **Primary Panels (`.admin-panel`, `.table-shell`, `.docked-inspector`)**:
   - Use **surface luminance (`--elev-2`) + top specular (`--inset-hi`)** with `border: 1px solid var(--line)` (7% opacity, barely-there edge) and **NO** wide drop shadow on docked panels.
   - Reserve `--shadow-float` (`0 16px 40px rgba(0,0,0,0.52)`) **exclusively** for floating overlays: `.studio-dossier`, `.studio-popover`, `.studio-notice`, and hover tooltips.
2. **List Rows Inside Panels (`.dossier-row`, `.context-card-row`, `Live Chapter Matrix` rows, `Community` comments/reactions, `Summaries` left list)**:
   - **Remove 4-sided borders (`border: 1px solid var(--line)`)** from repeated rows inside a container.
   - Instead, use **tonal background (`--elev-3` on hover/active, transparent or subtle `--elev-1` by default)** separated by a single `border-bottom: 1px solid var(--line)` (last-child `border-bottom: 0`), or `gap: 2px` with subtle `--elev-3` surface blocks and `border: 0`.
   - This single change eliminates 70%+ of the wireframe clutter in `02`, `05`, `08`, `09`, `10`, `13`, and `m03`.
3. **Recessed Form Inputs (`.studio-input`, `.studio-select`, `.studio-textarea`)**:
   - Flip inputs from raised `--elev-3` to **recessed `--elev-0` (`#09090b`)** with `box-shadow: var(--inset-recess)` and `border: 1px solid var(--line)`. On focus: `border-color: var(--brand-border); background: #0c0c10;`.
   - **Disabled / Read-only inputs** (`11-admin-stories.png`, `14-admin-settings.png`): Remove `opacity: 0.55`. Use `background: rgba(9, 9, 11, 0.55); border-style: dashed; border-color: var(--line); color: var(--muted);`—maintaining **5.4:1+ WCAG AA contrast** while clearly signaling read-only state.
4. **AI Chat Composer (`07-writer-ai.png`)**:
   - Remove the inner `<textarea>` border completely inside `.chat-composer` (`border: 0; background: transparent; box-shadow: none; padding: 4px 6px;`), letting `.chat-composer` (`--elev-2`, `1px solid var(--control-line)`, `:focus-within` → `var(--brand-border)`) act as the single unified frame.
5. **Manuscript Editor Sheet (`03-writer-editor.png`)**:
   - Give `.editor-sheet` a dedicated editorial reading surface (`background: #15151a; box-shadow: var(--inset-hi), 0 20px 50px rgba(0, 0, 0, 0.45); border: 1px solid rgba(246, 241, 232, 0.09);`) so the manuscript feels like a weighted sheet of dark archival paper above the `--elev-1` (`#101014`) desk.

---

## 5. Typography Rhythm & Brand Taste

1. **EvilArchives Monogram & Writer/Admin Distinction**:
   - `.monogram-mark`: Use `font: 700 15px/1 var(--serif);` (`Cinzel`), `background: linear-gradient(145deg, #f1d483, #d4a84f); color: #18140a;` (or in Writer mode: obsidian `--elev-3` badge with `--brand` `Cinzel` `EA` monogram and `1px solid var(--brand-border)`).
   - **Admin Mode Atmospheric Distinction**: Instead of only a 1px gold header line, apply a subtle top-edge warm gold wash on `.studio-host.mode-admin .studio-header`:
     ```css
     .studio-host.mode-admin .studio-header {
       background: linear-gradient(180deg, rgba(233, 198, 108, 0.065) 0%, rgba(16, 16, 20, 0.90) 100%);
       border-bottom-color: rgba(233, 198, 108, 0.24);
     }
     ```
2. **Clear Type Scale & Tracking**:
   - **Page `<h1>`**: `font: 600 clamp(19px, 1.8vw, 24px)/1.2 var(--ui); letter-spacing: -0.025em;` (gives clear dominance over `15px` panel `h2`s).
   - **Panel `<h2>`**: `font: 600 14.5px/1.3 var(--ui); letter-spacing: -0.015em; color: var(--text);`
   - **Section `<h3>` / Field Labels**: `font: 600 11.5px/1.3 var(--ui); letter-spacing: 0.01em; color: var(--muted);`
   - **Prose `<h2>` inside `.prose-column`**: Switch from `var(--ui)` to `font: 600 23px/1.3 var(--prose); letter-spacing: -0.015em;` (`Lora`) so chapter subheadings belong to the fiction, not the toolbar.
3. **Stop Overusing Monospace**:
   - Keep `JetBrains Mono` (`var(--mono)`) strictly for **code/JSON, UUIDs, access keys, token counts, chapter numbers, and word counts** (`font-variant-numeric: tabular-nums`).
   - Switch **dates** (`Dec 13, 2026`), **reaction totals** (`142 reactions`), and **gallery placeholder captions** back to `var(--ui)` (`Manrope`) with `font-variant-numeric: tabular-nums`.

---

## 6. Component Craft Floor Upgrades

1. **Primary & Secondary Buttons (`.btn`)**:
   - `.btn.story` (Primary CTA): Warm editorial gold `background: var(--brand); border-color: var(--brand); color: var(--on-brand); box-shadow: inset 0 1px 0 rgba(255,255,255,0.35), 0 2px 10px rgba(233, 198, 108, 0.18);` with hover `#f1d483`.
   - `.btn.ghost`: `background: var(--elev-2); border-color: var(--line); color: var(--text-soft);` with hover `background: var(--elev-3); border-color: var(--control-line); color: var(--text);`.
2. **Segmented Controls (`.studio-seg` / `.seg-thumb`)**:
   - Restore the `styles/studio.css` sliding `.seg-thumb` (`background: var(--elev-4); box-shadow: var(--inset-hi), 0 1px 4px rgba(0,0,0,0.4);`) across **all** segmented bars: Chapters filter (`All | Published | Drafts | NSFW`), Context mode (`Simple | Advanced`) & preview tabs (`Prompt Preview | Assembly Order | Edit Item`), Summaries (`Short | Long`), Access (`Rolling Policy | Tiers & Mappings | Access Keys`), and Gallery (`Gallery | Characters | Wallpapers`, `Published | Hidden Pool`).
   - Ensure active button text is `var(--text)` (`#f6f1e8`) and inactive is `var(--muted)` (`#9b978f`), never relying on color-only or un-backed text.
3. **Editor Tab Bar (`.editor-tab.is-active`)**:
   - Replace the 3-sided border + yellow bottom line with a clean elevated pill/tab: `background: var(--elev-2); border-color: var(--control-line); color: var(--text); box-shadow: var(--inset-hi);` and a subtle `6px` gold dot indicator (`background: var(--brand)`) next to the active tab title.
4. **Popovers & Dossier Slide-Over**:
   - `.studio-popover`: `background: var(--elev-4); border: 1px solid var(--control-line); box-shadow: var(--inset-hi), var(--shadow-float); border-radius: 11px;`
   - `.studio-dossier`: `background: var(--elev-2); border-left: 1px solid var(--control-line); box-shadow: -24px 0 64px rgba(0, 0, 0, 0.72);` (single elevation declaration, zero nested row borders inside `.dossier-body`).

---

## 7. Top 5 High-Impact Visual Wins for Implementation

1. **Swap the flat slate ramp & white CTAs for Warm Obsidian (`#09090b`→`#2b2b34`) + Editorial Gold (`#e9c66c`)** on primary buttons, `Cinzel` `EA` monogram, focus rings, carets, selections, and checkboxes.
2. **Strip 4-sided 1px borders off all repeated list rows** (Context items, Access chapter matrix, Dossier audit logs, Community comments/reactions, Summaries list) in favor of `--elev-3` tonal blocks or hairline dividers.
3. **Recess all form inputs to `--elev-0` with `--inset-recess`** and fix disabled/read-only input contrast (remove `opacity: 0.55`).
4. **Restore `.seg-thumb` pill backing** on every segmented filter/tab bar so active states are unmistakable at a glance.
5. **Enforce single-declaration elevation** (remove drop shadows from bordered docked panels/tables; reserve `--shadow-float` for popovers, toasts, and the slide-over dossier).
