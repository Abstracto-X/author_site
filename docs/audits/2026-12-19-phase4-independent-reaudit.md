# Patreon Phases 2–4 — independent cutover review, 19 December 2026

**NO-GO for production.** Keep production on its existing path. Do not deploy the writer retirements in isolation, switch OAuth, apply the fence, run historical cleanup or start scheduled writes. The current tests pass, but the link transition and two exceptional write paths do not enforce the intended cutover boundary.

Scope: working tree, including the uncommitted watchdog change and deployed-staging runner. References below use M1 = `supabase/migrations/20261211120000_patreon_reconciler_write_foundation.sql`, M2 = `20261211121000_patreon_reconciler_enable_write_fence.sql`. Local evidence only: no hosted queries, external delivery, deployment or credential operations. The brief's live counts, deployed versions, grants, schedules and staging results were not independently remeasured.

## Release blockers

### H1 — Switching Patreon identities can leave the old account's paid access attached

`patreon-oauth-callback/handoff.mjs:62–109,189–208,231–264` reads the old link, upserts the new one, then calls a separate revocation RPC. The initial lookup ignores returned errors. A failure after the upsert leaves B connected with A's active row. Retrying sees B → B and skips the repair. A legacy row with no identity metadata then counts as B's. The reader's get_my_entitlements checks status and dates, not link ownership. The updater builds from links and joins grants by site user only (`updater-handler.mjs:35,71–131`); unknown evidence for B holds the old row, potentially indefinitely. Removing a connection also leaves the grant with a null FK and no link for the planner to visit.

**Reproduced** with the real handoff handler and in-memory adapters: A → B, failed switch RPC, retry with updater 409 and one untagged indefinite row. First call threw; retry returned linked, grants=1, identitySwitched=false. Only one revocation attempt across both calls.

**Required:** commit link change and old-grant disposition together under the same user lock as apply, or persist a fail-closed pending transition with idempotent recovery. Fail on lookup errors. Inventory unmatched active grants, including deleted links. Test concurrent callbacks, failure/retry, relink after deletion and B missing from roster. Verify actual reader access, not only callback counts.

### H2 — The supposedly inert install accepts immediate revocations

M1:1108–1176,1997 grants the worker a switch RPC that checks the current new link, but never verifies the prior link, pause, fence, admin or override exclusions. The supplied old ID need only be nonempty and different. Missing grant metadata qualifies for revocation. Unlike batch apply, this writes an audit event but no rollback mutation. M2's instructions put reconciler OAuth **before** fence activation, so this is relevant during normal rollout, not just emergency pause.

**Reproduced** on disposable PostgreSQL after M1, before M2: control reported paused=true, fence=false. An owner invocation for fixture user 2, actual link 10002, unrelated old ID 99999, unchanged new ID 10002 returned revoked_count=1. Worker permission confirmed in SQL; the probe was not a hosted worker call.

**Required:** derive old identity from locked state, enforce exclusions, define an explicit activation interlock and recovery record. During pause, defer the entire switch rather than committing a new link and leaving old access. Prove no exceptional writes before authorization or during incident hold.

### H3 — Historical cleanup can change the wrong grant and extend finite access

M1:1180–1331,2007 checks admin/owner and entitlement updated_at, but not current identity, exclusions, paused/fenced state, active run, or whether bound_unknown targets a NULL cutoff. The supplied provider ID is recorded, not verified. An unchanged entitlement timestamp does not establish unchanged provider evidence. The RPC bumps generation without clearing an in-flight run. It bypasses ordinary caps by design. This is an authorized-operator error risk, not general reader access.

**Reproduced** on the same disposable database: fixture user 3 had five days left and link 10003. With the exact row timestamp but unrelated provider ID 99999, bound_unknown applied once, skipped zero and left **25 days**. This was also possible before M2.

**Required:** require fenced, paused, idle maintenance; bind an approved, fresh manifest to exact row, connection, identity, eligibility evidence and cutoff; recheck exclusions and reject finite bounds. Reconfirm expired candidates independently. Recompute counts rather than treating the brief's estimates as a manifest. Verify rollback/manual recovery for prior NULL rows before any cleanup.

### H4 — An ambiguous lower tier can still cause a paid reader to lose all access

`updater-core.mjs` buildUpdatePlan holds uncertain downgrades and missing identities without renewing. This is appropriate for unknown evidence, but a mapped paid lower tier plus an unmapped tier establishes a known paid floor. When the higher lease expires, access drops to zero until a later successful grant. More generally, M1:1060–1082 marks zero operations healthy and mixed batches healthy after any successful write. M1:1907–1929 and evaluateWatchdogHealth only flag already-expired rows on **total** lockout. While a short future lease triggers a cushion warning, after it expires the warning can clear while that reader remains stranded. A missing indefinite grant never contributes to minimum finite expiry.

