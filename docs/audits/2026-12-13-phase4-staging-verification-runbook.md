# Phase 4 Controlled Staging Verification Runbook

**Status:** Staged locally — NOT deployed to production.
**Prerequisites already cleared:**
- Phase 3 12-hour read-only shadow trial PASSED & CLOSED (`85 / 85` consecutive 5-min sweeps HTTP `200`, `0` errors, `0` duplicates, exact auto-stop, `0` Cron Triggers remaining, `0` DB mutations).
- Phase 4 local + RLS-enabled disposable PostgreSQL suite PASSED & verified by Agent A (`30+` Node tests + `4` Python tests).
- Local `patreon-oauth-callback` initial-grant handoff implemented in `supabase/functions/patreon-oauth-callback/handoff.mjs` + `index.ts` (gated by `PATREON_OAUTH_HANDOFF_MODE=reconciler`).

---

## 1. Staging Environment Setup (Isolated Supabase Project / Branch)

Never run these verification gates against production until every gate below passes in staging.

1. **Apply Migration 1 ONLY (inert install):**
   - Run `supabase/migrations/20261211120000_patreon_reconciler_write_foundation.sql` in the staging SQL Editor.
   - Verify initial state:
     ```sql
     SELECT is_paused, fence_enabled, current_generation
     FROM public.patreon_reconciler_control;
     -- Expected: is_paused = true, fence_enabled = false, current_generation = 1
     ```
2. **Mint narrow PostgREST JWTs (do NOT share credentials):**
   - `PATREON_UPDATER_DB_JWT`: signed with staging JWT secret, claim `role = "patreon_reconciler_worker"`.
   - `PATREON_WATCHDOG_DB_JWT`: signed with staging JWT secret, claim `role = "patreon_reconciler_watchdog"`.
   - Confirm neither JWT has `service_role` privileges.
3. **Seed staging Vault creator credentials:**
   - Store test Patreon creator `access_token` and `refresh_token` in Supabase Vault and point `patreon_creator_credentials` at those Vault secret IDs.
4. **Deploy staged Edge Functions to staging ONLY:**
   - `patreon-reconcile-updater` (`verify_jwt = false` in `supabase/config.toml`; requires `X-Reconciler-Worker-Token`).
   - `patreon-reconcile-watchdog` (`verify_jwt = false` in `supabase/config.toml`; requires `X-Watchdog-Worker-Token`).
   - `patreon-oauth-callback` with `PATREON_OAUTH_HANDOFF_MODE=reconciler`, `PATREON_UPDATER_URL=https://<staging-ref>.supabase.co/functions/v1/patreon-reconcile-updater`, and `PATREON_RECONCILER_WORKER_SECRET`.

---

## 2. Mandatory Staging Verification Gates

### Gate A — Hosted PostgREST JWT Role Switching & Privilege Isolation
1. Invoke `patreon-reconcile-updater` with:
   - Missing/wrong `X-Reconciler-Worker-Token` → expect **`401`**.
   - Valid `X-Reconciler-Worker-Token` while `is_paused = true` → expect **`200`** `{ ok: true, paused: true }` (proves `authenticator` switched to `patreon_reconciler_worker`, executed `patreon_reconciler_begin_run`, and honored DB pause).
2. Verify `PATREON_WATCHDOG_DB_JWT` (`patreon_reconciler_watchdog`) directly against PostgREST:
   - Calling `patreon_reconciler_watchdog_snapshot()` → **succeeds**.
   - Calling `patreon_reconciler_apply_batch(...)`, `patreon_reconciler_rollback_run(...)`, `patreon_reconciler_set_pause(...)`, or `patreon_credential_read_runtime_state()` → **permission denied (`403` / `42501`)**.
3. Verify `PATREON_UPDATER_DB_JWT` (`patreon_reconciler_worker`) cannot directly `INSERT`/`UPDATE`/`DELETE` `public.user_entitlements`, `public.patreon_reconciler_control`, or `public.patreon_reconciler_mutations` outside the `SECURITY DEFINER` RPCs.

