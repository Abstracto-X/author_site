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

## 3. Production Cutover Checklist (Separate Owner Authorization Required)

> **Important:** Full positive end-to-end updater execution against real live Patreon memberships is **not** simulated on staging (staging intentionally holds synthetic tokens and zero live Patreon data). Instead, **Steps 5–6 (Supervised Pass 0)** serve as the explicit first-production-run gate that must succeed and be inspected BEFORE enabling recurring 5-minute automation in Step 8.
>
> **Concurrent OAuth guard:** `max_single_run_adverse = 0` protects batch reconciliation (`patreon_reconciler_apply_batch`) only—it does **not** block atomic OAuth account switches (`patreon_reconciler_link_account`) while `is_paused = false`. To avoid concurrent OAuth mutations during cutover and satisfy Migration 2's prerequisite (retire legacy OAuth **before** enabling the write fence), Steps 4–7 use a short (~5-minute) low-traffic maintenance window via the existing fail-closed `PATREON_OAUTH_HANDOFF_MODE` setting.

### State Matrix Across Cutover

| Step | `is_paused` | `fence_enabled` | `max_single_run_adverse` | `PATREON_OAUTH_HANDOFF_MODE` | OAuth Behavior for Readers |
|---|---:|---:|---:|---|---|
| **0. Pre-cutover** | *(not installed)* | *(not installed)* | — | `legacy` | Existing live OAuth unchanged |
| **1. Inert DB install + Vault seed** | `true` | `false` | `15` | `legacy` | Existing live OAuth unchanged (Migration 1 inert) |
| **2. Deploy Edge + Frontend** | `true` | `false` | `15` | `legacy` *(keep `legacy` until Step 4a)* | Existing live OAuth works; `sync-provider-entitlements` returns read-only `200` shim for Patreon; `provider-webhook` returns `410` for Patreon; Boosty unaffected |
| **3. Verify Watchdog + Secrets** | `true` | `false` | `15` | `legacy` | Confirm test Gmail alert arrives from prod `patreon-reconcile-watchdog` |
| **4a. Start ~5-min Maintenance Window (BEFORE Migration 2)** | `true` | `false` | `15` | **`maintenance`** | Existing fail-closed guard (`patreon-oauth-callback/index.ts:87`) halts both legacy OAuth writes and concurrent `link_account` switches; new OAuth attempts receive a retryable `callback_failed` redirect with zero DB writes |
| **4b. Enable Write Fence + Arm Pass 0 Limit** | `true` | **`true`** | **`0`** | `maintenance` | Legacy OAuth already off; Migration 2 enables `fence_enabled = true` while paused; `max_single_run_adverse = 0` guarantees positive-only batch apply |
| **5–6. Supervised Pass 0 (First Live Run Gate)** | `false` → **`true`** | `true` | **`0`** | `maintenance` | Unpause, trigger **one** supervised updater run, then re-pause immediately. Concurrent OAuth remains frozen. Paying `valid_until IS NULL` patrons convert to finite `192h` leases while all proposed adverse ops are blocked (`adverse_applied_count = 0`) |
| **7. Historical Cleanup Cohort (Paused)** | **`true`** | `true` | `0` → **`15`** | `maintenance` | Run owner-reviewed `patreon_reconciler_apply_historical_cleanup_cohort()` while paused (revokes confirmed expired backlog; bounds 3 `unknown` `NULL` rows); restore `max_single_run_adverse = 15` |
| **8. End Maintenance + Arm 5-Min Cron** | **`false`** | `true` | **`15`** | **`reconciler`** | Switch OAuth to `reconciler`, unpause, run 1 steady-state updater sweep (`status = 'completed'`, `destructive_lane_halted = false`), then deploy `workers/patreon-reconciler-cron` with `crons = ["*/5 * * * *"]` |

### Step-by-Step Procedure & Verification Checkpoints

1. **Pre-cutover gate:** Confirm independent diff-only review verdict is **APPROVED**, take a fresh manual Supabase backup / PITR checkpoint of `cqgrulawpwkrdvxagzez`, and export a fresh read-only baseline via `patreon-reconcile-readonly`.
2. **Step 1 — Inert DB install (zero reader impact):**
   - Run `supabase/migrations/20261211120000_patreon_reconciler_write_foundation.sql` in production SQL Editor (`is_paused = true`, `fence_enabled = false`).
   - Seed production Patreon creator tokens into Supabase Vault under exact secret names `'patreon_creator_access_token'` and `'patreon_creator_refresh_token'`, and update `token_expires_at` in `patreon_creator_credential_state`.
   - **Checkpoint:** Verify `SELECT fence_enabled, is_paused FROM public.patreon_reconciler_control WHERE id = 1;` returns `false | true`, and `patreon_reconciler_revoke_switched_identity` count in `pg_proc` is `0`.
