# Evil Archive: Simplified Patreon Entitlement Architecture & Rollout Plan

**Date:** 2026-12-07 (Asia/Kolkata; updated after Agent A's targeted verification review & Agent C's behavioral contract)  
**Owner:** Agent B (primary technical implementation owner)  
**Reviewers:** Agent A (independent adversarial reviewer), Agent C (external reviewer)  
**Status:** All 6 targeted fixes from Agent A's verification review and Agent C's 9-row behavioral contract are implemented and verified locally (`19/19` Node tests, `4/4` Python audit tests). **Zero production deployments, migrations, credential rotations, scheduled jobs, webhook registrations, or entitlement writes performed.**

---

## 1. Finalized Simplified Architecture (What Changed)

Both agents independently agreed with the owner’s product direction: Patreon already computes billing cycles, retries, refunds, downgrades, cancellations, and gifted memberships and exposes the present result via `currently_entitled_tiers`. Evil Archive should not reconstruct Patreon’s billing engine.

### What Was Removed from the Live Eligibility Engine (`reconcile-core.mjs` & `handler.mjs`)
- Removed `safeAddMonthsUtc()`, `evaluateMemberPeriod()`, `parseUnzonedCsvDate()`, and all charge-date / billing-cycle / cadence / expiration-date reconstruction.
- Reduced Patreon API member fields strictly to `fields[member]=patron_status,currently_entitled_amount_cents` plus `include=user,currently_entitled_tiers` and `fields[tier]=title,amount_cents` (no `last_charge_date`, `next_charge_date`, `pledge_cadence`, `will_pay_amount_cents`, or `last_charge_status`).
- Removed raw `metadata` and `last_synced_at` JSONB reads from `loadCompactSiteSnapshot()` in `handler.mjs`.
- Removed all CSV branching from `reconcile-core.mjs` (CSV parsing and three-way comparison now live strictly in the standalone CLI `scripts/database/run-patreon-readonly-dryrun.mjs`).

### Three-State Provider Eligibility Model & Behavioral Contract (`evaluatePatreonEligibility`)
Every linked active reader evaluates strictly to one of three states, each with a closed `reason` code and `observed_at` timestamp:
1. **`entitled`**: Verified mapped paid tier(s) in `currently_entitled_tiers` (highest `tier_rank` wins; gifted/comped `$0` paid tiers remain entitled):
   - **Unusual `patron_status` (`declined_patron`, `former_patron`, `null`, or unrecognized) does NOT block positive eligibility:** the mapped paid tier still qualifies for grants, upgrades, and renewals, while the status anomaly is recorded separately in `anomalies.status_anomalies` + `anomaly_summary`. Potential **downgrades** under anomalous status are held in `unknown_review` (`downgrade_blocked_by_status_anomaly`).
   - **Mapped tier alongside an unmapped non-free tier preserves the confirmed minimum floor (`known_lower_bound_rank`):** grants, upgrades, and renewals proceed up to at least the confirmed mapped tier, the unmapped tier ID is flagged in `anomalies.unmapped_tier_with_confirmed_floor`, and any uncertain **downgrade** is blocked (`downgrade_blocked_by_unmapped_tier`).
2. **`not_entitled`**: Coherent live API evidence — explicitly empty `currently_entitled_tiers` (or verified `$0` catalog free tiers only — **never** established from tier title alone), valid non-positive or null/missing `currently_entitled_amount_cents` (never malformed), and `patron_status` is `former_patron` or `declined_patron` (or `null` only when the reader holds no active site Patreon grant).
3. **`unknown`**: Any incomplete, malformed, unmapped-only, or contradictory evidence — strictly held for review, never auto-revoked or downgraded:
   - Missing from roster (`missing_from_roster`)
   - Omitted / null / malformed `currently_entitled_tiers` (`malformed_or_missing_tiers`)
   - Malformed or negative `currently_entitled_amount_cents` (e.g. string `"900"` -> `amount_evidence: 'malformed'` -> `malformed_entitled_amount`)
   - Unmapped non-free tier with no mapped paid tier (`unmapped_tier`, including any non-`$0` tier titled `"Free"`)
   - `active_patron` or `unrecognized` status with empty/free-only tiers (`active_patron_without_mapped_paid_tier` / `unrecognized_patron_status`)
   - Positive `currently_entitled_amount_cents` with empty/free-only tiers (`conflicting_positive_amount_without_tier`)
   - Active site Patreon grant paired with `patron_status === null` (`active_site_grant_with_null_patron_status`)

