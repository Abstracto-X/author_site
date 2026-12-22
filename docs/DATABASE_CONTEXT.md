# Database Context

Generated from the linked Supabase project on 2026-06-29. This is the compact source-of-truth snapshot for tables, columns, RLS policies, functions, and storage buckets.

## Architecture

### Live Unified Chapter Access, Canonical Ordering & Release Engine (LIVE 2026-12-22)

Applied to production `cqgrulawpwkrdvxagzez` via `supabase/migrations/20261221230000_chapter_access_canonical_ordering.sql` and `supabase/migrations/20261221231000_chapter_release_engine_and_arrangement.sql` (verified `0` access diffs across all 95 chapters × 8 personas and `0` notification/email row mutations):
- **Single-source chapter access & ordering columns (`public.chapters`):** `required_tier_id` (`ON DELETE RESTRICT` + NSFW rank `>= 5` `CHECK` & active-tier trigger), `reading_position` (`UNIQUE DEFERRABLE INITIALLY DEFERRED` + `BEFORE INSERT` auto-assign), `display_number`, and `release_behavior` (`'standard' | 'fixed_audience'`). `stories.mature_code_max_chapter` is retired (`0`); legacy `member` tier is `is_active = false`; Ch 74 is `fixed_audience` + `webnovel-pass`, Ch 93 is `standard` + `webnovel-pass`.
- **Auth & continuity RPCs:** `has_active_entitlement`, `can_user_read_chapter`, `chapter_is_public`, `get_chapter_catalog`, `get_reader_chapter`, `advance_reader_system_progress`, and `get_reader_system_state` authorize solely via `required_tier_id` + active `tier_rank` (closing the Ch 93 cutoff bypass and returning `temporarily_unavailable` for withdrawn chapters).
- **Release engine, arrangement, schedules & Discord tables:** `public.chapter_release_batches`, `public.chapter_release_batch_items`, `public.chapter_release_schedules`, `public.discord_announcements`, `public.chapter_access_migration_backup` (all read-only for `ai_editor`), plus additive `release_batch_id` / `send_after` columns on `reader_notifications` / `reader_email_queue`.
- **Transactional RPCs & write guard:** `compute_story_release_fingerprint` (admin/worker-only via `is_release_engine_worker()`, `REVOKE ALL ... FROM PUBLIC, anon`), `preview_chapter_release`, `apply_chapter_release_batch`, `undo_chapter_release_batch`, `unpublish_chapters`, `reorder_story_chapters`, `insert_chapter_at_position`, `upsert_chapter_release_schedule`, `cancel_chapter_release_schedule`, `run_due_chapter_schedules`, `request_discord_announcement_action`, and `trg_guard_chapter_access_writes` blocking un-audited legacy access writes on `public.chapters`. Fast rollback script: `scripts/database/rollback-chapter-release-phase1.sql` (drops `trg_guard_chapter_access_writes` cleanly before restoring snapshot rows).

### Staged owner-reviewed optional RPC: `public.get_media_posts_by_ids(uuid[])` (2026-12-20)

`supabase/migrations/20261220190000_get_media_posts_by_ids.sql` is **staged for manual owner review/execution, NOT applied to production**. It is an additive, read-only, `STABLE SECURITY DEFINER` RPC (`REVOKE ALL ... FROM PUBLIC; GRANT EXECUTE ... TO anon, authenticated;`) capped at 20 UUIDs (`p_ids[1:20]`) that mirrors `public.get_media_post_feed` entitlements and redaction rules (`is_published`, `studio_media_story_published`, `studio_media_audience_allows`, `has_active_entitlement`, `blur_teaser` vs `hard_lock`). It allows inline chapter embeds on `index.html` to resolve older published Media Posts that fall outside the initial latest-40 feed page. The reader degrades gracefully when this RPC is not yet deployed (resolving posts from `D.MEDIA_POSTS` and silently omitting unresolved embeds).

### Live Phase 4 server-side Patreon reconciler, write fence & Vault credentials (LIVE 2026-12-19)

Applied to production `cqgrulawpwkrdvxagzez` via `supabase/migrations/20261211120000_patreon_reconciler_write_foundation.sql` and `supabase/migrations/20261211121000_patreon_reconciler_enable_write_fence.sql`:
- **Tables:** `public.patreon_reconciler_control` (singleton control row: `fence_enabled`, `is_paused`, monotonic `current_generation`, circuit breaker limits `15/run` & `25/24h`, persistent watchdog alert cooldown), `public.patreon_reconciler_runs`, `public.patreon_reconciler_mutations` (version-checked rollback ledger with `user_id_snapshot`), and `public.patreon_creator_credential_state` (Vault secret name references `patreon_creator_access_token` / `patreon_creator_refresh_token`, committed refresh lease, monotonic `credential_generation`). Default ACLs are scrubbed so `ai_editor` has `SELECT`-only access on control/runs/mutations and zero access to credential state or reconciler RPCs.
- **Roles & RLS:** Narrow non-`BYPASSRLS` internal owner role `patreon_reconciler_internal` (scoped `provider = 'patreon'` RLS policies on links, entitlements, mappings, audit log), `patreon_reconciler_worker` (run lifecycle, atomic apply, atomic `patreon_reconciler_link_account`, pause, Vault refresh), and `patreon_reconciler_watchdog` (strictly `patreon_reconciler_watchdog_snapshot` and `patreon_reconciler_record_watchdog_alert`). Owner/admin-only RPCs (`patreon_reconciler_rollback_run`, `patreon_reconciler_apply_historical_cleanup_cohort`) reject workers.
- **Database write fence:** Trigger `trg_enforce_patreon_entitlement_write_fence` on `public.user_entitlements` blocks all non-`patreon_reconciler_internal` writes touching `provider = 'patreon'` (OLD or NEW) and blocks indefinite `valid_until IS NULL` active Patreon grants once `fence_enabled = true`, while permitting verified parent FK cascades (`DELETE` from `auth.users`/`profiles`/`reader_access_tiers`, and `provider_connections` `ON DELETE SET NULL`) and leaving `boosty_discord`, `manual`, `access_key`, and `writer_test_account_tier_override` completely unaffected.
- **Retired RPC:** Superseded `patreon_reconciler_revoke_switched_identity(uuid, text, text)` is dropped; atomic `patreon_reconciler_link_account(uuid, text, text, jsonb)` handles linking, `A -> B` switches, retries, and post-disconnect relinks in one transaction.

### Pending owner-reviewed Webnovel mature-threshold & hosted `is_nsfw` gating migration (2026-12-13)

`supabase/migrations/20261213211500_webnovel_mature_threshold_access_code.sql` is **staged and verified on disposable local PostgreSQL (`tests/webnovel-mature-threshold-postgres.test.mjs`), NOT applied to production** (independent of the Patreon Phase 4 reconciler). It:
- Seeds active rank-`5` tier `webnovel-pass` (`Mature Access Pass`) in `public.reader_access_tiers` with zero Patreon/Boosty `provider_tier_mappings`.
- Adds `stories.mature_code_max_chapter INTEGER NOT NULL DEFAULT 0 CHECK (mature_code_max_chapter >= 0)`.
- Adds `public.has_active_tier_rank(target_user_id, min_rank)` and `public.can_user_read_chapter(target_user_id, chapter_row, story_mature_max)` (both honoring `writer_test_account_tier_override`).
- Tightens `public.has_active_gallery_subscription()` to require `t.tier_rank >= 10` in both override and entitlement branches so rank-`5` access-code holders do not unlock paid mature gallery imagery.
- Updates `public.chapter_is_public()` and `chapters_public_free_select` RLS to require `COALESCE(is_nsfw, FALSE) = FALSE`, and updates `chapters_entitled_select` to delegate to `can_user_read_chapter()`.
- Updates `get_chapter_catalog()` and `get_reader_chapter()` to return hosted `content` for authorized `is_nsfw = true` readers, emit `access_state = 'locked_mature_code'` when `is_nsfw = true` and `chapter_order <= stories.mature_code_max_chapter` for unauthorized visitors, and fail closed above the threshold when `required_tier_id IS NULL`.
- Updates `enqueue_chapter_publish_notifications()` to gate notification fan-out via `can_user_read_chapter()` so `is_nsfw` chapters with `required_tier_id IS NULL` never notify unentitled readers.

Both chapter RPCs return null mature previews and external links. Above the cutoff, an active assigned tier with rank at least 10 and a matching entitlement are required, including when a pass was assigned directly by mistake. The admin-only `set_writer_test_account_tier(text)` also accepts `webnovel-pass`. Writer inserts hashed lifetime codes in `access_keys` and revokes by status.

Run `supabase/migrations/20261213214000_webnovel_convert_before_91.sql` only after the access migration. It marks published non-mature chapters below 91 in published stories with active rank 10+ assignments and no elapsed public release as mature, retaining their paid fallback. It raises only affected story cutoffs to at least 90 and returns converted chapter numbers by story. Both SQL files are pending owner execution.

### Pending owner-reviewed Media-first Studio migration (2026-11-24)

`supabase/migrations/20261124164700_studio_media_private_access.sql` follows the pending 2026-11-23 Media Posts migration. It adds a private `studio-media` bucket and a separate content label and audience per attachment. Published parent story and post are required for reader file access. Public is open without an account; Registered excludes anonymous Auth sessions; Paid requires the specific active tier. Only separate pre-blurred NSFW teasers are available outside the attachment audience. Extreme attachments have no teaser.

`save_studio_media_post()` is admin-only and atomically updates the header and ordered items with an expected update timestamp. Direct legacy writes cannot mutate Studio-managed posts. Original, poster and teaser paths are independent and immutable. The feed returns authorized paths only; Storage RLS independently controls signing, and the reader obtains ten-minute signed URLs. Old public-bucket rows and links are not converted. Owner review and actual Supabase Auth/Storage API staging tests are required before rollout.