3. **Step 2 — Configure secrets & deploy functions/frontend (OAuth still `legacy`):**
   - Set all Section 1 secrets on production (`PATREON_OAUTH_HANDOFF_MODE=legacy` initially so OAuth continues uninterrupted while verifying deployments).
   - Deploy `patreon-reconcile-updater`, `patreon-reconcile-watchdog`, `patreon-oauth-callback`, `sync-provider-entitlements`, `provider-webhook`, and publish updated `js/subscription/auth.js`, `js/subscription/views/account-access.js`, and `admin.html`.
   - **Checkpoint:** `POST /functions/v1/patreon-reconcile-updater` without secret → `401`; with secret → `409 reconciler_paused`. `POST /functions/v1/provider-webhook` for Patreon → `410`.
4. **Step 3 — Verify production Watchdog alert delivery:**
   - Invoke `POST /functions/v1/patreon-reconcile-watchdog` with `X-Watchdog-Worker-Token`.
   - **Checkpoint:** HTTP `200`, `alert_channel = "resend_email"`, `alert_delivered = true`, `cooldown_recorded = true`, email received in owner Gmail, `reader_email_queue` untouched.
5. **Step 4 — Begin ~5-min Maintenance Window, switch off legacy OAuth, then enable Fence (while paused):**
   - **Step 4a (BEFORE Migration 2):** Set `PATREON_OAUTH_HANDOFF_MODE=maintenance` on production `patreon-oauth-callback` so no legacy OAuth write or concurrent `patreon_reconciler_link_account` switch can race with Migration 2 or Pass 0.
   - **Step 4b:** Run `supabase/migrations/20261211121000_patreon_reconciler_enable_write_fence.sql` (requires `is_paused = true`; sets `fence_enabled = true`).
   - Set `UPDATE public.patreon_reconciler_control SET max_single_run_adverse = 0 WHERE id = 1;` (DB-enforced positive-only guard for batch apply in Pass 0).
   - **Checkpoint:** Verify `fence_enabled = true`, `is_paused = true`, `max_single_run_adverse = 0`, and `PATREON_OAUTH_HANDOFF_MODE=maintenance`.
