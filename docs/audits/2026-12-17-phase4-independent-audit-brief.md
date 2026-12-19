# Independent Technical Audit Brief — Evil Archive Patreon Entitlement Remediation (Phases 2–4)

**Prepared for:** Independent Pre-Production Security & Reliability Audit  
**Repository:** `c:\Users\admis\OneDrive\Documents\GitHub\author_site`  
**Production Supabase Project (UNTOUCHED by Phase 4):** `cqgrulawpwkrdvxagzez` (Supabase Pro / Micro)  
**Isolated Staging Supabase Project (VERIFIED):** `hrhoaodazzctmzuhsicp` (separate Free org `RateX`, synthetic-only data, zero reader PII)  
**Current Deployment State:**
- Phase 2 (`patreon-reconcile-readonly`) deployed & verified (`verify_jwt = true`).
- Phase 3 (`patreon-reconcile-shadow` + `evil-archive-patreon-shadow`) completed & closed (`crons = []`, `0` Cron Triggers attached).
- **Phase 4 is STAGED LOCALLY and verified on isolated staging `hrhoaodazzctmzuhsicp` ONLY.** Zero Phase 4 migrations, Edge Functions, credential rotations, fence activations, or entitlement writes have touched production `cqgrulawpwkrdvxagzez`.

---

## 1. Objective & Settled Architecture

### Problem Solved
The legacy Patreon integration relied on reader browser activity and per-reader OAuth tokens (`sync-provider-entitlements`) and wrote indefinite (`valid_until IS NULL`) Patreon entitlements. When a patron canceled, declined, or had a rejected OAuth refresh token, their `valid_until IS NULL` entitlement persisted indefinitely (~109 confirmed expired accounts retaining active Patreon access in live scans) while some paying patrons could fail to refresh.

### Settled Architecture (Owner-Approved)
1. **Single Authority:** Patreon V2 creator API (`currently_entitled_tiers`) is the sole authority for present membership benefits across the 4 mapped paid tiers (`28946758` Licker, `29035365` Tyrant, `28946791` Nemesis, `29035411` Evil). Zero independent billing-cycle or charge-date reconstruction.
2. **Three-State Eligibility:** `entitled`, `not_entitled`, `unknown`. Missing, malformed, conflicting, or unmapped provider evidence stays `unknown` and never triggers adverse revocation.
3. **Eliminate Indefinite Grants + 7-Day Outage Cushion:** Active paying patrons receive finite **`192-hour` (8-day)** leases renewed whenever remaining lifetime drops below **`169 hours`** (`168h55m` minimum protection at 5-minute sweeps). Confirmed negative transitions (`revoke` / `downgrade`) require two-pass confirmation and apply immediately without waiting for lease expiry.
4. **Database-Enforced Legacy Writer Fence:** Dedicated non-login roles (`patreon_reconciler_internal` owning write RPCs; `patreon_reconciler_worker` executing write/credential RPCs; `patreon_reconciler_watchdog` read-only health snapshot). Trigger `enforce_patreon_entitlement_write_fence()` blocks all direct writes touching `provider = 'patreon'` (both `OLD.provider` and `NEW.provider`, `NULL`-safe via `IS NOT DISTINCT FROM 'patreon'`) unless `current_user = 'patreon_reconciler_internal'`.
5. **Non-Patreon Preservation:** Boosty (`provider = 'boosty_discord'`), `manual` grants (`provider IS NULL`), `access_key` redemptions (`provider IS NULL`), and `writer_test_account_tier_override` are strictly untouched.
6. **Staged Two-Migration Cutover:** Migration 1 installs all tables, roles, policies, and RPCs **inert** (`is_paused = true`, `fence_enabled = false`). Migration 2 flips `fence_enabled = true` ONLY after OAuth handoff and legacy writer retirement are ready.
7. **Owner-Approved Production Policy:**
   - **Outage Alerts:** Direct Gmail email via Resend API (`RESEND_API_KEY` + `PATREON_WATCHDOG_ALERT_EMAIL_TO`), strictly isolated from dormant `reader_email_queue` (webhook fallback also supported).
   - **Currently paying indefinite grants:** Auto-converted to 192h renewable leases on first live sweep.
   - **Confirmed expired freeloaders (~109):** Revoked in controlled cleanup; next visit shows an in-app `"Patreon subscription expired"` notice (`js/subscription/auth.js`, keyed per `(userId, entitlementId, valid_until)` in `localStorage`).
   - **Unresolved `missing_from_roster` accounts (~63 total):** 59 already hold zero paid access; only **5** hold grants, of which only **3** are indefinite (`valid_until IS NULL`) — owner will review/bound those 3 explicitly.

