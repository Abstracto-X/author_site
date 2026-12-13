# Spec: Webnovel Mature-Threshold Access Code & Hosted `is_nsfw` Gating

**Status:** Ready for independent implementation (separate agent / separate branch or worktree)
**Non-interference boundary:** Completely independent of the Patreon Phase 4 entitlement reconciler. Must use its own timestamped SQL migration and must NOT modify `provider = 'patreon'` entitlements, `patreon-reconcile-*` Edge Functions, or `20261211120000_*` / `20261211121000_*` migrations.

---

## 1. Product Goal

Patreon forbids hosting mature/R-rated chapters publicly. Previously, the owner worked around this by keeping R-rated chapters gated under **Resident Licker** (`tier_rank = 10`) instead of using the legacy `is_nsfw` external-link flag.

This feature enables the owner to:
1. Distribute a reusable **lifetime access code** on Webnovel (using the existing `public.access_keys` system).
2. Let any **registered** Evil Archive reader (no Patreon link required) redeem that code once for a **lifetime rank-`5` tier** (`webnovel-pass` / `Mature Archive Pass`).
3. Set a single **dynamic chapter threshold per story** (`stories.mature_code_max_chapter`) matching the current public release on Webnovel.
4. Mark mature chapters `is_nsfw = true` directly from the **chapter list** (without opening every chapter editor) and serve their **hosted prose** on Evil Archive:
   - **At or below threshold (`chapter_order <= stories.mature_code_max_chapter`):** Readable by any registered user holding rank `>= 5` (Webnovel code holders **and** all paid tiers `10–40`).
   - **Above threshold (`chapter_order > stories.mature_code_max_chapter`):** Locked to the chapter's `required_tier_id` (paid tiers only). If `required_tier_id IS NULL` and above threshold, **fail closed** (admin-only until threshold catches up or a paid tier is set).
   - **Unauthorized visitors (anonymous or registered without code/subscription):** Never receive chapter prose; instead see an in-reader gate banner: *"You do not have access to this chapter. Please subscribe or use an access code to access this chapter"* with direct actions to Subscribe or Redeem Access Code.
5. Keep the **mature character gallery** paid-only (`tier_rank >= 10`) for now, while allowing the owner to assign rank-`5` to Media Manager posts later if desired.

---

## 2. Verified Current Production State (As of 2026-12-13)

Verified directly against live PostgreSQL (`public` schema):

- **`public.reader_access_tiers` current rows:**
  - `member` (`tier_rank = 10`, active)
  - `resident-licker` (`tier_rank = 10`, active)
  - `resident-tyrant` (`tier_rank = 20`, active)
  - `resident-nemesis` (`tier_rank = 30`, active)
  - `resident-evil` (`tier_rank = 40`, active)
- **`public.access_keys` & `public.redeem_access_key(submitted_code text)`:**
  - Already supports multi-use codes (`max_uses`), per-user dedup (`access_key_redemptions`), optional `valid_until`, and **lifetime grants** when `entitlement_duration_days IS NULL` (`valid_until = NULL`).
  - Inserts `user_entitlements(source = 'access_key', provider = NULL, status = 'active', valid_until = NULL)` — **zero changes required to `redeem_access_key()`**.
- **Critical existing SQL behaviors that MUST be updated together:**
  1. `public.chapter_is_public(chapter_row)` currently returns `TRUE` when `required_tier_id IS NULL` or `public_release_at <= NOW()` **without checking `is_nsfw`**.
  2. `public.chapters_public_free_select` RLS policy currently allows public `SELECT` when `required_tier_id IS NULL` or `public_release_at <= NOW()` **without checking `is_nsfw`**. Leaving this unchanged while clearing `required_tier_id` on an `is_nsfw = true` chapter would leak prose via PostgREST.
  3. `public.get_reader_chapter(target_chapter_id)` currently hardcodes `WHEN c.is_nsfw THEN NULL` for `content`, blocking hosted prose even for authorized readers.
  4. `public.has_active_gallery_subscription()` currently checks `t.is_active = true` with **no minimum `tier_rank`**. Adding a rank-`5` tier without tightening this to `t.tier_rank >= 10` would accidentally unlock mature character gallery images for Webnovel code holders.
  5. `public.has_active_entitlement(target_user_id, target_tier_id)` and `has_active_gallery_subscription()` both honor `public.writer_test_account_tier_override` — preserve that override support in every updated function.

---

## 3. Database Migration Requirements

Create a **new, separate, idempotent timestamped migration** under `supabase/migrations/` (and end with `NOTIFY pgrst, 'reload schema';`). Because it modifies existing schema/policies/functions, **do not apply to production directly** — prepare, test on disposable PostgreSQL, and stop for owner review and manual execution.

### 3.1 New Rank-`5` Tier
- Seed an active tier in `public.reader_access_tiers` (idempotent `ON CONFLICT (slug) DO UPDATE` or `DO NOTHING`):
  - `slug`: `'webnovel-pass'` (confirm display name with owner if desired, e.g., `'Webnovel Pass'` or `'Mature Access Pass'`)
  - `tier_rank`: `5`
  - `is_active`: `true`
  - Do **NOT** add any `provider_tier_mappings` rows for Patreon or Boosty.