- Backend: Supabase PostgreSQL/Auth/Storage.
- Application schema: `public`; storage metadata/policies live under `storage`.
- Browser clients use the anon key only. Admin writes are protected by RLS policies and `public.is_admin()`.
- Reader access flows rely on `get_chapter_catalog`, `get_reader_chapter`, `get_my_entitlements`, and `redeem_access_key`.
- Reader notification flows use `reader_notifications`, `reader_notification_preferences`, and `reader_email_queue`. Publishing a chapter fans out in-app notifications and queued email rows to readers whose active entitlement/admin role covers the chapter's required tier.
- Patreon access flows use Edge Functions under `supabase/functions/`: `patreon-oauth-start`, `patreon-oauth-callback`, and `sync-provider-entitlements`. Patreon OAuth stores provider connections/tokens server-side, then creates or refreshes `user_entitlements` from active `provider_tier_mappings`. `PATREON_PUBLIC_RETURN_URL` is the HTTPS allowlisted reader origin used for every OAuth callback result; the callback returns only safe status codes to `#/vault`, never a raw provider error page. Normal manual sync authenticates the signed-in reader; trusted service-role calls may supply a reader `user_id` for controlled bulk reconciliation.
- Admin Reader CRM can explicitly invoke the same Edge Function with `provider: 'admin_patreon_recheck'` and `admin_recheck_connection_id`. The handler verifies the caller and `is_admin()` using the caller's session before touching service data, requires an exact active Patreon connection and matching OAuth record, and writes an actor/target audit entry before attempting the check. It saves rotated credentials with a guarded update before identity lookup, then compares the returned Patreon identity and connection version before updating the stored link and applying normal entitlement rules. The response and `admin_patreon_recheck` function log contain only a result code, stage, and request reference; the audit row ties that reference to the admin and reader. This is a manual sync that may update access, not a dry run. The sync uses multiple requests, not a transaction spanning Patreon and Supabase; do not run overlapping manual checks or an intentional reconnect during the trial. No new tables, migrations, reader controls, or platform secrets.
- A separate read-only Admin action uses `provider: 'admin_patreon_creator_lookup'` and `admin_creator_lookup_connection_id`. After validating the signed-in admin, the function reads only the selected active link using the caller's RLS scope. It uses server-only `PATREON_CREATOR_ACCESS_TOKEN` and `PATREON_CAMPAIGN_ID` to query Patreon membership, matches the existing Patreon user ID (not a name, email, or membership record ID), and returns current tier and patron status information. The lookup is bounded and distinguishes upstream failures or incomplete data from a completed scan with no match. It never uses the reader's OAuth token or writes to Supabase. It does not enable scheduled reconciliation, automatic grants, or creator token rotation.
- Boosty access is verified indirectly through subscriber roles assigned by Boosty's Discord bot. `discord-oauth-start` requests only `identify` and `guilds.members.read`; public `discord-oauth-callback` verifies signed state, exchanges the code server-side, reads the current user's membership/role IDs in the configured guild, and syncs provider `boosty_discord`. `sync-provider-entitlements` supports both Patreon and Boosty/Discord. The website does not receive Boosty credentials and its Discord application does not require a bot or server permissions.
- Reader email notification delivery uses `supabase/functions/send-reader-email-queue`, which processes queued `reader_email_queue` rows through Resend when `RESEND_API_KEY` and `READER_EMAIL_FROM` are configured. The Edge Function is deployed, but as of 2026-07-16 the linked database has no `cron.job` relation/scheduled drain; queued email rows therefore require a separately configured trusted scheduler/invocation. In-app `reader_notifications` are generated independently by the chapter trigger.
- Patreon provider mappings can match Patreon membership tiers by actual Patreon tier ID or by exact tier title via `provider_tier_id` / `provider_tier_label`; current live mappings use Patreon tier IDs.
- Patreon OAuth/manual sync requests member fields including `currently_entitled_tiers`, `next_charge_date`, `last_charge_date`, `pledge_cadence`, and `will_pay_amount_cents`. Renewing patrons keep normal active entitlements; canceled/non-renewing patrons who are still covered by a Patreon-reported paid period receive bounded `valid_until` access through the current period. Provider grants are idempotent: the highest matched internal tier is kept as the single active provider entitlement for a reader/provider, existing rows are refreshed instead of duplicated, and a partial unique index prevents concurrent duplicate active provider rows. Patreon free/zero-dollar tiers are treated as connected accounts without paid access and are not written as noisy `*_no_matching_tier` audit failures. Provider revoke/expired webhooks preserve access only to a future paid-through timestamp supplied by the provider payload or already stored entitlement metadata; otherwise they expire access immediately.
- After durable schema changes, run `NOTIFY pgrst, 'reload schema';`.

### Pending owner-reviewed Media Posts migration (2026-11-23)

`supabase/migrations/20261123225500_media_posts_and_storage.sql` is **staged, not applied**. Published post headers are public; item URLs are exposed only through the entitlement-aware `get_media_post_feed()` RPC for readers. `public` items are open to everyone, `blur_teaser` exposes a separate blur thumbnail to ineligible readers, and `hard_lock` exposes no asset URL to them. The `has_tier_override` marker distinguishes intentional post-tier inheritance from a deleted item override: a missing explicit tier stays locked. A browser cannot read or write `media_post_likes` directly; use the feed's count/own status and serialized `toggle_media_post_like()` on a published post.

Media comments reuse `public.comments`: restrictive SELECT/INSERT/UPDATE policies prevent raw reader access to media comment rows and preserve existing non-media comment behavior for permanent users. `post_media_post_comment()` derives ownership from Auth; the trigger sets the timestamp and guest attribution server-side, validates 1–1000 characters, and serializes the limit of five submissions per identity per minute. The read RPC shows published comments without user IDs and displays anonymous authors as **Guest**. Discord attribution and sync require a future trusted write path.

The `media-posts` bucket retains public known URLs and admin-only listing. Independent paths for teasers, posters and originals, no restricted Gallery mirrors, and preservation of the tier-override marker on Studio edits are still required before release; see `PROJECT_STATE.md`.

Owner setup required in Supabase Dashboard before guest likes/comments go live:
- **Authentication → Providers → Anonymous Sign-Ins:** Enable **Allow anonymous sign-ins** (guests only trigger `signInAnonymously()` lazily on their first media like or comment, never on page load).
- **Authentication → Attack Protection / Bot & Abuse Protection:** Enable **CAPTCHA** (Cloudflare Turnstile or hCaptcha) if desired to protect anonymous sign-ins from automated abuse.

### Pending owner-reviewed test-account override migration (2026-11-03)

The staged migration is explicitly wrapped in `BEGIN`/`COMMIT`, including schema-cache notification, so a failed statement cannot leave a partially installed override. Its normal `get_my_entitlements().is_active` calculation also requires an active tier, matching chapter authorization; historical inactive-tier rows remain returned but are not marked active. These changes are not deployed yet.

`supabase/migrations/20261103043000_writer_test_account_tier_override.sql` is **prepared but not applied** to the linked project. It creates a private `writer_test_account_tier_override` table constrained to Divine Devil reader ID `56ea0e7f-b744-4b5f-af6f-134eb167625f`, plus admin-checked `get_writer_test_account_tier()` and `set_writer_test_account_tier(selected_slug)` RPCs. `selected_slug = NULL` removes the override; `free` masks paid grants without modifying them. The migration replaces `has_active_entitlement()`, `get_my_entitlements()`, `has_active_gallery_subscription()`, and the direct `chapters_entitled_select` policy so chapter RPCs/RLS, notification eligibility, mature gallery, and Profile use the effective tier. Original manual/provider entitlements remain intact and provider sync continues normally. The set/reset RPC writes an `entitlement_audit_log` entry. Only the site owner should review and apply this existing-schema migration; verify live function definitions, policy, table privileges, and all five tier choices afterward.

## Configured access/provider tiers

As of 2026-08-07 Asia/Kolkata, the linked project maps the same four cumulative internal tiers to Patreon and to the Discord roles assigned by Boosty. Patreon mappings use exact Patreon tier IDs verified through the creator API, and campaign `16299373` scopes membership matching to this creator page. Boosty/Discord mappings use exact Discord role IDs in guild `1530723815414300702`. Rank controls cumulative access through `held.tier_rank >= required.tier_rank`, so Resident Evil is highest because it includes all Resident Nemesis benefits.

| Internal slug | Internal name | Rank | Provider | Provider tier ID | Provider tier label |
|---|---|---:|---|---|---|
| `resident-licker` | Resident Licker | 10 | `patreon` | `28946758` | `Resident Licker` |
| `resident-tyrant` | Resident Tyrant | 20 | `patreon` | `29035365` | `Resident Tyrant` |
| `resident-nemesis` | Resident Nemesis | 30 | `patreon` | `28946791` | `Resident Nemesis` |
| `resident-evil` | Resident Evil | 40 | `patreon` | `29035411` | `Resident Evil` |
| `resident-licker` | Resident Licker | 10 | `boosty_discord` | `1535052798805147739` | `Resident Licker` |
| `resident-tyrant` | Resident Tyrant | 20 | `boosty_discord` | `1535053372955304057` | `Resident Tyrant` |
| `resident-nemesis` | Resident Nemesis | 30 | `boosty_discord` | `1535053381104836708` | `Resident Nemesis` |
| `resident-evil` | Resident Evil | 40 | `boosty_discord` | `1535053896597119077` | `Resident Evil` |

The Boosty/Discord mappings were seeded directly through the restricted `ai_editor` role on 2026-08-07 using `database/sql/2026-08-07_seed_boosty_discord_role_mappings.sql`; the matching migration is `supabase/migrations/20260807130000_seed_boosty_discord_role_mappings.sql`. The operation is idempotent and updates these four mapping rows without changing schema.

The previous `resident-tyrant`/Resident Nemesis row was converted in place to `resident-nemesis`, preserving its UUID for existing entitlements and references. Current active entitlement counts immediately after the change were: Licker 14, Tyrant 0, Nemesis 10, Evil 0. Existing chapter gates were not rewritten during the migration; 7 chapters still required `resident-licker` immediately after the change.

On 2026-07-29, `PATREON_CAMPAIGN_ID=16299373` was deployed and all 233 active Patreon connections were resynced against that campaign. The reconciliation produced 211 current mapped paid memberships, 6 current free memberships, 16 connections with no current tier, and 212 active Patreon entitlements (29 Licker, 11 Tyrant, 168 Nemesis, 4 Evil). The one-entitlement difference is bounded paid-through access for a non-current member. Zero readers with a current mapped paid Patreon tier lacked an active entitlement.

## Configured site settings

The reader now consumes `public.site_settings` for production site identity:

| Setting key | Shape | Purpose |
|---|---|---|
| `site_identity` | JSON object with `siteName`, `siteTagline`, `pageTitle`, and `metaDescription` | Controls the reader/admin-facing site name and browser metadata. Current site name: `EvilArchives`. |
| `reader_behavior` | JSON object with `enableReaderGuides`, `globalExternalUrl`, `providerNote`, `enableOrnateSystemDialog`, and `ornateSystemDialogAfterChapter` | Admin-authored defaults/notes for onboarding, provider display, optional global external fallback, and system-dialogue presentation. With the default cutoff of `70`, displayed Chapters 1–70 retain the legacy reader treatment and displayed Chapter 71 onward uses the ornate three-slice frame. The displayed number is parsed from titles such as `Chapter 72`, with `chapters.chapter_order` as fallback. The reader loads this setting at startup; per-chapter `chapters.external_url` remains source of truth for NSFW/external chapters, with `globalExternalUrl` used only as a fallback link. |

