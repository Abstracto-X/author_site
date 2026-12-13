# Best-in-Class UX & Information Architecture Research (2025–2026)

> **Scope:** External UX/IA benchmark and first-principles architectural recommendations for rebuilding EvilArchives' authoring + creator-ops studio.  
> **Grounded in:** `PRODUCT.md`, `DESIGN.md`, and `styles/studio.css` (Neutral Obsidian `#111113` / `#0c0c0d` / `#18181b` / `#ffffff` CTA / `#a3e635` live status; plain browser HTML/CSS/JS with zero build step; Supabase source of truth; dual-priority serial fiction + artwork + supporter-gated archive).

---

## 1. Executive Summary

To reach a 9–10/10 bar without introducing a frontend framework or build step, the rebuilt Studio must fuse four proven 2025–2026 interface paradigms into a single **Neutral Obsidian** shell:

1. **Manuscript Editor:** Adopt an **Adaptive Split Workbench** (default 2-pane: clean prose canvas + collapsible right Context/AI/Notes/System-Box inspector, with an optional left chapter/scene drawer and a `1-keystroke` Zen Focus Mode). Pure Zen Editorial starves power serial-fiction workflows; a permanent 3-pane IDE crowds prose and creates visual noise.
2. **Information Architecture ($\le 2$ levels):** Separate **Story-Scoped Work** from **Global Creator Ops** using a **Scope-First Rail** (a top-of-rail Story/Archive switcher + flat 2-level navigation) rather than deep nested trees or separate disconnected apps (`admin.html` vs `writer.html` vs `studio.html`).
3. **Anti-Modal, Anti-CRUD-Sprawl Interaction Model:** Replace blocking `<dialog>`/modal forms and dense CRUD tables with **Master-Detail Split Views**, **Slide-Over Dossiers** (especially for supporter/membership debugging), **Inline Popovers** (for tier, status, and publish state), **Contextual Bottom Action Pills** (already native to `studio.css`), **`Cmd+K` Command Palette**, and **Live Reader/System-Box Previews**.
4. **Explicit Publishing & Entitlement Safety:** Every live-affecting action must visually distinguish **Autosaved Draft** from **Live Archive** (`#a3e635` live badge + explicit `Save Live Changes` / `Publish` trigger), honoring `PRODUCT.md` Principle 3.

---

## 2. Grounding in EvilArchives' Product & Visual Reality

| Constraint / Token | Reality in `PRODUCT.md`, `DESIGN.md`, `styles/studio.css` | UX / IA Implication |
| :--- | :--- | :--- |
| **Zero-Build Browser Stack** | Plain HTML, CSS, ES modules/scripts; no React/Vue/bundlers. | Patterns must rely on CSS Grid/Flexbox, `popover` / lightweight custom popovers, `<details>`, `contenteditable`/textarea or lightweight rich-text primitives, and delegated `data-*` events. |
| **Neutral Obsidian DNA** | `--bg: #111113`, `--chrome: #0c0c0d`, `--surface: #18181b`, `--surface-raised: #222226`, `--surface-elevated: #2a2a2f`, `--accent: #ffffff`, `--good: #a3e635`, `--bad: #f87171`. | Zero green/teal tint so artwork and story covers stay color-accurate. Hierarchy comes from subtle surface-ladder contrast and hairline borders (`--line: rgba(255,255,255,0.075)`), not heavy shadows. |
| **Shell Primitives Already Present** | Collapsible rail (`--rail-w: 64px` / `204px` via `.rail-expanded`), sticky header (`68px`), tactile buttons, sliding segmented pills, floating bottom selection bar. | We can extend the existing `studio.css` grammar into manuscript editing, story management, and supporter ops instead of inventing a conflicting design language. |
| **Serial Fiction + Artwork + Supporter Gating** | Stories have chapters, System Boxes, Chapter Notes, Story Context, Summaries, AI Chat; artwork lives in Media Posts/galleries; supporters have external/Supabase entitlements. | The studio cannot be *only* a text editor or *only* a media gallery or *only* a billing table—it must unify all three under one predictable shell. |

---

## 3. External Benchmark Synthesis (2025–2026)

### 3.1 Serial-Fiction & AI Writing Studios