### Gate B — Real Supabase Vault Rotation & Interrupted-Refresh Recovery
1. Set `patreon_creator_credentials.access_token_expires_at` to `now() + interval '5 minutes'` (inside proactive refresh window) in staging.
2. Unpause (`is_paused = false`) and run `patreon-reconcile-updater`:
   - Confirm `patreon_credential_acquire_refresh_lease()` acquires the lease, rotates via Patreon OAuth POST (`redirect: 'manual'`), commits new tokens to Vault via `patreon_credential_commit_refresh()`, and completes the sweep.
   - Run a **second** invocation immediately and verify it reads the newly persisted Vault access token (not the stale env var) and succeeds with zero refresh.
3. **Interrupted-refresh recovery drill:**
   - Acquire a refresh lease without committing, let the lease expire, verify `patreon_reconciler_watchdog_snapshot()` flags credential refresh attention, and confirm the next run safely recovers or halts without overwriting valid Vault tokens or leaking secrets in logs/responses.

### Gate C — Independent Watchdog Alert Delivery (Decoupled From `reader_email_queue`)
1. Point `PATREON_WATCHDOG_ALERT_WEBHOOK_URL` at a staging webhook receiver (e.g., Discord/Slack private admin channel).
2. Trigger a controlled alert condition (e.g., `is_paused = true` or simulated missed apply > 20 min) and invoke `patreon-reconcile-watchdog`:
   - Confirm HTTP `200`, webhook receives sanitized allowlisted payload (zero tokens, zero reader PII, zero arbitrary upstream error strings).
3. Point `PATREON_WATCHDOG_ALERT_WEBHOOK_URL` at a failing endpoint (`500` / unreachable) and invoke `patreon-reconcile-watchdog`:
   - Confirm HTTP **`502 alert_delivery_failed`** so the monitoring scheduler surfaces delivery failure.
4. Confirm `reader_email_queue` row count is **unchanged** (`0` emails queued by watchdog).

### Gate D — OAuth Initial-Grant Handoff & Legacy-Writer Fence Cutover
1. With `fence_enabled = false`, run a staging Patreon OAuth link + reconnect through `patreon-oauth-callback` (`PATREON_OAUTH_HANDOFF_MODE=reconciler`):
   - Confirm `provider_connections` is saved with zero direct `user_entitlements` write from `patreon-oauth-callback`.
   - Confirm `patreon-reconcile-updater` applies the finite 192-hour lease and callback redirects to `#/vault?patreon=linked&grants=1`.
   - Test with updater paused (`is_paused = true`) → confirm `provider_connections` is STILL saved and callback redirects cleanly to `#/vault?patreon=linked` (deferred to next sweep).
2. **Apply Migration 2 in staging** (`supabase/migrations/20261211121000_patreon_reconciler_enable_write_fence.sql`):
   - Confirm `fence_enabled = true`.
   - Attempt a direct `service_role` `INSERT`/`UPDATE`/`DELETE` on `user_entitlements` with `provider = 'patreon'` (and cross-provider update `patreon -> manual` / `manual -> patreon`) → confirm **blocked by trigger**.
   - Repeat OAuth link + reconnect through `patreon-oauth-callback` (`PATREON_OAUTH_HANDOFF_MODE=reconciler`) → confirm **still succeeds end-to-end** with the fence ON!
   - Confirm Boosty (`provider = 'boosty_discord'`), `manual`, `access_key`, and `writer_test_account_tier_override` writes remain **100% unaffected**.
3. Measure two-pass confirmation + apply wall time against the run lease (`90s` default) on staging/campaign-sized data.

---

## 3. Production Cutover Prerequisites (Require Separate Owner Approval)

Before touching production after all four staging gates pass:
1. **Owner approval of one-time transition policy** for the unresolved legacy indefinite Patreon grants (`valid_until IS NULL` rows classified as `unknown` or historical `not_entitled` cleanup).
2. **Retire legacy Patreon writers together** when enabling Migration 2 (`fence_enabled = true`):
   - `patreon-oauth-callback` switched to `PATREON_OAUTH_HANDOFF_MODE=reconciler`.
   - `sync-provider-entitlements` (reader manual sync & service/campaign Patreon writes) retired/read-only for Patreon while keeping Boosty/Discord intact.
   - Admin direct Patreon entitlement mutation paths & generic Patreon webhook writer retired.
3. **Rollback verification:** Confirm `patreon_reconciler_rollback_run()` pauses the reconciler, invalidates in-flight runs, never reopens the legacy fence, and never mints fresh access for legacy `NULL` or expired grants.
4. **Native Patreon webhooks + 15-minute fallback sweeps** follow only after 5-minute automatic reconciliation is proven stable in production.