### 3.2 Dynamic Story-Level Threshold
- Add column to `public.stories`:
  - `mature_code_max_chapter INTEGER NOT NULL DEFAULT 0 CHECK (mature_code_max_chapter >= 0)`
  - Meaning: published `is_nsfw = true` chapters with `chapter_order <= stories.mature_code_max_chapter` are unlocked for registered users holding `tier_rank >= 5` (code holders + paid tiers).

### 3.3 Access Helper & Paid Gallery Guard
1. Add helper `public.has_active_tier_rank(target_user_id uuid, min_rank integer) RETURNS boolean` (`STABLE SECURITY DEFINER`, `SET search_path TO 'public'`):
   - Returns `false` if `target_user_id IS NULL`.
   - Checks `writer_test_account_tier_override` first (if row exists: `override_tier.is_active = true AND override_tier.tier_rank >= min_rank`).
   - Otherwise checks active, non-expired `user_entitlements` joined to active `reader_access_tiers` where `held.tier_rank >= min_rank`.
2. Update `public.has_active_gallery_subscription()`:
   - Require `t.tier_rank >= 10` in both the `writer_test_account_tier_override` branch and the `user_entitlements` branch so rank-`5` does **not** unlock paid mature gallery images.
3. Update `public.chapter_is_public(chapter_row public.chapters)`:
   - Add `AND COALESCE(chapter_row.is_nsfw, FALSE) = FALSE`.
   - An `is_nsfw = true` chapter is **never** publicly readable without authentication + entitlement.
4. Add helper `public.can_user_read_chapter(target_user_id uuid, chapter_row public.chapters, story_mature_max integer) RETURNS boolean` (`STABLE SECURITY DEFINER`, `SET search_path TO 'public'`):
   - If `public.is_admin()` (when `target_user_id = auth.uid()`): `TRUE`.
   - If `COALESCE(chapter_row.is_nsfw, FALSE) = FALSE`:
     - `public.chapter_is_public(chapter_row) OR (target_user_id IS NOT NULL AND public.has_active_entitlement(target_user_id, chapter_row.required_tier_id))`.
   - If `COALESCE(chapter_row.is_nsfw, FALSE) = TRUE`:
     - If `target_user_id IS NULL`: `FALSE`.
     - **Within dynamic threshold** (`story_mature_max > 0 AND chapter_row.chapter_order <= story_mature_max`):
       - Return `public.has_active_tier_rank(target_user_id, 5)` (unlocks for both rank-`5` code holders AND all paid tiers `10–40`).
     - **Above dynamic threshold:**
       - If `chapter_row.required_tier_id IS NOT NULL`: return `public.has_active_entitlement(target_user_id, chapter_row.required_tier_id)`.
       - Else (`required_tier_id IS NULL` and above threshold): return `FALSE` (fail closed).

### 3.4 Update RPCs & RLS Policies
- **`public.chapters_public_free_select` (RLS on `chapters`):**
  - Add `AND COALESCE(is_nsfw, FALSE) = FALSE` so anonymous PostgREST reads can never fetch `is_nsfw = true` rows.
- **`public.chapters_entitled_select` (RLS on `chapters`):**
  - Update to allow `SELECT` for published chapters in published stories when `auth.uid() IS NOT NULL AND public.can_user_read_chapter(auth.uid(), chapters, s.mature_code_max_chapter)`.
- **`public.get_chapter_catalog(target_story_id uuid)`:**
  - Use `can_user_read_chapter(auth.uid(), c, s.mature_code_max_chapter)` for `can_read`.
  - Set `access_state`:
    - For `c.is_nsfw = true`:
      - If `can_read`: `'unlocked'`
      - Else if `s.mature_code_max_chapter > 0 AND c.chapter_order <= s.mature_code_max_chapter`: `'locked_mature_code'` (signals to the reader UI that either a subscription OR an access code unlocks this chapter!)
      - Else: `'locked_tier'` (above threshold — requires paid subscription)
    - For `c.is_nsfw = false`: preserve existing `'free' | 'unlocked' | 'early_access' | 'locked_tier'` logic.
- **`public.get_reader_chapter(target_chapter_id uuid)`:**
  - **Remove** the legacy `WHEN c.is_nsfw THEN NULL` short-circuit!
  - Return `c.content` whenever `public.can_user_read_chapter(auth.uid(), c, s.mature_code_max_chapter)` is `TRUE`; otherwise return `NULL`.
  - Match `access_state` and `can_read` to `get_chapter_catalog`.
- **Verify chapter notification trigger** (if any trigger fans out `reader_notifications` on chapter publish): ensure `is_nsfw` chapters do not leak prose or mis-target unentitled users.

---

## 4. Frontend & Admin/Writer UI Changes