| Product | Standout UX / IA Pattern | What EvilArchives Should Adopt | What to Avoid |
| :--- | :--- | :--- | :--- |
| **Novelcrafter** | **Codex + Manuscript + Split/Pin Panels + Context Injector.** Authors pin Story Bible entries or AI Chat side-by-side with prose, inject specific chapters/codex tags into chat, and use `/note` inline production blocks. | **Dockable Right Inspector** with tabs for `Context` (Codex/Story Bible), `Notes & Summary`, `System Boxes`, and `AI Chat`—plus granular context chips showing what the AI can see. | Overly complex multi-window tiling that overwhelms smaller laptop viewports (`1280px–1440px`). |
| **Ulysses** | **Unified Library + Direct CMS Publishing.** Clean 3-column collapse (Groups → Sheets → Editor) with one-click export/publish metadata drawer (slug, excerpt, featured image, schedule). | **Pre-Publish / Live-Sync Drawer** attached to the editor header so tier gating, slug, release notes, and live status sit one click away from prose. | Proprietary opaque file hierarchy that hides whether a chapter is live or draft. |
| **iA Writer** | **Focus Mode + Typography + Authorship Clarity.** Radical typographic calm, typewriter/focus dimming, and clear visual distinction between prose and metadata. | **1-Keystroke Focus Mode** (`Cmd+\` or `F11`-style) that collapses rail and inspector, centering a `65ch–72ch` prose column. | Stripping away structural tools permanently; serial authors need quick access to notes and system boxes. |
| **Scrivener** | **Split-Pane Reference & Chapter Synopsis.** Viewing a previous chapter or scene notes alongside the active draft, plus per-document synopsis cards. | **Split Reference Toggle** (e.g., pin Chapter Notes or previous chapter summary beside the draft) without Scrivener's heavy 2000s chrome. | Cluttered toolbar rows, modal-heavy compile dialogs, and steep learning curve. |
| **Ghost / Substack Studio** | **Editorial Canvas + Explicit Audience/Tier Gating.** Clean title/subtitle/body flow with an unmistakable **Publish / Update Live** flow that asks *who* can read it (Everyone vs. Paid/Supporters) before committing. | **Explicit Audience & Live-State Pill** in the chapter header (`Draft` vs `Live · Supporters` vs `Live · Open`) so publishing consequences are never ambiguous. | Hiding supporter-tier debugging or back-catalog management in separate disconnected screens. |

### 3.2 High-Craft Dark Operator & Productivity Apps

| Product | Standout UX / IA Pattern | Application to EvilArchives Studio |
| :--- | :--- | :--- |
| **Linear** | **Surface-ladder dark UI, List/Detail + `Space` Peek Drawer, `j/k` keyboard nav, `Cmd+K` Command Palette, Shift-select batch bar.** | Use `studio.css`'s neutral elevation ramp (`#0c0c0d` → `#111113` → `#18181b` → `#222226`) for dense, calm lists (chapters, supporters, posts). Add `Cmd+K` for instant jumping across stories, chapters, supporters, and studio views. |
| **Notion** | **Slide-over Peek Views + Floating Selection/Block Toolbars + Inline Property Pills.** Clicking a row opens a right slide-over peek instead of destroying list scroll position. | Opening a chapter's metadata, an artwork post, or a supporter's record should use a **Slide-Over Dossier** or **Master-Detail Split**, preserving list context. |
| **Raycast** | **Frecency-first `Cmd+K` with nested sub-pages & `Backspace` breadcrumb unwind.** | A lightweight vanilla JS `Cmd+K` palette with recent items (`Recent Chapters`, `Jump to Story`, `Lookup Supporter`, `New Chapter`) eliminates 70% of sidebar hunting. |
| **Superhuman** | **Hover shortcut hints, zero-latency optimistic UI, Undo Toasts instead of confirmation modals.** | Non-destructive actions (archive, unpublish, revoke/grant tag) execute immediately with a crisp Undo toast; reserve confirmation only for irreversible `DELETE` or live-archive overwrites where appropriate. |

### 3.3 Creator Ops & Membership Debugging Tools

| Product | Standout UX / IA Pattern | Application to EvilArchives Studio |
| :--- | :--- | :--- |
| **Stripe Dashboard & Workbench** | **Unified Event Timeline + Invoice-over-Subscription truth.** Shows chronological causality (*Charge Attempted → Webhook Sent → Access Granted/Failed*) inline on the customer view. | In Supporter Ops, never show a bare `status` column alone. Pair status badges (`Active`, `Past Due`, `Grace`, `Revoked`) with a **Chronological Access & Webhook Timeline** inside the supporter's slide-over dossier. |
| **Memberful** | **Self-serve recovery triggers + Email/Identity mismatch clarity.** Highlights when payment email differs from login email and surfaces one-click recovery actions. | Surface **"Sync / Re-check Entitlement"**, **"Copy Supporter Portal Link"**, and **Identity/Auth Mismatch** warnings directly in the supporter dossier. |
| **Patreon Creator Studio** | **Tier-centric content gating + Supporter benefit audit.** Shows *why* a user sees or doesn't see a post/chapter. | Include a **"Simulate / Explain Access"** check in the supporter dossier: select any story/chapter and immediately see `Unlocked (Tier X)` or `Locked (Reason: expired invoice / missing tier)`. |

### 3.4 Media & Asset Management Dark Canvases

| Product | Standout UX / IA Pattern | Application to EvilArchives Studio |
| :--- | :--- | :--- |
| **Tobto** *(already cited in `styles/studio.css`)* | **Neutral obsidian canvas (`#111113`), crisp white primary CTA, zero color cast.** | Keep all authoring chrome strictly neutral so character art, covers, and chapter illustrations retain true color. |
| **Eagle** | **High-density adaptive grid + Right Contextual Inspector + Smart Filters.** Hover reveals quick actions (pin, tag, copy URL) without modal popups. | Media/Artwork library uses a responsive grid with a persistent/slide-over **Asset Inspector** (dimensions, bucket path, linked story/chapter, alt text, tier gate). |
| **Are.na** | **Calm, border-defined blocks & multi-context connections.** One artwork block can belong to a Story Gallery, a Chapter Header, and a Lore/Character reference simultaneously. | Show **"Used In"** backlinks in the Asset Inspector so deleting or replacing an image warns which chapters/stories reference it. |
| **Lightroom** | **Grid ↔ Loupe toggle + Filmstrip/Metadata rail.** Instant keyboard switching between overview grid and 1:1 inspection. | Clicking a media post opens the focused Loupe/Canvas view with arrow-key next/prev navigation and inline metadata editing. |

---

## 4. Deep-Dive Answers to Core Design Questions

### Question 1: What is the ideal Manuscript Editor layout for a power serial-fiction author?

*(Context: Author uses System Boxes, Chapter Notes, Story Context, Summaries, and AI Chat.)*

#### Architectural Comparison

| Dimension | Option A: Zen Editorial *(iA Writer / Substack)* | Option B: Adaptive Split Workbench *(Novelcrafter + Linear)* — **RECOMMENDED** | Option C: Permanent 3-Pane IDE *(Scrivener / VS Code)* |
| :--- | :--- | :--- | :--- |
| **Default Viewport Allocation** | 100% single prose column; tools hidden in menus/modals. | **Left Rail (`64px` collapsed)** + **Center Prose Canvas (`65–72ch` centered)** + **Right Contextual Inspector (`360–420px`, collapsible)**. | Fixed Left Binder (`240px`) + Center Editor + Fixed Right Inspector (`360px`). |
| **System Boxes & Rich Blocks** | Awkward; requires raw HTML/markdown or modal dialogs. | **Native inline block insertion (`/box` slash-menu or `+` gutter pill)** with live rendered System Box preview directly in prose, plus a dedicated `Boxes` inspector tab for quick templates/reordering. | Often relegated to raw markup or separate sub-documents. |
| **Chapter Notes, Summaries & Story Context** | Hidden behind extra clicks; forces context switching. | **Tabbed Right Inspector (`Context` · `Notes` · `Summary` · `AI Chat`)**—one click or `Cmd+1/2/3/4` switches tools without leaving the paragraph. | Visible simultaneously, but squeezes prose width on `<1440px` laptops. |
| **AI Chat Integration** | Detached modal or separate tab; loses paragraph context. | **Docked in Right Inspector** with a lightweight **Context Pill Bar** (e.g., `+ This Chapter`, `+ Story Context`, `+ Selected Text`), keeping prose visible while iterating. | Competes with binder and inspector for horizontal pixels. |
| **Deep Drafting Flow** | Best-in-class. | **Matches Zen Editorial on demand:** `Cmd+\` (Focus Mode) collapses both the rail and right inspector, leaving pure prose and a whisper-quiet floating word-count/save pill. | Claustrophobic; even collapsed, chrome feels heavy. |

#### Verdict & Concrete Layout Spec for EvilArchives
**Choose Option B: Adaptive Split Workbench.**
1. **Top Editor Bar (`56px–68px`):** Back to Story (`←`), Chapter Selector Dropdown (quick-jump between chapters without a permanent binder), Explicit State Badge (`Draft · Autosaved 12s ago` or `Live · Supporters`), **Preview** toggle (renders exact reader typography + System Boxes), **Focus Mode** button, and explicit **`Save Live Changes` / `Publish`** CTA (`#ffffff` primary button or `#a3e635` live indicator).
2. **Center Prose Canvas:** Centered `68ch` max-width column on `--bg: #111113`, generous line-height (`1.75`), inline slash-command or `+` block trigger for **System Boxes** (status screens, stat blocks, lore callouts) rendered with an unmistakable subtle border so the author sees how it reads without leaving the editor.
3. **Right Collapsible Inspector (`380px`, `--surface: #18181b`):** Segmented pill switcher at the top (matching `studio.css`'s sliding pill grammar):
   - **Context:** Story Context / Codex entries + linked characters/lore (clickable to view inline or inject into AI).
   - **Notes & Summary:** Chapter Notes (scratchpad) + Chapter Summary (used for reader/AI recap) + Episode/Release metadata.
   - **System Boxes:** Quick-insert System Box presets & list of boxes in current chapter (click to jump).
   - **AI Chat:** Contextual assistant with explicit **Attached Context Chips** (`Chapter 42`, `Story Context`, `Last 3 Summaries`) so the author always knows what the prompt sees.

---

### Question 2: How should Story-Scoped Work vs. Global Creator Ops be structured so navigation stays shallow ($\le 2$ levels)?

#### The Problem with Current Fragmentation
Splitting workflows across `admin.html`, `writer.html`, and `studio.html`—or burying stories inside deep nested sidebar trees—forces authors to remember *which tool* owns *which task*. Conversely, flattening everything into one 15-item sidebar mixes daily writing with rare global settings.

#### Recommended IA: Scope-Switchable 2-Level Rail
Keep the collapsible left rail (`64px` icon / `204px` expanded) strictly **$\le 2$ levels** by introducing a **Scope Switcher** at the very top of the rail (just below the monogram):

```text
[ EA Monogram ]
┌─────────────────────────────┐
│ ▾ Active Story: <Story Name>│  ← Scope Switcher Popover (or "All Archive / Global Ops")
└─────────────────────────────┘

--- WHEN SCOPED TO A STORY (Level 1) ---
• Overview & Chapters   (Master-detail chapter list + drag/reorder + quick-create)
• Manuscript Editor     (Opens active/last chapter in Adaptive Split Workbench)
• Story Context & Lore  (Codex, characters, world notes, AI context defaults)
• Story Artwork         (Covers, chapter art, character sheets linked to this story)
• Story Settings        (Slug, blurb, default tier gate, status)

--- GLOBAL CREATOR OPS (Always reachable in 1 click, Level 1) ---
• Media Studio          (All archive artwork / Media Posts mosaic)
• Releases & Updates    (Site-wide announcements & release calendar)
• Supporters & Access   (Membership list, entitlement debugger, invite/comp access)
• Archive Settings      (Theme, external providers, storage/health)
```

#### Why This Works
1. **Maximum Depth = 2 Levels:** Level 1 is the Rail item (e.g., `Overview & Chapters` or `Supporters & Access`); Level 2 is the in-view **Segmented Tab** or **Master-Detail / Slide-Over Dossier**. There are never 3-level accordion trees.
2. **Context Carryover:** When switching from `Story A` → `Story B` via the top Scope Switcher (or `Cmd+K`), the author stays in the equivalent view (e.g., `Chapters` → `Story B Chapters`).
3. **Clear Mental Model:** "Am I working *inside a specific serial* (writing, notes, story lore) or *across the whole archive* (supporters, global media, announcements)?" The rail makes that boundary explicit without forcing a separate app.

---

### Question 3: How do modern tools eliminate modal fatigue and CRUD table sprawl?

Every traditional `<dialog>` modal and 10-column CRUD table in an authoring/ops studio can be replaced by six lightweight, zero-build patterns that fit `styles/studio.css`:

| Legacy Anti-Pattern | Modern Replacement | Exact Behavior & Plain-JS Implementation Pattern |
| :--- | :--- | :--- |
| **1. Full-Page Redirects / Edit Modals for List Items** | **Master-Detail Split View** | Left pane (`320–380px`): compact, keyboard-navigable (`j/k`) list of Chapters, Supporters, or Announcements. Right pane: full live detail/editor. Zero page reload, zero scroll-position loss. |
| **2. "Edit User / Inspect Post" Blocking Modals** | **Slide-Over Dossier (`440–560px` right drawer)** | Slides in over the right edge (`transform: translateX(0)`, subtle `--chrome` backdrop) when inspecting a Supporter, Webhook Event, or Media Post. Esc or click-outside closes it. Supports **Access Debugger** timeline inside the drawer. |
| **3. Dropdown-Heavy Settings Modals** | **Inline Popovers** | Clicking a status pill (`Draft` / `Live`), tier badge (`Free` / `Tier 2`), or sort order opens a compact anchored popover right next to the badge (`position: absolute` or native HTML `popover` API). One click updates state optimistically. |
| **4. Checkbox Column + Top "Bulk Actions" Dropdown** | **Contextual Bottom Action Pill** | Already pioneered in `styles/studio.css`! Selecting 1+ chapters, artwork tiles, or supporters floats a centered pill at the bottom (`3 selected · Move to Tier · Publish · Archive · Clear`), keeping toolbars clean when nothing is selected. |
| **5. Multi-Level Menus for Switching Stories/Tools** | **`Cmd+K` Command Palette** | A single centered input overlay (`max-width: 560px`) indexing Stories, Chapters, Supporters (by email/name), and Actions (`New Chapter`, `Toggle Focus Mode`, `Debug Supporter Access`). |
| **6. "Save & Open New Tab to Check Formatting" Loop** | **Live Split / Toggle Reader Preview** | Inside the Manuscript Editor, a `Preview` segmented pill swaps or splits the prose canvas to render the exact `index.html` reader CSS (serif/sans choice, System Boxes, tier lock banner) in-place. |

---

## 5. Concrete UX Guardrails for the Rebuild

1. **Never Hide Publishing Consequences:** Distinguish **Autosave** (quiet muted text: `Saved to draft · 14:22`) from **Live Archive Mutation** (high-contrast `#ffffff` button `Publish Chapter` or `#a3e635` live badge + `Save Live Changes`). If editing a *published* chapter, show a subtle top banner or dot indicating live divergence vs. immediate live update.
2. **Design Supporter Ops Around "Why Can't They Read This?":** The Supporter Dossier must answer three questions in 3 seconds: *(a) What is their current entitlement state? (b) What was the last payment/webhook/sync event? (c) Can I test their access against Chapter X or trigger a fix right here?*
3. **Keep Artwork True-Color:** Never tint the Media Studio or Story Artwork grid with archive gold/green/indigo; preserve `styles/studio.css`'s Neutral Obsidian palette (`#111113` / `#18181b`).
4. **Honest Empty & Error States:** Per `PRODUCT.md` and `DESIGN.md`, empty story lists, empty supporter logs, or unconfigured Supabase buckets must render calm, border-defined empty states with a bounded icon, plain explanation, and one clear next action—never mock data.
5. **Keyboard-First Parity:** Support `Cmd/Ctrl+K` (Command Palette), `Cmd/Ctrl+\` (Focus Mode in editor), `j/k` or `↑/↓` in master lists, `Esc` to close popovers/drawers, and `Cmd/Ctrl+S` (explicit save/publish trigger feedback) using vanilla `keydown` listeners.
