# Phase 4 Controlled Staging Verification Runbook

**Status:** Staged locally — NOT deployed to production.  
**Isolated Staging Project:** `hrhoaodazzctmzuhsicp` (`https://hrhoaodazzctmzuhsicp.supabase.co`, separate Free org `RateX`, synthetic-only data).  
**Production Project (UNTOUCHED):** `cqgrulawpwkrdvxagzez`.

---

## 1. Standardized Secret & Environment Contract (Unified Across All Functions)

| Secret / Env Var | Where Used | Value / Role |
|---|---|---|
| `PATREON_RECONCILER_WORKER_SECRET` | `patreon-reconcile-updater`, `patreon-oauth-callback`, `workers/patreon-reconciler-cron` | Dedicated shared secret (`>= 32` chars) for `X-Reconciler-Worker-Token`. |
| `PATREON_RECONCILER_WORKER_JWT` | `patreon-reconcile-updater`, `patreon-oauth-callback` | PostgREST HS256 JWT with claim `role = "patreon_reconciler_worker"`. |
| `PATREON_WATCHDOG_WORKER_SECRET` | `patreon-reconcile-watchdog`, `workers/patreon-reconciler-cron` | Dedicated shared secret (`>= 32` chars) for `X-Watchdog-Worker-Token`. |
| `PATREON_WATCHDOG_DB_JWT` | `patreon-reconcile-watchdog` | PostgREST HS256 JWT with claim `role = "patreon_reconciler_watchdog"` (read-only snapshot + cooldown marker ONLY). |
| `PATREON_UPDATER_URL` | `patreon-oauth-callback` | Exact pinned URL: `https://<project-ref>.supabase.co/functions/v1/patreon-reconcile-updater` (origin must match `SUPABASE_URL`). |
| `PATREON_OAUTH_HANDOFF_MODE` | `patreon-oauth-callback` | `'legacy'` before cutover; `'reconciler'` at cutover (any other value fails closed). |
| `RESEND_API_KEY`, `PATREON_WATCHDOG_ALERT_EMAIL_TO`, `PATREON_WATCHDOG_EMAIL_FROM` | `patreon-reconcile-watchdog` | Direct admin Gmail alerting via Resend API (strictly isolated from dormant `reader_email_queue`). |
| `PATREON_WATCHDOG_ALERT_WEBHOOK_URL` | `patreon-reconcile-watchdog` | Optional HTTPS failover webhook (fires automatically whenever Resend fails/throttles). |

---

## 2. Staging Setup & Deployed Edge Verification Gates (A–D)

1. **Bootstrap & Migration 1 (Inert Install):**
   - Apply `scripts/database/phase4-staging-bootstrap.sql` (production schema parity: `profiles` FK cascade, `user_entitlements_one_active_provider_per_user_idx`, `provider_connections_provider_provider_user_id_key`).
   - Apply `supabase/migrations/20261211120000_patreon_reconciler_write_foundation.sql`.
   - Seed synthetic creator tokens into Supabase Vault by **secret name** (`'patreon_creator_access_token'`, `'patreon_creator_refresh_token'`), which `public.patreon_creator_credential_state` resolves automatically by name.
2. **Deploy Edge Functions to Staging ONLY (`hrhoaodazzctmzuhsicp`):**
   - `patreon-reconcile-updater` (`verify_jwt = false`)
   - `patreon-reconcile-watchdog` (`verify_jwt = false`)
   - `patreon-oauth-callback` (`PATREON_OAUTH_HANDOFF_MODE=reconciler`)
   - `sync-provider-entitlements` (read-only Patreon shim, retired `admin_patreon_recheck` & `service_role` Patreon sync; Boosty intact)
   - `provider-webhook` (Patreon rejected with `410` before connection upsert)
