# Stage 1 Consolidated Architecture & Implementation Specification
## Streamlined Chapter Access, Canonical Chapter Arrangement, Set-Containment Advancement, Release History, Scheduling, Unpublish & Mistake-Safe Discord Announcements

**Date:** 2026-12-21 (Asia/Kolkata)  
**Status:** STAGE 1 REFINED — OWNER BUSINESS DECISIONS LOCKED IN; AWAITING PHASE 1 IMPLEMENTATION APPROVAL (Zero production/staging DB mutations and zero runtime code edits applied)  
**Author / Coordinator:** Lead Architect & Implementation Coordinator (synthesized from independent audits of live production `cqgrulawpwkrdvxagzez`, live staging `hrhoaodazzctmzuhsicp`, repository codebase, `chapter_release_architecture_plan.md`, `docs/specs/chapter-release-flow-reword.md`, and owner Stage 1 review feedback)

---

## 1. Consolidated Business Requirements

The author’s day-to-day publishing experience should center on **publishing and arrangement decisions** (*chapter reading order, initial audience, whether to advance everyone else, when to schedule, whether announced*), not managing competing internal access flags or fighting fragile integer order numbers.

### Mandatory Invariants & Business Rules

1. **One authoritative minimum chapter audience (`chapters.required_tier_id`):** Retire `stories.mature_code_max_chapter` and `chapters.public_release_at` from chapter authorization after a lossless migration. Zero competing stored cutoffs.
2. **Strict separation of orthogonal properties (never conflated):**
   - **Six chapter properties:** permanent **`id`** (URLs, comments, progress, media, release history), canonical **`reading_position`** (single authoritative reading order), reader-facing **`display_number`** (flexible editorial label), **`title`** (never silently rewritten by renumbering), **`release_behavior`** (`standard` vs. `fixed_audience`), and **`required_tier_id`** (single cumulative minimum audience).
   - **Reader identity & entitlement:** `Guest`, `Registered reader`, `Mature Access Pass` (`webnovel-pass`, rank `5`), `Subscriber` (`resident-licker` 10, `resident-tyrant` 20, `resident-nemesis` 30, `resident-evil` 40), `Admin`. Existing Phase 4 Patreon reconciler and write fence remain 100% untouched.
   - **Content classification (`chapters.is_nsfw`):** `Regular` (floor: `Public`, rank `0`, no compulsory login) vs. `Mature (18+)` (floor: `Mature Access Pass`, rank `5`, DB-enforced).
3. **Strict zero-loss access-preserving migration (Locked-In Decisions 1–3):** Preserve effective reader access with **0 unintended access diffs across all 7 reader audiences + Admin**. Keep regular released chapters **Public** without compulsory login, preserve all 22 cutoff-governed mature chapters (`<= 93`, including Ch 93) as **Mature Access Pass**, and preserve `[NON CANON] Chapter 74` as **Mature Access Pass** while designating it **`fixed_audience`** (unless the owner separately authorizes changing it to Nemesis-exclusive later).
4. **General set-containment advancement over canonical order:** Calculate advancements by advancing each selected audience through the canonically ordered sequence of eligible published `standard` chapters (`E`, ordered by `reading_position ASC`), then deriving minimum chapter tiers via cumulative set-union closure—**never** by shifting N chapters out of exclusive buckets, **never** by count-only inversion checks, and **never** by storing competing frontier cutoffs.
5. **Equivalence invariant (`+N === N × (+1)`) verified by simulation & regression tests:** Advancing `+N` in one operation must produce the same final `required_tier_id` distribution AND identical combined per-audience gains as performing `+1` consecutively `N` times under identical starting conditions, sufficient chapters, and no intervening operations. All formal invariants in §4 are subject to mandatory automated simulation and regression test verification across both well-ordered and irregular/gapped states.
6. **Variable widths, surplus, multi-boundary & zero-width support (Locked-In Decision 4):**
   - Configurable policy counts (`6 / 3 / 3`) are **targets, not hard caps**; intentional deviations (e.g., `Paid subscribers only` expanding Licker to `+7`) are reported, never silently undone.
   - Resident Evil acts as a variable **surplus** tier (`0+`) above Nemesis.
   - Chapters may cross 2, 3, or 4 tier boundaries in a single release and legitimately appear in multiple audience announcement sections.
   - Zero-width intermediate tiers (`Tyrant === Nemesis`) still advance cleanly.
7. **Safety on shortfall, hierarchy conflicts & reading continuity:**
   - Insufficient surplus defaults to **`preserve_gaps`** (cap uniform advance to max safe step) with opt-in `max_available`.
   - Unequal custom advancement that would violate set containment ($R_{\text{raw}}(T_{k-1}) \not\subseteq R_{\text{raw}}(T_k)$, including on gapped distributions where counts alone look safe) is detected and blocked unless the author explicitly accepts expanded higher-tier access.
   - Publishing a chapter ahead of a stricter earlier chapter (e.g., Ch 108 to Nemesis while Ch 107 is Evil-only) triggers a **reading-continuity conflict** dialog recommending a sequence-preserving alternative.
   - Mid-story unpublished drafts are skipped in `E` and emit an `unpublished_draft_gap` continuity warning.
8. **Separation of normal advancement vs. deferred administrative rebalancing:** Normal advancement is strictly **monotonic** (cannot revoke existing reader access on either well-ordered or gapped states). Administrative rebalancing to target windows is a separate, explicit Admin-only operation **deferred to optional Phase 5**.
9. **Safe chapter arrangement, canonical ordering, display numbering & right-click context menu:** Authors can arrange chapters via a dedicated `Rearrange` mode, Editor `Chapter Position` inspector, and **right-click context menu on chapter rows** (matching the `⋯` menu) with **zero** side effects on access, publication status, notifications, release history, or chapter titles. Existing duplicate `chapter_order = 31` numbering is preserved cleanly during migration and flagged for eventual editorial review (Locked-In Decision 7).
10. **Atomic release history & safety controls:** Every publish, advance, scheduled release, manual access edit, unpublish, and undo executes atomically under a per-story lock with double-click `idempotency_key` and `expected_state_fingerprint` stale-preview protection, recording one immutable release batch.
11. **Exact audience-specific announcements & non-consecutive multi-batch copying:** Distinguish `previous_min_audience`, `new_min_audience`, and `audiences_newly_gaining_access`. Multi-batch combining computes the **union of individual selected batch-item gains** (never a `[earliest, latest]` span that leaks unselected intermediate batches), clamped to live eligibility, deduplicated within each audience (never across audiences), sorted descending by `reading_position`. Support both **Format A** (*New chapters by audience*, default for Patreon/Discord) and **Format B** (*Minimum access by chapter*, live effective audience), with 3-state posting lifecycle (`not_posted | copied | posted`).
12. **Distinct Unpublish vs. Undo vs. Delete:** Easily discoverable Unpublish (independent of unsaved editor prose), safe latest-release Undo (blocked if subsequent conflicting edits occurred), and strongly confirmed Delete.
13. **Release-oriented notifications & zero migration mutation:** Notify readers strictly on `can_read(after) AND NOT can_read(before)`. Zero inserts, modifications, status changes, requeues, announcements, or outbound sends on historical migration (verified via pre/post aggregate row digests and counts), typo/title edits, chapter rearrangement, undo, or unpublish.
14. **Scheduled releases & personalized timers:** Explicit `chapter_id` + expected-starting-audience binding (zero silent chapter substitution, even after rearrangement), single authoritative scheduler execution (zero dynamic pending-schedule evaluation in `can_user_read_chapter()`; final scheduling infrastructure chosen in Phase 3), and reader-visible countdowns personalized to the viewer’s tier (confirmed schedules only).
15. **Mistake-safe Discord announcements (Locked-In Decision 5):** Incoming Webhook (`POST ?wait=true`, `PATCH`, `DELETE`), single grouped embed per release batch, configurable 3-minute default grace window (`Send now` / `Cancel`), no automatic role pings, no automatic crossposting, optional mature-title suppression, automatic post-send `DELETE` (sole chapter withdrawn) or `PATCH` (partial batch withdrawn), and emergency `announcements_paused` switch.
16. **Legacy write-path protection & atomic Phase 1+2 production promotion (Locked-In Decision 6):** All new author UX lives strictly in `studio.html`; neutralize legacy `admin.html:2171` automatic recalculation and enforce DB-level write guards against incompatible legacy writes. Develop Phase 1 and Phase 2 independently on staging and **promote them together to production** so there is zero vulnerable intermediate production window.
17. **Staging-first development:** Build and verify all migrations, RPCs, Edge Functions, and clearly distinguishable staging Studio/Reader frontends on isolated staging project `hrhoaodazzctmzuhsicp` with synthetic data before any production change.

---

## 2. Proposed Architecture & Data Ownership

```mermaid
flowchart TB
    subgraph AuthorUI["Unified Studio (studio.html)"]
        CH["Writer -> Chapters\n(Release Overview, Tally, Advance +1,\nRearrange Mode, Right-Click Context Menu,\nIssues, Release History, Schedule)"]
        ED["Writer -> Editor\n(Publish & Cascade Modal, Chapter Position,\nIndependent Unpublish, Readiness)"]
        AD["Admin -> Access\n(Target Windows, Discord Settings,\nTiers & Keys; Rebalance in Opt. Phase 5)"]
    end

    subgraph Automation["Isolated Automation (Phase 3-4)"]
        CRON["Phase 3 Scheduler Trigger\n(Cloudflare Cron Worker vs pg_cron/pg_net\n— finalized in Phase 3)"]
        DISP["Supabase Edge Function\nchapter-release-dispatcher"]
    end

    subgraph Database["Supabase PostgreSQL — Single Authoritative Release Engine"]
        RPC["Transactional RPCs (SECURITY DEFINER + is_admin / worker)\npreview_chapter_release / apply_chapter_release_batch /\nreorder_story_chapters / unpublish_chapters /\nundo_chapter_release_batch / run_due_chapter_schedules"]
        TBL_CH["chapters (reading_position, display_number,\nrequired_tier_id, is_nsfw, release_behavior)\n+ DEFERRABLE order unique, NSFW-floor & write-guard triggers"]
        TBL_HIS["chapter_release_batches &\nchapter_release_batch_items"]
        TBL_SCH["chapter_release_schedules"]
        TBL_NOT["reader_notifications &\nreader_email_queue (grace-windowed)"]
        TBL_DSC["discord_announcements"]
    end

    subgraph ReaderUI["Live Reader (index.html)"]
        CAT["get_chapter_catalog() /\nget_reader_chapter()\n(reading_position order, display_number,\nPersonalized Timers & Calendar)"]
    end

    CH --> RPC
    ED --> RPC
    AD --> RPC
    CRON -->|"Authenticated trigger"| DISP
    CH -->|"Admin JWT (Send now / Retract)"| DISP
    DISP --> RPC
    DISP -->|"Webhook POST/PATCH/DELETE"| DISCORD["Discord Channel Webhook"]
    RPC --> TBL_CH
    RPC --> TBL_HIS
    RPC --> TBL_SCH
    RPC --> TBL_NOT
    RPC --> TBL_DSC
    TBL_CH --> CAT
    TBL_SCH --> CAT
```

### Data Ownership Table

| Data Store | Owner | Role |
|---|---|---|
| `public.chapters` | Release Engine & Arrangement RPCs (access/publish/`reading_position`) + Editor (`content`/`title`/`display_number`/metadata) | Authoritative published state, canonical `reading_position`, `display_number` (legacy `chapter_order` kept readable/synced during transition), `is_nsfw`, `required_tier_id`, `release_behavior`; future-compatible with nullable `volume_id`/`arc_id`. |
| `public.story_access_policies` | Admin → Access | Configurable target tier windows (`6 / 3 / 3`) and story release defaults (e.g., grace seconds, default cascade mode, Discord options). |
| `public.reader_access_tiers` | Admin → Access | Cumulative rank ladder (`5`, `10`, `20`, `30`, `40`); legacy `member` deactivated (`is_active = false`, never deleted). |
| `public.chapter_release_batches` & `chapter_release_batch_items` | Release Engine RPCs | Immutable release ledger (`from_*` / `to_*` snapshots, `reading_position_snapshot`, `display_number_snapshot`, `idempotency_key`, `patreon_status`, `reverted_at`). |
| `public.chapter_release_schedules` | Release Engine + Phase 3 scheduler / dispatcher | Committed future `publish_draft` and `tier_drop` schedules with explicit `chapter_id` + expected-state conflict checks. |
| `public.discord_announcements` | Release Engine + `chapter-release-dispatcher` | Outbound delivery state machine, grace window `send_after`, `discord_message_id`, retraction tracking. |
| `public.reader_notifications` & `public.reader_email_queue` | Release Engine RPCs | Release-oriented `can_read(after) AND NOT can_read(before)` alerts; strictly isolated from legacy ~34.5k email rows. |
| `public.user_entitlements`, `patreon_reconciler_*` | Phase 4 Patreon Reconciler | **UNTOUCHED.** Strictly separate from chapter access gating. |

### Multi-Agent Implementation Ownership Map (For Stage 2+ After Owner Approval)

