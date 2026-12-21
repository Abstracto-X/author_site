# Chapter Release & Arrangement System — Production Migration, Promotion & Recovery Runbook

**Branch:** `feat/chapter-release-system`  
**Target Production Project:** `cqgrulawpwkrdvxagzez`  
**Verified Staging Project:** `hrhoaodazzctmzuhsicp` (Phases 1–4 independently verified PASS on 2026-12-21)  
**Scope:** Joint promotion of Phases 1–4 (Single-Source Chapter Access, Canonical Ordering, Frontier Set-Containment Release Engine, Chapter Arrangement + Context Menu, Scheduled Releases + Personalized Reader Timers, and Mistake-Safe Discord Webhook Automation).

> [!IMPORTANT]
> **Never copy staging rows or `.env.staging` into production.** Promote ONLY the reviewed versioned SQL migrations, static frontend branch, Edge Function code, and isolated Cloudflare Worker code.

---

## Gate 0 — Owner Acceptance Testing on Staging (`http://127.0.0.1:4173`)

Before touching production, test the complete finished workflow on staging:

```powershell
# Start the fail-closed staging server (if not already running)
node scripts/serve-staging.mjs --port 4173
```

- **Staging Studio:** http://127.0.0.1:4173/studio.html (login: `staging-admin@staging.invalid`, password in `.env.staging` → `STAGING_TEST_USER_PASSWORD`)
- **Staging Reader:** http://127.0.0.1:4173/index.html (synthetic readers: `staging-free`, `staging-pass`, `staging-licker`, `staging-tyrant`, `staging-nemesis`, `staging-evil`, `staging-test-override`, all `@staging.invalid`)
- **Switch / reset scenarios anytime:**
  ```powershell
  node scripts/database/reset-chapter-release-staging.mjs --list
  node scripts/database/reset-chapter-release-staging.mjs --scenario current-prod-baseline
  node scripts/database/reset-chapter-release-staging.mjs --scenario overlapping-multi
  node scripts/database/reset-chapter-release-staging.mjs --scenario duplicate-and-arrangement
  node scripts/database/reset-chapter-release-staging.mjs --scenario scheduled-conflicts
  ```

### Optional: Live Staging Discord & Scheduler Test (Needs Owner Secrets)
If you want to test real Discord posting/editing/deleting on staging before production:
1. Create a private staging Discord channel Incoming Webhook URL.
2. Set staging Edge Function secrets on `hrhoaodazzctmzuhsicp`:
   - `CHAPTER_RELEASE_DISPATCHER_SECRET` (random >= 32 chars)
   - `DISCORD_RELEASE_WEBHOOK_URL` (private staging webhook URL)
   - `RELEASE_ENV=staging` (prefixes every embed with `[STAGING]`)
3. Deploy Edge Function to staging ONLY:
   ```powershell
   supabase functions deploy chapter-release-dispatcher --project-ref hrhoaodazzctmzuhsicp --no-verify-jwt
   ```
4. Click **Test webhook** in Staging Studio → **Admin → Access**, then run a test `Advance +1` → `Send now` → `Undo latest` and verify the Discord message posts and deletes cleanly.

---

## Gate 1 — Production Backup & Read-Only Before-Snapshot

1. Confirm a fresh validated backup via `scripts/database/backup-supabase.ps1` (`A:` + `G:`) or Supabase Pro PITR checkpoint.
2. Capture the read-only production before-snapshot via the restricted `ai_editor` role (zero writes):
   ```powershell
   node scripts/database/snapshot-chapter-access.mjs --target prod-readonly --phase before
   ```
3. Verify the baseline counts match live production (last observed 2026-12-21: `59 / 59 / 82 / 88 / 91 / 94 / 95 / 95` across Guest, Registered, Pass, Licker, Tyrant, Nemesis, Evil, Admin; `reader_notifications = 34,621`, `reader_email_queue = 34,570`).

---

## Gate 2 — Owner-Run Atomic Production Migrations & Zero-Diff Verification

Apply the **two** versioned migrations in exact order inside the **Supabase Dashboard SQL Editor** for `cqgrulawpwkrdvxagzez` (both execute inside `BEGIN ... COMMIT` with built-in notification/email non-mutation digest assertions):

1. `supabase/migrations/20261221230000_chapter_access_canonical_ordering.sql`
   - Adds `chapters.release_behavior`, canonical `reading_position` (`UNIQUE DEFERRABLE INITIALLY DEFERRED` + `BEFORE INSERT` auto-assign), `display_number`.
   - Updates `has_active_entitlement`, `can_user_read_chapter`, `chapter_is_public`, `get_chapter_catalog`, `get_reader_chapter`, `advance_reader_system_progress`, `get_reader_system_state`, and RLS policies BEFORE retiring `mature_code_max_chapter`.
   - Snapshots pre-migration state into `public.chapter_access_migration_backup` for fast rollback.
   - Preserves all 23 cutoff-governed mature chapters `<= 93` (including Ch 74 as `fixed_audience` + `Mature Access Pass`, and Ch 93 as `Mature Access Pass`), zeros `mature_code_max_chapter`, deactivates legacy `member` (`is_active = false`), adds NSFW floor `CHECK` + trigger, hardens FK to `ON DELETE RESTRICT`.
   - **Aborts automatically** if any row in `reader_notifications` or `reader_email_queue` is inserted, modified, or requeued.