`site_settings.setting_key` is protected by the unique index `site_settings_setting_key_key` so Admin CMS saves update the existing setting instead of creating duplicates.

## Storage buckets

| Bucket | Public | File limit | MIME allowlist |
|---|---:|---:|---|
| `author` | true | 5242880 | image/png, image/jpeg, image/gif, image/webp, image/avif |
| `backgrounds` | true | 15728640 | image/png, image/jpeg, image/gif, image/webp, image/avif |
| `chapter-images` | true | 15728640 | image/png, image/jpeg, image/gif, image/webp, image/avif |
| `characters` | true | 10485760 | image/png, image/jpeg, image/gif, image/webp, image/avif |
| `covers` | true | 10485760 | image/png, image/jpeg, image/gif, image/webp, image/avif |
| `lore` | true | 10485760 | image/png, image/jpeg, image/gif, image/webp, image/avif |
| `maps` | true | 26214400 | image/png, image/jpeg, image/gif, image/webp, image/avif |
| `Reader` | true | 5242880 | image/png, image/jpeg, image/gif, image/webp |

## Tables and columns

### `public.access_key_redemptions`

| Column | Type | Nullable | Default |
|---|---|---:|---|
| `id` | uuid | NO | gen_random_uuid() |
| `key_id` | uuid | NO |  |
| `user_id` | uuid | NO |  |
| `entitlement_id` | uuid | YES |  |
| `redeemed_at` | timestamp with time zone / `timestamptz` | NO | now() |
| `metadata` | jsonb | NO | '{}'::jsonb |

### `public.access_keys`

| Column | Type | Nullable | Default |
|---|---|---:|---|
| `id` | uuid | NO | gen_random_uuid() |
| `key_hash` | text | NO |  |
| `key_prefix` | text | YES |  |
| `tier_id` | uuid | NO |  |
| `label` | text | YES |  |
| `campaign` | text | YES |  |
| `status` | text | NO | 'active'::text |
| `max_uses` | integer / `int4` | NO | 1 |
| `uses_count` | integer / `int4` | NO | 0 |
| `valid_from` | timestamp with time zone / `timestamptz` | NO | now() |
| `valid_until` | timestamp with time zone / `timestamptz` | YES |  |
| `entitlement_duration_days` | integer / `int4` | YES |  |
| `metadata` | jsonb | NO | '{}'::jsonb |
| `created_by` | uuid | YES |  |
| `created_at` | timestamp with time zone / `timestamptz` | NO | now() |
| `updated_at` | timestamp with time zone / `timestamptz` | NO | now() |

### `public.author_links`

| Column | Type | Nullable | Default |
|---|---|---:|---|
| `id` | uuid | NO | gen_random_uuid() |
| `profile_id` | uuid | YES |  |
| `platform_name` | text | YES |  |
| `url` | text | YES |  |
| `icon_url` | text | YES |  |
| `note` | text | YES |  |
| `sort_order` | integer / `int4` | NO | 0 |

### `public.chapters`

| Column | Type | Nullable | Default |
|---|---|---:|---|
| `id` | uuid | NO | gen_random_uuid() |
| `story_id` | uuid | NO |  |
| `title` | text | NO |  |
| `content` | text | YES |  |
| `chapter_order` | integer / `int4` | NO | 0 |
| `word_count` | integer / `int4` | YES |  |
| `is_published` | boolean / `bool` | NO | false |
| `created_at` | timestamp with time zone / `timestamptz` | NO | now() |
| `updated_at` | timestamp with time zone / `timestamptz` | NO | now() |
| `required_tier_id` | uuid | YES |  |
| `public_release_at` | timestamp with time zone / `timestamptz` | YES |  |
| `preview_text` | text | YES |  |
| `cover_image_url` | text | YES |  |
| `background_image_url` | text | YES |  |
| `referenced_image_urls` | ARRAY / `_text` | NO | '{}'::text[] |
| `media` | jsonb | NO | '[]'::jsonb |
| `is_nsfw` | boolean / `bool` | NO | false |
| `external_url` | text | YES |  |

`is_nsfw = true` chapters are external-only in the reader: local `content` is not returned by `get_reader_chapter`; the reader shows an external prompt using `external_url`.

### `public.chapter_feed_images`

Public feed-media index synchronized from published chapter content. `sync_chapter_feed_images()` rebuilds a chapter's rows after changes to `content`, `referenced_image_urls`, publication state, or story ownership. It indexes HTTP(S) URLs from both `referenced_image_urls` and saved `<img src>` elements without exposing chapter prose.

Chapter images are immutable/versioned assets in the public `chapter-images` bucket. The Writer uploads each file to a unique path with `cacheControl: '31536000'` and `upsert: false`. When an existing asset is backfilled or replaced, update the URL in the owning chapter fields (`content`, `referenced_image_urls`, `media`, or `cover_image_url` as applicable); the chapter synchronization trigger then rebuilds matching `chapter_feed_images` rows.

Character profile and gallery images follow the same immutable/versioned convention in the public `characters` bucket. Admin uploads explicitly use `cacheControl: '31536000'`; replacements or cache backfills must update `characters.profile_image_url` and/or `character_gallery_images.image_url` to the new object URL.

| Column | Type | Nullable | Default |
|---|---|---:|---|
| `id` | uuid | NO | gen_random_uuid() |
| `story_id` | uuid | NO |  |
| `chapter_id` | uuid | NO |  |
| `image_url` | text | NO |  |
| `source_kind` | text | NO | 'content'::text |
| `caption` | text | YES |  |
| `sort_order` | integer / `int4` | NO | 0 |
| `is_published` | boolean / `bool` | NO | true |
| `blur_for_guests` | boolean / `bool` | NO | true |
| `created_at` | timestamp with time zone / `timestamptz` | NO | now() |
| `updated_at` | timestamp with time zone / `timestamptz` | NO | now() |

Public SELECT is limited to rows whose mirrored `is_published` flag is true. Only the SECURITY DEFINER synchronization trigger and admins maintain rows. The current home feed intentionally renders valid indexed artwork for all visitors; `blur_for_guests` remains stored for backward compatibility but is not applied by this surface.

### `public.character_gallery_images`

| Column | Type | Nullable | Default |
|---|---|---:|---|
| `id` | uuid | NO | gen_random_uuid() |
| `character_id` | uuid | YES |  |
| `image_url` | text | NO | ''::text |
| `caption` | text | YES |  |
| `image_tags` | ARRAY / `_text` | NO | '{}'::text[] |
| `is_published` | boolean / `bool` | NO | true |
| `sort_order` | integer / `int4` | NO | 0 |
| `created_at` | timestamp with time zone / `timestamptz` | NO | now() |

Published non-mature rows remain publicly readable. Rows whose `image_tags` contain `r18`, `mature`, `nsfw`, or `18+` (case-insensitive) are readable only by admins or authenticated users for whom `public.has_active_gallery_subscription()` finds a current active entitlement attached to an active reader tier. Migration: `20260725180600_gate_nsfw_gallery_by_subscription.sql`, applied to the linked project on 2026-07-25.

The table policy prevents non-subscribers from discovering mature image rows through PostgREST. Existing gallery media still uses public author-storage URLs, so an already-known object URL is not made private by table RLS alone.

### `public.characters`

| Column | Type | Nullable | Default |
|---|---|---:|---|
| `id` | uuid | NO | gen_random_uuid() |
| `story_id` | uuid | YES |  |
| `name` | text | NO | ''::text |
| `role_title` | text | YES |  |
| `biography` | text | YES |  |
| `profile_image_url` | text | YES |  |
| `sort_order` | integer / `int4` | NO | 0 |
| `created_at` | timestamp with time zone / `timestamptz` | NO | now() |

### `public.comments`

| Column | Type | Nullable | Default |
|---|---|---:|---|
| `id` | uuid | NO | gen_random_uuid() |
| `user_id` | uuid | YES |  |
| `target_id` | uuid | YES |  |
| `target_type` | text | YES |  |
| `content` | text | NO | ''::text |
| `referenced_image_url` | text | YES |  |
| `metadata` | jsonb | NO | '{}'::jsonb |
| `created_at` | timestamp with time zone / `timestamptz` | NO | now() |

### `public.chapter_reactions`

Reader chapter-end reactions. One reaction per user per chapter; selecting the same reaction again removes it in the reader UI.

| Column | Type | Nullable | Default |
|---|---|---:|---|
| `id` | uuid | NO | gen_random_uuid() |
| `user_id` | uuid | NO |  |
| `chapter_id` | uuid | NO |  |
| `reaction` | text | NO |  |
| `created_at` | timestamp with time zone / `timestamptz` | NO | now() |
| `updated_at` | timestamp with time zone / `timestamptz` | NO | now() |

### `public.entitlement_audit_log`

| Column | Type | Nullable | Default |
|---|---|---:|---|
| `id` | uuid | NO | gen_random_uuid() |
| `user_id` | uuid | YES |  |
| `actor_user_id` | uuid | YES |  |
| `action` | text | NO |  |
| `source` | text | NO |  |
| `provider` | text | YES |  |
| `entitlement_id` | uuid | YES |  |
| `access_key_id` | uuid | YES |  |
| `details` | jsonb | NO | '{}'::jsonb |
| `created_at` | timestamp with time zone / `timestamptz` | NO | now() |

### `public.image_votes`

| Column | Type | Nullable | Default |
|---|---|---:|---|
| `id` | uuid | NO | gen_random_uuid() |
| `user_id` | uuid | YES |  |
| `image_id` | uuid | YES |  |
| `vote_value` | integer / `int4` | NO | 1 |
| `created_at` | timestamp with time zone / `timestamptz` | NO | now() |

### `public.lore_categories`

| Column | Type | Nullable | Default |
|---|---|---:|---|
| `id` | uuid | NO | gen_random_uuid() |
| `story_id` | uuid | YES |  |
| `name` | text | NO | ''::text |
| `slug` | text | YES |  |
| `sort_order` | integer / `int4` | NO | 0 |

### `public.lore_entries`

| Column | Type | Nullable | Default |
|---|---|---:|---|
| `id` | uuid | NO | gen_random_uuid() |
| `story_id` | uuid | YES |  |
| `slug` | text | YES |  |
| `title` | text | NO | ''::text |
| `category_id` | uuid | YES |  |
| `description` | text | YES |  |
| `image_url` | text | YES |  |
| `sort_order` | integer / `int4` | NO | 0 |
| `created_at` | timestamp with time zone / `timestamptz` | NO | now() |

### `public.map_request_items`