---

## 2. Complete File Inventory to Review

### A. Database Migrations (Staged — NOT Applied to Production)
| File | Purpose |
|---|---|
| `supabase/migrations/20261211120000_patreon_reconciler_write_foundation.sql` | **Migration 1 (Inert Install):** Creates narrow roles (`patreon_reconciler_internal`, `patreon_reconciler_worker`, `patreon_reconciler_watchdog`), PostgREST `authenticator` grants, control/run/mutation/credential tables (`is_paused = true`, `fence_enabled = false`), narrow `TO patreon_reconciler_internal` RLS policies (no `BYPASSRLS`), `NULL`-safe `enforce_patreon_entitlement_write_fence()` trigger, atomic `begin_run` / `apply_batch` / `finish_run` / `set_pause` / `rollback_run` (with post-lock `clock_timestamp()`, mandatory `expected_updated_at`, mandatory exact `provider_tier_id`, `<= 192h` SQL lease cap, DB-derived per-run + 24h rolling circuit breakers, returning-member expired-row reactivation, cascade-safe `ON DELETE SET NULL` ledger FKs), Vault credential RPCs (`read_runtime_state`, `acquire_refresh_lease`, `commit_refresh`, `mark_refresh_failure`), and read-only `patreon_reconciler_watchdog_snapshot()`. |
| `supabase/migrations/20261211121000_patreon_reconciler_enable_write_fence.sql` | **Migration 2 (Cutover Fence):** Flips `patreon_reconciler_control.fence_enabled = true` and reloads PostgREST schema. |

### B. Edge Functions (Phase 2 Deployed, Phase 3 Closed, Phase 4 Staged Locally)
| File | Purpose |
|---|---|
| `supabase/functions/patreon-reconcile-readonly/` (`index.ts`, `handler.mjs`, `reconcile-core.mjs`) | Deployed Phase 2 admin-only (`verify_jwt = true`) read-only eligibility engine, paginated exact-count DB reader, fail-closed Patreon V2 roster fetcher, and 192h/169h freshness calculator. |
| `supabase/functions/patreon-reconcile-shadow/` (`index.ts`, `shadow-handler.mjs`) | Phase 3 read-only shadow endpoint (`verify_jwt = false`, constant-time HMAC `X-Shadow-Worker-Token`, `<= 12h` hard window, fault injection off by default). |
| `supabase/functions/patreon-reconcile-updater/` (`index.ts`, `updater-handler.mjs`, `updater-core.mjs`) | **Staged Phase 4 Updater:** Authenticates `X-Reconciler-Worker-Token`, connects to PostgREST as `patreon_reconciler_worker`, reads Vault token every run, handles proactive/reactive OAuth refresh (`redirect: 'manual'`), preserves full microsecond `updated_at` strings, runs two-pass confirmation for adverse transitions by default, and submits atomic `patreon_reconciler_apply_batch`. |
| `supabase/functions/patreon-reconcile-watchdog/` (`index.ts`, `watchdog-handler.mjs`) | **Staged Phase 4 Independent Watchdog:** Authenticates `X-Watchdog-Worker-Token`, connects to PostgREST as `patreon_reconciler_watchdog` (snapshot-only), allowlists all outward alert/error codes, sends direct Resend Gmail alerts (`https://api.resend.com/emails`, `redirect: 'manual'`, zero `reader_email_queue` usage) or optional HTTPS webhook, and surfaces delivery failures via HTTP `502 alert_delivery_failed`. |
| `supabase/functions/patreon-oauth-callback/` (`index.ts`, `handoff.mjs`) | **Staged Phase 4 OAuth Handoff:** Feature-flagged via `PATREON_OAUTH_HANDOFF_MODE=reconciler` (defaults to `'legacy'` until cutover). In `reconciler` mode, saves only `provider_connections` (never touches `user_entitlements` or reader OAuth tokens), triggers pinned HTTPS `patreon-reconcile-updater` (`redirect: 'manual'`), and gracefully defers to the next 5-minute sweep on `409`/paused/timeout. |
| `supabase/config.toml` | Gateway `verify_jwt` config for `patreon-reconcile-readonly` (`true`), `patreon-reconcile-shadow` (`false`), `patreon-reconcile-updater` (`false`), and `patreon-reconcile-watchdog` (`false`). |

