# Evil Archive: Patreon entitlement incident
## Consolidated independent review and agent handoff
**Incident date:** 28 November 2026 (as reported in the supplied conversations)  
**Status:** Open; diagnosis and read-only audit reported, permanent remediation not yet demonstrated  
**Purpose:** Establish a shared incident record, challenge assumptions, define the work and acceptance criteria, and prevent unsafe production changes.

> Review boundary: This document consolidates Agent A's original Aqua investigation, Agent B's subsequent repository review and CSV audit, and several third-reviewer assessments. The third reviewer has not inspected the repository, production database, CSV, deployed functions, or credentials. “Reported” means a claim made by an agent in the supplied transcripts, not an independently reproduced result. Suggested designs are requirements or candidates to evaluate against the real project, not instructions to introduce a particular technology blindly.

## 1. Executive summary

A paying returning reader, Aqua, could not regain Resident Nemesis access. The original reader-based verification attempted to refresh an unusable personal Patreon OAuth credential and failed before determining membership. A later creator-side read-only lookup successfully found Aqua's active membership without the reader's participation.

The subsequent audit reported a substantially broader authorization defect: 101 former or declined patrons whose access periods had ended retained active Patreon-derived site grants. The reported code permits recurring grants with no expiration (`valid_until = NULL`), while no reliable server-side reconciliation or revocation path was demonstrated. A reader who never successfully synchronizes again can therefore retain stale access. The same dependence on reader activity and credential health can leave a paying returning reader locked out.

The incident concerns entitlement integrity in both directions: legitimate access denied, unauthorized access retained. It should be handled as a high-priority production authorization and revenue-protection incident. An internal P1 classification is a recommendation for the owner to confirm, not an externally established severity rating. The 101 reported accounts are an access-capability finding, not proof of intentional abuse, actual reading, or a particular monetary loss.

The product objective: readers link their Patreon identity once, then Evil Archive keeps eligible access correct without requiring routine reader intervention. Provider outages, credential failures, expired memberships, and unlinked identities must be distinguished. Admin receives actionable diagnostics and can repair access without turning readers into support technicians.

## 2. Evidence register and chronology

| Evidence ID | Reported finding | Qualification / verification needed |
|---|---|---|
| E01 | Aqua reported paid access failing in Vault; connected account showed no active tier, verification unavailable and Sync failed. | Original customer complaint. Preserve relevant timestamps and timezone information. |
| E02 | Patreon screenshot reportedly showed a €9 Resident Nemesis payment on Nov 25 and next charge Dec 25. Aqua initially described Tyrant. | Screenshot was not supplied to the reviewer. Verify actual paid tier and access eligibility, rather than treating next charge as universal expiration. |
| E03 | Site profile `lucas`, ID `e3c31165-248d-4462-bd1c-bf17aa090397`; last successful sync Aug 31; stored access token expired Sep 28; old Nemesis access expired Oct 1. | Reported DB findings. Confirm identity mapping, dates and data semantics. Keep individual identifiers internal. |
| E04 | Nov 27 logs reportedly had 19 HTTP 500s attributed to Aqua, between 17:40 and 19:40 IST, and 203 successful responses for the same function. | Requests, not distinct readers. The original logs did not establish the failing internal stage. |
| E05 | Admin Recheck Patreon trial, ref `ed5b5a98-755b-4a4b-afb3-c399d03a3c3e`, reported `invalid_grant` at `token_refresh`. | Proves rejected authorization if log correlation is correct; does not prove why the token became invalid or that the membership ended. |
| E06 | Creator lookup first failed, ref `9c304067-9531-4dc2-9b67-f3449769f49c`. After owner refreshed creator access token, read-only lookup succeeded, ref `1c8b4383-a312-42ce-ad41-57694c6fbfe0`: active Resident Nemesis; no access changed. | Demonstrates an independent lookup path for this reader. Does not prove the initial creator failure was specifically token expiration, or that full-roster reconciliation works. |
| E07 | Local Python roster exporter returned HTTP 403 with an HTML gateway response twice, including after page-size change. | Gateway rejection is plausible. Exact rejecting component and rule, TLS fingerprint, protocol, User-Agent or IP cause are unverified. |
| E08 | Production inspection reported 568 active Patreon links, four active tier mappings, zero orphan effective Patreon grants; Vault installed, `pg_cron` and `pg_net` absent; no Patreon webhook/resync grant or revoke audit entries in the prior 90 days. | No audit entries is not proof no events occurred. Verify actual jobs, external schedulers, webhooks, deployment and audit completeness. |
| E09 | Owner exported Relationship Manager CSV: 675 rows; agent reported zero duplicate/missing IDs and zero unmapped tiers; compared against site snapshot dated Nov 28, 17:11 UTC. | Reproduce comparison, record CSV export time, filters, billing semantics, mapping and snapshot freshness. |
| E10 | Agent B reported refresh-token persistence, concurrency, error handling, logging, indefinite grants, non-atomic updates and JWT-role weaknesses from source review. | Verify each against deployed code and actual runtime behavior. See section 5. |