| Column | Type | Nullable | Default |
|---|---|---:|---|
| `id` | uuid | NO | gen_random_uuid() |
| `request_id` | uuid | YES |  |
| `action` | text | YES |  |
| `entity_type` | text | YES |  |
| `entity_id` | uuid | YES |  |
| `proposed_data` | jsonb | NO | '{}'::jsonb |
| `created_at` | timestamp with time zone / `timestamptz` | NO | now() |

### `public.map_requests`

| Column | Type | Nullable | Default |
|---|---|---:|---|
| `id` | uuid | NO | gen_random_uuid() |
| `map_id` | uuid | YES |  |
| `user_id` | uuid | YES |  |
| `title` | text | NO | ''::text |
| `reason` | text | YES |  |
| `status` | text | NO | 'pending'::text |
| `feedback` | text | YES |  |
| `created_at` | timestamp with time zone / `timestamptz` | NO | now() |
| `updated_at` | timestamp with time zone / `timestamptz` | NO | now() |

### `public.maps`

| Column | Type | Nullable | Default |
|---|---|---:|---|
| `id` | uuid | NO | gen_random_uuid() |
| `story_id` | uuid | YES |  |
| `slug` | text | YES |  |
| `map_name` | text | NO | ''::text |
| `image_url` | text | NO | ''::text |
| `is_primary` | boolean / `bool` | NO | false |
| `width` | integer / `int4` | YES |  |
| `height` | integer / `int4` | YES |  |
| `is_published` | boolean / `bool` | NO | false |
| `sort_order` | integer / `int4` | NO | 0 |
| `map_type` | text | YES |  |
| `created_by` | uuid | YES |  |
| `created_at` | timestamp with time zone / `timestamptz` | NO | now() |
| `updated_at` | timestamp with time zone / `timestamptz` | NO | now() |

### `public.profiles`

| Column | Type | Nullable | Default |
|---|---|---:|---|
| `id` | uuid | NO |  |
| `username` | text | YES |  |
| `display_name` | text | YES |  |
| `avatar_url` | text | YES |  |
| `role` | text | NO | 'reader'::text |
| `bio` | text | YES |  |
| `created_at` | timestamp with time zone / `timestamptz` | NO | now() |
| `updated_at` | timestamp with time zone / `timestamptz` | NO | now() |

Reader profile edits are constrained by `profiles_own_update` RLS plus the production column ACL: authenticated browsers may update only `username`, `display_name`, `avatar_url`, `bio`, and `updated_at`. Browser inserts and changes to `role`, `id`, or `created_at` are not allowed. New profiles are provisioned by the trusted signup trigger. Reader avatar uploads use the `Reader/<user_id>/profile/...` storage path. The owner applied migration `20261129024500` manually on Nov 29; live ACL verification passed, and recording the version in the migration ledger is tracked separately.

### `public.reader_notification_preferences`

Per-reader chapter notification settings.

| Column | Type | Nullable | Default |
|---|---|---:|---|
| `user_id` | uuid | NO |  |
| `browser_enabled` | boolean / `bool` | NO | true |
| `email_enabled` | boolean / `bool` | NO | true |
| `new_chapters_enabled` | boolean / `bool` | NO | true |
| `minimum_tier_rank` | integer / `int4` | NO | 0 |
| `created_at` | timestamp with time zone / `timestamptz` | NO | now() |
| `updated_at` | timestamp with time zone / `timestamptz` | NO | now() |

Readers can read/update their own row; admins can manage all rows.

### `public.reader_notifications`

Per-reader in-app notifications, currently generated for chapter publishes/republishes relevant to the reader's access tier.

| Column | Type | Nullable | Default |
|---|---|---:|---|
| `id` | uuid | NO | gen_random_uuid() |
| `user_id` | uuid | NO |  |
| `story_id` | uuid | YES |  |
| `chapter_id` | uuid | YES |  |
| `notification_type` | text | NO | 'chapter'::text |
| `title` | text | NO |  |
| `body` | text | NO | ''::text |
| `url` | text | YES |  |
| `required_tier_id` | uuid | YES |  |
| `required_tier_rank` | integer / `int4` | NO | 0 |
| `read_at` | timestamp with time zone / `timestamptz` | YES |  |
| `dismissed_at` | timestamp with time zone / `timestamptz` | YES |  |
| `metadata` | jsonb | NO | '{}'::jsonb |
| `created_at` | timestamp with time zone / `timestamptz` | NO | now() |

Readers can read/update their own notifications; admins can manage all rows. `(user_id, chapter_id, notification_type)` is unique to avoid duplicate chapter alerts.

### `public.reader_email_queue`

Server-side email queue rows created when chapter notifications fan out. This records intended email sends; a separate sender/Edge Function can process queued rows using a configured email provider.

| Column | Type | Nullable | Default |
|---|---|---:|---|
| `id` | uuid | NO | gen_random_uuid() |
| `notification_id` | uuid | YES |  |
| `user_id` | uuid | NO |  |
| `to_email` | text | NO |  |
| `subject` | text | NO |  |
| `body` | text | NO |  |
| `status` | text | NO | 'queued'::text |
| `error` | text | YES |  |
| `sent_at` | timestamp with time zone / `timestamptz` | YES |  |
| `created_at` | timestamp with time zone / `timestamptz` | NO | now() |

Only admins can read/manage email queue rows.

### `public.provider_connections`

Provider `boosty_discord` stores the Discord user ID and display label plus guild membership, observed role IDs, Boosty page URL, and the latest verification expiry in metadata. Reader RLS exposes only the connection summary selected by the reader UI; OAuth tokens remain server-side.

| Column | Type | Nullable | Default |
|---|---|---:|---|
| `id` | uuid | NO | gen_random_uuid() |
| `user_id` | uuid | NO |  |
| `provider` | text | NO |  |
| `provider_user_id` | text | NO |  |
| `provider_account_label` | text | YES |  |
| `status` | text | NO | 'active'::text |
| `metadata` | jsonb | NO | '{}'::jsonb |
| `last_synced_at` | timestamp with time zone / `timestamptz` | YES |  |
| `created_at` | timestamp with time zone / `timestamptz` | NO | now() |
| `updated_at` | timestamp with time zone / `timestamptz` | NO | now() |

### `public.provider_oauth_tokens`

Discord OAuth tokens are stored under provider `boosty_discord` with scopes `identify` and `guilds.members.read`. Client secrets and refresh tokens are Edge Function secrets/data and must never be written to `site-config.js` or browser code.

| Column | Type | Nullable | Default |
|---|---|---:|---|
| `id` | uuid | NO | gen_random_uuid() |
| `user_id` | uuid | NO |  |
| `provider` | text | NO |  |
| `provider_connection_id` | uuid | YES |  |
| `provider_user_id` | text | YES |  |
| `access_token` | text | NO |  |
| `refresh_token` | text | YES |  |
| `token_type` | text | NO | 'Bearer'::text |
| `scopes` | ARRAY / `_text` | NO | '{}'::text[] |
| `expires_at` | timestamp with time zone / `timestamptz` | YES |  |
| `created_at` | timestamp with time zone / `timestamptz` | NO | now() |
| `updated_at` | timestamp with time zone / `timestamptz` | NO | now() |

### `public.provider_tier_mappings`

For provider `boosty_discord`, `provider_tier_id` is the exact Discord role ID. When several mapped subscriber roles are present, the highest `reader_access_tiers.tier_rank` wins.

| Column | Type | Nullable | Default |
|---|---|---:|---|
| `id` | uuid | NO | gen_random_uuid() |
| `provider` | text | NO |  |
| `provider_tier_id` | text | NO |  |
| `provider_tier_label` | text | YES |  |
| `tier_id` | uuid | NO |  |
| `is_active` | boolean / `bool` | NO | true |
| `metadata` | jsonb | NO | '{}'::jsonb |
| `created_at` | timestamp with time zone / `timestamptz` | NO | now() |

### `public.reader_access_tiers`

| Column | Type | Nullable | Default |
|---|---|---:|---|
| `id` | uuid | NO | gen_random_uuid() |
| `slug` | text | NO |  |
| `name` | text | NO |  |
| `description` | text | YES |  |
| `tier_rank` | integer / `int4` | NO | 0 |
| `is_active` | boolean / `bool` | NO | true |
| `created_at` | timestamp with time zone / `timestamptz` | NO | now() |
| `updated_at` | timestamp with time zone / `timestamptz` | NO | now() |

### `public.site_settings`

| Column | Type | Nullable | Default |
|---|---|---:|---|
| `id` | uuid | NO | gen_random_uuid() |
| `setting_key` | text | NO |  |
| `setting_value` | jsonb | NO | '{}'::jsonb |

### `public.stories`

| Column | Type | Nullable | Default |
|---|---|---:|---|
| `id` | uuid | NO | gen_random_uuid() |
| `slug` | text | NO |  |
| `title` | text | NO |  |
| `author` | text | YES |  |
| `author_name` | text | YES |  |
| `short_description` | text | YES |  |
| `synopsis` | text | YES |  |
| `description` | text | YES |  |
| `genre` | text | YES |  |
| `category` | text | YES |  |
| `status` | text | YES | 'ongoing'::text |
| `cover_image_url` | text | YES |  |
| `cover_url` | text | YES |  |
| `background_image_url` | text | YES |  |
| `theme_color` | text | YES |  |
| `secondary_color` | text | YES |  |
| `accent_color` | text | YES |  |
| `tags` | jsonb | NO | '[]'::jsonb |
| `sort_order` | integer / `int4` | NO | 0 |
| `is_published` | boolean / `bool` | NO | false |
| `created_at` | timestamp with time zone / `timestamptz` | NO | now() |
| `updated_at` | timestamp with time zone / `timestamptz` | NO | now() |
| `loader_theme` | text | NO | 'lightsaber'::text |
| `world_title` | text | YES |  |

### `public.story_access_policies`

Rolling subscription access rules for Admin CMS. One policy per story. Admin can write; published-story policies can be read publicly for transparency/config-driven UI.

| Column | Type | Nullable | Default |
|---|---|---:|---|
| `id` | uuid | NO | gen_random_uuid() |
| `story_id` | uuid | NO |  |
| `enabled` | boolean / `bool` | NO | true |
| `rules` | jsonb | NO | '{}'::jsonb |
| `created_at` | timestamp with time zone / `timestamptz` | NO | now() |
| `updated_at` | timestamp with time zone / `timestamptz` | NO | now() |

Rule JSON currently uses `{"windows":[{"tier_id":"<reader_access_tiers.id>","count":10}]}`. Admin applies higher-rank tiers first to newest published chapters by `chapter_order`; non-NSFW chapters beyond configured windows become free by setting `chapters.required_tier_id = null`. The current resident-tier policy window is cumulative by rank: Resident Nemesis count 3, Resident Tyrant count 3, Resident Licker count 6. Resident Evil has no separate slice because its rank 40 inherits all Nemesis/Tyrant/Licker gated chapters.