### C. Reader UI & Cloudflare Worker
| File | Purpose |
|---|---|
| `js/subscription/auth.js` | Added `maybeNotifyExpiredPatreonAccess()` inside `refreshEntitlements()`: shows a one-time dismissible in-app `"Patreon subscription expired"` toast (with expiry date when present) only when the reader has no active entitlement, no `test_override`, and an expired/revoked Patreon row. |
| `workers/patreon-shadow-cron/` (`wrangler.toml`, `src/worker.mjs`) | Isolated Phase 3 Worker; torn down to `crons = []` (Version `67274d59-0ded-4fda-b185-be7a99164030`, `0` Cron Triggers attached). |

### D. Tests & Verification Tooling
| File | Purpose |
|---|---|
| `tests/patreon-phase4-postgres-integration.test.mjs` | Real disposable local PostgreSQL integration suite with full application RLS enabled, PostgREST `authenticator` role switching, two-session lock-wait expiry test, microsecond `updated_at` returning-member restoration, mandatory `provider_tier_id`, `provider IS NULL` post-fence regression test, circuit breakers, safe rollback, Vault, and user deletion cascades. |
| `tests/patreon-shadow-and-updater.test.mjs` | Unit & handler regression tests for Phase 3 shadow/Worker, Phase 4 planner/updater/credential refresh, OAuth reconciler handoff, and Watchdog Resend Gmail + webhook + `502` delivery failure. |
| `tests/patreon-reconcile-readonly.test.mjs` | Unit & behavioral-contract regression tests for eligibility, pagination, CSV validation, and sanitization. |
| `scripts/database/phase4-staging-bootstrap.sql` | Synthetic-only staging schema + RLS bootstrap (zero PII). |
| `scripts/database/run-phase4-staging-gates.mjs` | Automated hosted staging runner (Gates A–D, pre-fence & post-fence, hard-refuses production `cqgrulawpwkrdvxagzez`). |

---

## 3. Verification Evidence Completed

### 1. Phase 3 Live Read-Only Shadow Trial (Production)
- **85 / 85** consecutive scheduled 5-minute sweeps (`2026-12-12T23:50Z`–`2026-12-13T06:50Z`) returned HTTP `200`, `0` errors, `0` duplicates, `p50 6.04s / p95 7.03s` wall time, `p50 110 ms` CPU, steady `12.3 MB` memory, exact auto-stop before `06:54:53Z`, `0` Cron Triggers remaining, `0` DB mutations.
- Caught a live UTC-midnight member transition cleanly: held in `unknown` for 40 minutes while Patreon transitioned, then moved to `not_entitled` with `0` anomalies.

### 2. Phase 4 Real Hosted Supabase Staging (`hrhoaodazzctmzuhsicp`)
Passed **all 4 gates** (`pre-fence` AND `post-fence`) against real hosted PostgREST, real Supabase Vault (`pgsodium`), and external HTTPS delivery:
- **Gate A:** Hosted PostgREST JWT role switching (`patreon_reconciler_watchdog` allowed snapshot only, denied mutations/credentials; `patreon_reconciler_worker` honors DB pause, denied snapshot/direct table writes).
- **Gate B:** Real Supabase Vault + `pgsodium` decrypt → rotate → encrypt → read round-trip as `patreon_reconciler_worker`, plus mismatched-lease rejection without overwriting Vault.
- **Gate C:** Live sanitized alert delivery (`200`, zero secrets), HTTP `502 alert_delivery_failed` surfacing on delivery failure, `reader_email_queue` untouched (`0` rows).
- **Gate D:** Pre-fence inertness confirmed; post-fence legacy `service_role` Patreon write **blocked**, `provider IS NULL` (`access_key`/`manual`) and `boosty_discord` writes **unaffected**, `patreon-oauth-callback` handoff saved `provider_connections` cleanly, atomic `apply_batch` grant succeeded (`positive_applied_count: 1`), and `rollback_run` reverted the grant and auto-paused cleanly.