6. **Steps 5 & 6 — Supervised Pass 0 (First Live Production Run — Positive-Only Gate):**
   - Unpause (`SELECT public.patreon_reconciler_set_pause(false, 'pass0_positive_only');`).
   - Trigger ONE supervised `POST /functions/v1/patreon-reconcile-updater` call.
   - Immediately re-pause (`SELECT public.patreon_reconciler_set_pause(true, 'pass0_review');`).
   - **Checkpoint (MUST PASS before Step 7 or Step 8):**
     - HTTP response is `200` (`ok: true`) and `adverse_applied_count = 0`.
     - **Expected status when historical adverse backlog is proposed (`adverse_skipped_count > 0` — the normal Pass 0 case):** `destructive_lane_halted = true` and `patreon_reconciler_runs.status = 'halted_circuit_breaker'` (Migration 1 sets `'halted_circuit_breaker'` whenever `destructive_lane_halted = true`; `consecutive_failures` increments by `1` and `last_healthy_sweep_at` / `last_healthy_apply_at` remain unchanged until Step 8's steady-state sweep).
     - **Expected status if zero adverse operations were proposed (`adverse_skipped_count = 0`):** `destructive_lane_halted = false` and `patreon_reconciler_runs.status = 'completed'`.
     - `positive_applied_count + renewals_applied_count` matches expected paying-patron count (~292); `SELECT count(*) FROM public.user_entitlements WHERE provider = 'patreon' AND status = 'active' AND valid_until IS NULL;` dropped from ~404 down to ONLY the historical expired + 3 `unknown` rows.
     - Zero Boosty, manual, access-key, or Writer override rows modified.
7. **Step 7 — Owner-reviewed Historical Cleanup Cohort (while paused):**
   - Generate the exact cohort payload from the fresh Pass 0 post-state (`user_id`, `provider_user_id` or `allow_unlinked: true`, `expected_updated_at`, `action = 'revoke'` for two-pass confirmed expired freeloaders and `action = 'bound_unknown'` with finite cutoff for the 3 `unknown` `valid_until IS NULL` rows).
   - Execute `public.patreon_reconciler_apply_historical_cleanup_cohort(p_operations, 'owner_historical_cleanup_202612')` as `postgres` / verified admin while `is_paused = true`.
   - Restore circuit breaker: `UPDATE public.patreon_reconciler_control SET max_single_run_adverse = 15 WHERE id = 1;`.
   - **Checkpoint:** `SELECT count(*) FROM public.user_entitlements WHERE provider = 'patreon' AND status = 'active' AND valid_until IS NULL;` returns **`0`**. All paying patrons remain active with `valid_until` ~8 days out.
8. **Step 8 — End Maintenance, Re-enable Atomic OAuth & Arm 5-Minute Automation:**
   - Set `PATREON_OAUTH_HANDOFF_MODE=reconciler` on production `patreon-oauth-callback`.
   - Unpause (`SELECT public.patreon_reconciler_set_pause(false, 'production_live');`).
   - Run one supervised steady-state `POST /functions/v1/patreon-reconcile-updater` → confirm HTTP `200`, `patreon_reconciler_runs.status = 'completed'`, `destructive_lane_halted = false`, `consecutive_failures = 0`, `last_healthy_sweep_at` updated, and ~0 mutations.
   - Deploy `workers/patreon-reconciler-cron` pointing at `https://cqgrulawpwkrdvxagzez.supabase.co` with `crons = ["*/5 * * * *"]`.
   - Observe 3 consecutive scheduled ticks (15 minutes) + 1 watchdog tick confirming `healthy: true`.
9. **Post-stabilization (separate future phase):** Add native Patreon webhooks and relax fallback sweep frequency to `*/15 * * * *`.

### Immediate Stop Conditions & Practical Recovery Procedure

Stop immediately and keep/set `SELECT public.patreon_reconciler_set_pause(true, 'cutover_abort');` (and set `crons = []` on `workers/patreon-reconciler-cron` if Step 8 was reached) if ANY of the following occur:
- Pass 0 returns non-`200`, aborts on Patreon auth/pagination, or reports `adverse_applied_count > 0`.
- Paying-patron active count drops unexpectedly, or any known active paying patron loses access.
- Any non-Patreon row (`boosty_discord`, `manual`, `access_key`, `writer_test_account_tier_override`) is modified.
- Historical cleanup `skipped_count` is unexpectedly high (re-inspect fresh state before retrying).
- Watchdog fails to deliver an alert or reports unexpected `all_patreon_grants_expired` / `credential_needs_manual_intervention`.

**Rollback scope (`patreon_reconciler_rollback_run('<run_id>'::uuid)`) — what reverts automatically vs. manually:**
- **Automatic revert covers:** newly inserted grants (`prior_existed = false`), erroneous returning-member reactivations (`3A`), erroneous upgrades on legacy `NULL` rows (`3B`, reverted to `prior_tier_id` under a finite lease when identity is still active and not excluded), and revocations/downgrades/renewals whose prior row had a **finite, still-unexpired** `prior_valid_until > now()` with unchanged row version, active matching Patreon identity, and no newer active Patreon row. Calling `patreon_reconciler_rollback_run` also atomically re-pauses the reconciler and increments `current_generation`.
- **Automatic revert intentionally does NOT restore** (counted in `manual_review_required_count`, `skipped_identity_drift_count`, or `skipped_version_drift_count`):
  - Any revoked legacy indefinite (`prior_valid_until IS NULL`) membership (for example, from the historical cleanup cohort)—rollback **never** re-mints indefinite `NULL` access or fabricates a fresh `192h` lease without confirmation.
  - Any prior grant whose `prior_valid_until` has already expired (`<= now()`), or any row whose version, Patreon link identity, exclusion status, or active row changed after the run.
- **Practical recovery for un-reverted / manual-review rows:**
  1. List skipped rows: `SELECT * FROM public.patreon_reconciler_mutations WHERE run_id = '<run_id>'::uuid AND rolled_back_at IS NULL;` (and check `entitlement_audit_log` for `action = 'patreon_reconcile_rollback_manual_review'`).
  2. Verify each reader's current Patreon membership using read-only Admin `Look up Patreon tier` (`admin_patreon_creator_lookup`) or `patreon-reconcile-readonly`.
  3. For any confirmed active paying patron needing immediate access while the reconciler remains paused, issue a time-bounded **manual** grant (`source = 'manual'`, `provider = NULL`) in `admin.html` (unaffected by the Patreon write fence). Once the underlying issue is fixed and the reconciler unpauses, the next healthy sweep grants a fresh finite `192h` Patreon lease automatically.