Policies: `story_access_policies_admin_all` permits admin write/manage access through `public.is_admin()`; `story_access_policies_public_read` permits read access for enabled policies belonging to published stories.

### `public.story_wallpapers`

| Column | Type | Nullable | Default |
|---|---|---:|---|
| `id` | uuid | NO | gen_random_uuid() |
| `story_id` | uuid | YES |  |
| `image_url` | text | NO | ''::text |
| `label` | text | YES |  |
| `sort_order` | integer / `int4` | NO | 0 |
| `created_at` | timestamp with time zone / `timestamptz` | NO | now() |

### `public.timeline_event_characters`

| Column | Type | Nullable | Default |
|---|---|---:|---|
| `id` | uuid | NO | gen_random_uuid() |
| `event_id` | uuid | YES |  |
| `character_id` | uuid | YES |  |

### `public.timeline_events`

| Column | Type | Nullable | Default |
|---|---|---:|---|
| `id` | uuid | NO | gen_random_uuid() |
| `story_id` | uuid | YES |  |
| `event_date` | text | YES |  |
| `title` | text | NO | ''::text |
| `description` | text | YES |  |
| `event_order` | integer / `int4` | NO | 0 |
| `created_at` | timestamp with time zone / `timestamptz` | NO | now() |

### `public.user_entitlements`

| Column | Type | Nullable | Default |
|---|---|---:|---|
| `id` | uuid | NO | gen_random_uuid() |
| `user_id` | uuid | NO |  |
| `tier_id` | uuid | NO |  |
| `source` | text | NO | 'manual'::text |
| `provider` | text | YES |  |
| `provider_connection_id` | uuid | YES |  |
| `status` | text | NO | 'active'::text |
| `valid_from` | timestamp with time zone / `timestamptz` | NO | now() |
| `valid_until` | timestamp with time zone / `timestamptz` | YES |  |
| `metadata` | jsonb | NO | '{}'::jsonb |
| `created_at` | timestamp with time zone / `timestamptz` | NO | now() |
| `updated_at` | timestamp with time zone / `timestamptz` | NO | now() |

Provider-backed active rows are constrained by `user_entitlements_one_active_provider_per_user_idx`, a partial unique index on `(user_id, provider)` where `provider IS NOT NULL AND status = 'active'`. Historical expired/revoked rows are retained for audit context.

Boosty/Discord grants use provider/source `boosty_discord` and a bounded `valid_until` (72 hours by default, configurable from 6 to 168 hours). Successful reader startup or manual sync renews the grant after Discord role verification; a missing mapped role or missing guild membership expires the active grant immediately. Because Discord supplies the role rather than Boosty subscription timestamps, a future trusted scheduled sync is still recommended if revocation must occur sooner than the TTL for readers who do not revisit the site.

### `public.writer_node_links`

| Column | Type | Nullable | Default |
|---|---|---:|---|
| `id` | uuid | NO | gen_random_uuid() |
| `source_node_id` | uuid | YES |  |
| `target_node_id` | uuid | YES |  |
| `link_type` | text | YES |  |
| `created_at` | timestamp with time zone / `timestamptz` | NO | now() |

### `public.writer_nodes`

| Column | Type | Nullable | Default |
|---|---|---:|---|
| `id` | uuid | NO | gen_random_uuid() |
| `story_id` | uuid | YES |  |
| `parent_id` | uuid | YES |  |
| `title` | text | NO | ''::text |
| `content` | text | YES |  |
| `type` | USER-DEFINED / `node_type_enum` | NO | 'document'::node_type_enum |
| `status` | text | NO | 'outline'::text |
| `sort_order` | integer / `int4` | NO | 0 |
| `word_count` | integer / `int4` | NO | 0 |
| `image_url` | text | YES |  |
| `metadata` | jsonb | NO | '{}'::jsonb |
| `created_at` | timestamp with time zone / `timestamptz` | NO | now() |
| `updated_at` | timestamp with time zone / `timestamptz` | NO | now() |

### `public.scratchpads`

| Column | Type | Nullable | Default |
|---|---|---:|---|
| `id` | uuid | NO | gen_random_uuid() |
| `chapter_id` | uuid | NO |  |
| `title` | text | NO |  |
| `content` | text | YES | ''::text |
| `created_at` | timestamp with time zone / `timestamptz` | NO | now() |
| `updated_at` | timestamp with time zone / `timestamptz` | NO | now() |

### `storage.buckets`

| Column | Type | Nullable | Default |
|---|---|---:|---|
| `id` | text | NO |  |
| `name` | text | NO |  |
| `owner` | uuid | YES |  |
| `created_at` | timestamp with time zone / `timestamptz` | YES | now() |
| `updated_at` | timestamp with time zone / `timestamptz` | YES | now() |
| `public` | boolean / `bool` | YES | false |
| `avif_autodetection` | boolean / `bool` | YES | false |
| `file_size_limit` | bigint / `int8` | YES |  |
| `allowed_mime_types` | ARRAY / `_text` | YES |  |
| `owner_id` | text | YES |  |
| `type` | USER-DEFINED / `buckettype` | NO | 'STANDARD'::storage.buckettype |

### `storage.buckets_analytics`

| Column | Type | Nullable | Default |
|---|---|---:|---|
| `name` | text | NO |  |
| `type` | USER-DEFINED / `buckettype` | NO | 'ANALYTICS'::storage.buckettype |
| `format` | text | NO | 'ICEBERG'::text |
| `created_at` | timestamp with time zone / `timestamptz` | NO | now() |
| `updated_at` | timestamp with time zone / `timestamptz` | NO | now() |
| `id` | uuid | NO | gen_random_uuid() |
| `deleted_at` | timestamp with time zone / `timestamptz` | YES |  |

### `storage.buckets_vectors`

| Column | Type | Nullable | Default |
|---|---|---:|---|
| `id` | text | NO |  |
| `type` | USER-DEFINED / `buckettype` | NO | 'VECTOR'::storage.buckettype |
| `created_at` | timestamp with time zone / `timestamptz` | NO | now() |
| `updated_at` | timestamp with time zone / `timestamptz` | NO | now() |

### `storage.migrations`

| Column | Type | Nullable | Default |
|---|---|---:|---|
| `id` | integer / `int4` | NO |  |
| `name` | character varying / `varchar` | NO |  |
| `hash` | character varying / `varchar` | NO |  |
| `executed_at` | timestamp without time zone / `timestamp` | YES | CURRENT_TIMESTAMP |

### `storage.objects`

| Column | Type | Nullable | Default |
|---|---|---:|---|
| `id` | uuid | NO | gen_random_uuid() |
| `bucket_id` | text | YES |  |
| `name` | text | YES |  |
| `owner` | uuid | YES |  |
| `created_at` | timestamp with time zone / `timestamptz` | YES | now() |
| `updated_at` | timestamp with time zone / `timestamptz` | YES | now() |
| `last_accessed_at` | timestamp with time zone / `timestamptz` | YES | now() |
| `metadata` | jsonb | YES |  |
| `path_tokens` | ARRAY / `_text` | YES |  |
| `version` | text | YES |  |
| `owner_id` | text | YES |  |
| `user_metadata` | jsonb | YES |  |

### `storage.s3_multipart_uploads`

| Column | Type | Nullable | Default |
|---|---|---:|---|
| `id` | text | NO |  |
| `in_progress_size` | bigint / `int8` | NO | 0 |
| `upload_signature` | text | NO |  |
| `bucket_id` | text | NO |  |
| `key` | text | NO |  |
| `version` | text | NO |  |
| `owner_id` | text | YES |  |
| `created_at` | timestamp with time zone / `timestamptz` | NO | now() |
| `user_metadata` | jsonb | YES |  |
| `metadata` | jsonb | YES |  |

### `storage.s3_multipart_uploads_parts`

| Column | Type | Nullable | Default |
|---|---|---:|---|
| `id` | uuid | NO | gen_random_uuid() |
| `upload_id` | text | NO |  |
| `size` | bigint / `int8` | NO | 0 |
| `part_number` | integer / `int4` | NO |  |
| `bucket_id` | text | NO |  |
| `key` | text | NO |  |
| `etag` | text | NO |  |
| `owner_id` | text | YES |  |
| `version` | text | NO |  |
| `created_at` | timestamp with time zone / `timestamptz` | NO | now() |

### `storage.vector_indexes`

| Column | Type | Nullable | Default |
|---|---|---:|---|
| `id` | text | NO | gen_random_uuid() |
| `name` | text | NO |  |
| `bucket_id` | text | NO |  |
| `data_type` | text | NO |  |
| `dimension` | integer / `int4` | NO |  |
| `distance_metric` | text | NO |  |
| `metadata_configuration` | jsonb | YES |  |
| `created_at` | timestamp with time zone / `timestamptz` | NO | now() |
| `updated_at` | timestamp with time zone / `timestamptz` | NO | now() |

## RLS policies