3. **Gate A — Hosted PostgREST JWT Role Switching & Privilege Isolation:**
   - Calling deployed `patreon-reconcile-updater` with wrong/missing `X-Reconciler-Worker-Token` → **`401`**.
   - Calling deployed `patreon-reconcile-updater` while `is_paused = true` → **`409`** `{ ok: false, error_code: 'reconciler_paused' }`.
   - `PATREON_WATCHDOG_DB_JWT` allowed `patreon_reconciler_watchdog_snapshot()` + `patreon_reconciler_record_watchdog_alert()` ONLY; denied `begin_run`, `set_pause`, `rollback_run`, `apply_historical_cleanup_cohort`, and all credential RPCs (`403`).
   - `PATREON_RECONCILER_WORKER_JWT` denied `watchdog_snapshot`, `rollback_run`, `apply_historical_cleanup_cohort`, and direct table writes (`403`).
4. **Gate B — Real Hosted Supabase Vault + `pgsodium`:**
   - Decrypt, rotate, encrypt, and re-read via `patreon_credential_*` RPCs as `patreon_reconciler_worker`, including `credential_generation` check and rejected mismatch commit.
5. **Gate C — Real Deployed Watchdog Resend Gmail Delivery, Cooldown & Failover:**
   - Invoke deployed `patreon-reconcile-watchdog` on `hrhoaodazzctmzuhsicp` → verify real email arrives in owner's Gmail inbox (`200`, `alert_channel: "resend_email"`, `alert_delivered: true`, zero secrets/PII).
   - Invoke again immediately → verify cooldown suppresses duplicate send (`200`, `alert_suppressed_cooldown: true`).
   - Verify HTTP `502 alert_delivery_failed` on failed delivery and `reader_email_queue` stays at `0` rows.
6. **Gate D — Real Edge-to-Edge OAuth Handoff, Fence Cutover & Account/Connection Deletion:**
   - Apply Migration 2 (`supabase/migrations/20261211121000_patreon_reconciler_enable_write_fence.sql`) while `is_paused = true`.
   - Confirm direct `service_role` Patreon DML is blocked (`patreon_entitlement_write_fenced`), while `access_key` (`provider IS NULL`), `manual`, `boosty_discord`, `DELETE FROM auth.users`, and `DELETE FROM public.provider_connections` all SUCCEED with `fence_enabled = true`.
   - Verify live Edge-to-Edge `patreon-oauth-callback` → `patreon-reconcile-updater` handoff, `A -> B` identity-switch revocation, `23505` `already_linked` handling, and `workers/patreon-reconciler-cron` tick orchestration.

---

## 3. Production Cutover Sequence (Separate Owner Authorization Required)

1. Owner approves final independent re-audit verdict (**GO**).
2. Install Migration 1 (`20261211120000`) inert (`is_paused = true`, `fence_enabled = false`) and seed production Vault creator tokens (`patreon_creator_access_token`, `patreon_creator_refresh_token`).
3. Deploy updated frontend (`auth.js`, `account-access.js`, `admin.html`) and Edge Functions (`sync-provider-entitlements` Patreon read-only shim, `provider-webhook`, `patreon-reconcile-updater`, `patreon-reconcile-watchdog`, `patreon-oauth-callback` with `PATREON_OAUTH_HANDOFF_MODE=reconciler`).
4. Apply Migration 2 (`20261211121000`) to enable `fence_enabled = true` while still paused.
5. **Pass 0 (Positive-Only):** Unpause for one positive-only pass so all ~292 active paying `valid_until IS NULL` patrons convert to finite `192h` leases.
6. **Historical Cleanup Cohort:** Run owner-reviewed `patreon_reconciler_apply_historical_cleanup_cohort()` on the two-pass confirmed ~109 expired rows and explicitly bound the 3 `unknown` `valid_until IS NULL` rows.
7. Enable `crons = ["*/5 * * * *"]` on `workers/patreon-reconciler-cron` so steady-state 5-minute sweeps start cleanly at `backlog = 0` with `15/run` and `25/24h` circuit breakers armed.
8. After 5-minute reconciliation is proven stable, add native Patreon webhooks and reduce fallback sweep frequency to `*/15 * * * *`.