| Agent / Role | Execution Mode | Owned Files / Scope | Must NOT Touch |
|---|---|---|---|
| **Lead Architect (Coordinator)** | Single owner | Shared SQL/JS contracts, `docs/CODEBASE_OVERVIEW.md`, `docs/DATABASE_CONTEXT.md`, `docs/STUDIO_FUNCTION_INDEX.md`, `docs/SUBSCRIPTION_FUNCTION_INDEX.md`, `CHANGELOG.md`, `PROJECT_STATE.md`, final sign-off & promotion checklist. | Does not delegate shared business-rule redefinition. |
| **Core DB & Release Engine Implementer** | **Single agent** (tightly coupled) | Timestamped migrations in `supabase/migrations/`, staging parity/reset scripts in `scripts/database/`, disposable PG test suite `tests/chapter-release-postgres.test.mjs` (including `reorder_story_chapters` and set-containment engine). | Frontend views, Patreon reconciler migrations/functions. |
| **Studio UX Implementer** | Parallel (after DB contract frozen) | `js/studio/studio-db.js`, `js/studio/studio-state.js`, `js/studio/writer-workbench.js`, `js/studio/views/{chapters,editor,access,stories}.js` (including Rearrange mode, right-click context menu, Editor Chapter Position), `styles/studio-writer.css`, `styles/studio-admin.css`, targeted legacy neutralization in `admin.html` & `writer.html`. | Reader `js/subscription/*`, SQL migrations. |
| **Reader UX Implementer** | Parallel (after DB contract frozen) | `js/subscription/{backend,utils,sheets,events}.js`, `js/subscription/views/{home-library,story-reader,account-access}.js` (canonical `reading_position` ordering, `display_number` rendering, terminology & timers), `styles/reader-foundation.css`, `scripts/serve-staging.mjs`, `styles/sites/staging-banner.css`. | `js/studio/*`, SQL migrations. |
| **Automation & Discord Implementer** | Parallel (Phase 3–4, after schema frozen) | `supabase/functions/chapter-release-dispatcher/*`, Phase 3 scheduler trigger (Cloudflare Worker or `pg_cron`/`pg_net` per Phase 3 decision), `supabase/config.toml` (new function stanza only), `tests/chapter-release-dispatcher.test.mjs`. | `workers/patreon-reconciler-cron/*`, `patreon-reconcile-*`, `_shared/discord.ts`, `send-reader-email-queue`. |
| **Independent Access & Engine Verifier** | Read-only gate after each phase | Full audit of SQL migrations, RLS, auth parity matrix, notification/email row-digest non-mutation checks, set-containment & `+N === N×(+1)` simulations, non-consecutive copy tests, arrangement safety checks, legacy bypass checks, and hosted staging verification. | Never edits production/implementation code directly. |

---

## 3. Current-Versus-Proposed Access Behavior (Live Production Audit — 2026-12-21 18:50 IST)

Independently re-verified read-only on `cqgrulawpwkrdvxagzez` via `scripts/database/query-ai-db.ps1` (`ai_editor`):

### Live Production Facts Verified Today

- **Story:** `d8c87bf8-94c9-4c6e-8826-d6f3be25d419` (*Resident Evil: The Dead Must Breed*), `is_published = true`, **`mature_code_max_chapter = 93`** (updated `2026-12-21 07:26:13 UTC`; Chapter 93 is currently accessible to Mature Access Pass + paid tiers, locked for Guest/Registered).
- **Chapters:** `95` total (`95` published, `0` drafts; `66` Regular, `29` Mature; `0` rows with `public_release_at`).
- **23 cutoff-governed Mature chapters (`chapter_order <= 93`):**
  - `21` stored as `resident-licker` (orders `24, 26–29, 34, 38, 40, 42–44, 52, 58, 64, 68, 69, 73, 75, 79–81`) — effectively `Mature Access Pass`.
  - `1` stored as `resident-nemesis` (`3502426f-...`, order `74`, `[NON CANON] Chapter 74: Rookie's Adventures`) — **currently overridden by cutoff to `Mature Access Pass`**. Per **Locked-In Decision 1**, migration preserves its effective **`Mature Access Pass`** access and marks it **`release_behavior = 'fixed_audience'`** (only changeable to Nemesis-exclusive later if separately authorized by the owner).
  - `1` stored as `NULL` (`1305a19d-...`, order `93`, `Chapter 93: Hoisting the Kitty Away`) — currently relying entirely on cutoff `93`. Per **Locked-In Decision 2**, preserved as **`Mature Access Pass`**.
- **Ordering anomalies discovered in live prod (Locked-In Decision 7):**
  - **Duplicate `chapter_order = 31`:** Two published SFW rows (`"Chapter 31: Revelations"` and `"Chapter 32"`), which arose from manual chapter rearranging without a dedicated canonical ordering column. During migration, **do NOT add `UNIQUE(story_id, chapter_order)`**; backfill canonical `reading_position` deterministically via `(chapter_order ASC, created_at ASC, id ASC)`, backfill `display_number = chapter_order::text` (preserving `"31"` on both rows with zero surprise label churn), and flag the duplicate display number in `Issues` for eventual editorial review.
  - **13 missing integers** (`19, 20, 30, 33, 39, 41, 45, 46, 61, 63, 70, 71, 78`) from combined multi-chapters (`11+12`, etc.), naturally preserved by `display_number` while `reading_position` stays dense and contiguous (`1..95`).
- **Legacy `member` tier (`756688f1-...`, rank 10):** `0` rows in 11 tables; **`1` revoked row in `access_keys`** (`LOCAL-DE`, `uses_count = 0`, FK `ON DELETE CASCADE`). **Must deactivate (`is_active = false`), never `DELETE`.**
- **Additional defects uncovered in live prod & codebase:**
  1. **Hidden auth bypass:** `advance_reader_system_progress()` and `get_reader_system_state()` skip `can_user_read_chapter()` and call `has_active_entitlement(auth.uid(), c.required_tier_id)` directly (returning `TRUE` for `required_tier_id IS NULL` even on Mature Ch 93).
  2. **`has_active_entitlement()` missing `required.is_active = true` check.**
  3. **`chapters.required_tier_id` FK is `ON DELETE SET NULL`** — deleting any tier would silently make SFW chapters public and violate any NSFW `NOT NULL` invariant.
  4. **Critical legacy `admin.html:2171` hazard:** `DB.saveChapter()` automatically invokes broken sequential `DB.recalculateStoryAccess()` on every chapter save unless `{ skipRolling: true }` is passed — and `Forms.saveChapter` / `Forms.saveInlineChapter` omit it!
  5. **Stale `docs/DATABASE_CONTEXT.md`:** Marks 5 already-live migrations as "NOT applied to production" (will be brought up to date during Phase 1 documentation sync).
  6. **Trigger blast radius:** `reader_notifications` (`34,621` rows) and `reader_email_queue` (`34,570` queued rows). Backfilling the 23 mature chapters without suppressing `enqueue_chapter_publish_notifications()` carries an **estimated trigger loop exposure of ~`6,585` notification evaluations and ~`6,542` email queue evaluations** (exposure estimate, not guaranteed new deliveries, because downstream preference/dedup/worker conditions also apply—yet still an unacceptable mutation risk that must be eliminated completely via trigger suppression + full row-digest verification in §5).

### Baseline vs. Proposed Effective Chapter Access Matrix (All 95 Published Chapters — Locked-In Decisions 1–3)

| Audience (Rank) | Current Readable (SFW + NSFW) | Current Locked | Proposed (Locked-In: All 23 Pass Rows Preserved; Ch 74 = `fixed_audience` Pass) | Diff |
|---|---:|---:|---:|---:|
| **Guest** (0) | 59 (59 + 0) | 36 | **59** | **0** |
| **Registered** (0) | 59 (59 + 0) | 36 | **59** | **0** |
| **Mature Access Pass** (5) | 82 (59 + 23) | 13 | **82** | **0** |
| **Resident Licker** (10) | 88 (61 + 27) | 7 | **88** | **0** |
| **Resident Tyrant** (20) | 91 (62 + 29) | 4 | **91** | **0** |
| **Resident Nemesis** (30) | 94 (65 + 29) | 1 | **94** | **0** |
| **Resident Evil** (40) | 95 (66 + 29) | 0 | **95** | **0** |
| **Admin** | 95 (66 + 29) | 0 | **95** | **0** |

*Result: Strict **0 unintended access loss** across every reader identity. `[NON CANON] Chapter 74` retains `Mature Access Pass` access and is marked `release_behavior = 'fixed_audience'`; moving it to `Resident Nemesis` later requires a separate explicit owner action.*

### Terminology Standardization (Eliminating Ambiguous "Member")

| Concept | Standard Label | Replaces |
|---|---|---|
| No sign-in required | **Public** | `Free Access`, `everyone` (in UI badges) |
| Signed-in free account | **Registered reader** | `Free member` |
| Rank-5 lifetime key | **Mature Access Pass** | `Access key member` |
| Paid rank >= 10 | **Subscriber** / **exact tier name** (e.g., `Requires Resident Tyrant or higher`) | `Member locked`, `Member access`, `Members only` |
| Content flag | **Mature (18+)** | Mixed `NSFW` / `R18` / `adult` |

---

## 4. Complete Advancement Algorithm Specification & Worked Examples

### 4.1 General Set-Containment Model & Well-Ordered Specialization (Zero Stored Cutoffs)

The release engine defines advancement using a **general set-containment model** that handles both **well-ordered** and **irregular/gapped** chapter distributions uniformly, without storing competing cutoff columns.

- **Active Paid Ladder:** Active rows in `reader_access_tiers` with `tier_rank >= 10` ordered strictly ascending:
  $$T_1 < T_2 < \dots < T_m$$
  For EvilArchives ($m=4$): $T_1 = \text{Licker}(10)$, $T_2 = \text{Tyrant}(20)$, $T_3 = \text{Nemesis}(30)$, $T_4 = \text{Evil}(40)$.
- **Story Baseline ($T_0$):** Unified progression rung representing `Public` (`NULL`, Regular) and `Mature Access Pass` (`webnovel-pass`, Mature). Progression counts story chapters independently of `is_nsfw`.
- **Eligible Standard Sequence ($E$):** All chapters of story $S$ with `is_published = TRUE AND release_behavior = 'standard'`, ordered strictly by canonical reading order:
  $$E = [c_1, c_2, \dots, c_L] \quad \text{ordered by } \texttt{reading\_position ASC}$$
  Indexed $1 \dots L$ ($0$ = empty prefix). All advancement calculations operate on $E$ in `reading_position` order—never on raw `chapter_order` integers or `display_number` text.
- **Current Ladder Level $\ell(c) \in \{0, \dots, m\}$:**
  - $\ell(c) = 0$ if `COALESCE(tier_rank(c.required_tier_id), 0) < rank(T_1)` (Public or Mature Access Pass).
  - $\ell(c) = k$ if `tier_rank(c.required_tier_id) = rank(T_k)`.
  - Pre-check: any standard published chapter pointing to an inactive/unrecognized tier aborts advancement and surfaces in `Issues`.
- **Accessible Sets & Cumulative Hierarchy Invariant (General Model):**
  For every $k \in \{0, \dots, m\}$, define the set of currently accessible eligible chapters for audience $T_k$:
  $$R(T_k) = \{ c \in E \mid \ell(c) \le k \}$$
  By definition of $\ell(c)$, accessible sets always satisfy the **cumulative hierarchy invariant**:
  $$R(T_0) \subseteq R(T_1) \subseteq \dots \subseteq R(T_m) = E$$
- **Unread Ordered Sequence:**
  For each $k \in \{0, \dots, m-1\}$, define the ordered sequence of chapters in $E$ not yet accessible to $T_k$, sorted by `reading_position ASC`:
  $$U_k = [c \in E \mid c \notin R(T_k)], \qquad \text{avail}(T_k) = |U_k|$$
- **Well-Ordered Prefix Specialization:**
  When the story is **well-ordered** ($\ell(c_1) \le \ell(c_2) \le \dots \le \ell(c_L)$), every accessible set is an exact prefix $R(T_k) = \{c_1, \dots, c_{f(T_k)}\}$ with frontier index:
  $$f(T_k) = |R(T_k)| = \max(\{0\} \cup \{i \mid \ell(c_i) \le k\}), \qquad 0 \le f(T_0) \le \dots \le f(T_m) = L$$
  - **Exclusive tier width:** $w(T_k) = f(T_k) - f(T_{k-1})$
  - **Cumulative advance benefit:** $\text{adv}(T_k) = f(T_k) - f(T_0)$
  - **Surplus:** $w(T_m) = L - f(T_{m-1})$