| Schema | Table | Policy | Command | Roles | Using | With check |
|---|---|---|---|---|---|---|
| `public` | `access_key_redemptions` | `access_key_redemptions_admin_all` | ALL | public | is_admin() | is_admin() |
| `public` | `access_key_redemptions` | `access_key_redemptions_own_read` | SELECT | public | ((user_id = auth.uid()) OR is_admin()) |  |
| `public` | `access_keys` | `access_keys_admin_all` | ALL | public | is_admin() | is_admin() |
| `public` | `author_links` | `parent_compat_author_links_admin_all` | ALL | public | is_admin() | is_admin() |
| `public` | `author_links` | `parent_compat_author_links_public_read` | SELECT | public | true |  |
| `public` | `chapters` | `chapters_admin_all` | ALL | public | is_admin() | is_admin() |
| `public` | `chapters` | `chapters_entitled_select` | SELECT | public | ((is_published = true) AND (required_tier_id IS NOT NULL) AND (auth.uid() IS NOT NULL) AND (EXISTS ( SELECT 1<br>   FROM ((user_entitlements ue<br>     JOIN reader_access_tiers held ON ((held.id = ue.tier_id)))<br>     JOIN reader_access_tiers required ON ((required.id = chapters.required_tier_id)))<br>  WHERE ((ue.user_id = auth.uid()) AND (ue.status = 'active'::text) AND ((ue.valid_from IS NULL) OR (ue.valid_from <= now())) AND ((ue.valid_until IS NULL) OR (ue.valid_until > now())) AND (held.is_active = true) AND (held.tier_rank >= required.tier_rank)))) AND (EXISTS ( SELECT 1<br>   FROM stories s<br>  WHERE ((s.id = chapters.story_id) AND (s.is_published = true))))) |  |
| `public` | `chapters` | `chapters_public_free_select` | SELECT | public | ((is_published = true) AND ((required_tier_id IS NULL) OR ((public_release_at IS NOT NULL) AND (public_release_at <= now()))) AND (EXISTS ( SELECT 1<br>   FROM stories s<br>  WHERE ((s.id = chapters.story_id) AND (s.is_published = true))))) |  |
| `public` | `character_gallery_images` | `parent_compat_gallery_admin_all` | ALL | public | is_admin() | is_admin() |
| `public` | `character_gallery_images` | `parent_compat_gallery_public_read` | SELECT | public | ((is_published = true) AND (EXISTS ( SELECT 1<br>   FROM (characters c<br>     JOIN stories s ON ((s.id = c.story_id)))<br>  WHERE ((c.id = character_gallery_images.character_id) AND (s.is_published = true))))) |  |
| `public` | `characters` | `parent_compat_characters_admin_all` | ALL | public | is_admin() | is_admin() |
| `public` | `characters` | `parent_compat_characters_public_read` | SELECT | public | (EXISTS ( SELECT 1<br>   FROM stories s<br>  WHERE ((s.id = characters.story_id) AND (s.is_published = true)))) |  |
| `public` | `comments` | `parent_compat_comments_own_delete` | DELETE | public | ((auth.uid() = user_id) OR is_admin()) |  |
| `public` | `comments` | `parent_compat_comments_own_insert` | INSERT | public |  | (auth.uid() = user_id) |
| `public` | `comments` | `parent_compat_comments_own_update` | UPDATE | public | ((auth.uid() = user_id) OR is_admin()) | ((auth.uid() = user_id) OR is_admin()) |
| `public` | `comments` | `parent_compat_comments_public_read` | SELECT | public | true |  |
| `public` | `chapter_reactions` | `chapter_reactions_public_read` | SELECT | public | true |  |
| `public` | `chapter_reactions` | `chapter_reactions_own_insert` | INSERT | public |  | (auth.uid() = user_id) |
| `public` | `chapter_reactions` | `chapter_reactions_own_update` | UPDATE | public | ((auth.uid() = user_id) OR is_admin()) | ((auth.uid() = user_id) OR is_admin()) |
| `public` | `chapter_reactions` | `chapter_reactions_own_delete` | DELETE | public | ((auth.uid() = user_id) OR is_admin()) |  |
| `public` | `entitlement_audit_log` | `entitlement_audit_admin_insert` | INSERT | public |  | is_admin() |
| `public` | `entitlement_audit_log` | `entitlement_audit_admin_read` | SELECT | public | is_admin() |  |
| `public` | `image_votes` | `parent_compat_image_votes_own_delete` | DELETE | public | ((auth.uid() = user_id) OR is_admin()) |  |
| `public` | `image_votes` | `parent_compat_image_votes_own_insert` | INSERT | public |  | (auth.uid() = user_id) |
| `public` | `image_votes` | `parent_compat_image_votes_own_update` | UPDATE | public | (auth.uid() = user_id) | (auth.uid() = user_id) |
| `public` | `image_votes` | `parent_compat_image_votes_public_read` | SELECT | public | true |  |
| `public` | `lore_categories` | `parent_compat_lore_categories_admin_all` | ALL | public | is_admin() | is_admin() |
| `public` | `lore_categories` | `parent_compat_lore_categories_public_read` | SELECT | public | (EXISTS ( SELECT 1<br>   FROM stories s<br>  WHERE ((s.id = lore_categories.story_id) AND (s.is_published = true)))) |  |
| `public` | `lore_entries` | `parent_compat_lore_entries_admin_all` | ALL | public | is_admin() | is_admin() |
| `public` | `lore_entries` | `parent_compat_lore_entries_public_read` | SELECT | public | (EXISTS ( SELECT 1<br>   FROM stories s<br>  WHERE ((s.id = lore_entries.story_id) AND (s.is_published = true)))) |  |
| `public` | `map_request_items` | `parent_compat_map_request_items_admin_all` | ALL | public | is_admin() | is_admin() |
| `public` | `map_request_items` | `parent_compat_map_request_items_own_insert` | INSERT | public |  | (EXISTS ( SELECT 1<br>   FROM map_requests r<br>  WHERE ((r.id = map_request_items.request_id) AND (r.user_id = auth.uid())))) |
| `public` | `map_request_items` | `parent_compat_map_request_items_own_read` | SELECT | public | (EXISTS ( SELECT 1<br>   FROM map_requests r<br>  WHERE ((r.id = map_request_items.request_id) AND ((r.user_id = auth.uid()) OR is_admin())))) |  |
| `public` | `map_requests` | `parent_compat_map_requests_admin_update` | UPDATE | public | ((auth.uid() = user_id) OR is_admin()) | ((auth.uid() = user_id) OR is_admin()) |
| `public` | `map_requests` | `parent_compat_map_requests_own_insert` | INSERT | public |  | (auth.uid() = user_id) |
| `public` | `map_requests` | `parent_compat_map_requests_own_read` | SELECT | public | ((auth.uid() = user_id) OR is_admin()) |  |
| `public` | `maps` | `parent_compat_maps_admin_all` | ALL | public | is_admin() | is_admin() |
| `public` | `maps` | `parent_compat_maps_public_read` | SELECT | public | ((is_published = true) AND (EXISTS ( SELECT 1<br>   FROM stories s<br>  WHERE ((s.id = maps.story_id) AND (s.is_published = true))))) |  |
| `public` | `profiles` | `profiles_own_read` | SELECT | public | ((id = auth.uid()) OR is_admin()) |  |
| `public` | `profiles` | `profiles_own_update` | UPDATE | public | ((id = auth.uid()) OR is_admin()) | ((id = auth.uid()) OR is_admin()) |
| `public` | `provider_connections` | `provider_connections_admin_all` | ALL | public | is_admin() | is_admin() |
| `public` | `provider_connections` | `provider_connections_own_read` | SELECT | public | ((user_id = auth.uid()) OR is_admin()) |  |
| `public` | `provider_tier_mappings` | `provider_tier_mappings_admin_all` | ALL | public | is_admin() | is_admin() |
| `public` | `reader_access_tiers` | `reader_access_tiers_admin_all` | ALL | public | is_admin() | is_admin() |
| `public` | `reader_access_tiers` | `reader_access_tiers_public_read` | SELECT | public | (is_active = true) |  |
| `public` | `scratchpads` | `scratchpads_admin_all` | ALL | public | is_admin() | is_admin() |
| `public` | `site_settings` | `parent_compat_site_settings_admin_all` | ALL | public | is_admin() | is_admin() |
| `public` | `site_settings` | `parent_compat_site_settings_public_read` | SELECT | public | true |  |
| `public` | `stories` | `stories_admin_all` | ALL | public | is_admin() | is_admin() |
| `public` | `stories` | `stories_public_published_select` | SELECT | public | ((is_published = true) OR is_admin()) |  |
| `public` | `story_wallpapers` | `parent_compat_wallpapers_admin_all` | ALL | public | is_admin() | is_admin() |
| `public` | `story_wallpapers` | `parent_compat_wallpapers_public_read` | SELECT | public | (EXISTS ( SELECT 1<br>   FROM stories s<br>  WHERE ((s.id = story_wallpapers.story_id) AND (s.is_published = true)))) |  |
| `public` | `timeline_event_characters` | `parent_compat_timeline_chars_admin_all` | ALL | public | is_admin() | is_admin() |
| `public` | `timeline_event_characters` | `parent_compat_timeline_chars_public_read` | SELECT | public | true |  |
| `public` | `timeline_events` | `parent_compat_timeline_admin_all` | ALL | public | is_admin() | is_admin() |
| `public` | `timeline_events` | `parent_compat_timeline_public_read` | SELECT | public | (EXISTS ( SELECT 1<br>   FROM stories s<br>  WHERE ((s.id = timeline_events.story_id) AND (s.is_published = true)))) |  |
| `public` | `user_entitlements` | `user_entitlements_admin_all` | ALL | public | is_admin() | is_admin() |
| `public` | `user_entitlements` | `user_entitlements_own_read` | SELECT | public | ((user_id = auth.uid()) OR is_admin()) |  |
| `public` | `writer_node_links` | `parent_compat_writer_links_admin_all` | ALL | public | is_admin() | is_admin() |
| `public` | `writer_nodes` | `parent_compat_writer_nodes_admin_all` | ALL | public | is_admin() | is_admin() |
| `storage` | `objects` | `storage_admin_delete_author_assets` | DELETE | public | ((bucket_id = ANY (ARRAY['covers'::text, 'backgrounds'::text, 'chapter-images'::text, 'characters'::text, 'lore'::text, 'maps'::text, 'author'::text])) AND is_admin()) |  |
| `storage` | `objects` | `storage_admin_insert_author_assets` | INSERT | public |  | ((bucket_id = ANY (ARRAY['covers'::text, 'backgrounds'::text, 'chapter-images'::text, 'characters'::text, 'lore'::text, 'maps'::text, 'author'::text])) AND is_admin()) |
| `storage` | `objects` | `storage_admin_update_author_assets` | UPDATE | public | ((bucket_id = ANY (ARRAY['covers'::text, 'backgrounds'::text, 'chapter-images'::text, 'characters'::text, 'lore'::text, 'maps'::text, 'author'::text])) AND is_admin()) | ((bucket_id = ANY (ARRAY['covers'::text, 'backgrounds'::text, 'chapter-images'::text, 'characters'::text, 'lore'::text, 'maps'::text, 'author'::text])) AND is_admin()) |
| `storage` | `objects` | `storage_public_read_author_assets` | SELECT | public | (bucket_id = ANY (ARRAY['covers'::text, 'backgrounds'::text, 'chapter-images'::text, 'characters'::text, 'lore'::text, 'maps'::text, 'author'::text])) |  |
| `storage` | `objects` | `storage_reader_delete_own` | DELETE | public | ((bucket_id = 'Reader'::text) AND (auth.uid() IS NOT NULL) AND (split_part(name, '/'::text, 1) = (auth.uid())::text)) |  |
| `storage` | `objects` | `storage_reader_insert_own` | INSERT | public |  | ((bucket_id = 'Reader'::text) AND (auth.uid() IS NOT NULL) AND (split_part(name, '/'::text, 1) = (auth.uid())::text)) |
| `storage` | `objects` | `storage_reader_public_read` | SELECT | public | (bucket_id = 'Reader'::text) |  |
| `storage` | `objects` | `storage_reader_update_own` | UPDATE | public | ((bucket_id = 'Reader'::text) AND (auth.uid() IS NOT NULL) AND (split_part(name, '/'::text, 1) = (auth.uid())::text)) | ((bucket_id = 'Reader'::text) AND (auth.uid() IS NOT NULL) AND (split_part(name, '/'::text, 1) = (auth.uid())::text)) |