2. `supabase/migrations/20261221231000_chapter_release_engine_and_arrangement.sql`
   - Creates `chapter_release_batches`, `chapter_release_batch_items`, `chapter_release_schedules`, `discord_announcements`, additive `release_batch_id` / `send_after` columns.
   - Installs all transactional Release Engine, Arrangement, Schedule, Release Notification, and Discord Queue RPCs plus `trg_guard_chapter_access_writes` (blocking un-audited legacy access writes while allowing prose/title/metadata saves).
   - Reloads PostgREST schema cache (`NOTIFY pgrst, 'reload schema';`).

Immediately verify zero unintended access diffs and zero notification/email mutations:
```powershell
node scripts/database/snapshot-chapter-access.mjs --target prod-readonly --phase after
```
**Required pass condition:** Exit code `0` — `0` access diffs across all `chapters × 7 audiences + Admin`, `0` new/modified `reader_notifications`, `0` new/modified/requeued `reader_email_queue`.

---

## Gate 3 — Merge & Deploy Frontend + Edge Function (Announcements Paused Initially)

1. Confirm committed `js/subscription/site-config.js` is unchanged and still targets `cqgrulawpwkrdvxagzez`:
   ```powershell
   node --test tests/staging-frontend-isolation.test.mjs
   ```
2. Merge `feat/chapter-release-system` into `main` (preserving any concurrent production commits) and deploy static frontend assets.
3. In Production Studio (`studio.html#/admin/access`), verify **`Pause automatic announcements`** is toggled **ON** initially while you smoke-test:
   - Studio Release Overview tally matches live prod (`Licker 6/6`, `Tyrant 3/3`, `Nemesis 3/3`, `Evil 1 surplus`, `1 bonus`).
   - `Issues` tab surfaces duplicate `display_number = 31` cleanly.
   - Test Account Override switcher on `index.html` confirms expected access across Free, Pass, Licker, Tyrant, Nemesis, and Evil.
   - Phase 4 Patreon reconciler (`patreon_reconciler_control`) remains `fence_enabled = true`, `is_paused = false`, healthy on next 5-minute tick.

---

## Gate 4 — Arm Production Discord Webhook & Isolated Schedule Cron Worker

1. Set production Edge Function secrets on `cqgrulawpwkrdvxagzez`:
   - `CHAPTER_RELEASE_DISPATCHER_SECRET` (new unique random string `>= 32` chars, distinct from staging and Patreon secrets)
   - `DISCORD_RELEASE_WEBHOOK_URL` (live production Discord announcement channel Incoming Webhook URL)
   - `RELEASE_ENV=production`
   - `PUBLIC_SITE_URL` (your production reader URL)
2. Deploy `chapter-release-dispatcher` to production:
   ```powershell
   supabase functions deploy chapter-release-dispatcher --project-ref cqgrulawpwkrdvxagzez --no-verify-jwt
   ```
3. Run **Test webhook** from Production Studio → Admin → Access (posts & verifies cleanly), then uncheck **`Pause automatic announcements`** (default: `3-minute` grace window, **no automatic role ping**, **no auto-crossposting**).
4. Configure and deploy the isolated Cloudflare Cron Worker (`workers/chapter-release-cron/`):
   - Set `SUPABASE_ORIGIN = "https://cqgrulawpwkrdvxagzez.supabase.co"` and arm `crons = ["*/1 * * * *"]` (or `*/2 * * * *`) in `workers/chapter-release-cron/wrangler.toml`.
   - Upload secret via `wrangler secret put CHAPTER_RELEASE_DISPATCHER_SECRET` and deploy with `wrangler deploy`.
   - Confirm public HTTP GET to the worker returns `404` and scheduled ticks log `ok: true`.

---

## Recovery & Rollback Procedures

| Failure Mode | Fast Recovery Action |
|---|---|
| **Unexpected access diff at Gate 2** | Run `scripts/database/rollback-chapter-release-phase1.sql` in Supabase SQL Editor (`<30s`: restores saved `required_tier_id` from `chapter_access_migration_backup`, `stories.mature_code_max_chapter`, and prior auth functions without full DB restore). |
| **Unwanted or misconfigured Discord / scheduled dispatch at Gate 3–4** | Immediately toggle **`Pause automatic announcements`** ON in Studio → Admin → Access (halts Discord immediately while keeping reader access 100% live). Optionally disarm `workers/chapter-release-cron` (`crons = []`). |
| **Mistaken live chapter release** | Click **Cancel** during the 3-minute grace window (0 Discord posts), or click **Undo latest** in Release History / **Unpublish** on the chapter (automatically deletes or edits the Discord message, withdraws unread alerts, and cancels queued emails). |
| **Frontend regression** | Revert the static frontend merge commit on `main` (DB remains backward-compatible for reading via `get_chapter_catalog` / `get_reader_chapter`). |
| **Catastrophic failure** | Restore from Gate 1 `backup-supabase.ps1` archive or Supabase Pro PITR checkpoint. |