Reported deployment history: `sync-provider-entitlements` v14 was originally live; v15 added Admin Recheck Patreon diagnostics; v17 was reported live with creator lookup. Confirm current deployed version and its exact source before any changes. Local tests reportedly passed for the new diagnostics; the hosted non-admin denial test was still unreported. Neither transcript establishes that normal entitlement reconciliation or the 101 corrections have been deployed.

## 3. Reported population audit

These are the figures Agent B reported. Do not add overlapping categories together or assume each provider link represents a distinct account without checking.

| Category | Count | Meaning / action |
|---|---:|---|
| Active Patreon links on site | 568 | Denominator for the reported linked population |
| Links with no effective Patreon grant | 190 | Includes 114 with no successful sync in 30+ days; not all are paying |
| Non-expiring effective grants, unsynced 30+ days | 135 | Risk indicator; not a count of confirmed unauthorized accounts |
| CSV roster rows | 675 | Includes different membership states |
| Active paid Patreon patrons | 253 | Reported split below: 245 linked, 7 unlinked, 1 excluded admin/test |
| Linked active paid patrons | 245 | 244 correct access, 1 no access, 0 under-tiered as initially reported; separately 1 higher-tier discrepancy requires reconciling the definition of “correct” |
| Paying patron with no site access | 1 | Aqua, Resident Nemesis |
| Active paid patrons never linked | 7 | Linking or ownership issue, not automatically an entitlement sync failure |
| Excluded admin/test | 1 | Confirm exclusion rationale |
| Former patrons past access expiration with active grant | 93 | All reportedly non-expiring |
| Declined patrons past access expiration with active grant | 8 | Seven non-expiring, one future-dated |
| Total reported expired/declined with stale paid access | 101 | 93 + 8; about 18% of 568 links if comparable; independently validate |
| Canceled/active-free with paid-through access and a site grant | 27 | Reportedly legitimate until access expires; 17 dated, 10 non-expiring |
| Canceled paid-through grants at risk of future leakage | 10 | Subset of 27, not an additional current unauthorized-access count |
| Current paid member with higher site tier | 1 | Verify source, intended effective tier and overlap with “correct access” count |
| Linked accounts absent from CSV retaining grants | 5 | Four unsynced 30+ days, one synced 1–7 days ago; unknown status, investigate individually |

**Important arithmetic/classification question:** Agent B called 244 of 245 linked paid patrons correct while also identifying one over-tiered paid member. The counts may use different definitions (e.g. “at least the expected tier” versus “exact tier”). Require a mutually exclusive breakdown and explicit overlap/exclusion rules before using a health percentage. The reported 99.6% may be an availability metric rather than exact entitlement accuracy.

Validate effective access, not merely the presence of grant rows. Check tier hierarchy, independent grant sources, expiration time zones and boundaries, membership identity mapping, all export filters, annual or legacy billing arrangements if present, and changes between export and site snapshot. Reproduce counts without exposing names, emails, tokens or payment details. Pseudonymized identifiers are still linkable data; restrict and retain audit files appropriately.

Historical impact: determine when grants first became stale and, where reliable logs allow, whether protected content was served after eligibility ended. State retention/coverage limitations. Avoid calling this proven financial loss or accusing readers of exploiting a defect without evidence.

## 4. Root cause: distinguish three different questions

1. **Aqua's immediate failure (reported verified):** the reader refresh credential was rejected (`invalid_grant`); the usual flow stopped before membership lookup. Creator-side lookup later confirmed eligibility.
2. **Why Aqua's personal credential became invalid (unresolved):** token rotation followed by an interrupted downstream call, concurrent refresh, revocation, or another provider-side event are candidates. The code can reportedly lose rotated tokens, but that mechanism has not been causally linked to Aqua's specific event. Historical evidence may be unavailable. Use Git history, logs and reproduction; state when it cannot be determined.
3. **Systemic entitlement architecture (strongly supported by reported audit):** recurring grants may be indefinite; reader-triggered synchronization is relied on to learn changes; independent revocation/reconciliation has not been demonstrated. That combination allows stale authorization to persist and valid renewals to be missed. Establish all contributing paths in the real project before finalizing the root-cause analysis.