## Public functions / RPCs

### `public.chapter_is_public(chapter_row chapters)`

Returns: `boolean`

<details><summary>Definition</summary>

```sql
CREATE OR REPLACE FUNCTION public.chapter_is_public(chapter_row chapters)
 RETURNS boolean
 LANGUAGE sql
 STABLE
AS $function$
    SELECT chapter_row.is_published = TRUE
       AND (
            chapter_row.required_tier_id IS NULL
            OR (chapter_row.public_release_at IS NOT NULL AND chapter_row.public_release_at <= NOW())
       );
$function$

```

</details>

### `public.get_chapter_catalog(target_story_id uuid)`

Returns: `TABLE(id uuid, story_id uuid, title text, chapter_order integer, word_count integer, preview_text text, required_tier_id uuid, required_tier_name text, required_tier_slug text, required_tier_rank integer, public_release_at timestamp with time zone, access_state text, can_read boolean, created_at timestamp with time zone, updated_at timestamp with time zone, is_nsfw boolean, external_url text)`

CMS rebuild note: this RPC now includes `is_nsfw` and `external_url` so the reader can show external-only chapter prompts from catalog data.

<details><summary>Definition</summary>

```sql
CREATE OR REPLACE FUNCTION public.get_chapter_catalog(target_story_id uuid)
 RETURNS TABLE(id uuid, story_id uuid, title text, chapter_order integer, word_count integer, preview_text text, required_tier_id uuid, required_tier_name text, required_tier_slug text, required_tier_rank integer, public_release_at timestamp with time zone, access_state text, can_read boolean, created_at timestamp with time zone, updated_at timestamp with time zone, is_nsfw boolean, external_url text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
    SELECT
        c.id,
        c.story_id,
        c.title,
        c.chapter_order,
        c.word_count,
        c.preview_text,
        c.required_tier_id,
        t.name AS required_tier_name,
        t.slug AS required_tier_slug,
        t.tier_rank AS required_tier_rank,
        c.public_release_at,
        CASE
            WHEN public.chapter_is_public(c) THEN 'free'
            WHEN auth.uid() IS NULL THEN 'locked_tier'
            WHEN public.has_active_entitlement(auth.uid(), c.required_tier_id) THEN 'unlocked'
            WHEN c.public_release_at IS NOT NULL AND c.public_release_at > NOW() THEN 'early_access'
            ELSE 'locked_tier'
        END AS access_state,
        (public.chapter_is_public(c) OR public.is_admin() OR public.has_active_entitlement(auth.uid(), c.required_tier_id)) AS can_read,
        c.created_at,
        c.updated_at,
        c.is_nsfw,
        c.external_url
    FROM public.chapters c
    LEFT JOIN public.reader_access_tiers t ON t.id = c.required_tier_id
    JOIN public.stories s ON s.id = c.story_id
    WHERE c.story_id = target_story_id
      AND c.is_published = TRUE
      AND s.is_published = TRUE
    ORDER BY c.chapter_order;
$function$

```

</details>

### `public.get_my_entitlements()`

Returns: `TABLE(id uuid, tier_id uuid, tier_name text, tier_slug text, tier_rank integer, source text, provider text, status text, valid_from timestamp with time zone, valid_until timestamp with time zone, is_active boolean, created_at timestamp with time zone)`

<details><summary>Definition</summary>

```sql
CREATE OR REPLACE FUNCTION public.get_my_entitlements()
 RETURNS TABLE(id uuid, tier_id uuid, tier_name text, tier_slug text, tier_rank integer, source text, provider text, status text, valid_from timestamp with time zone, valid_until timestamp with time zone, is_active boolean, created_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
    SELECT
        ue.id,
        ue.tier_id,
        t.name,
        t.slug,
        t.tier_rank,
        ue.source,
        ue.provider,
        ue.status,
        ue.valid_from,
        ue.valid_until,
        (ue.status = 'active' AND ue.valid_from <= NOW() AND (ue.valid_until IS NULL OR ue.valid_until > NOW())) AS is_active,
        ue.created_at
    FROM public.user_entitlements ue
    JOIN public.reader_access_tiers t ON t.id = ue.tier_id
    WHERE ue.user_id = auth.uid()
    ORDER BY is_active DESC, t.tier_rank DESC, ue.created_at DESC;
$function$

```

</details>

### `public.get_reader_chapter(target_chapter_id uuid)`

Returns: `TABLE(id uuid, story_id uuid, title text, content text, chapter_order integer, word_count integer, preview_text text, required_tier_id uuid, required_tier_name text, access_state text, can_read boolean, created_at timestamp with time zone, updated_at timestamp with time zone, is_nsfw boolean, external_url text)`

CMS rebuild note: this RPC returns `content = NULL` for `is_nsfw` chapters even when `can_read = true`; clients must use `external_url`.

<details><summary>Definition</summary>

```sql
CREATE OR REPLACE FUNCTION public.get_reader_chapter(target_chapter_id uuid)
 RETURNS TABLE(id uuid, story_id uuid, title text, content text, chapter_order integer, word_count integer, preview_text text, required_tier_id uuid, required_tier_name text, access_state text, can_read boolean, created_at timestamp with time zone, updated_at timestamp with time zone, is_nsfw boolean, external_url text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
    RETURN QUERY
    SELECT
        c.id,
        c.story_id,
        c.title,
        CASE
            WHEN c.is_nsfw THEN NULL
            WHEN (public.chapter_is_public(c) OR public.is_admin() OR public.has_active_entitlement(auth.uid(), c.required_tier_id)) THEN c.content
            ELSE NULL
        END AS content,
        c.chapter_order,
        c.word_count,
        c.preview_text,
        c.required_tier_id,
        t.name AS required_tier_name,
        CASE
            WHEN public.chapter_is_public(c) THEN 'free'
            WHEN auth.uid() IS NULL THEN 'locked_tier'
            WHEN public.has_active_entitlement(auth.uid(), c.required_tier_id) THEN 'unlocked'
            WHEN c.public_release_at IS NOT NULL AND c.public_release_at > NOW() THEN 'early_access'
            ELSE 'locked_tier'
        END AS access_state,
        (public.chapter_is_public(c) OR public.is_admin() OR public.has_active_entitlement(auth.uid(), c.required_tier_id)) AS can_read,
        c.created_at,
        c.updated_at,
        c.is_nsfw,
        c.external_url
    FROM public.chapters c
    LEFT JOIN public.reader_access_tiers t ON t.id = c.required_tier_id
    JOIN public.stories s ON s.id = c.story_id
    WHERE c.id = target_chapter_id
      AND c.is_published = TRUE
      AND s.is_published = TRUE;
END;
$function$

```

</details>

### `public.handle_new_user_profile()`

Returns: `trigger`

<details><summary>Definition</summary>

```sql
CREATE OR REPLACE FUNCTION public.handle_new_user_profile()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  INSERT INTO public.profiles (id, username, display_name, avatar_url)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'user_name', NEW.raw_user_meta_data->>'preferred_username'),
    COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name', split_part(NEW.email, '@', 1)),
    NEW.raw_user_meta_data->>'avatar_url'
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$function$

```

</details>

### `public.enqueue_chapter_publish_notifications()`

Returns: `trigger`

Creates per-reader `reader_notifications` rows and queued `reader_email_queue` rows when a chapter is inserted/published or its title/tier changes while published. A reader is eligible when the chapter is public, their profile role is admin, or `has_active_entitlement(reader, required_tier_id)` is true. Email rows are queued only when the reader's notification preferences allow email and their auth account has an email address.

### `public.has_active_entitlement(target_user_id uuid, target_tier_id uuid)`

Returns: `boolean`

<details><summary>Definition</summary>

```sql
CREATE OR REPLACE FUNCTION public.has_active_entitlement(target_user_id uuid, target_tier_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
    SELECT target_tier_id IS NULL OR EXISTS (
        SELECT 1
        FROM public.user_entitlements ue
        JOIN public.reader_access_tiers held ON held.id = ue.tier_id
        JOIN public.reader_access_tiers required ON required.id = target_tier_id
        WHERE ue.user_id = target_user_id
          AND ue.status = 'active'
          AND (ue.valid_from IS NULL OR ue.valid_from <= NOW())
          AND (ue.valid_until IS NULL OR ue.valid_until > NOW())
          AND held.is_active = TRUE
          AND held.tier_rank >= required.tier_rank
    );
$function$

```

</details>

### `public.is_admin()`

Returns: `boolean`

<details><summary>Definition</summary>

```sql
CREATE OR REPLACE FUNCTION public.is_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid() AND p.role = 'admin'
  );
$function$

```

</details>

### `public.redeem_access_key(submitted_code text)`

Returns: `jsonb`

<details><summary>Definition</summary>

```sql
CREATE OR REPLACE FUNCTION public.redeem_access_key(submitted_code text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
    normalized TEXT;
    hashed TEXT;
    key_row public.access_keys%ROWTYPE;
    new_entitlement_id UUID;
    expiry TIMESTAMPTZ;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Sign in before redeeming an access key.';
    END IF;

    normalized := upper(regexp_replace(trim(submitted_code), '\s+', '', 'g'));
    hashed := encode(digest(normalized, 'sha256'), 'hex');

    SELECT * INTO key_row
    FROM public.access_keys
    WHERE key_hash = hashed
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Access key not found.';
    END IF;
    IF key_row.status <> 'active' THEN
        RAISE EXCEPTION 'Access key is not active.';
    END IF;
    IF key_row.valid_from IS NOT NULL AND key_row.valid_from > NOW() THEN
        RAISE EXCEPTION 'Access key is not active yet.';
    END IF;
    IF key_row.valid_until IS NOT NULL AND key_row.valid_until <= NOW() THEN
        RAISE EXCEPTION 'Access key has expired.';
    END IF;
    IF key_row.uses_count >= key_row.max_uses THEN
        RAISE EXCEPTION 'Access key has reached its redemption limit.';
    END IF;

    IF EXISTS (SELECT 1 FROM public.access_key_redemptions WHERE key_id = key_row.id AND user_id = auth.uid()) THEN
        RAISE EXCEPTION 'This access key has already been redeemed by your account.';
    END IF;

    expiry := CASE
        WHEN key_row.entitlement_duration_days IS NULL THEN NULL
        ELSE NOW() + make_interval(days => key_row.entitlement_duration_days)
    END;

    INSERT INTO public.user_entitlements(user_id, tier_id, source, status, valid_from, valid_until, metadata)
    VALUES (auth.uid(), key_row.tier_id, 'access_key', 'active', NOW(), expiry, jsonb_build_object('access_key_id', key_row.id, 'campaign', key_row.campaign))
    RETURNING id INTO new_entitlement_id;

    INSERT INTO public.access_key_redemptions(key_id, user_id, entitlement_id)
    VALUES (key_row.id, auth.uid(), new_entitlement_id);

    UPDATE public.access_keys
    SET uses_count = uses_count + 1,
        updated_at = NOW()
    WHERE id = key_row.id;

    INSERT INTO public.entitlement_audit_log(user_id, action, source, entitlement_id, access_key_id, details)
    VALUES (auth.uid(), 'redeem_access_key', 'access_key', new_entitlement_id, key_row.id, jsonb_build_object('key_prefix', key_row.key_prefix));

    RETURN jsonb_build_object('ok', TRUE, 'entitlement_id', new_entitlement_id, 'valid_until', expiry);
END;
$function$

```