- **Irregular / Gapped State ($\exists\, i < j : \ell(c_i) > \ell(c_j)$):**
  When a gap exists (e.g., from manual tier edits, intentional gap publishing, or rearranging a chapter), $R(T_k)$ is **not** a prefix of $E$. Selecting $U_k[1..d'_k]$ unlocks the earliest unread chapters (healing gaps rather than stalling), emits a `reading_order_gap` warning, and relies on **set containment** (Step 3 below)—never count comparison—to preserve hierarchy integrity.

### 4.2 Execution Steps (Shared by Publish+Advance, Standalone Advance, and Scheduled Releases)

1. **Optional Draft Insertion (Publish mode):**
   - Insert draft $c_{\text{new}}$ (`release_behavior = 'standard'`) into $E$ at its canonical `reading_position` with initial level $k_{\text{pub}} \in \{0..m\}$.
   - **Continuity check:** If $\exists\, c_{\text{prev}} \in E$ with `reading_position` $< c_{\text{new}}$ and $\ell(c_{\text{prev}}) > k_{\text{pub}}$, or $\exists\, c_{\text{next}} \in E$ with `reading_position` $> c_{\text{new}}$ and $\ell(c_{\text{next}}) < k_{\text{pub}}$, return `reading_order_inversion` and block unless `allow_reading_gap = true` (presenting sequence-preserving alternatives).
   - Mode vectors $\vec{d} = (d_0, \dots, d_{m-1})$:
     - `publish_only`: $d_k = 0\;\forall k$.
     - `publish_and_advance_all`: $d_k = 1$ for $0 \le k < k_{\text{pub}}$, else $0$.
     - `publish_and_advance_paid`: $d_k = 1$ for $1 \le k < k_{\text{pub}}$, else $0$.
2. **Shortfall Resolution (`preserve_gaps` | `max_available` | `strict`):**
   - Shortfall exists iff $\exists\, k : d_k > \text{avail}(T_k)$.
   - Uniform request ($d_k = N$ on selected set $S_{\text{sel}}$): bottleneck $N_{\text{safe}} = \min_{k \in S_{\text{sel}}} \text{avail}(T_k)$.
     - `preserve_gaps` **(interactive default):** $d'_k = \min(d_k, N_{\text{safe}})$ (no-op if $N_{\text{safe}} = 0$).
     - `max_available` **(opt-in):** $d'_k = \min(d_k, \text{avail}(T_k))$ per audience, explicitly listing shrunk gaps.
     - `strict` **(automated schedule default):** abort with `insufficient_surplus`.
   - Unequal custom request with shortfall: `preserve_gaps`/`strict` blocks with per-audience shortfall report; `max_available` clamps each $d'_k = \min(d_k, \text{avail}(T_k))$.
3. **Raw Target Sets, Set-Containment Inversion Detection & Cumulative Set-Union Closure:**
   - **Raw target sets:**
     $$R_{\text{raw}}(T_k) = R(T_k) \cup U_k[1..d'_k] \quad (k \in \{0 \dots m-1\}), \qquad R_{\text{raw}}(T_m) = E$$
   - **Hierarchy-inversion detection via set containment (NOT count comparison):**
     $$\text{inversion} \iff \exists\, k \in \{1 \dots m-1\} : R_{\text{raw}}(T_{k-1}) \not\subseteq R_{\text{raw}}(T_k)$$
     *(Why count comparison fails: on a gapped distribution, $|R_{\text{raw}}(T_{k-1})| < |R_{\text{raw}}(T_k)|$ can hold even while $T_{k-1}$ gains a chapter that $T_k$ cannot read—see Worked Example #10 below.)*
   - **Cumulative set-union closure:**
     $$R^*(T_0) = R_{\text{raw}}(T_0), \qquad R^*(T_k) = R_{\text{raw}}(T_k) \cup R^*(T_{k-1}) \quad (k = 1 \dots m)$$
     *(In well-ordered states, $R^*(T_k)$ specializes identically to prefix-max $f^*(T_k) = \max(f_{\text{raw}}(T_k), f^*(T_{k-1}))$.)*
   - If $\exists\, k : R^*(T_k) \supsetneq R_{\text{raw}}(T_k)$: report exact `requested_delta` vs. `effective_delta` and the specific inherited chapters $R^*(T_k) \setminus R_{\text{raw}}(T_k)$, and **block** unless `allow_hierarchy_expansion = true`.
   - If $R^*(T_k) = R^*(T_{k-1})$ where previously $R(T_k) \supsetneq R(T_{k-1})$: allow with non-blocking zero-width warning.
4. **Target Level & DB `required_tier_id` Assignment (General Non-Revocation Property):**
   - For each $c \in E$:
     $$\ell'(c) = \min\{ k \in \{0 \dots m\} \mid c \in R^*(T_k) \}$$
   - **General non-revocation property (applies to BOTH well-ordered AND gapped states):**
     For every $c \in E$:
     $$c \in R(T_{\ell(c)}) \subseteq R_{\text{raw}}(T_{\ell(c)}) \subseteq R^*(T_{\ell(c)}) \implies \ell'(c) \le \ell(c)$$
     Normal advancement therefore never raises a chapter's required tier rank under any valid starting state.
   - If $\ell'(c) = \ell(c)$: preserve existing `required_tier_id`.
   - If $\ell'(c) < \ell(c)$:
     - $\ell'(c) \ge 1 \implies T_{\ell'(c)}.\text{id}$.
     - $\ell'(c) = 0 \implies$ `NULL` (`Public`) if `is_nsfw = FALSE`; `tier_id('webnovel-pass')` (rank `5`) if `is_nsfw = TRUE`.

### 4.3 Formalization of `+N === N × (+1)` Equivalence & Mandatory Verification Requirements

In any **well-ordered** initial state ($f_0 \le \dots \le f_m = L$) with an upward-closed selected audience set $S_{\text{sel}}$ (e.g., `all` or `paid_only`) and sufficient headroom ($\forall k \in S_{\text{sel}}: f_k + N \le L$):
- **Final access distribution:** At step $t \in \{1..N\}$, $R^{(t)}(T_k) = \{c_1, \dots, c_{f_k + t \cdot \mathbb{1}_{k \in S_{\text{sel}}}}\}$ preserves cumulative containment; at $t = N$, $R^{(N)}(T_k) = R^*(T_k)$, producing identical $\ell'(c)$ and `required_tier_id(c)` for every $c \in E$.
- **Combined audience gains:** Step $t$ grants $T_k$ the disjoint slice $(f^{(t-1)}_k, f^{(t)}_k]$; uniting across $t = 1..N$ yields $(f_k, f_k + N \cdot \mathbb{1}_{k \in S_{\text{sel}}}]$, matching the single-batch gain set $\{c \in E \mid \ell'(c) \le k < \ell(c)\}$ (with baseline $k=0$ partitioned identically by `is_nsfw`).

**Mandatory Simulation & Regression Verification Requirements (No Property Accepted on Paper Alone):**
Before Phase 2 exits staging, the executable Postgres (`tests/chapter-release-postgres.test.mjs`) and JS (`tests/chapter-release-workbench.test.js`) suites MUST verify:
1. Exact `+N === N × (+1)` equivalence (`N = 1..4`) for `all`, `paid_only`, variable widths, zero-width intermediate tiers, and multi-boundary crossings.
2. Randomized fuzzing (100+ cases across **both well-ordered and irregular/gapped** distributions) asserting:
   - Strict non-revocation $\ell'(c) \le \ell(c)$ on every chapter.
   - Strict cumulative containment $R^*(T_0) \subseteq R^*(T_1) \subseteq \dots \subseteq R^*(T_m) = E$ on every output.
   - Set-containment inversion detection whenever $R_{\text{raw}}(T_{k-1}) \not\subseteq R_{\text{raw}}(T_k)$, including cases where $|R_{\text{raw}}(T_{k-1})| < |R_{\text{raw}}(T_k)|$.
3. Explicit comparison of stepped `+1` vs. batch `+N` behavior on irregular/gapped states (confirming healing order and expansion prompts match specification).

### 4.4 Worked Examples

| Scenario | Starting State | Operation | Resulting Sets / Frontiers & Movements |
|---|---|---|---|
| **1. Standard Publish + Advance All** | Well-ordered $f=[94, 100, 103, 106, 107]$ (`6/3/3/1`) | Publish `108` → Evil + Advance All (`+1`) | $f^*=[95, 101, 104, 107, 108]$. `108: Draft→Evil`, `107→Nemesis`, `104→Tyrant`, `101→Licker`, `95→Public` (or Pass if NSFW). Widths preserved `6/3/3/1`. |
| **2. Paid-Only Standalone +1** | Well-ordered $f=[94, 100, 103, 106, 107]$ | Advance Paid-Only (`+1`) | $f^*=[94, 101, 104, 107, 107]$. `107→Nemesis`, `104→Tyrant`, `101→Licker`; `95` stays Licker. Widths `7/3/3/0` (`+7/+10/+13/+13`), reported without auto-rebalance. |
| **3. Overlapping +3 across `6/2/2/3`** | Well-ordered $f=[95, 101, 103, 105, 108]$ | Advance All (`+3`) | $f^*=[98, 104, 106, 108, 108]$. **10 chapters move, 12 audience unlocks:** `96–98→Baseline`, `102–103→Licker`, **`104: Nemesis→Licker` (2 boundaries; gained by Tyrant & Licker)**, `105→Tyrant`, **`106: Evil→Tyrant` (2 boundaries; gained by Nemesis & Tyrant)**, `107–108→Nemesis`. Widths preserved `6/2/2/0`. |
| **4. 4-Boundary Crossing** | Well-ordered $f=[100, 101, 102, 103, 108]$ (`1/1/1/5`) | Advance All (`+4`) | $f^*=[104, 105, 106, 107, 108]$. **`104: Evil→Baseline` crosses 4 boundaries** (gained by Nemesis, Tyrant, Licker, Baseline); **`105: Evil→Licker`** (3 boundaries). Highlighted explicitly in preview. |
| **5. Zero-Width Intermediate Tier** | Well-ordered $f=[95, 101, 105, 105, 108]$ (`Tyrant === Nemesis`) | Advance All (`+2`) | $f^*=[97, 103, 107, 107, 108]$. `106–107: Evil→Tyrant` (gained by BOTH Nemesis & Tyrant). Neither tier stalls. |
| **6. Insufficient Surplus** | Well-ordered $f=[94, 100, 103, 107, 108]$ (Evil surplus = 1) | Advance All (`+3`) | **`preserve_gaps` (default):** $N_{\text{safe}}=1 \implies [95, 101, 104, 108, 108]$. **`max_available` (opt-in):** $[97, 103, 106, 108, 108]$ (warns Nemesis–Tyrant gap `4→2`). |
| **7. Unequal Hierarchy Inversion (Ordered)** | Well-ordered $f=[95, 101, 103, 105, 108]$ | Custom `Licker +4, Tyrant +1` | $f_{\text{raw}}=[95, 105, 104, 105, 108]$ inverted at Tyrant ($R_{\text{raw}}(\text{Licker}) \not\subseteq R_{\text{raw}}(\text{Tyrant})$). Blocked by default; opt-in closure $f^*=[95, 105, 105, 105, 108]$ notifies Tyrant receives `+2` instead of `+1`. |
| **8. Mature Multi-Boundary to Baseline** | Ch `102, 103` (Regular, Tyrant), Ch `104` (Mature, Nemesis) | Baseline reaches `104` | `102, 103 → Public (NULL)`; **`104 → Mature Access Pass (rank 5)`**. Announcement splits `Public: 103, 102` and `Mature Access Pass: 104 (18+)`. |
| **9. Reading-Order Gap on Publish** | `107` is Evil-only; `108` is Draft | Publish `108` directly to Nemesis | Blocked with `reading_order_inversion`. Offers: (1, Recommended) `107→Nemesis, 108→Evil`; (2) `107 & 108→Nemesis`; (3) Publish `108` anyway (`allow_reading_gap=true`). |
| **10. Gapped Set-Containment Inversion *(Count-Check Trap)*** | Irregular state on `101..104`: **`101` (Licker ✓ / Tyrant ✓), `102` (Licker 🔒 / Tyrant 🔒, Nemesis), `103` (Licker 🔒 / Tyrant ✓), `104` (Licker 🔒 / Tyrant ✓)**.<br>$R(\text{Licker})=\{101\}$ (`|·|=1`), $R(\text{Tyrant})=\{101,103,104\}$ (`|·|=3`). | Custom `Licker +1` (`Tyrant +0`) | $U_{\text{Licker}}=[102,103,104] \implies R_{\text{raw}}(\text{Licker})=\{101,102\}$ (**size 2**) vs. $R_{\text{raw}}(\text{Tyrant})=\{101,103,104\}$ (**size 3**). Even though `|Licker|=2 < |Tyrant|=3`, **set containment detects** $R_{\text{raw}}(\text{Licker}) \not\subseteq R_{\text{raw}}(\text{Tyrant})$ because `102 ∉ R_raw(Tyrant)`. Blocked by default; with `allow_hierarchy_expansion=true`, set-union closure gives $R^*(\text{Tyrant}) = \{101,102,103,104\}$ so **Tyrant inherits `102`** (`102 → Licker`), preserving cumulative access with zero revocation. |

---

## 5. Database Migration & Access-Preservation Strategy

### Critical Ordering Invariants (Single Atomic Transaction — Phase 1 Migration)

Live `can_user_read_chapter()` currently enforces `t.tier_rank >= 10` for mature chapters above `mature_code_max_chapter`. **Never zero `mature_code_max_chapter` before updating `can_user_read_chapter()`**—otherwise all 23 backfilled rank-5 mature chapters lock out every non-admin immediately.

*Promotion sequencing note:* Phase 1 and Phase 2 are developed and verified independently on staging, then **promoted together to production** (§11.3) so the unified access model, canonical ordering, legacy write-path DB guards, and daily Studio workflows launch atomically with zero vulnerable intermediate production window.

Execute strictly in this order inside `BEGIN ... COMMIT`:
1. **Capture pre-migration non-mutation baselines & suppress legacy notification trigger:**
   - Update `enqueue_chapter_publish_notifications()` first to early-return when `current_setting('app.suppress_chapter_notifications', true) = 'on'`, then execute `SET LOCAL app.suppress_chapter_notifications = 'on';`.
   - Capture pre-migration baselines inside the transaction for full non-mutation verification (wrapping `string_agg` in `COALESCE(..., 'empty')` so empty staging tables never yield `NULL` digests):
     - `reader_notifications`: `COUNT(*)` **AND** deterministic aggregate row digest over all columns (`md5(COALESCE(string_agg(row_to_json(t)::text, '|' ORDER BY id), 'empty'))`).
     - `reader_email_queue`: `COUNT(*)`, per-status breakdown (`GROUP BY status`), **AND** deterministic aggregate row digest over all columns (`md5(COALESCE(string_agg(row_to_json(t)::text, '|' ORDER BY id), 'empty'))`).
2. **Add canonical ordering, display numbering, and release behavior columns on `chapters`:**
   - `reading_position INTEGER` — backfilled deterministically per story via `ROW_NUMBER() OVER (PARTITION BY story_id ORDER BY chapter_order ASC, created_at ASC, id ASC)`, then altered to `NOT NULL`, `CHECK (reading_position >= 1)`, and constrained by `CONSTRAINT chapters_story_reading_position_uniq UNIQUE (story_id, reading_position) DEFERRABLE INITIALLY DEFERRED`. (Handles existing duplicate `chapter_order = 31` cleanly with distinct consecutive positions!) Also attach a `BEFORE INSERT` trigger on `chapters` that auto-assigns `NEW.reading_position := COALESCE(MAX(reading_position), 0) + 1` per `story_id` whenever `NEW.reading_position IS NULL`, ensuring drafts inserted directly during Phase 1 (before Phase 2 arrangement RPCs land) always satisfy `NOT NULL` + `UNIQUE`.
   - `display_number TEXT NULL` — backfilled from `chapter_order::text` (preserving `"31"` on both existing Ch 31 rows per Decision 7, and preserving combined-chapter numbering skips). Keep legacy `chapter_order` readable and synced during transition so no legacy consumer breaks.
   - `release_behavior TEXT NOT NULL DEFAULT 'standard' CHECK (release_behavior IN ('standard', 'fixed_audience'))`.
3. **Fix auth & catalog functions to single-source `required_tier_id` and canonical `reading_position`:**
   - `has_active_entitlement(target_user_id, target_tier_id)`: add `AND required.is_active = TRUE`.
   - `can_user_read_chapter(target_user_id, chapter_row)` (keep 3-arg overload delegating to 2-arg during transition so zero callers break): accept `t.tier_rank >= 5` for `is_nsfw = true`; require `t.is_active = TRUE`; remove `story_mature_max` branch; fail closed on `is_nsfw AND required_tier_id IS NULL`.
   - `get_chapter_catalog()` & `get_reader_chapter()`: order strictly by `reading_position ASC`; return `reading_position`, `display_number`, and `release_behavior`; emit `'locked_mature_code'` when `is_nsfw = true AND NOT can_read AND t.slug = 'webnovel-pass'` (rank `5`); remove `public_release_at` from public evaluation; handle withdrawn chapters cleanly (see §6.3).
   - `advance_reader_system_progress()` & `get_reader_system_state()`: delegate chapter eligibility to `can_user_read_chapter()` (closes Ch 93 bypass).
   - `chapters_entitled_select` & `chapters_public_free_select` RLS policies: delegate to updated `can_user_read_chapter()` / `chapter_is_public()`.
4. **Lossless access-preserving backfill (Locked-In Decisions 1 & 2):**
   - Record snapshot of pre-migration `(chapter_id, old_required_tier_id, old_chapter_order, old_mature_code_max_chapter)` in a lightweight migration audit table (or pre-generated companion rollback script) for `<30s` rollback.
   - Set `required_tier_id = webnovel-pass` on **all 23** published `is_nsfw = true` chapters with `chapter_order <= stories.mature_code_max_chapter` (the 21 Licker rows + Ch 93 + Ch 74).
   - Set `release_behavior = 'fixed_audience'` on `[NON CANON] Chapter 74` (`3502426f-...`) per Decision 1 (strict **0 access diffs across all 7 audiences**; owner may separately authorize Nemesis-exclusive later).
5. **Retire cutoff & deactivate zombie tier:**
   - Set `stories.mature_code_max_chapter = 0` (retain column inert in Phase 1 so old cached queries don’t throw column-missing errors; drop only in a later cleanup migration).
   - `UPDATE public.reader_access_tiers SET is_active = FALSE WHERE slug = 'member';` (preserves FK to revoked demo key `LOCAL-DE`).
6. **Enforce DB invariants & FK hardening:**
   - `ALTER TABLE public.chapters ADD CONSTRAINT chapters_nsfw_requires_tier_chk CHECK (NOT COALESCE(is_nsfw, FALSE) OR required_tier_id IS NOT NULL);`
   - `BEFORE INSERT OR UPDATE OF is_nsfw, required_tier_id, is_published` trigger verifying `required_tier_id` (when set) references an active tier (`is_active = TRUE`) with `tier_rank >= 5` when `is_nsfw = TRUE`.
   - Replace `chapters_required_tier_id_fkey` (`ON DELETE SET NULL`) with `ON DELETE RESTRICT`.
7. **Full Post-Migration Non-Mutation Assertions (inside txn — fails & rolls back on ANY mutation):**
   - `reader_notifications`: post `COUNT(*)` == pre `COUNT(*)` **AND** post aggregate row digest == pre aggregate row digest (verifies zero inserts AND zero modifications to any existing row).
   - `reader_email_queue`: post `COUNT(*)` == pre `COUNT(*)`, post status breakdown == pre status breakdown, **AND** post aggregate row digest == pre aggregate row digest (verifies zero inserts, zero status changes, and zero requeues).
   - Zero historical announcement rows created; zero outbound sends dispatched.
   - *(Note: the previously noted `6,585` / `6,542` figures represent estimated trigger loop exposure without suppression, not guaranteed new deliveries; full row-digest equality verifies strictly zero mutation.)*
   - `NOTIFY pgrst, 'reload schema';`

---

## 6. Shared Database & Frontend Interface Contracts

### 6.1 Core New Tables & Additive Columns (Phases 1–4)

- **Additive columns on `public.chapters` (Phase 1):**
  - `reading_position integer NOT NULL CHECK (reading_position >= 1)` with `UNIQUE (story_id, reading_position) DEFERRABLE INITIALLY DEFERRED`.
  - `display_number text NULL` (reader-facing label, e.g., `"31"`, `"30.5"`, `"31 Part I"`, or `NULL` for unnumbered bonus/interludes; backfilled from `chapter_order::text`, with legacy `chapter_order` kept readable/synced during transition).
  - `release_behavior text NOT NULL DEFAULT 'standard' CHECK (release_behavior IN ('standard', 'fixed_audience'))`.
  - *Future extensibility:* nullable `volume_id uuid NULL` / `arc_id uuid NULL` can be added in a later phase without altering `reading_position` uniqueness or release-engine semantics.
- **`public.chapter_release_batches` (Phase 2):** `id uuid PK`, `story_id uuid NOT NULL FK`, `batch_type text CHECK (batch_type IN ('publish','advance','scheduled','manual','unpublish','undo','rebalance'))`, `summary_label text NOT NULL`, `idempotency_key text NULL`, `request_hash text NULL`, `reverts_batch_id uuid NULL FK`, `reverted_at timestamptz NULL`, `patreon_status text NOT NULL DEFAULT 'not_posted' CHECK (patreon_status IN ('not_posted','copied','posted'))`, `patreon_copied_at timestamptz NULL`, `patreon_posted_at timestamptz NULL`, `created_by uuid NULL`, `created_at timestamptz NOT NULL DEFAULT now()`. Unique partial index: `(story_id, idempotency_key) WHERE idempotency_key IS NOT NULL`.
- **`public.chapter_release_batch_items` (Phase 2):** `id uuid PK`, `batch_id uuid NOT NULL FK ON DELETE CASCADE`, `chapter_id uuid NULL FK ON DELETE SET NULL`, `reading_position_snapshot int NOT NULL`, `display_number_snapshot text NULL`, `chapter_order_snapshot int NOT NULL`, `chapter_title_snapshot text NOT NULL`, `is_nsfw_snapshot boolean NOT NULL`, `release_behavior_snapshot text NOT NULL`, `action text CHECK (action IN ('published','tier_changed','unpublished','reverted'))`, `from_published boolean NOT NULL`, `to_published boolean NOT NULL`, `from_tier_id uuid NULL`, `to_tier_id uuid NULL`, `from_tier_rank int NULL`, `to_tier_rank int NULL`.
- **`public.chapter_release_schedules` (Phase 3):** `id uuid PK`, `story_id uuid NOT NULL FK`, `chapter_id uuid NOT NULL FK ON DELETE CASCADE`, `schedule_kind text CHECK (schedule_kind IN ('publish_draft','tier_drop'))`, `expected_from_published boolean NOT NULL`, `expected_from_tier_id uuid NULL`, `target_tier_id uuid NULL`, `advance_mode text NOT NULL DEFAULT 'none' CHECK (advance_mode IN ('none','paid_only','all'))`, `release_at timestamptz NOT NULL`, `show_reader_timer boolean NOT NULL DEFAULT true`, `announce_discord boolean NOT NULL DEFAULT true`, `status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','processing','completed','canceled','needs_review','failed'))`, `conflict_reason text NULL`, `executed_batch_id uuid NULL FK`, `created_by uuid NULL`, `created_at/updated_at`. Partial unique index: `UNIQUE (chapter_id) WHERE status IN ('pending','processing')`.
- **`public.discord_announcements` (Phase 4):** `id uuid PK`, `story_id uuid NOT NULL FK`, `release_batch_id uuid NOT NULL UNIQUE FK`, `status text CHECK (status IN ('pending_grace','sending','sent','retract_pending','retracting','edited','deleted','canceled','retry_wait','failed','paused'))`, `send_after timestamptz NOT NULL`, `discord_message_id text NULL`, `attempt_count int NOT NULL DEFAULT 0`, `next_retry_at timestamptz NULL`, `retract_requested_at timestamptz NULL`, `last_error_code text NULL`, `payload_snapshot jsonb NOT NULL`, `sent_at timestamptz NULL`, `updated_at timestamptz NOT NULL DEFAULT now()`.
- **Additive columns on existing tables (Phases 2–4):**
  - `reader_notifications.release_batch_id uuid NULL FK`
  - `reader_email_queue.release_batch_id uuid NULL FK`, `reader_email_queue.send_after timestamptz NULL`
  - `story_access_policies.rules` JSON extended cleanly with `grace_seconds` (default `180`), `announcements_paused` (default `false`), `discord_role_id` (default `null`), `hide_mature_titles_in_discord` (default `false`).

### 6.2 Authoritative Release & Arrangement Engine RPCs (All `SECURITY DEFINER`, `SET search_path = public`)

| RPC | Phase | Caller | Purpose & Key Contract |
|---|---|---|---|
| `unpublish_chapters(p_story_id, p_chapter_ids uuid[], p_idempotency_key text)` | Phase 1–2 | Admin | Independent of editor prose saves. Sets `is_published = FALSE`, cancels pending schedules (Phase 3+), withdraws unread notifications & `queued` emails, logs `batch_type = 'unpublish'` (Phase 2+), flags Discord cancel/delete/patch (Phase 4+), returns reading-gap warnings. |
| `preview_chapter_release(p_story_id, p_request jsonb)` | Phase 2 | Admin (`is_admin()`) | Read-only deterministic set-containment simulation returning `{ state_fingerprint, reader_gains[], chapter_movements[], warnings[], blocking_conflicts[], after_tally, readiness_checks[] }`. Never mutates DB. |
| `apply_chapter_release_batch(p_story_id, p_request jsonb, p_expected_fingerprint text, p_idempotency_key text)` | Phase 2 | Admin or trusted release worker | Locks `stories FOR UPDATE`, checks `idempotency_key` FIRST (`already_applied` / `idempotency_conflict`), verifies `state_fingerprint` SECOND (`stale_preview` + fresh preview), sets `SET LOCAL app.allow_chapter_access_write = 'on'`, commits chapters + batch + items + release-oriented notifications + optional Discord queue row atomically. |
| `reorder_story_chapters(p_story_id, p_ordered_chapter_ids uuid[], p_expected_fingerprint text, p_idempotency_key text)` | Phase 2 | Admin (`is_admin()`) | Atomically updates `reading_position = 1..N` (syncing legacy `chapter_order` during transition) under `stories FOR UPDATE` + deferred unique constraint. Verifies exact chapter permutation and `expected_state_fingerprint`. Never modifies access, publish state, NSFW, `release_behavior`, `title`, history, or notifications; returns `new_state_fingerprint`, `reading_order_gaps[]`, and `schedule_warnings[]`. |
| `insert_chapter_at_position(p_story_id, p_target_position int, p_payload jsonb, p_expected_fingerprint text)` | Phase 2 | Admin (`is_admin()`) | Atomically shifts `reading_position >= p_target_position` by `+1` under deferred unique constraint and inserts a new draft (`is_published = FALSE`, optional `display_number`) at `p_target_position` without touching existing published `display_number` or `title`. |
| `undo_chapter_release_batch(p_story_id, p_batch_id uuid, p_idempotency_key text)` | Phase 2 | Admin | Enforces latest-non-reverted + live-match preconditions; restores `from_*`; stamps `reverted_at`; appends `batch_type = 'undo'`; withdraws notifications/emails; triggers Discord retraction. |
| `update_release_batch_posting_status(p_batch_ids uuid[], p_status text)` | Phase 2 | Admin | Transitions `not_posted → copied → posted` (never downgrades `posted` on re-copy). |
| `upsert_chapter_release_schedule(...)` / `cancel_chapter_release_schedule(p_schedule_id)` | Phase 3 | Admin | Creates/edits/cancels committed schedules; validates starting state & NSFW floor. |
| `run_due_chapter_schedules(p_limit int)` | Phase 3 | Trusted release worker / scheduler | Claims due schedules (`FOR UPDATE SKIP LOCKED` + story `FOR UPDATE`), validates expected state (sets `needs_review` on conflict; zero silent substitution), invokes `apply_chapter_release_batch` with deterministic idempotency key `schedule:<id>`. |
| `rebalance_story_access(p_story_id, p_allow_revocations boolean, p_expected_fingerprint text, p_idempotency_key text)` | **Phase 5 (Deferred)** | Admin | Explicit Admin-only rebalance against `story_access_policies`; respects `fixed_audience` & NSFW floor; blocks if revocations exist without `p_allow_revocations = true`; silent notifications by default. |

*Story `state_fingerprint` definition:* Deterministic hash computed over the story's ordered chapter tuples `(id, reading_position, is_published, required_tier_id, is_nsfw, release_behavior)` so any concurrent publish, tier edit, unpublish, or chapter rearrangement invalidates stale previews cleanly.

### 6.3 Legacy Write-Path & Reader Contracts

- **DB Write Guard (Phase 2 — promoted to production together with Phase 1):** Trigger on `chapters` rejects direct `UPDATE` changing `is_published`, `required_tier_id`, `release_behavior`, or `reading_position` unless `current_setting('app.allow_chapter_access_write', true) = 'on'` (set only inside Release & Arrangement Engine RPCs), while keeping prose/title/notes/cover/preview/`display_number` `UPDATE`s unrestricted. This closes ALL legacy `admin.html` (`admin.html:2171` auto-recalc!) and `writer.html` bypasses at the database layer.
- **Legacy UI Neutralization (Phase 1):** Remove the `DB.recalculateStoryAccess()` auto-call at `admin.html:2171` and `Forms.saveRollingPolicy` (`admin.html:5693`); display a banner directing chapter publishing and arrangement to `studio.html`.
- **Reader Catalog & Withdrawn Chapter Contract:**
  - `get_chapter_catalog()` orders strictly by `reading_position ASC`, returns `reading_position`, `display_number`, `release_behavior`, and (Phase 3+) `next_unlock_at`, `next_unlock_tier_id`, `next_unlock_tier_name`, `next_unlock_tier_rank` (populated ONLY for committed `pending` `tier_drop` schedules with `show_reader_timer = true`).
  - `get_reader_chapter()` computes previous/next chapter navigation strictly from `reading_position ASC`, returns `reading_position` and `display_number`, and returns `{ access_state: 'temporarily_unavailable', can_read: false, title: null, content: null }` ONLY when a chapter row is `is_published = FALSE` AND has an `'unpublish'` history item (zero leakage of never-published drafts; fixes generic 404 on pulled links).

---

## 7. Studio & Reader UX Workflows

### Author UX (`studio.html` ONLY — Locked-In Decision 6)

1. **`Writer → Chapters` (Daily Command Center — zero need to visit Admin):**
   - **Release Overview & Tier Tally Strip:** Displays every tier’s **slot count vs. target**, **chapter range**, **cumulative advance** (`+6`, `+9`, `+12`, `+13`), **surplus**, and separate **bonus** count (`12 advance · 1 bonus`), plus next committed schedule. Clicking any tier filters the chapter table.
   - **Primary Controls:** `[ Advance +1 ]`, `[ Rearrange ]`, `[ Schedule ]` (Phase 3), `[ Release history (N unposted) ]`, `[ + New chapter ]`.
   - **Filter Tabs:** `All` · `Drafts` · `Published` · `Scheduled` · `Fixed` · **`Issues`** (surfaces invalid mature tiers, inactive tiers, duplicate `display_number` entries like existing Ch 31, reading-order gaps, conflicted `needs_review` schedules, failed Discord deliveries, embedded media tier mismatches).
   - **Unified Chapter Row Action Menu (`⋯` button AND Right-Click Context Menu — see §7A):** Identical grouped menu accessible by clicking `⋯` OR right-clicking anywhere on a chapter row:
     `Edit` · `Open in reader` · `Copy link` | `Insert before` · `Insert after` · `Move to…` · `Duplicate as draft` | `Change audience` · `Schedule release` · `Set fixed audience` | **`Unpublish`** | `Delete permanently` (visually separated).
   - **Floating Bulk Bar:** `Copy access list` · `Mark NSFW` · `Clear NSFW` · `Change audience` · **`Unpublish`** · `Clear` (and in `Rearrange` mode: `Move together` · `Move to start` · `Move to end` · `Clear`).
2. **`Writer → Editor`:**
   - **Publish & Cascade Modal:** Pick initial audience (defaults to `Resident Evil` surplus = *Publish only* with inline schedule option in Phase 3; or `Resident Nemesis` = *Publish + Advance All / Paid Only / Publish Only*), live **Reader Gains / Chapter Movements** tabs, continuity & readiness warnings (including embedded Media Post & mature Gallery tier mismatches via `StudioDB.getMediaPostsLookup()`), Discord grace-window toggle (Phase 4).
   - **`Chapter Position` Section in Settings Inspector (Phase 2 — see §7A):** Shows `Reading position X of N`, editable `Display number`, direct prev/next chapter links, `Change position`, and `Insert before/after`.
   - **Independent Unpublish:** Top-bar `Unpublish (Draft)` and Settings-drawer `Revert to Draft (Unpublish)` call `unpublish_chapters()` directly—**never** saving dirty unsaved editor prose!
   - **Compact Release Receipt Toast/Card:** Immediate post-release receipt with `[ Copy access list ]`, `[ Send Discord now ]` / `[ Cancel Discord ]` (Phase 4), `[ Undo ]`.
3. **`Release History` Drawer (in `Writer → Chapters`):**
   - Reverse-chronological immutable batches showing Discord delivery badge (Phase 4: `Sending in 2:45 [Send now] [Cancel]` / `Sent ✓` / `Edited` / `Deleted` / `Failed [Retry]`) and Patreon status (`Not posted` / `Copied` / `Posted`).
   - Multi-select checkboxes (including non-consecutive selections!) + **`Select all unposted`**, **`Copy access list`** (toggle **Format A: New by audience** [default] vs. **Format B: Minimum access**), **`Mark as posted`**, and **`Undo latest release`**.
4. **`Admin → Access`:**
   - Target window policy editor (`6 / 3 / 3`), Discord webhook settings (Phase 4: grace duration, optional role ping disabled by default, mature title-hiding toggle, emergency `Pause automatic announcements` switch, `Test webhook`), Provider Mappings, and Access Keys. *(Explicit Administrative Rebalance is deferred to optional Phase 5.)*

### Reader UX (`index.html`)

- **Canonical Reading Order & Display Numbers (Phase 1):** Catalog listing and in-reader Previous/Next navigation follow `reading_position ASC` and render `display_number` (when present) alongside `title`, seamlessly supporting decimal interludes (`"30.5"`), part labels (`"31 Part I"`), and unnumbered bonus chapters (`NULL`).
- **Terminology & Clarity Cleanup (Phase 1):** Replace generic `"Member locked"` / `"Member access"` strings across `backend.js`, `utils.js`, `story-reader.js`, `home-library.js`, `account-access.js`, and `sheets.js` with concrete tier names (`Requires Resident Tyrant or higher`, `Mature Access Pass`, `Public`). Remove `story.mature_code_max_chapter` coupling in `backend.js:241` and `story-reader.js:281`, and fix `utils.js:295` `daysUntil` hardcoded `2026-06-24` bug.
- **Withdrawn Chapters (Phase 1–2):** Direct link to an unpublished chapter displays `"This chapter is temporarily unavailable."` instead of generic 404 or misleading subscription expiry copy.
- **Personalized Countdown Timers (Phase 3):** Rendered on Home cards, Chapter Catalog, Locked Chapter screen, and `VIEWS.calendar` using the reader’s local timezone.
  - *Evil surplus dropping to Nemesis:* Evil sees `Read chapter`; Nemesis sees **`Unlocks for you in 2d 4h`**; Tyrant/Licker/Pass/Guest see **`Drops to Resident Nemesis · Dec 23`** (never falsely implying it unlocks for them).
  - At `00:00`, client refreshes authorization once (displaying `"Release processing…"` briefly if scheduler tick is in flight) and refreshes on tab return (`visibilitychange`).

---

## 7A. Chapter Arrangement, Canonical Reading Order, Display Numbering & Right-Click Context Menu

### 7A.1 Six Orthogonal Chapter Properties

Manual chapter rearranging previously overloaded a single integer `chapter_order` for reading sequence, visible chapter numbering, and rolling-access math—causing duplicate `chapter_order = 31` rows and fragile edits. The system now strictly separates six orthogonal properties on `public.chapters`:

| # | Property | Column & Constraint | Role & Invariant |
|---:|---|---|---|
| **1** | **Permanent identity** | `id uuid PK` | Immutable across all edits, moves, and renumbers. Anchors URLs, comments, reading progress, media links, schedules, and release history. |
| **2** | **Canonical reading order** | `reading_position integer NOT NULL CHECK (>= 1)`<br>`UNIQUE (story_id, reading_position) DEFERRABLE INITIALLY DEFERRED` | Single authoritative sequence across the release engine (`E`), reader catalog/prev-next navigation, and Studio list. Backfilled deterministically during Phase 1 from `(chapter_order ASC, created_at ASC, id ASC)`, cleanly resolving duplicate `chapter_order = 31`. |
| **3** | **Reader-facing display number** | `display_number text NULL` | Editorial label shown to readers (`"31"`, `"30.5"`, `"31 Part I"`, or `NULL` for unnumbered bonus/interludes). Backfilled from `chapter_order::text`. Legacy `chapter_order` remains readable and best-effort synced during transition so nothing breaks. |
| **4** | **Chapter title** | `title text` | Author's prose title. **Never silently rewritten** by rearranging or renumbering. |
| **5** | **Release behavior** | `release_behavior text` (`'standard' \| 'fixed_audience'`) | Controls advancement eligibility; never altered by rearrangement. |
| **6** | **Minimum audience** | `required_tier_id uuid NULL` | Single cumulative access gate; never altered by rearrangement. |

*Future Volume / Arc compatibility:* Nullable `volume_id uuid NULL` and `arc_id uuid NULL` columns can be added in a future phase without altering `reading_position` uniqueness, release-engine semantics, or `reorder_story_chapters()`. No Volume/Arc UI or tables are built in Phases 1–4.

### 7A.2 Phase 2 Writer UI — `Rearrange` Mode (`Writer → Chapters`)

Entering **`Rearrange`** mode switches the chapter table into a safe local-draft arrangement workspace (preventing accidental drags during ordinary publishing):
- **Drag-and-drop handles** on every chapter row for direct reordering.
- **Multi-select + `Move together`:** Select two or more chapters (contiguous or non-contiguous) and move them as a preserved-order block before/after any target chapter, or to start/end.
- **Direct insertion & placement:** `Insert chapter before`, `Insert chapter after`, **`Move chapter to…`** (searchable destination modal matching `display_number`, `title`, or `reading_position`, letting the author pick `Before <chapter>` or `After <chapter>`), plus quick **`Move to start`** / **`Move to end`**.
- **Keyboard & mobile accessibility:** Row Move Up / Move Down buttons, keyboard move controls, and the `Move chapter to…` modal ensure 100% parity without pointer drag-and-drop.
- **Unsaved Undo / Redo & explicit commit:** Local undo/redo stack for unsaved moves; explicit **`Save Order`** (commits atomically via `reorder_story_chapters()` with `expected_state_fingerprint`) and **`Cancel`** (discards unsaved moves with confirmation if dirty).
- **Optional Renumbering Modal:** Available as an explicit opt-in action (never automatic on save):
  - **Preserves existing published `display_number` values by default** (default mode only fills blank draft numbers or applies targeted edits such as `"30.5"`).
  - Full sequential renumbering of published chapters requires explicit confirmation and displays a preview diff clearly stating that **`chapters.title` is never modified**.

### 7A.3 Phase 2 Writer UI — Editor `Chapter Position` Section (Settings Inspector)

Inside `Writer → Editor`'s Settings inspector, a dedicated **`Chapter Position`** card surfaces:
- **`Reading position X of N`** (live canonical position in story).
- Editable **`Display number`** field (`"31"`, `"30.5"`, `"31 Part I"`, or empty for unnumbered).
- Direct **`Previous chapter`** / **`Next chapter`** links following `reading_position`.
- **`Change position`** button (opens the searchable destination picker and saves via `reorder_story_chapters()`).
- **`Insert chapter before`** / **`Insert chapter after`** buttons (calls `insert_chapter_at_position()` without disturbing existing published `display_number` values).

### 7A.4 Phase 2 Writer UI — Right-Click Context Menu on Chapter Rows (`Writer → Chapters`)

Right-clicking (`contextmenu`) anywhere on a chapter row in `Writer → Chapters` opens the **exact same grouped action menu** as the row’s `⋯` button, positioned at the pointer coordinates:

1. **Navigation:** `Edit` · `Open in reader` · `Copy link`
2. **Arrangement:** `Insert before` · `Insert after` · `Move to…` · `Duplicate as draft`
3. **Access & Scheduling:** `Change audience` · `Schedule release` *(Phase 3)* · `Set fixed audience` *(toggles with `Set standard release`)*
4. **Publication:** `Unpublish` *(or `Publish…` for drafts)*
5. **Destructive (visually separated):** `Delete permanently`

**Interaction & Accessibility Rules:**
- **Single shared menu component:** Both right-click and the `⋯` button invoke the exact same menu renderer and action handlers so items and permissions never drift.
- **Viewport-edge clamping:** Menu position is measured and clamped within the viewport (flipping upward/leftward automatically near bottom or right edges).
- **Clean dismissal:** Closes on `Escape`, click outside, scroll/resize, or opening another row’s menu; restores focus predictably.
- **Keyboard & touch parity:** The visible `⋯` button remains on every row for keyboard navigation and touch devices.

### 7A.5 Strict Rearrangement Safety Invariants

1. **Zero automatic access, publication, NSFW, fixed-audience, or release-history mutations:** Rearranging only updates `reading_position` (and best-effort legacy `chapter_order` sync). It never touches `required_tier_id`, `is_published`, `is_nsfw`, `release_behavior`, `title`, or `chapter_release_batches` / `chapter_release_batch_items`.
2. **Zero notifications, emails, or Discord announcements:** Rearranging generates 0 rows in `reader_notifications`, `reader_email_queue`, and `discord_announcements`.
3. **Reading-continuity gap detection:** `reorder_story_chapters()` checks the post-reorder sequence `E` for any tier inversion ($\exists\, i < j : \ell(c_i) > \ell(c_j)$) or mid-story unpublished draft gaps, returning explicit warnings surfaced in the UI and `Issues` tab without silently altering chapter access.
4. **Stale preview invalidation:** Because `reading_position` is part of the story’s `state_fingerprint`, any open Publish, Advance, or Rearrange dialog in another tab fails safely with `stale_preview` and refreshes before mutating.
5. **Schedule revalidation without silent substitution:** Every `chapter_release_schedules` row stays bound to its immutable `chapter_id` (never silently transferring to a different chapter that moved into the old position). If a reorder creates a continuity conflict involving a pending schedule, the engine surfaces a warning / `needs_review` indicator for author confirmation.
6. **Zero legacy rolling recalculation:** Legacy `admin.html` rolling recalculation stays neutralized in UI and blocked by DB write guards.
7. **Future Volume/Arc compatibility:** Adding nullable `volume_id` / `arc_id` later requires zero breaking changes to `reading_position` or `reorder_story_chapters()`.

---

## 8. Release History, Copy Access List & Notification Semantics

### Three Distinct Concepts (Derived, Not Redundantly Stored)

For chapter $c$ (`is_nsfw`), define its valid audience ladder $\mathcal{A}(c)$:
- Regular (`is_nsfw = false`): `[Public(0), Licker(10), Tyrant(20), Nemesis(30), Evil(40)]`
- Mature (`is_nsfw = true`): `[MaturePass(5), Licker(10), Tyrant(20), Nemesis(30), Evil(40)]`

For any single forward transition item $b$ (`from_published, from_rank → to_published=true, to_rank`, with `from_rank = +∞` when `from_published = false`):
- `previous_min_audience`, `new_min_audience`, and:
  $$\text{gained}(b) = \{ A \in \mathcal{A}(c_{\text{live}}) \mid b.\text{to\_rank} \le \text{rank}(A) < b.\text{from\_rank} \}$$

### Multi-Batch Combining (Exact Per-Item Union — Safe for Non-Consecutive Selections) & Dual Copy Modes

> **Why a `[earliest prev_rank, latest to_rank]` span formula is prohibited:** If chapter `104` moved `Evil→Nemesis` on Monday, `Nemesis→Tyrant` on Tuesday, and `Tyrant→Licker` on Wednesday, selecting **Monday + Wednesday (excluding Tuesday)** under a span formula would compute `[40, 10]` and **falsely advertise Tyrant's unselected Tuesday gain**. Combining must therefore unite only the individually selected batch items.

Across any user-selected set of release batches $S_{\text{batches}}$ (consecutive **or** non-consecutive), for each unique `chapter_id` $c$:
1. **Exclude invalid batches & non-live chapters:**
   - Exclude undone/reverted batches (`reverted_at IS NOT NULL`) and non-gain batch types (`undo`, `unpublish`).
   - Exclude deleted or currently unpublished chapters (`is_published = FALSE`), surfacing an explicit exclusion count and warning banner.
2. **Per-item gain computation:** For each selected forward batch item $b \in \text{selected}(c)$ with `b.to_published = true` and `b.to_rank < b.from_rank`:
   $$\text{gained}(b) = \{ A \in \mathcal{A}(c_{\text{live}}) \mid b.\text{to\_rank} \le \text{rank}(A) < b.\text{from\_rank} \}$$
3. **Union across ONLY the selected batch items:**
   $$U_{\text{selected}}(c) = \bigcup_{b \in \text{selected}(c)} \text{gained}(b)$$
4. **Live-eligibility clamp & reversal exclusion:**
   $$U_{\text{effective}}(c) = \{ A \in U_{\text{selected}}(c) \mid \text{rank}(A) \ge \text{live\_rank}(c) \}$$
   - Also exclude any item gain explicitly reversed by a subsequent `undo` or tightening (`rank(A) >= live_rank(c)` automatically guarantees that an accidental `Public (0)` corrected to `Nemesis (30)` has `live_rank = 30` and **NEVER** advertises `Public`, `Licker`, or `Tyrant`).
   - Emit an explicit warning whenever a selected chapter was subsequently tightened/corrected or unpublished after the selected batch.
5. **Format A — New chapters by audience *(default for Patreon & Discord)*:**
   - Place chapter $c$ into every audience section $A \in U_{\text{effective}}(c)$.
   - **Deduplicate within each audience, NEVER across audiences.**
   - Order audience sections highest rank first (`Evil → Nemesis → Tyrant → Licker → Mature Access Pass → Public`); omit empty sections.
   - Sort chapters within each section **descending by canonical `reading_position`**.
6. **Format B — Minimum access by chapter *(compact admin reference / legacy compatibility)*:**
   - Group each surviving live chapter once by `live_rank` (sorted descending by `reading_position`), preserving `js/studio/writer-workbench.js` HTML + Markdown headings (`Unlocked for ... and higher tiers:`).

#### Worked Example — Non-Consecutive Monday + Wednesday Selection (Tuesday Excluded)

Suppose Chapter `104` (Regular) has three committed batches:
- **Monday ($B_1$):** `Evil (40) → Nemesis (30)` $\implies \text{gained}(B_1) = \{\text{Nemesis}(30)\}$
- **Tuesday ($B_2$, unselected):** `Nemesis (30) → Tyrant (20)` *(not in selection)*
- **Wednesday ($B_3$):** `Tyrant (20) → Licker (10)` $\implies \text{gained}(B_3) = \{\text{Licker}(10)\}$
- **Current live state:** `Licker (10)` (`live_rank = 10`).

| Author Selection | Per-Item Union $U_{\text{selected}}(104)$ | Live-Clamped $U_{\text{effective}}(104)$ | Result |
|---|---|---|---|
| **Monday ($B_1$) + Wednesday ($B_3$)** *(Tuesday excluded)* | $\{\text{Nemesis}\} \cup \{\text{Licker}\}$ | **`{Nemesis, Licker}`** | **Tyrant is strictly excluded.** Only Monday's Nemesis gain and Wednesday's Licker gain are listed. |
| **Mon + Tue + Wed ($B_1, B_2, B_3$)** | $\{\text{Nemesis}\} \cup \{\text{Tyrant}\} \cup \{\text{Licker}\}$ | **`{Nemesis, Tyrant, Licker}`** | Identical to a single `+3` release. |
| **Accidental `Evil→Public` ($B_1$) later corrected to `Nemesis (30)`** | $\{\text{Nemesis}, \text{Tyrant}, \text{Licker}, \text{Public}\}$ | **`{Nemesis}`** (`rank >= 30`) | **Public/Licker/Tyrant never advertised**; UI emits `"subsequently corrected"` warning. |

### Release-Oriented Notifications

- **Targeting:** Insert into `reader_notifications` (and `reader_email_queue` with `send_after = now() + grace_window` and `release_batch_id`) strictly for readers where `can_read(u, c_after) AND NOT can_read(u, c_before)` and `pref.new_chapters_enabled = TRUE` and `pref.minimum_tier_rank <= LEAST(reader_effective_rank, prev_rank - 1)`.
- **Zero spam:** No alerts on prose/title edits, chapter rearrangement, historical migration, undo, or unpublish.
- **Email isolation:** Existing ~34.5k legacy rows in `reader_email_queue` have `release_batch_id IS NULL` and stay strictly untouched.

---

## 9. Scheduling & Retraction Behavior

### Scheduling Rules (Phase 3)
- **Phase 3A priority:** `tier_drop` (e.g., Evil Surplus → Nemesis, with `advance_mode = 'none' | 'paid_only' | 'all'`), followed immediately by `publish_draft` (hidden until live) and batch-generated individual schedule creation (no complex RRULE engine).
- **Single authoritative unlock (infrastructure finalized in Phase 3):** Scheduled releases execute exclusively through `run_due_chapter_schedules()` invoked by an isolated Phase 3 scheduler trigger. **Final scheduling infrastructure selection—isolated Cloudflare Cron Worker vs. Supabase `pg_cron` + `pg_net`—is deliberately deferred until Phase 3** so the simplest reliable transport is chosen after Phases 1–2 burn in. Zero dynamic pending-schedule evaluation in `can_user_read_chapter()`.
- **Conflict & rearrangement safety:** Explicit `(chapter_id, expected_from_published, expected_from_tier_id)` binding. Manual early release prompts `"Release now and cancel schedule"`. Chapter rearrangement never substitutes another chapter into a schedule's slot; any unexpected tier drift or continuity conflict transitions the schedule to `needs_review` with `conflict_reason`.

### Unpublish vs. Undo vs. Delete Matrix

| Operation | Prose / ID / Comments | Pending Schedules | Notifications & Queued Emails | Release History | Discord Announcement |
|---|---|---|---|---|---|
| **Unpublish** *(independent of unsaved editor prose)* | Preserved | Canceled | Unread alerts removed; `queued` emails canceled | Appends `unpublish` batch | Cancels `pending_grace`; `DELETE` sent msg if 0 live chapters remain, else `PATCH` |
| **Undo latest release** *(guarded against newer conflicting changes)* | Preserved | Conflict-checked | Batch alerts removed; unsent emails canceled | Stamps `reverted_at` + appends `undo` batch | Cancels `pending_grace` or `DELETE`s sent msg |
| **Delete** *(stronger confirmation)* | Destroyed | Cascade deleted | Cascade deleted | Snapshot retained (`chapter_id` set `NULL`) | Retracts (`cancel` / `DELETE` / `PATCH`) before delete |

### Discord Webhook Delivery & Retraction State Machine (Phase 4 — Locked-In Decision 5)
- **Transport:** Discord Incoming Webhook (`POST ?wait=true`, `PATCH .../messages/{id}`, `DELETE .../messages/{id}`) wrapped behind a clean 3-method interface so upgrading to a REST Bot later requires zero DB or UI changes. Webhook URL stored strictly in Supabase Edge Function secrets (never in browser JS or `site_settings`).
- **States:** `pending_grace` (default 180s; `[Send now]` / `[Cancel]`) → `sending` → `sent` → (`retract_pending` → `retracting` → `edited` | `deleted`), plus `canceled`, `retry_wait` (`429` honoring `Retry-After` / transient `5xx`, max 4 attempts), `failed` (permanent `401/403` with Studio retry), and `paused` (global `announcements_paused` switch).
- **In-flight race safety:** Unpublish/undo during `sending` sets `retract_requested_at = now()`; dispatcher checks it immediately after storing `discord_message_id` and executes `DELETE`/`PATCH` on the spot.
- **Idempotency & hygiene:** `HTTP 404` on `DELETE`/`PATCH` → `deleted`. Explicit `allowed_mentions` (`{"parse":[],"roles":[]}` by default — **no automatic role pings**; optional explicit role later). **No automatic crossposting.** Optional `hide_mature_titles_in_discord` suppression for general channels; never send excerpts or NSFW images.

---

## 10. Edge-Case & Regression-Test Matrix

All cases below will be automated in `tests/chapter-release-postgres.test.mjs` (disposable local PG, mirroring `tests/webnovel-mature-threshold-postgres.test.mjs`), `tests/chapter-release-workbench.test.js` (`node:test`), `tests/chapter-release-dispatcher.test.mjs` (mocked Discord `fetch`), and replayed on hosted staging `hrhoaodazzctmzuhsicp`:

| # | Category | Test / Invariant Verified |
|---:|---|---|
| 1 | Access & DB Floor | `is_nsfw=true` rejects `required_tier_id=NULL`, rank `< 5`, and inactive tiers; `ON DELETE RESTRICT` blocks deleting referenced tiers; `has_active_gallery_subscription()` rejects rank 5; `advance_reader_system_progress` & `get_reader_system_state` honor `can_user_read_chapter`. |
| 2 | Migration Parity & Non-Mutation | Before/after matrix across all 95 chapters × 7 reader audiences + Admin shows **strict 0 diffs** (all 23 mature chapters preserved at `Mature Access Pass`, Ch 74 marked `fixed_audience`); `reader_notifications` pre/post `COUNT(*)` AND aggregate row digest match identically; `reader_email_queue` pre/post `COUNT(*)`, status breakdown, AND aggregate row digest match identically; 0 historical announcements / 0 sends. |
| 3 | Standard Ladder | `6/3/3+1`: publish+advance all, standalone `+1`, paid-only `+1` (`Licker 7/6` preserved without auto-rebalance). |
| 4 | Overlapping `+3` | `6/2/2/3` + Advance All `+3`: `104→Licker` (2 boundaries), `106→Tyrant` (2 boundaries); 10 chapters moved, 12 audience unlocks; widths preserved `6/2/2/0`. |
| 5 | 3–4 Boundary Cross | `1/1/1/5` + Advance All `+4`: `104: Evil→Baseline` (4 boundaries), `105: Evil→Licker` (3 boundaries), flagged in preview. |
| 6 | `+N === N×(+1)` Simulation | Automated simulation & regression test for `N=1..4` (`all`, `paid_only`, variable widths, zero-width intermediate tiers, multi-boundary crossings): identical final `required_tier_id` map AND identical combined Format A per-audience gain sets; explicit regression tests for stepped `+1` vs. `+N` on gapped states. |
| 7 | Zero-Width Tiers | `Tyrant === Nemesis` and `Licker === Tyrant` both advance cleanly without starving or skipping tiers. |
| 8 | Insufficient Surplus | Surplus = 1 with `+3` request: `preserve_gaps` scales to `+1`, `max_available` clamps & flags shrunk gaps, `strict` aborts. |
| 9 | Set-Containment Hierarchy Inversion (Ordered + Gapped) | Ordered: custom `Licker +4, Tyrant +1` blocked by default, accepted via `allow_hierarchy_expansion=true`. **Gapped count-trap regression:** `101 ✓/✓, 102 🔒/🔒, 103 🔒/✓, 104 🔒/✓` + `Licker +1` where `|R_raw(Licker)|=2 < |R_raw(Tyrant)|=3` — asserts set-containment check detects `102 ∉ R_raw(Tyrant)`, blocks by default, and on opt-in applies set-union closure so Tyrant inherits `102` with zero revocation. |
| 10 | Reading Continuity | Ch 108 to Nemesis while Evil holds 107 triggers conflict + 3 resolutions; mid-story draft Ch 103 skipped in `E` with `unpublished_draft_gap` warning; `fixed_audience` excluded from `E`. |
| 11 | Mature Progression | Mature chapter crossing multiple boundaries to baseline lands on `webnovel-pass` (never `NULL`); announcements split `Public` vs. `Mature Access Pass (18+)`. |
| 12 | Non-Revocation Fuzz (Ordered + Gapped) | 100+ randomized valid advancement vectors across **both well-ordered and irregular/gapped** states assert $\ell'(c) \le \ell(c)$ on every chapter AND cumulative containment $R^*(T_0) \subseteq \dots \subseteq R^*(T_m) = E$. |
| 13 | Concurrency & Locks | Mid-batch failure rolls back all changes; concurrent releases serialize via `stories FOR UPDATE` (second gets `stale_preview`); duplicate `idempotency_key` returns `already_applied`; mutated payload returns `idempotency_conflict`. |
| 14 | Copy List & Non-Consecutive Multi-Batch | Format A (per-item union, overlap preserved, intra-audience dedup, descending `reading_position`) vs. Format B (live effective tier). **Non-consecutive regression:** Mon `Evil→Nemesis` + Wed `Tyrant→Licker` (Tue `Nemesis→Tyrant` excluded) outputs `{Nemesis, Licker}` and **strictly excludes Tyrant**. Accidental `Public` → corrected `Nemesis` clamps to `live_rank=30` (never advertises Public) with warning; undone batch yields empty Format A; unpublished chapters excluded with warning; 3-state `not_posted/copied/posted`. |
| 15 | Unpublish & Undo | Editor unpublish does NOT save dirty prose; unread alerts & `queued` emails canceled; direct link returns `temporarily_unavailable` (never leaks virgin drafts); latest-batch Undo works cleanly and refuses after subsequent conflicting edits. |
| 16 | Schedules & Timers | Due schedule runs once (`SKIP LOCKED`); early manual advance prompts cancel; unexpected tier drift sets `needs_review` (zero silent substitution); personalized reader timers never mislead lower tiers. |
| 17 | Notifications & Discord | Exact `can_read(after) AND NOT can_read(before)` fan-out; 0 alerts on typos/rearrangement/migration/undo/unpublish; legacy 34.5k email rows untouched; Discord grace-window cancel (0 HTTP calls), concurrent `Send now` vs scheduler (1 POST), sole-withdraw `DELETE`, partial-withdraw `PATCH`, in-flight `retract_requested_at`, `404 → deleted`, `429 Retry-After`, locked `allowed_mentions` (no auto role pings), no crosspost, mature-title suppression toggle, `announcements_paused`. |
| 18 | Legacy Guard | Legacy `admin.html` / `writer.html` direct chapter access/position writes blocked by DB guard; `admin.html:2171` auto-recalc removed; committed `site-config.js` verified pinned to `cqgrulawpwkrdvxagzez`. |
| 19 | **Arrangement 1 — Insert Interlude/Bonus** | Inserting a draft (`display_number = "30.5"` or `NULL`) between two published chapters shifts `reading_position` atomically via `DEFERRABLE` unique constraint, keeps existing published `display_number` & `title` untouched, and creates 0 access/notification/history mutations. |
| 20 | **Arrangement 2 — Move Draft in Sequence** | Moving a draft earlier or later via `Rearrange` mode or Editor `Chapter Position` updates `reading_position` atomically, updates Studio & Reader navigation order cleanly, and emits 0 notifications/emails/Discord/history records. |
| 21 | **Arrangement 3 — Move Published Chapter Across Tier Boundaries** | Moving a published chapter ahead of stricter or behind looser neighbors keeps its `required_tier_id`, `is_published`, `is_nsfw`, and `release_behavior` unchanged while immediately detecting and surfacing a `reading_order_gap` warning (zero silent access rewrite). |
| 22 | **Arrangement 4 — Duplicate Ch 31 Migration & Reorder** | Backfill deterministically assigns consecutive `reading_position` values to both `"Chapter 31: Revelations"` and `"Chapter 32"` while keeping `display_number = "31"` and flagging duplicate in `Issues`; swapping or moving either row later succeeds atomically with zero constraint errors. |
| 23 | **Arrangement 5 — Multi-Select `Move together`, Undo/Redo & `Cancel`** | Selecting multiple contiguous or non-contiguous chapters in `Rearrange` mode, moving them together, testing local Undo/Redo, and clicking `Cancel` produces 0 DB writes; clicking `Save Order` persists atomically in one `reorder_story_chapters()` call. |
| 24 | **Arrangement 6 — Concurrent Reorder & Stale Preview** | Tab A saves a new chapter order (`state_fingerprint` updates); Tab B submits `apply_chapter_release_batch` or `reorder_story_chapters` with the prior fingerprint → rejected cleanly with `stale_preview` and fresh state reload. |
| 25 | **Arrangement 7 — Pending Schedule Safety Under Rearrangement** | Moving another chapter into a scheduled chapter's former slot keeps `chapter_release_schedules` bound to the original `chapter_id` (zero silent chapter substitution) and flags continuity `needs_review`/warning if order inversion affects the scheduled chapter. |
| 26 | **Arrangement 8 — Optional Renumbering Safety & Right-Click Context Menu Parity** | Optional renumbering modal preserves published `display_number` by default and **never** alters `chapters.title`. Right-clicking any row in `Writer → Chapters` opens the exact same grouped action menu as `⋯` at the pointer position with viewport-edge clamping and `Escape`/outside-click dismissal; `⋯` remains keyboard/touch accessible. |

---

## 11. Staging-First Environment, Phased Implementation Plan & Production Promotion

### 11.1 Verified Staging Environment Status (`hrhoaodazzctmzuhsicp`)

Independently verified read-only on 2026-12-21 via `.env.staging`:
- **Reachable & isolated:** `PostgreSQL 17.12` on `$0` Free-org `RateX` (note: pauses after 7 days idle). Zero real reader PII. `patreon_reconciler_control` stays paused with `fence_enabled = true` (acting as a free non-interference guard!).
- **Current parity gap:** Only has the 12 Phase 4 Patreon tables and 5 Patreon Edge Functions. Missing `stories`, `chapters`, `story_access_policies`, `reader_notifications`, `site_settings`, `access_keys`, `media_posts`, `webnovel-pass`, admin users, browser RLS policies, and chapter RPCs.

### 11.2 Staging-First Parity, Distinguishable Frontend & Scenario Reset

1. **Tightly Scoped Idempotent Parity Bootstrap (`scripts/database/chapter-release-staging-bootstrap.sql`):** Strictly scoped to **access-critical + Studio/Reader boot dependencies** (stories, chapters, tiers incl. `webnovel-pass`, `story_access_policies`, `reader_notifications`, `reader_email_queue`, minimal `site_settings`, `access_keys`, `media_posts` lookup tables, minimal `lore_entries` reader boot table, browser RLS, baseline chapter RPCs, sentinel table `public.staging_environment_marker (project_ref TEXT CHECK (project_ref = 'hrhoaodazzctmzuhsicp'))`, and ownership table `public.staging_fixture_registry`). Avoids mirroring unrelated legacy tables. Provisions 8 synthetic `@staging.invalid` accounts (`staging-admin`, `staging-free`, `staging-pass`, `staging-licker`, `staging-tyrant`, `staging-nemesis`, `staging-evil`, `staging-test-override`).
2. **Clearly Distinguishable Staging Frontend (`scripts/serve-staging.mjs`):**
   - Binds strictly to `http://127.0.0.1:4173`, reads `.env.staging`, hard-refuses `cqgrulawpwkrdvxagzez`, **never modifies committed `js/subscription/site-config.js`**.
   - Intercepts `GET /js/subscription/site-config.js` in memory, sets `siteKey: "evilarchives-staging"`, `identity.siteName: "[STAGING] EvilArchives"`, disables Patreon/Boosty/Google OAuth, points `writerTestAccount` to `staging-test-override@staging.invalid`, and loads `styles/sites/staging-banner.css` via `site-bootstrap.js`’s built-in stylesheet loader—rendering a **non-dismissible high-contrast amber/crimson `STAGING · hrhoaodazzctmzuhsicp · SYNTHETIC DATA` banner on BOTH `studio.html` and `index.html`** with isolated `localStorage` and auth tokens.
3. **Triple-Guarded Staging Reset (`scripts/database/reset-chapter-release-staging.mjs --scenario <name>`):**
   - Guard 1: Loads only `.env.staging`; hard-refuses `cqgrulawpwkrdvxagzez` and requires exact `hrhoaodazzctmzuhsicp`.
   - Guard 2: Requires `public.staging_environment_marker.project_ref = 'hrhoaodazzctmzuhsicp'` inside the transaction.
   - Guard 3: Scopes **all deletes strictly via `public.staging_fixture_registry`** (plus `provider IS DISTINCT FROM 'patreon'`), so only fixture-owned synthetic stories, chapters, policies, keys, notifications, email-queue rows, and `@staging.invalid` non-Patreon entitlements are touched—never touching `@example.invalid` Patreon users, Patreon entitlements, `provider_connections`, `provider_tier_mappings`, or `patreon_reconciler_*`.
   - Resets synthetic content (fast reset target `<2s` treated as a **preference, not a hard acceptance gate**) to **10 implemented reproducible scenario presets**:
     - `current-prod-baseline` *(default — mirrors live prod cutoff 93, 95 published across 1–107, 13 gaps, duplicate order 31, 21 Licker + Ch 74 Nemesis + Ch 93 NULL NSFW `<= 93`, Licker 6 / Tyrant 3 / Nemesis 3 / Evil 1 + Draft 108)*
     - `variable-widths`
     - `overlapping-multi`
     - `empty-intermediate`
     - `insufficient-surplus`
     - `mature-progression`
     - `fixed-exceptions`
     - `duplicate-and-arrangement`
     - `scheduled-conflicts`
     - `unpublish-and-notifications`
4. **Outbound Isolation:** Staging uses a private test Discord webhook (`[STAGING]` embed prefix), leaves `send-reader-email-queue` undeployed (asserting DB rows directly), and uses isolated staging scheduling triggers.

### 11.3 Phased Implementation Roadmap & Production Promotion Strategy

> **Critical Sequencing Rule (Zero Vulnerable Intermediate Production Window):**
> **Phase 1 and Phase 2 are developed and verified independently on staging, and promoted TOGETHER to production in a single coordinated promotion.** This guarantees that the single-source access model, canonical `reading_position`, DB-level legacy write guards, and daily Studio publishing + arrangement workflows go live atomically—never exposing production to a partial window where legacy write paths could bypass Release History or access invariants.

| Phase | Build & Staging Scope | Production Promotion | Acceptance Criteria (Verified on Disposable PG + Staging First) |
|---|---|---|---|
| **Phase 0 — Staging Parity Setup** | Scoped `chapter-release-staging-bootstrap.sql` (access-critical + Studio/Reader boot dependencies only), synthetic personas, `scripts/serve-staging.mjs`, `staging-banner.css`, `reset-chapter-release-staging.mjs`. | Staging only | Owner opens `http://127.0.0.1:4173/studio.html` & `index.html`, sees unambiguous staging banner, logs in as `staging-admin` / synthetic readers, and resets presets cleanly (fast reset `<2s` preferred, not a hard gate). |
| **Phase 1 — Unified Access, Canonical Ordering & Unpublish** | Single-source `required_tier_id` migration, `reading_position` (`DEFERRABLE` unique + deterministic backfill), `display_number` (legacy `chapter_order` readable/synced), `release_behavior`, Ch 74 as `Mature Access Pass` + `fixed_audience`, NSFW floor constraints, `ON DELETE RESTRICT`, `member` deactivation, `has_active_entitlement` & `advance_reader_system_progress` fixes, trigger suppression + full row-digest non-mutation assertions, prose-independent `Unpublish` in `studio.html`, neutralize `admin.html:2171` auto-recalc, Reader `reading_position` ordering + `"Member"` terminology cleanup + `daysUntil` fix. | **Held on staging; promoted atomically WITH Phase 2** | Before/after 7-audience matrix shows **strict 0 diffs**; `reader_notifications` & `reader_email_queue` row counts, status breakdown, and aggregate row digests match 100%; Unpublish works from Chapters & Editor without saving dirty prose; legacy `admin.html` cannot run broken recalc. |
| **Phase 2 — Set-Containment Engine, Chapter Arrangement, Context Menu & Release History** | `chapter_release_batches` + items, general set-containment `preview_chapter_release` / `apply_chapter_release_batch`, `undo_chapter_release_batch`, `reorder_story_chapters` & `insert_chapter_at_position`, DB write guard on `chapters` access/position fields, release-oriented notifications, Studio Release Overview/Tally/Issues, Editor Publish & Cascade Modal + `Chapter Position` Inspector, Standalone `Advance +1` Modal, `Rearrange` Mode + optional Renumbering Modal, **Right-Click Context Menu on Chapter Rows** (shared with `⋯`), Release History Drawer (corrected per-item-union Format A & Format B Copy Access List + 3-state posting + Undo), embedded-media readiness checks. | **Joint Production Promotion #1 (Phase 1 + Phase 2 together)** | All set-containment (incl. gapped count-trap), `+N === N×(+1)`, overlapping `+3`, zero-width, shortfall, non-consecutive Mon+Wed copy, concurrency/idempotency, notification, legacy DB-guard, and all 8 arrangement/context-menu tests pass on PG & Staging; owner completes full arrange + publish + Patreon copy workflow on staging. |
| **Phase 3 — Scheduled Releases & Personalized Timers** | **Finalize scheduling infrastructure** (Cloudflare Cron Worker vs. Supabase `pg_cron` + `pg_net`), `chapter_release_schedules`, `upsert/cancel/run_due_chapter_schedules`, `chapter-release-dispatcher` Edge Function (schedule path), Studio schedule UI & conflict/rearrangement revalidation, Reader personalized countdowns (`Home`, `Catalog`, `Lock Sheet`, `VIEWS.calendar`). | Production Promotion #2 | Schedule Evil surplus Ch 107 → Nemesis (+ optional cascade); Evil sees Read, Nemesis sees personal countdown, Licker sees Nemesis drop date; scheduler executes once without opening Studio; manual early release cancels schedule; rearrangement keeps `chapter_id` binding; drift sets `needs_review`. |
| **Phase 4 — Mistake-Safe Discord Webhooks** | `discord_announcements`, Webhook `POST ?wait=true` / `PATCH` / `DELETE` in `chapter-release-dispatcher`, 3-min grace window (`Send now` / `Cancel`), automatic retract/edit on unpublish/undo, `announcements_paused` kill-switch, optional mature-title suppression, no auto role pings, no auto crossposting, Studio status & retry UI. | Production Promotion #3 | Publish, cancel during grace window (0 Discord posts), send multi-chapter batch, unpublish 1 chapter (`PATCH` updates embed), unpublish sole chapter (`DELETE` removes message), simulate `404` & `429` cleanly in private staging Discord channel. |
| **Phase 5 — Optional QoL & Admin Tools (Deferred)** | **Administrative Rebalancing (`rebalance_story_access`)**, surplus runway ("6 surplus · 12 days coverage"), batch schedule generator ("every 2 days at 8 PM"), read-only 7-audience preview matrix, Release-History-backed Reader Updates feed, future Volume/Arc grouping (`volume_id`/`arc_id`), multi-channel/REST Bot upgrade if ever needed. | Scoped independently after burn-in | Scoped only if justified by owner feedback after real production usage of Phases 1–4. |

### 11.4 Proportionate Production Promotion & Recovery Procedure

*(Deliberately simpler than Patreon Phase 4—no external OAuth roster, no Vault token rotation, no multi-pass historical cleanup.)*

1. **Gate 0 — Joint Phase 1 + Phase 2 Staging Sign-Off:** All automated PG, JS, and staging tests pass; owner completes manual Studio (publish, advance, rearrange, right-click context menu, unpublish, undo, copy list) + Reader acceptance testing on `http://127.0.0.1:4173`.
2. **Gate 1 — Backup & Before-Snapshot:** Confirm fresh `backup-supabase.ps1` (`A:` + `G:`) or Supabase Pro PITR checkpoint. Run read-only `snapshot-chapter-access.mjs --phase before` via `query-ai-db.ps1` exporting exact `can_read` & `access_state` for all published chapters × 7 audiences + Admin, plus pre-migration `COUNT(*)`, status breakdowns, and aggregate row digests for `reader_notifications` and `reader_email_queue`.
3. **Gate 2 — Owner-Run Joint Migration & After-Diff:** Owner applies reviewed timestamped Phase 1 + Phase 2 SQL migrations in Supabase SQL Editor. Immediately run `--phase after` diff: must verify **strict 0 access diffs across all 7 audiences + Admin** and **100% identical counts, status breakdowns, and row digests** on `reader_notifications` and `reader_email_queue`.
4. **Gate 3 — Controlled Deploy:** Deploy static frontend (verifying `site-config.js` still targets `cqgrulawpwkrdvxagzez`). Owner smoke-tests Studio preview, Rearrange mode, right-click context menu, and Reader Test Account on production. *(In Phases 3–4, deploy `chapter-release-dispatcher` with `announcements_paused = true` initially.)*
5. **Gate 4 — Arm Outbound Automation (Phases 3–4):** Configure production Discord webhook secret, verify 1 test post + delete, disable `announcements_paused`, and arm Phase 3 scheduler trigger.
6. **Recovery:**
   - *Gate 2 unexpected access or digest diff:* Execute pre-written companion rollback SQL restoring saved `required_tier_id`, `mature_code_max_chapter`, and prior RPCs in `<30s`.
   - *Gate 3–4 runtime/outbound issue:* Flip `announcements_paused = true` (halts Discord instantly; reader access stays 100% live), pause Phase 3 scheduler trigger, use `Undo latest release` if needed, or revert static frontend commit. Full DB backup restore remains disaster-recovery fallback only.

---

## 12. Locked-In Business Decisions & Remaining Narrow Choices

### 12.1 Locked-In Business Decisions (Approved by Owner — 2026-12-21)

| # | Decision Area | Locked-In Owner Decision | Implementation Consequence |
|---:|---|---|---|
| **1** | **`[NON CANON] Chapter 74` audience** | Preserve existing effective **`Mature Access Pass`** access and designate as **`fixed_audience`** (unless owner separately authorizes Nemesis-exclusive later). | Strict **0 unintended access diffs across all 7 audiences** during migration; excluded from automatic advancement (`E`). |
| **2** | **Remaining 22 mature chapters (`<= 93`, incl. Ch 93)** | Preserve all 22 as **`Mature Access Pass`** (rank `5`). | 100% of current Mature Access Pass reader access preserved; Ch 93 explicit `webnovel-pass` closes `NULL` bypass. |
| **3** | **Regular released chapters** | Keep **Public** without compulsory login; keep `Registered` out of chapter progression. | Protects Webnovel conversion & link sharing; `Registered` stays in Media Studio only. |
| **4** | **Target widths & Paid-only behavior** | Configurable **`6 / 3 / 3`** targets, variable Evil surplus (`0+`), paid-only advancement can temporarily expand advance counts. | Targets reported in Tally Strip, never enforced as hard caps; zero silent auto-rebalancing. |
| **5** | **Discord integration & defaults** | **Incoming Webhook**, **3-minute default grace period** (`Send now` / `Cancel`), **no automatic role pings**, **no automatic crossposting**, optional **mature-title suppression**. | Clean `POST`/`PATCH`/`DELETE` retraction with zero bot-permission sprawl; easily swappable to REST Bot later. |
| **6** | **Legacy `admin.html` / `writer.html` policy** | **Studio-only (`studio.html`)** new workflows, neutralize legacy **`admin.html:2171`** automatic recalculation, and enforce **database-level write guards** against incompatible legacy writes. | Eliminates 3-way UI drift and closes legacy clobber hazards at the DB layer (deployed atomically in joint Phase 1+2 promotion). |
| **7** | **Duplicate `chapter_order = 31` numbering** | Preserve duplicate numbering during migration; use deterministic `reading_position` ordering and flag in `Issues` for eventual editorial review. | Zero surprise label churn on migration; root cause (manual rearranging without canonical position) permanently solved by `reading_position` + `display_number`. |

### 12.2 Narrow Remaining UX / Editorial Choices (Non-Blocking for Phase 1)

These small presentation details do **not** block Phase 1 and can be confirmed casually during Phase 2 or Phase 4 staging review:
1. **Unnumbered chapter badge text (`display_number IS NULL`):** Display bare chapter `title` vs. a subtle `"Bonus"` / `"Interlude"` prefix in the reader TOC (default proposed: bare `title`, letting the author put any desired label in `display_number` or `title`).
2. **Default state of `hide_mature_titles_in_discord` on production launch (Phase 4):** `false` (show chapter titles, matching Patreon copy) vs. `true` (mask mature chapter titles in general Discord channels).
3. **Eventual editorial cleanup of duplicate `"31"` label on `"Chapter 32"`:** Anytime after Phase 2 lands, the author can update `display_number` to `"32"` in one click from the Editor `Chapter Position` card without affecting URLs, comments, or order.

---

## 13. Proposed Phase 1 Implementation Scope (Next Owner Approval Gate)

With all 7 business decisions locked in and the Stage 1 architecture refined, the proposed next step is **Owner Approval to execute Phase 0 + Phase 1 on isolated staging (`hrhoaodazzctmzuhsicp`) and local disposable PostgreSQL** (**zero production database mutations**; production promotion waits until Phase 2 is also built and verified on staging for atomic Phase 1+2 promotion).

### Exact Phase 0 + Phase 1 Deliverables

1. **Phase 0 — Scoped Staging Parity & Distinguishable Staging Harness (Staging Only):**
   - `scripts/database/chapter-release-staging-bootstrap.sql` (strictly scoped to access-critical + Studio/Reader boot dependencies + staging sentinel + 8 synthetic `@staging.invalid` accounts).
   - `scripts/serve-staging.mjs` + `styles/sites/staging-banner.css` (unambiguous non-dismissible staging banner on both `studio.html` and `index.html`; hard-refuses `cqgrulawpwkrdvxagzez`; never modifies committed `site-config.js`).
   - `scripts/database/reset-chapter-release-staging.mjs` (triple-guarded reset with reproducible scenario presets).
2. **Phase 1 — Unified Access & Canonical Ordering SQL Migration (Applied to Disposable PG & Staging Only):**
   - Add `chapters.reading_position` (deterministic backfill from `(chapter_order ASC, created_at ASC, id ASC)` + `UNIQUE (story_id, reading_position) DEFERRABLE INITIALLY DEFERRED`), `chapters.display_number` (backfilled from `chapter_order::text`, keeping legacy `chapter_order` readable/synced), and `chapters.release_behavior`.
   - Update `has_active_entitlement`, `can_user_read_chapter`, `get_chapter_catalog`, `get_reader_chapter`, `advance_reader_system_progress`, `get_reader_system_state`, and chapter RLS policies to single-source `required_tier_id` and order canonically by `reading_position ASC`.
   - Losslessly backfill all 23 cutoff-governed mature chapters to `webnovel-pass`, set `[NON CANON] Chapter 74` to `release_behavior = 'fixed_audience'`, retire `stories.mature_code_max_chapter = 0`, deactivate legacy `member` tier, enforce NSFW floor CHECK + validation trigger + `ON DELETE RESTRICT`.
   - Add `enqueue_chapter_publish_notifications()` session suppression guard + in-transaction full non-mutation assertions (`COUNT(*)`, status breakdowns, and aggregate row digests on `reader_notifications` and `reader_email_queue`).
   - Add prose-independent `unpublish_chapters()` RPC foundation.
3. **Phase 1 — Targeted Frontend Updates (Verified on Staging):**
   - Discoverable, prose-independent `Unpublish` in `studio.html` (`Writer → Chapters` & `Writer → Editor`).
   - Neutralize legacy `admin.html:2171` automatic recalculation + Studio redirect banner.
   - Reader canonical ordering by `reading_position`, `display_number` display, `"Member"` terminology cleanup, `daysUntil` hardcoded-date fix, and withdrawn-chapter `temporarily_unavailable` UX.
4. **Phase 1 — Automated Verification & Snapshot Tooling:**
   - Disposable PostgreSQL test suite (`tests/chapter-release-postgres.test.mjs`) + read-only `snapshot-chapter-access.mjs` verifying strict 0 access diffs across all 7 audiences + Admin and 100% row-digest non-mutation on notifications/email queues.

### Explicitly Deferred Out of Phase 1
- **Production promotion** (waits for Phase 2 completion so Phase 1 + Phase 2 promote together atomically).
- **Set-containment Release Engine RPCs, Rearrange Mode, Right-Click Context Menu & Release History UI** (Phase 2).
- **Scheduled Releases, Personalized Timers & Scheduler Infrastructure Choice** (Phase 3).
- **Mistake-Safe Discord Webhooks** (Phase 4).
- **Administrative Rebalancing & Volume/Arc Grouping** (Phase 5).

---

## 14. Unnecessary Complexity & Deferred Enhancements (Deliberately Excluded)

- **No stored frontier/cutoff columns** (prevents recreating the `mature_code_max_chapter` dual-truth bug).
- **No count-only hierarchy-inversion checks** (fails on gapped distributions; general set-containment model is used uniformly).
- **No dynamic pending-schedule evaluation in `can_user_read_chapter()`** (prevents split-brain between auth, release history, and cascading schedules).
- **No projected lower-tier countdowns** for unscheduled cascade chapters (avoids broken reader promises when schedules change).
- **No recurring RRULE scheduling engine** (batch-generated individual schedule rows cover multi-day surplus drops cleanly with independent edit/cancel).
- **No premature lock-in on Phase 3 scheduler infrastructure** (Cloudflare Worker vs. `pg_cron`/`pg_net` decided in Phase 3).
- **No automatic renumbering or `title` rewriting on chapter rearrange** (preserves published citations and prevents title corruption).
- **No Volume/Arc CRUD in Phases 1–4** (schema stays cleanly extensible via nullable `volume_id`/`arc_id` later).
- **No Administrative Rebalancing in Phases 1–4** (deferred to optional Phase 5).
- **No full Discord Gateway bot, automatic role pings, or auto-crossposting** (Incoming Webhook supports create/edit/delete cleanly; crossposts cannot be reliably retracted).
- **No mandatory `Registered` rung** in the chapter ladder.
- **No unlimited historical multi-batch undo** (safe latest-non-superseded batch undo only).
- **No optional "record in release history" checkbox** (audit trail is always on).
- **No redesign of Phase 4 Patreon reconciliation or bulk draining of the 34.5k legacy `reader_email_queue` rows.**
- **No UI duplication into legacy `writer.html` / `admin.html`.**