The original agent's diagnostic buttons were useful to distinguish credential failure from subscription status. They do not by themselves fix ordinary reader entitlement management. Neither a manual grant nor a clearer reconnect message solves the systemic issue.

## 5. Reported code defects and review gaps

| Finding / risk | Required investigation or design property |
|---|---|
| `patreon.ts`: reportedly `const validUntil = membership.is_renewing ? null : accessExpiresAt` | Trace all grant writers/readers and actual semantics of NULL. Identify when introduced using Git history; do not infer original intent without evidence. Recurring entitlement must have bounded or demonstrably reliable freshness and revocation enforcement. |
| `index.ts`: refresh token reportedly saved after identity lookup / connection upsert | Checkpoint replacement credentials before downstream calls where feasible. Handle crash, persistence failure and uncertainty between external refresh and local commit. A remote OAuth refresh and a DB write cannot generally be made one atomic transaction. |
| Concurrent refreshes reportedly unguarded | Protect before calling provider; optimistic compare-and-swap after the call alone is insufficient. Coordinate across workers and every credential writer. Use appropriate locking/lease, fencing and recovery for the existing stack. |
| `invalid_grant` reported as generic HTTP 500 in normal reader sync | Distinguish unusable personal authorization, temporary upstream failure and membership ineligibility. Creator-side check for already-linked identity should avoid routine reconnect. Verify frontend handling of actual HTTP/status contract; a 409 body may not be consumed as expected by the existing client. |
| No useful stage logging on normal path | Sanitized correlation IDs, operation, status, category and stage; no credential, sensitive payload or unnecessary PII in logs. |
| Grant replacement allegedly expires then inserts separately | Ensure entitlement updates are atomic, idempotent, source-scoped and auditable; failed writes cannot leave a legitimate member with no tier. |
| JWT role decoded without cryptographic verification in application | Verify trust boundary, gateway settings, actual caller checks, service-role and admin access. Do not rely on unverified role claims. Test deployed non-admin/anonymous denial, cross-account access and privileged endpoints. |
| Existing generic provider webhook reportedly incompatible with native Patreon format/signature | Verify deployed handlers, event configuration, signing verification, replay/duplicate handling, and any external jobs. Do not infer no mechanism solely from file names or audit absence. |
| Creator lookup reportedly scans up to 40 pages under a 20-second timeout | Validate scale, pagination, deadlines and rate limits; use bounded resumable jobs or other suitable approach if required. Distinguish “not found after complete scan” from “scan incomplete.” Avoid N full-roster scans for N readers. |
| HTML 403 and API 401/403 conflated | Classify responses using status, content type, safe provider error metadata and available gateway indicators; retry transient conditions appropriately. Avoid assuming token revocation or rotating credentials blindly. |
| Python exporter aborts on pagination total changes | CSV already provided incident evidence; no immediate need to unblock local exporter. Permanent reconciliation must handle roster churn, duplicates, incomplete snapshots and ambiguous records conservatively. |
| Creator credential manually refreshed during pilot | A potential campaign-wide point of failure. Secure automated credential lifecycle where supported, serialized refresh, alerts, recovery runbook and explicit outage policy. Verify actual scopes and token semantics. |
| Non-admin live denial test unreported | Require staging or controlled production verification of access controls before exposing any new roster/reconciliation endpoints. |

Additional system risks to investigate: old reader sync, webhook events, creator sweeps and admin actions can race; stale data may undo new decisions. Centralize entitlement policy and mutation or otherwise enforce equivalent ordering/freshness guarantees. Avoid relying on arrival order alone or assuming provider timestamps are monotonic without checking. Keep manual/key/other-provider entitlements separate. Review identity reassignment, duplicate linking, account deletion, tier remapping, and overlapping entitlements so one source cannot remove another legitimate source.

## 6. Required membership behavior (owner-approved policy)

| Event | Desired result |
|---|---|
| First link | Establish account ownership and bind the correct provider identity; securely handle unlink/relink and conflicts. |
| Paid renewal or return | Automatically grant/extend correct access for linked readers, independent of browser activity or personal-token health. |
| Upgrade/downgrade | Apply correct entitlement at the provider's actual effective time. |
| Cancellation | Honor any remaining verified paid access; remove it when no longer eligible. |
| Decline/refund/chargeback/pause | Follow documented provider eligibility and actual campaign billing policy; verify which apply. |
| Reader token rejected | Verify through creator-side path if identity already established. Require reader action only for genuine ownership/authentication needs. |
| Creator token rejected/API unavailable | Record unknown verification state, retry/alert, follow bounded owner-approved outage policy; do not convert an error into a cancellation. |
| Membership missing | Distinguish confirmed absence, incomplete roster, scope/filter mismatch and unknown identity. No automatic destructive inference from an incomplete or stale observation. |
| Other legitimate access source exists | Preserve it, even when the Patreon-derived grant changes. |