**5 real-host defects caught by staging and already fixed & re-verified:**
1. Critical SQL three-valued logic `NULL` bug in `enforce_patreon_entitlement_write_fence()` (`NEW.provider = 'patreon'` evaluated to `NULL` for `provider IS NULL` `access_key`/`manual` rows) → fixed with `IS NOT DISTINCT FROM 'patreon'` + `COALESCE(..., false)`.
2. Hosted Vault `pgsodium` (`42501` on `vault._crypto_aead_det_encrypt`) → removed broad `vault` grants; kept 3 Vault-touching credential RPCs owned by `postgres` with `EXECUTE` strictly limited to `patreon_reconciler_worker`.
3. PG16 non-superuser `CREATEROLE` (`must be able to SET ROLE`) → added `GRANT patreon_reconciler_internal TO current_user`.
4. Ownership-transfer `CREATE` on `public` → temporary `CREATE` inside transaction + immediate `REVOKE CREATE` before `COMMIT`, plus `USAGE` for narrow PostgREST roles.
5. Hosted `schema auth` isolation (`403` on pause/rollback) → replaced `auth.uid()` inside `patreon_reconciler_internal` RPCs with schema-independent `public.patreon_reconciler_caller_uid()`.

### 3. Local Automated Test Suite
- `node --test tests/patreon-reconcile-readonly.test.mjs tests/patreon-shadow-and-updater.test.mjs tests/patreon-phase4-postgres-integration.test.mjs`: **32 / 32 passed** (including RLS-enabled disposable PostgreSQL).
- `python -B tests/patreon-membership-audit-test.py`: **4 / 4 passed**.
- `node --check` on `js/subscription/auth.js` and all Phase 4 `.mjs` modules: **exit 0**.

---

## 4. Suggested Focus Areas for the Independent Auditor

1. **Privilege & Fence Integrity (`20261211120000_patreon_reconciler_write_foundation.sql`):**
   - Verify the 3 `postgres`-owned Vault RPCs cannot be invoked by `PUBLIC`, `anon`, `authenticated`, `service_role`, or `patreon_reconciler_watchdog`, and cannot mutate `user_entitlements`.
   - Verify `enforce_patreon_entitlement_write_fence()` handles `INSERT`/`UPDATE`/`DELETE` across `provider = 'patreon'`, `provider = 'boosty_discord'`, and `provider IS NULL` (including cross-provider smuggling `patreon <-> NULL` and `patreon <-> boosty_discord`).
   - Verify `patreon_reconciler_caller_uid()` and `patreon_reconciler_set_pause()` authorization boundaries.
2. **Watchdog & Email Isolation (`watchdog-handler.mjs` + `index.ts`):**
   - Verify Resend Gmail alerts cannot leak tokens, PII, or arbitrary DB strings, strictly enforce `redirect: 'manual'`, return `502` on delivery failure, and never touch `reader_email_queue`.
3. **OAuth Handoff & Reader Expiry Notice (`handoff.mjs`, `patreon-oauth-callback/index.ts`, `js/subscription/auth.js`):**
   - Verify `PATREON_OAUTH_HANDOFF_MODE` defaults to `'legacy'` until cutover and `reconciler` mode never writes `user_entitlements`.
   - Verify `maybeNotifyExpiredPatreonAccess()` never fires for active subscribers, Boosty/manual/access-key holders, or `test_override` sessions, and fires at most once per expiry event.
4. **Cutover Sequence Completeness:**
   - Confirm all remaining legacy Patreon writers (`sync-provider-entitlements`, Admin direct Patreon mutations, legacy webhook writer) are explicitly listed for retirement before Migration 2 (`fence_enabled = true`) is applied in production.

---

## 5. Re-Audit Addendum (2026-12-18 — Batches 1–3 Remediation & Deployed Staging Proof)

All Critical, High, and Medium findings from both independent audits (`2026-12-17-phase4-independent-review.md`, `gemini_independent_patreon_audit_20261217.md`) and the cross-review (`gemini_astra_patreon_audit_review_20261217.md`) — including Traps 1–7 and Rollback modes 3A–3D — have been remediated and verified across **production-parity disposable PostgreSQL** AND **real deployed Deno Edge Functions on isolated staging `hrhoaodazzctmzuhsicp`**:

- **Batch 1 (Database & Fence — `20261211120000` / `20261211121000`):**
  - Dynamic default-ACL scrub revoking write/credential privileges from `ai_editor` (`BYPASSRLS`) while preserving read-only `SELECT` on operational tables (`F-01`, Trap 7).
  - Verified parent-row FK cascade helper inside `enforce_patreon_entitlement_write_fence()` allowing `auth.users -> profiles ON DELETE CASCADE` and `provider_connections ON DELETE SET NULL` with `fence_enabled = true` (zero `pg_trigger_depth()` bypass; direct DML remains blocked) (`F-03`, Trap 1).
  - Hardened 4-mode `patreon_reconciler_rollback_run()` (`3A` returning grant, `3B` legacy `NULL` upgrade, `3C` identity/exclusion drift, `3D` `23505` partial unique index guard) and revoked `rollback_run` from `patreon_reconciler_worker` (`F-02`, `F-05`).
  - Post-lock `clock_timestamp()` + monotonic `credential_generation` single-use Vault token protection (Trap 2), deterministic `user_id` lock order + per-user advisory locks + Pass-2 savepoint subtransaction for mid-batch lease expiry (Trap 3), `fence_enabled` apply interlock, generation bump on `set_pause(true)`, crash-reap `consecutive_failures` increment, `patreon_reconciler_revoke_switched_identity()` (Trap 5), owner-only `patreon_reconciler_apply_historical_cleanup_cohort()` (Trap 4), and persistent watchdog cooldown RPC `patreon_reconciler_record_watchdog_alert()`.
- **Batch 2 (Runtime Code, Legacy Retirement, Watchdog, Toast & Phase 4 Worker):**
  - Retired legacy Patreon writers in `sync-provider-entitlements` (`410` for `admin_patreon_recheck` & `service_role` Patreon; zero-write HTTP `200` read-only shim for cached browser tabs; Boosty & read-only creator lookup preserved), `provider-webhook` (constant-time secret + `410` before connection upsert), `admin.html` (removed `Recheck Patreon` button, guarded Patreon rows as `Managed by reconciler`, allowlisted manual grant sources), and `js/subscription/auth.js` + `account-access.js` (`F-04`, Trap 6).
  - Hardened `patreon-oauth-callback/handoff.mjs` + `index.ts` (exact `SUPABASE_URL` origin pin, `23505` -> `already_linked`, immediate `A -> B` switched-identity revocation, identity-scoped grant counting, `401`/`500` `misconfigured` -> `sync_failed`, fail-closed `PATREON_OAUTH_HANDOFF_MODE`) (`F-08`).
  - Hardened `patreon-reconcile-updater` & `patreon-reconcile-watchdog` (unified `PATREON_RECONCILER_WORKER_SECRET` & `PATREON_RECONCILER_WORKER_JWT`, unconditional two-pass confirmation, explicit abort on failed confirmation scan, up-front `500` destination validation, Resend -> webhook runtime failover, DB snapshot outage alerting, persistent 180-minute DB cooldown, fixed `PostgrestFilterBuilder` thenable `await` caught in live Deno staging) (`F-06`, `F-07`, `F-10`).
  - Created dedicated `workers/patreon-reconciler-cron/` (`crons = []` staged off, HTTP `404`, allowlisted origins, independent watchdog invocation even on updater failure).
  - Fixed all 6 `F-09` defects in `js/subscription/auth.js` `maybeNotifyExpiredPatreonAccess()`.
- **Batch 3 (Live Deployed Staging E2E Proof on `hrhoaodazzctmzuhsicp`):**
  - Deployed all 5 Edge Functions to `hrhoaodazzctmzuhsicp` (`scripts/database/run-phase4-staging-deployed-e2e.mjs`): **7 / 7 live deployed gates PASSED** — including real Deno `patreon-reconcile-updater` (`401` / `409 reconciler_paused`), live Resend Gmail delivery (`200`) + immediate DB cooldown suppression (`alert_suppressed_cooldown = true`, `reader_email_queue = 0`), real GoTrue `DELETE /auth/v1/admin/users/:id` & `DELETE FROM provider_connections` with `fence_enabled = true`, real `sync-provider-entitlements` `410` / `200` reader shim, `provider-webhook` `410`, `patreon-oauth-callback` `302`, and live `workers/patreon-reconciler-cron` tick.
  - Local regression suite: **69 / 69** Node + production-parity PostgreSQL tests + **4 / 4** Python tests passed. Production `cqgrulawpwkrdvxagzez` remains 100% untouched for Phase 4.