</details>

### `public.rls_auto_enable()`

Returns: `event_trigger`

<details><summary>Definition</summary>

```sql
CREATE OR REPLACE FUNCTION public.rls_auto_enable()
 RETURNS event_trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE
  cmd record;
BEGIN
  FOR cmd IN
    SELECT *
    FROM pg_event_trigger_ddl_commands()
    WHERE command_tag IN ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      AND object_type IN ('table','partitioned table')
  LOOP
     IF cmd.schema_name IS NOT NULL AND cmd.schema_name IN ('public') AND cmd.schema_name NOT IN ('pg_catalog','information_schema') AND cmd.schema_name NOT LIKE 'pg_toast%' AND cmd.schema_name NOT LIKE 'pg_temp%' THEN
      BEGIN
        EXECUTE format('alter table if exists %s enable row level security', cmd.object_identity);
        RAISE LOG 'rls_auto_enable: enabled RLS on %', cmd.object_identity;
      EXCEPTION
        WHEN OTHERS THEN
          RAISE LOG 'rls_auto_enable: failed to enable RLS on %', cmd.object_identity;
      END;
     ELSE
        RAISE LOG 'rls_auto_enable: skip % (either system schema or not in enforced list: %.)', cmd.object_identity, cmd.schema_name;
     END IF;
  END LOOP;
END;
$function$

```

</details>

## 2026-07-17 - Versioned story system schema

- `public.story_systems`: one optional system per story, enabled state, name, and globally applied page appearance JSON.
- `public.story_system_versions`: page/field definitions with stable IDs and `activation_after_chapter_id`; published checkpoint use locks a version.
- `public.story_system_checkpoints`: full draft/published/archived initial or chapter-end states and changed-field metadata.
- `public.reader_system_progress`: authenticated reader's furthest revealed chapter per story, protected by own-row RLS.
- `get_reader_system_state(story, chapter, include_chapter)` returns only the latest currently accessible published checkpoint and its pinned definition.
- `advance_reader_system_progress(story, chapter)` advances signed-in progress monotonically after checking access.
- `publish_story_system_checkpoint(...)` is admin-only and atomically archives/replaces the published checkpoint at a boundary.

The Resident Evil story (`a-zombie-tale`) has a seeded Version 1 structure and admin-only draft baseline containing the supplied Alex status values, linked Traits/Forms/Mutations pages, and empty Shop/Lottery/Worlds catalogs. It remains invisible to readers until explicitly published at the correct narrative boundary.

## 2026-07-23 - Writer Context Workspace schema

- `public.writer_context_blocks` stores admin-only reusable story context with `block_type` values `writing_style`, `long_summary`, `chapter_summary`, `outline`, or `scratchpad`, plus content and sort order.
- `public.writer_context_presets` stores named per-story simple/advanced workspace presets, JSON section order, validated token budget, and `active_section` so loading a preset restores its library tab.
- `public.writer_context_preset_items` stores the ordered preset selection. Each row references exactly one context block, existing chapter, or existing chapter scratchpad; cascading foreign keys remove stale references.
- All three tables have RLS enabled and admin-only `ALL` policies using `public.is_admin()`. The reader receives no access to private author context.
- `public.save_writer_context_preset(p_preset_id, p_story_id, p_name, p_mode, p_section_order, p_token_budget, p_active_section, p_items)` is an authenticated, admin-checked `SECURITY INVOKER` RPC that atomically creates/updates a preset and replaces its ordered item references. `p_preset_id = NULL` creates a preset; array order determines saved positions. It rejects cross-story references and malformed/oversized item arrays. The owner applied the reviewed `20260930220000_atomic_writer_context_preset_save.sql` migration on 2026-10-01; a restricted read confirmed the function signature, ordering fix, and authenticated EXECUTE grant. Writer Save/Save As and Duplicate call this RPC.
- Migrations: `20260723170000_add_writer_context_workspace.sql` and `20260723173000_add_context_preset_active_section.sql`; both were applied to the linked project and marked applied on 2026-07-23.

## 2026-07-24 - Scratchpad and Chapter Note terminology

- `public.writer_context_blocks` rows with `block_type = 'scratchpad'` are independent, story-level scratchpads.
- Existing rows in the legacy-named `public.scratchpads` table are chapter-linked **Chapter Notes**. The table and `writer_context_preset_items.scratchpad_id` column retain their physical names for backward compatibility and to avoid a destructive data migration.
- No schema or row rewrite was needed: existing chapter-linked scratchpad rows appear as Chapter Notes automatically, while independent scratchpads continue to use `writer_context_blocks`.

## 2026-07-24 - Dead Must Breed context import

- The desktop Prompt Dashboard project at `A:\Novels\Dead Must Breed` is mapped to the existing `Resident Evil: A Zombie Tale` story (`d8c87bf8-94c9-4c6e-8826-d6f3be25d419`).
- Imported context comprises 5 `writer_context_blocks`: writing style `primary`, long summary `Story till train crash`, chapter summary `From Train Crash Uptill Tearing Monkey Attack`, and two outlines.
- Imported preset `Default Order` uses advanced mode and contains the three corresponding reusable blocks followed by references to the existing web Chapters 35 and 36.
- Desktop chapter files were deliberately excluded because Supabase contains the current chapter versions. Post-import comparison against the local backup confirmed all 40 web chapter IDs, content, metadata, publication state, and update timestamps remained unchanged.

## 2026-07-25 - Writer AI chat schema and OpenRouter proxy

- `public.writer_ai_chat_threads` stores story-scoped Writer conversations with the creating user, title, OpenRouter model identifier, JSON settings, and timestamps. Story deletion cascades to its chats.
- `public.writer_ai_chat_messages` stores ordered `system`, `user`, and `assistant` text, optional assistant model identifiers, JSON metadata, and a unique `(thread_id, sequence)` contract. Thread deletion cascades to messages.
- Both tables have RLS enabled with admin-only `ALL` policies using `public.is_admin()`. Subscription readers receive no access to private Writer chats.
- Migration `20260725093000_add_writer_ai_chat.sql` was applied and recorded in linked migration history on 2026-07-25. Matching reference SQL is `database/sql/2026-07-25_add_writer_ai_chat.sql`.
- `writer-openrouter-chat` requires a valid Supabase user JWT, confirms `public.is_admin()`, validates bounded request payloads, and streams OpenRouter chat completions. `OPENROUTER_API_KEY` is read only from Edge Function secrets.

## 2026-07-25 - Writer Summary Manager schema and Google proxy

- `public.writer_summary_details` is a one-to-one lifecycle/provenance extension of summary rows in `writer_context_blocks`. It stores `short`/`long` kind, `draft`/`accepted`/`archived` status, chapter range, exact chapter or source-summary UUID arrays, a separate style-reference block, provider/model/prompt data, immutable generation snapshots/metadata, timestamps, and optional supersession.
- Deleting a context block cascades to its summary details. Source and style/supersession references use foreign keys, and constraints prevent mixed Short/Long source arrays or invalid ranges.
- RLS is enabled with admin-only `ALL` access through `public.is_admin()`. Legacy summary blocks without a details row remain accepted for backward compatibility.
- Migration `20260725101500_add_writer_summary_details.sql` was applied and recorded in linked migration history on 2026-07-25. Matching reference SQL is `database/sql/2026-07-25_add_writer_summary_details.sql`.
- `writer-generate-summary` requires a valid Supabase JWT, confirms admin status, reloads every factual source from Supabase, and accepts only `gemma-4-26b-a4b-it` or `gemma-4-31b-it`. It reads `GEMINI_API_KEY` only from Edge Function secrets and returns generated text plus provenance without writing summaries or chapters.

## 2026-07-30 - Restricted AI database role and destructive-operation guards

- Migration `20260730103000_add_ai_database_safeguards.sql` was applied and recorded in linked migration history. Its readable reference copy is `database/sql/2026-07-30_add_ai_database_safeguards.sql`.
- `ai_editor` is the only direct production database login intended for ordinary AI-agent work. It has `BYPASSRLS` so granted read/write operations work consistently, but its object privileges are limited to `SELECT`, `INSERT`, `UPDATE`, sequence use, and `CREATE` within `public`.
- `ai_editor` has no `DELETE` or `TRUNCATE` privilege on existing `public` tables. All current persistent public tables remain owned by `postgres`.
- Event trigger `block_ai_destructive_ddl` rejects destructive `DROP` command tags when the session login is `ai_editor`.
- Event trigger `guard_ai_created_public_tables` adds a statement trigger named `block_ai_destructive_dml` to every persistent public table created through `ai_editor`; that trigger rejects `DELETE` and `TRUNCATE` from the same login.
- `ai_editor` is intentionally not a superuser and cannot create databases, create roles, replicate, inherit privileged roles, or disable the event-trigger guards.
- `postgres` is a member of `ai_editor` so a manually controlled owner session can `SET ROLE ai_editor` to maintain an AI-owned table. Membership is one-way; `ai_editor` cannot assume `postgres`.
- The role password is not present in migrations. Ordinary agents receive only `SUPABASE_AI_DB_URL`; owner, Supabase access-token, and service-role credentials are DPAPI-encrypted outside the repository.
- Destructive or existing-schema changes must be written as timestamped migrations for manual owner review/execution.
- Operational backup details and restore boundaries are documented in `docs/DATABASE_SAFETY.md`.

## 2026-11-09 — Membership portability batch

Reader now SELECTs id,name,tier_rank,is_active from public.reader_access_tiers filtered is_active=true sorted tier_rank, for membership choices. Restricted read-only pg_policies inspection confirmed reader_access_tiers_public_read SELECT for public with qual is_active=true, plus existing admin_all policy. No schema changes. This verifies policy metadata, not an end-to-end anonymous browser request.