**No invented 48-hour rule.** Next charge date is not automatically a paid-through date. Establish the campaign billing model, current entitlement fields (including `currently_entitled_tiers` where relevant), null/unknown date semantics, canceled access and payment status using current official provider documentation and real examples. Separate a member's paid-through entitlement from verification freshness and an outage tolerance policy. If grace or a maximum stale-access limit is required, present options, consequences and obtain owner approval.

There is an unavoidable tradeoff during a prolonged provider outage: indefinite preservation recreates leakage, while automatic hard expiration may lock out paying readers. Define a bounded policy, escalation, and emergency recovery with the owner; do not silently decide on either extreme.

## 7. Recommended work sequence and approval gates

### Gate 0: establish one shared incident record

Agent B should lead the technical audit/remediation proposal because it reported the broader defects. Agent A should own/complete the Aqua case file and challenge B's findings and proposed plan. A has prior diagnostic implementation context, so its review is useful but not entirely independent; an additional fresh-context reviewer or independently reproducible tests are valuable for critical decisions. The owner is the final decision maker. Do not have two agents independently edit the same runtime files or deploy competing fixes. Work in separate branches/worktrees if necessary; preserve existing uncommitted owner work. Link the Aqua case file rather than duplicating or overwriting it.

Read `PROJECT_STATE.md`, the actual audit design (`docs/audits/2026-11-28-patreon-membership-reliability.md` as reported), applicable architecture/instructions, repository history and deployment configuration. Inventory all entitlement writers and enforcement paths, existing scheduler/webhook/credential mechanisms, and all local changes introduced during diagnosis. Resolve discrepancies in the evidence register. Obtain a fresh read-only comparison and prove how effective access is calculated. No production mutation or deployment at this gate.

### Gate 1: immediate incident containment proposal

Prepare a dry-run, source-scoped, reversible correction set for Aqua, the 101 reported stale accounts, the over-tiered account and the 10 at-risk future-expiration cases. Investigate the five unmatched accounts separately. Revalidate each classification against fresh authoritative data and check for independent access. Show exact planned action counts, exceptions, relevant before/after state, rollback data and protection against stale writers undoing corrections. Avoid bulk action if data is incomplete or uncertain; consider a small approved pilot. The owner separately authorizes any actual writes. Do not wait for a complete redesign to contain confirmed harm if a safe, independent remediation is available.

### Gate 2: permanent architecture proposal

Reuse existing infrastructure wherever possible. Propose server-side membership reconciliation for linked identities, independent of reader activity, with signed provider webhooks and periodic authoritative sweeps or equivalent independently reliable mechanisms. Explain the exact code paths, credentials/scopes, schema/migration needs, deployment dependencies, scheduling, failure handling, cost/limits and operational burden. Verify provider capabilities and billing rules. Compare options instead of automatically installing Vault/cron/net or creating redundant services. If webhook or scheduler capabilities require owner configuration, identify precisely what and why.

Make the entitlement decision mechanism source-scoped, ordered/freshness-aware, atomic, idempotent, and auditable. A full roster scan must be validated for completeness and churn; use bulk-change safety limits and alert on anomalies. Protect high-impact writes against outdated snapshots, interrupted jobs, and concurrent events. Plan automatic creator-token management and emergency owner recovery without exposing secret values. Report-only mode should use the same evaluation logic as eventual write mode to reduce divergence.

### Gate 3: implementation, testing and deployment proposal

Repair live token and logging defects in a coordinated order; avoid making reader reconnect the routine solution. Do not introduce hard expirations across valid recurring grants before automatic renewal verification is operational or an explicitly safe transitional policy exists. Deploy migrations and application changes in compatible order with rollback/feature controls as needed. Exercise report-only shadow reconciliation and compare results with independent evidence. Validate real content access on representative accounts. Provide independent adversarial review findings and resolve blockers before requesting production deployment.

### Gate 4: production verification and incident closure

After owner approval, use controlled rollout and verify both availability and revocation, no unexpected entitlement changes, scheduled execution, token recovery, and independent alerts. Record post-deployment state and remaining exceptions. Observe across relevant billing transitions according to owner-approved criteria. Close only when the defect class is addressed, confirmed discrepancies are resolved or documented, and recovery/rollback procedures are tested. A successful Aqua lookup, a manual grant, a green unit suite, or a deploy alone is not incident closure.