### Fail-Closed Completeness & Security Hardening
- **Patreon pagination (`fetchCampaignRoster`)**: Fails closed when no usable `meta.pagination.total` appears across the scan (`missing_pagination_total`), on any malformed total (`malformed_pagination_total`), on total drift across pages (`inconsistent_roster_total`), on shortfall/excess vs reported total, duplicate member/user IDs, cursor loops, foreign pagination hosts, HTML gateway `403`, JSON `401`/`403`, `429 Retry-After`, `5xx`, and timeouts. *Documented pagination nuance:* `fetchCampaignRoster` requires at least one usable integer `total` across the scan and checks that all reported totals match each other and `members.length`; it does not fail if a page omits/nulls `total` while another page provides a consistent matching total (the campaign's prior live scan returned the same total on all 7 pages; matching totals still cannot detect every same-count mid-scan swap).
- **Database snapshot (`handler.mjs` → `fetchAllRows`)**: Paginates all 5 PostgREST reads via `.range()` + `{ count: 'exact' }`, failing closed (`HTTP 502`) on `db_null_data`, `db_count_unavailable`, `db_snapshot_truncated`, `db_snapshot_inconsistent`, `db_duplicate_row`, or `db_malformed_row`. Auth order enforced strictly before DB or Patreon (`405` → `401` → `401` anonymous → `403` non-admin).
- **CSV & CLI sanitization (`run-patreon-readonly-dryrun.mjs`)**: Rejects duplicate CSV headers (`csv_duplicate_header_column`), missing required columns, unclosed quotes, bad row widths, invalid/duplicate `User ID`s, and missing/malformed `captured_at` / `finished_at` timestamps. Every exit path — including aborted roster JSON with arbitrary `error.code` — maps strictly through closed allowlists (`ALLOWED_ERROR_CODES` and `ALLOWED_ABORT_REASONS`) so zero untrusted strings, raw CSV text, JSON tokens, or filesystem paths ever leak.
- **Preserved orthogonal systems**: Boosty/Discord, `manual` grants (including Aqua), `access_key` redemptions, and `writer_test_account_tier_override` remain untouched; Patreon-derived access and effective site access stay explicitly separated.

---

## 2. Bounded 7-Day Outage Cushion — Freshness Lease Math

To eliminate indefinite (`valid_until = NULL`) Patreon grants permanently while keeping healthy subscribers protected across an owner absence of up to 7 full days:

- **Lease length (`FRESHNESS_LEASE_HOURS`):** **`192` hours (`8.00` days)** written on new grant or renewal (`observed_at + 192h`).
- **Renewal trigger (`FRESHNESS_RENEW_BELOW_HOURS`):** **`169` hours (`7` days + `1` hour)**. Any verified `entitled` subscriber whose remaining `valid_until - observed_at < 169h` (or whose `valid_until` is `NULL`) is renewed back to `observed_at + 192h`; subscribers with `>= 169h` remaining require **zero** DB writes (`lease_fresh_noop`).

| Parameter | 5-Minute Sweep (Initial) | 15-Minute Sweep (Post-Webhook) |
|---|---|---|
| **Maximum freshness lifetime** (immediately after grant/renewal) | **`192h 00m` (`8.00` days)** | **`192h 00m` (`8.00` days)** |
| **Minimum remaining protection** (worst-case instant just before next healthy sweep) | **`168h 55m` (`7.04` days)** | **`168h 45m` (`7.03` days)** |
| **Renewal interval per active subscriber** | Every `~23` hours (`192h - 169h`) | Every `~23` hours (`192h - 169h`) |
| **Steady-state lease renewal writes** (`245` active patrons) | `~255` row updates/day (`~7,650`/mo vs `~2.1M`/mo if rewritten every 5m) | `~255` row updates/day (`~7,650`/mo) |
| **Confirmed negative transition latency** (`not_entitled` or tier downgrade) | **Immediate on next sweep (`<= 5m`)** — cushion never delays confirmed changes | **Immediate on webhook (`seconds`), fallback `<= 15m`** |
| **Indefinite (`valid_until = NULL`) Patreon grants** | **Eliminated permanently** (`bound_indefinite_grant` on first write-enabled pass) | **Eliminated permanently** |

---

## 3. Free-Tier Resource & Cadence Analysis (5-Minute Initial → 15-Minute Post-Webhook)

| Resource | 5-Minute Full Sweep (`288`/day = `8,640`/mo) | 15-Minute Full Sweep (`96`/day = `2,880`/mo) | Free-Tier Limit | Notes / Verification Gate |
|---|---|---|---|---|
| **Supabase Edge invocations** | `8,640` / mo (**`1.73%`**) | `2,880` / mo (**`0.58%`**; +`1,000` webhooks = `3,880` / **`0.78%`**) | `500,000` / mo | Huge headroom on Supabase Free |
| **Cloudflare Worker Cron requests** | `288` / day (**`0.29%`**) | `96` / day (**`0.10%`**) | `100,000` / day (`5` Cron slots) | Owner confirms `>= 1` free Cron slot |
| **Patreon API `GET`s** (`~7` pages @ `page[count]=100`) | `~1.4` req/min (**`1.4%`**) | `~0.47` req/min (**`0.47%`**) | `100` req/min per token | Well below Patreon rate limits |
| **Assembled DB projection volume** (minimal projection without JSONB metadata, `~80–100 KiB`/run) | `~690–860 MiB` / mo in-memory reference (`~14–17%` of `5 GB` if billed externally) | `~230–287 MiB` / mo (`~4.6–5.7%` of `5 GB`) | `5 GB` egress / mo | **Watch-out:** Measure actual metered Supabase egress during the 48–72h 5m shadow run before committing to indefinite 5m polling |
| **Steady-state DB writes (write phase)** | `~7,650` lease renewals/mo + change-only transitions + compact run summaries (`~1–3 MiB`/mo) | Same (`~7,650` renewals/mo + fewer run summaries) | `500 MB` DB (`~65 MB` currently used) | Negligible storage growth with owner-approved retention window |

WebSockets are unnecessary and excluded.

---

## 4. Isolated Local Files & Verification Status

| File | Role | Live Runtime Impact |
|---|---|---|
| `supabase/functions/patreon-reconcile-readonly/reconcile-core.mjs` | Pure Web-standard ESM live-API three-state eligibility engine, 7-day freshness lease calculator, strict pagination validator, and circuit-breaker preview. Zero CSV code; zero billing-date reconstruction. | **NONE** (not deployed) |
| `supabase/functions/patreon-reconcile-readonly/handler.mjs` | Admin-gated (`405`/`401`/`403`) read-only HTTP handler with paginated exact-count DB reads and zero metadata/writes/token refreshes. | **NONE** (not deployed) |
| `supabase/functions/patreon-reconcile-readonly/index.ts` | Staged Deno entrypoint (`verify_jwt = true` when deployed). | **NONE** (not deployed) |
| `scripts/database/run-patreon-readonly-dryrun.mjs` | Standalone three-way verification CLI (`--csv` + `--api-roster-json` + `--site-json` + `--mappings-json`), plus standalone API dry-run and non-authoritative provisional CSV audit. Strict duplicate-header validation and closed allowlisted error codes. | **NONE** (local CLI) |
| `tests/patreon-reconcile-readonly.test.mjs` | **17** automated Node tests covering simplified fields, 7-day lease bounds, all conflicting tier/status combinations, missing/malformed pagination totals, handler auth & DB truncation, duplicate CSV headers, closed-code error sanitization (zero path/input disclosure), and full three-way verification. | **NONE** (local tests) |

### Test Results
- `node --check` on all 4 `.mjs` files: **passed (exit 0)**.
- `node --test tests/patreon-reconcile-readonly.test.mjs`: **19 / 19 passed** (including all Agent A reproductions and Agent C's 9-row behavioral contract).
- `python -B tests/patreon-membership-audit-test.py`: **4 / 4 passed**.

### Reproducible Local-Only Three-Way Verification Workflow
Hosted responses intentionally return pseudonymized keys only (never raw Patreon user IDs). To compare all three sources reproducibly in the local engineering environment without exposing raw IDs in hosted responses or writing them to disk:
```powershell
$env:PATREON_CAMPAIGN_ID = "16299373"
$env:PATREON_CREATOR_ACCESS_TOKEN = "<creator_access_token>"
node scripts/database/run-patreon-readonly-dryrun.mjs `
  --live-api `
  --csv "<fresh-relationship-manager-export.csv>" `
  --site-json "<fresh-site-snapshot.json>" `
  --mappings-json "<fresh-mappings.json>"
```
This captures the live Patreon V2 roster strictly in local process memory via `fetchCampaignRoster()`, validates input shapes and ISO capture timestamps (reporting pairwise skew in `capture_alignment`), joins privately by exact numeric `provider_user_id`, and outputs ONLY the pseudonymized three-way verification report (`all_three_agree_entitled`, `all_three_agree_not_entitled`, `site_stale_api_and_csv_agree_not_entitled`, `site_under_or_missing_api_and_csv_agree_entitled`, `site_over_api_and_csv_agree_lower_tier`, `api_and_site_agree_csv_differs`, `csv_and_site_agree_live_api_differs`, `all_three_diverge`, `api_unknown_requires_review`, `csv_unknown_or_missing_api_clear`), plus `anomaly_summary` and API-vs-CSV membership deltas.

---

## 5. Complete Phased Rollout Plan (Each Production Phase Requires Explicit Approval)

1. **Phase 1 — Local Read-Only Simplification, Behavioral Contract & Local Three-Way CLI (COMPLETE):** Simplified `reconcile-core.mjs` / `handler.mjs`, closed all 6 targeted Agent A review items, implemented local-only `--live-api` capture, verified `19/19` Node + `4/4` Python tests.
2. **Phase 2 — Hosted Read-Only Deployment & Verification (NEXT APPROVAL GATE):**
   - Pin `[functions.patreon-reconcile-readonly] verify_jwt = true` in `supabase/config.toml` and deploy **only** `patreon-reconcile-readonly` using existing creator secrets.
   - Run hosted auth smoke checks **exclusively against `patreon-reconcile-readonly`** (never probe write-capable `admin-patreon-recheck`): `401` unauthenticated, `401` anonymous, `403` non-admin reader, `200` Admin (`Cache-Control: no-store`, zero PII/secrets, zero DB mutations).
   - Run local `--live-api` three-way verification against fresh CSV + fresh read-only site snapshot + live API and observe live counts of unusual `patron_status` paired with paid tiers and any transient empty-tier events around renewals.
3. **Phase 3 — Automated 12-Hour Shadow Trial (~144 Runs at 5-Minute Cadence) & Teardown Runbook:**
   - Dedicated isolated read-only endpoint (`patreon-reconcile-shadow`, `verify_jwt = false`) authenticated strictly by `X-Shadow-Worker-Token` (constant-time HMAC compare against `PATREON_SHADOW_WORKER_SECRET`), keeping `patreon-reconcile-readonly` (`verify_jwt = true`, Admin JWT) completely untouched.
   - Fresh isolated Cloudflare Worker (`workers/patreon-shadow-cron/`, `evil-archive-patreon-shadow`, Cron-only `fetch() -> 404`) leaving the owner's existing Worker untouched.
   - Explicit `STARTED_AT` + `EXPIRES_AT` window validated on BOTH Worker and Edge Function with a hard **`<= 12`-hour maximum** (`MAX_SHADOW_WINDOW_MS`), rechecked after DB snapshot before calling Patreon, plus stale-tick rejection, 5-minute slot deduplication (in-memory + Cache API; zero DB writes), pinned exact Supabase URL, `redirect: 'manual'` (blocking 3xx redirects), and strict log-field type/allowlist validation.
   - **Mandatory post-trial Cron Trigger teardown runbook:** The expiry check halts work automatically after 12 hours, but does not remove the Cloudflare Cron Trigger itself. Immediately after the 12-hour trial completes (unless owner approves continuation):
     1. Set `crons = []` in `workers/patreon-shadow-cron/wrangler.toml`.
     2. Redeploy **only** the isolated `evil-archive-patreon-shadow` Worker (`wrangler deploy` inside `workers/patreon-shadow-cron/`).
     3. Verify in Cloudflare Dashboard / `wrangler` that `evil-archive-patreon-shadow` has `0` Cron Triggers attached and the owner's existing Worker remains untouched.
4. **Phase 4 — Write-Path Foundation, Vault Credential Management & DB-Level Legacy Fencing (Owner-Reviewed Migration):**
   - **Vault-backed creator credential management:** Store Patreon creator access/refresh tokens in `supabase_vault`, coordinated by a **committed DB refresh lease** (never replay an already-sent single-use refresh token after crash/timeout; alert Admin immediately on `api_auth_401`/`403` or refresh failure while the 7-day cushion protects active subscribers).
   - **Database-level fencing of all 5 legacy Patreon writers BEFORE any containment:**
     1. `sync-provider-entitlements` (reader-triggered & forced sync — stop writing Patreon entitlements directly)
     2. `sync-provider-entitlements` legacy `service_role` / `bearerRole()` branch — remove completely
     3. `patreon-oauth-callback` — retain one-time ownership linking + `23505` conflict handling; delegate any initial entitlement write to the centralized atomic mutator
     4. `admin-patreon-recheck` — retire direct write path (keep `admin-patreon-creator-lookup` read-only)
     5. `provider-webhook` — reject `provider === 'patreon'` writes
   - **Single atomic provider-scoped RPC (`SECURITY DEFINER`, `SET search_path = ''`, revoked from `PUBLIC`/`anon`/`authenticated`, callable only by dedicated narrow worker role):**
     - **Generation fencing:** DB issues a monotonically increasing generation ID before external Patreon reads; any stale run with an older generation is rejected at apply time.
     - **DB-enforced emergency pause:** A locked control row checked inside every apply transaction halts all Patreon mutations immediately when paused.
     - **Transactional per-run + cumulative 24h circuit breakers:** Halts the destructive lane automatically if single-run (`min(15, floor(5%))`) or rolling 24h (`min(25, floor(8%))`) adverse caps are exceeded, while still permitting positive restorations/renewals if desired.
     - **Version-checked selective rollback:** Every mutated entitlement row records a run ID and prior snapshot/version so selective rollback only reverts rows unchanged since that run.
     - **Independent outage watchdog & admin alerts:** Separate alerting path (completely decoupled from dormant `reader_email_queue`) triggered when healthy sweeps stop or credential refresh fails, well before the 7-day cushion erodes.
5. **Phase 5 — Controlled Historical Discrepancy Correction, Unresolved Legacy `NULL` Policy & Production Acceptance Testing:**
   - Pilot batch (`<= 5` confirmed Patreon-only stale grants) → verify access loss, audit logs, rollback readiness, and untouched manual/Boosty/access-key/Writer-override grants.
   - Owner-approved exact allowlist containment batch for remaining verified stale grants + binding of all verified `entitled` legacy `valid_until = NULL` Patreon grants to the 192h freshness lease.
   - **Explicit one-time transition policy for unresolved legacy `valid_until = NULL` grants stuck in `unknown`:** Because positive renewals only bind `entitled` grants and revocations only clear `not_entitled` grants, investigate any remaining `NULL`-expiry Patreon grants classified as `unknown` individually and apply an owner-approved finite transition cutoff so zero indefinite Patreon grants remain.
   - **Production acceptance testing:** Measure the actual **apply-to-apply** gap (confirming `>= 7` full days of remaining protection under real commit timing), plus verify new link, upgrade, downgrade, cancellation, refund, unknown-state hold, pause switch, and watchdog alert.
6. **Phase 6 — Native Patreon Webhooks & Transition to 15-Minute Fallback Sweeps:**
   - Add dedicated native Patreon V2 webhook intake (`verify_jwt = false` strictly on the webhook endpoint, raw-body HMAC signature verification before touching DB) feeding the same atomic three-state mutator.
   - Once webhook delivery and signature validation are proven reliable over a soak window, relax the Cloudflare Worker Cron full sweep from **5 minutes → 15 minutes** (cutting Edge invocations and DB sweep transfer by 3× while preserving `>= 168h 45m` minimum outage protection under healthy apply timing).

---

## 6. Next Approval Gate

1. **Agent A targeted verification** of the 6 narrow fixes, `19/19` Node + `4/4` Python test suite, and local `--live-api` capture workflow.
2. **Owner approval for Phase 2 ONLY** (pin `verify_jwt = true` for `patreon-reconcile-readonly`, deploy it read-only, run restricted `401`/`403`/`200` checks on `patreon-reconcile-readonly` only, and execute the first live three-way verification).
3. **Owner dashboard checks** ahead of Phase 3–4: Supabase Organization → Usage headroom, Cloudflare Workers free Cron Trigger slots, Patreon Developer Portal webhook readiness, and preferred admin alert email address.