**Required:** track unresolved paid floors, orphan/indefinite rows and persistent skips separately from sweep success. Alert before expiry and retain unresolved incidents after partial expiry. Define owner policy for ambiguous renewals; do not silently convert unknown evidence into revocation. Test one affected account alongside a healthy renewing account through expiry.

## Other findings

- **Medium — rollback 3B misses drift checks.** M1:1496–1504 restores a prior indefinite upgrade as bounded active before the identity/exclusion checks at 1520–1543. A connection deletion can preserve updated_at via the FK helper. Apply drift checks to every active restoration; test unlink and override after a legacy upgrade. Historical NULL revocations require manual review, not automatic full restoration.
- **Medium — diagnostics use a different credential lifecycle.** `sync-provider-entitlements/index.ts:36` and `patreon-reconcile-readonly/index.ts:13` use static PATREON_CREATOR_ACCESS_TOKEN. Vault rotation does not update it. Verify both after rotation or document a separate managed read credential. Do not grant these endpoints worker privileges.
- **Medium — watchdog shares scheduler failure.** The cron worker invokes watchdog after updater HTTP failure, but a missing updater secret, invalid origin, disabled schedule or failed Worker prevents both. Add external missed-tick monitoring. In `watchdog-handler.mjs` the snapshot await is outside a catch; returned errors alert, thrown initialization/transport exceptions do not. Cooldown writes are awaited but returned RPC errors are ignored. Test both thrown and resolved errors, recovery and duplicate delivery.
- **Medium — staging runner safety.** `scripts/database/run-phase4-staging-deployed-e2e.mjs:51–56` checks a substring of the whole DB URL rather than the resolved DB target. The HTTP origin check is stronger. Validate exact direct/pooler identity independently and avoid credentials in process arguments/error output. Track the currently untracked runner before relying on reproducible evidence.
- **Reader messaging:** `js/subscription/auth.js:125–170` suppresses active/override/admin cases and deduplicates per browser, but treats switch revocations and outage-expired leases as subscription expiry. The entitlement RPC does not return a revocation reason. Use neutral access-ended wording unless cancellation is known. Verify the 30-day cutoff matches the intended next-visit policy.
- **Documentation:** admin and reader indexes still describe retired mutating rechecks. The brief's snapshot-only watchdog now also records cooldown; OAuth now indirectly revokes. Update contracts with remediation.

## Controls retained and verification limits

- Phase 2: admin check, exact-count pagination, duplicate rejection, tier evidence and finite 192h/169h policy reviewed. Phase 3: bounded shadow window, secret check, opt-in faults and empty cron config. Both Worker configs are off in source; this does not verify hosted schedules.
- M1: role grants restrict the three Vault RPCs to worker among listed application roles; bodies operate on credentials, not grants. Reviewed default ACL scrub, RLS, OLD/NEW NULL-safe fence, parent cascades, caller UID, pause invalidation, refresh generation, apply lock/lease checks, breaker and rollback. Local Vault is a stand-in. SET ROLE from postgres does not by itself exercise non-owner session_user denial. Verify effective grants and negative pause/rollback/cleanup calls through real PostgREST reader and admin sessions.
- Updater entrypoint enforces confirmation; confirmation roster failure aborts. Watchdog normal paths use sanitized health output, manual redirects, delivery failure status and no reader mail queue. Legacy sync/admin recheck and webhook paths are retired in source; Admin direct controls are guarded. Legacy OAuth remains the default. Verify deployed versions and cached reader behavior before M2; M2 itself checks pause, not deployment readiness.
- The deployed E2E script checks a **paused** updater, missing-parameters OAuth redirect and direct RPC grant for cascades. Its local Worker invocation is not proof of an attached Cloudflare schedule. Even a passing 7/7 does not prove the deployed unpaused updater's real read projection, two scans, refresh and apply or a successful OAuth switch.

## Local verification and release gate

69/69 Node tests passed across patreon-reconcile-readonly, patreon-shadow-and-updater, patreon-phase4-postgres-integration, admin-patreon-recheck and reader-membership-journey; 4/4 Python membership audit tests passed. Syntax checks passed for 13 reader, Patreon module, worker and runner files. Additional probes above used ephemeral adapters and an in-memory variant of the disposable PG fixture, not changes to checked-in tests.

Before reconsidering GO: add permanent regressions for H1–H4 and rollback drift; rerun on clean disposable PG and hosted synthetic staging. Exercise authorized complete callback, successful unpaused deployed sweep, confirmation disagreement, credential rotation, pause, cleanup dry-run/recovery, independent missed-tick alert and reader UX. Reconcile the exact outstanding cohort, confirm backups and owner-approved ordering, and obtain a new independent decision. No production action is authorized by this report.