## 8. Mandatory acceptance tests and monitoring

Tests should exercise actual effective chapter/API authorization, not just entitlement rows or HTTP success. Include at least:

- First link, renewal, cancellation without ever revisiting site, return after months with invalid personal token, upgrades/downgrades, paid-through access, declined payments, annual/legacy billing if applicable, and independent overlapping grants.
- Token rotation followed by identity lookup failure; failed credential persistence; two concurrent refreshes; interrupted worker; creator token rejected/rotated; recovery without exposing credentials.
- Provider timeout, rate limit, 401/403 JSON versus HTML, 500, malformed successful response, incomplete pagination, changing roster, duplicate/missing records, stale snapshot and unusual mass-change proposal. No erroneous bulk revocation.
- Webhook signature verification, duplicate/replayed/out-of-order/missed events, webhook versus sweep concurrency, late reader sync after a newer revocation, overlapping sweep jobs, interrupted writes and retry/idempotence.
- Authorized admin and denied non-admin/anonymous requests, role trust boundaries, cross-account access, direct protected-content requests, stale sessions/permissions, signed URLs and browser/CDN cache behavior where relevant. Revocation must prevent subsequent protected retrieval; previously delivered content cannot generally be recalled.
- Scheduler failure, never-started job, monitoring failure, outage policy boundary and recovery, rollback and migration compatibility. Test existing Boosty/key/manual/Discord flows for regressions as applicable.

Define measurable thresholds with the owner: maximum ordinary sync delay, revocation delay after confirmed loss of eligibility, maximum data age/outage tolerance, alert thresholds and recovery objectives. Do not invent numerical targets without understanding product needs and provider constraints.

Monitoring should report last successful complete sweep, job start/finish, credential health, age of authoritative data, discrepancies, errors, proposed/applied change counts and reasons. Independent heartbeat monitoring must detect jobs that never run; alerts emitted only by the failing job are insufficient. Audit each mutation with source, evidence freshness, reason, previous/new state, correlation reference and actor as appropriate, while excluding secrets and unnecessary PII.

## 9. Durable prevention and broader audit

Document and test system invariants in project architecture, `AGENTS.md` or equivalent instructions, and automated tests/DB constraints where compatible with legitimate grant types:

- Patreon-derived access is supported by verified eligibility or an explicit bounded transition/outage policy.
- Reader activity is not a prerequisite for routine renewal or revocation of already-linked memberships.
- Unknown provider state is distinct from confirmed ineligibility; stale results cannot overwrite newer authoritative decisions.
- Entitlement changes are atomic, privileged, source-scoped and auditable.
- Every recurring entitlement has reliable freshness/expiration/revocation enforcement; permanent manual or purchased access is governed by its own policy.
- Operational failure and absence of expected execution are independently detectable.

After containment, audit Boosty, Discord-based access, purchased keys, manual grants, tier inheritance, RLS/DB authorization, Edge Functions, content delivery/caches, privileged admin actions and any multisite boundaries. This incident is a reason to review those systems, not evidence that they are broken. Keep that audit scoped separately so it does not delay safe Patreon containment.

## 10. Required next response from the assigned agent

Use this file as a review checklist, not as unquestionable source truth. For each material claim, label it reproduced, contradicted, unverified or not applicable. Cite repository file/line, commit, deployed version, sanitized log reference or query evidence as appropriate. Clearly identify any inaccessible source or owner action needed.

Return a concise plain-English executive summary followed by the corrected evidence/count table, verified root causes versus hypotheses, immediate containment preview, permanent remediation options and recommended sequence, test/rollout/rollback criteria, and explicit decisions needed from the owner. Include what will change, what will remain unchanged, why, and whether readers need to do anything. No secrets, no browser takeover, no production writes/deployments without explicit authorization. Read-only investigation and planning are the requested initial scope; avoid unrelated changes.

**Agent A handoff:** supply or update the separate Aqua case file with exact chronology, correlation references, actual code/deployment changes, confirmed token failure, successful creator lookup, current access state, and unresolved questions. Review Agent B's proposal adversarially, with particular attention to assumptions inherited from A's own prior changes.

**Agent B handoff:** independently reproduce the CSV discrepancy categories and source findings, reconcile the ambiguous 244/245 count, provide the containment and permanent remediation plan, and respond to the review findings with evidence. Own implementation only after approval; coordinate with A to prevent conflicting edits.