### 4.1 Subscription Reader (`js/subscription/views/story-reader.js` and related reader files)
- **Remove legacy external-only short-circuit** for `ch.is_nsfw` (`lines ~214, 256, 275, 395` in `js/subscription/views/story-reader.js`).
- When `ch.can_read === true` (even if `ch.is_nsfw === true`): render the hosted chapter prose normally, with an optional subtle `18+` / `Mature` badge in the chapter header/list (not `"External-only"`).
- When `ch.can_read === false` and `ch.access_state === 'locked_mature_code'` (or `ch.is_nsfw === true`):
  - Render the in-reader gate banner instead of an external link prompt:
    > *"You do not have access to this chapter. Please subscribe or use an access code to access this chapter."*
  - Include two clear actions:
    1. **Subscribe** (routes to existing subscription/tier view)
    2. **Redeem Access Code** (opens existing `#/vault` / access-key redemption UI, or prompts sign-in first if anonymous, then returns to the chapter after redemption)
- Preserve existing paid-tier lock UI for `access_state === 'locked_tier'` above the threshold.

### 4.2 Admin CMS (`admin.html`) & Writer (`writer.html`)
1. **Story-level threshold setting:**
   - Add a numeric input for `mature_code_max_chapter` (e.g., *"Mature Access-Code Chapter Threshold"*) in the Story settings form in `admin.html` (and optionally a quick indicator/editor in `writer.html`) so the owner can bump one number whenever the Webnovel public release advances.
2. **Chapter-list quick `NSFW` toggle (primary requested workflow):**
   - In `writer.html` (which already has inline chapter-list tier editing around `line 5275`) AND in `admin.html` chapter list table (around `line 4424`):
     - Add an inline `NSFW` toggle button/switch per chapter row that updates `chapters.is_nsfw` immediately without opening the full chapter editor.
     - Optional convenience: when toggling `is_nsfw` ON for a chapter currently sitting on the temporary `Resident Licker` workaround, offer a clean way (or inline tier dropdown right beside it) to clear `required_tier_id` to `null` (so it follows the dynamic story threshold) in one click.
3. **Relax legacy `external_url` requirement:**
   - Remove the validation `if (data.is_nsfw && !data.external_url)` in `writer.html` (`line 5532`) and any similar check in `admin.html`, since `is_nsfw` chapters are now hosted directly on Evil Archive.
   - Review `admin.html` bulk tier distribution (`lines 2659–2663`, which skips `if (!ch.is_nsfw)`) and confirm it continues to leave `is_nsfw` chapters safely untouched (or respects the new threshold model).
4. **Access Keys Admin UI (`admin.html`):**
   - Verify the new `webnovel-pass` (rank `5`) tier appears in the Access Key generator dropdown so the owner can mint a multi-use (`max_uses = 10000+`), lifetime (`entitlement_duration_days = NULL`) Webnovel code immediately after migration.

---

## 5. Mandatory Verification Tests

Before declaring done, test on a **disposable local PostgreSQL** fixture (with RLS enabled) + JS syntax checks (`node --check`):
1. **Anonymous visitor:** `get_chapter_catalog` shows `can_read = false, access_state = 'locked_mature_code'` for `is_nsfw` chapter `<= threshold`; `get_reader_chapter` returns `content = NULL`; direct `SELECT` on `chapters` via `anon` returns **0 rows**.
2. **Registered user with NO code and NO subscription:** Same as above (`content = NULL`, direct `SELECT` returns **0 rows**).
3. **Registered user who redeems lifetime rank-`5` `webnovel-pass` access code:**
   - `is_nsfw` chapter with `chapter_order <= mature_code_max_chapter` → `can_read = true`, `content` returned!
   - `is_nsfw` chapter with `chapter_order > mature_code_max_chapter` (both with `required_tier_id = resident-licker` AND with `required_tier_id IS NULL`) → `can_read = false`, `content = NULL`!
   - `has_active_gallery_subscription()` → **`false`** (mature character gallery remains paid-only).
   - Bumping `stories.mature_code_max_chapter` by +1 immediately unlocks the next `is_nsfw` chapter with zero chapter-row edits.
4. **Paid subscriber (Resident Licker rank `10`+):**
   - Can read `is_nsfw` chapters both below AND above threshold (up to their tier rank), AND `has_active_gallery_subscription()` remains **`true`**.
5. **Writer test-account tier override:** Respects rank `5` vs `free` vs `resident-licker` consistently across chapters and gallery.
6. **Patreon non-interference:** `user_entitlements` row from `redeem_access_key` has `source = 'access_key'`, `provider = NULL`, `valid_until = NULL`.

---

## 6. Deliverables & Guardrails

- Follow `AGENTS.md`: no mock DB fallbacks, no new frameworks/CDNs, update `docs/DATABASE_CONTEXT.md`, `docs/SUBSCRIPTION_FUNCTION_INDEX.md`, `docs/ADMIN_FUNCTION_INDEX.md`, and `PROJECT_STATE.md` / `CHANGELOG.md` as appropriate.
- **Stop before applying the SQL migration to production** — hand the verified migration SQL to the site owner for manual execution in Supabase SQL Editor.
