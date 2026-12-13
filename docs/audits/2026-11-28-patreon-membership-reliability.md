# Patreon membership reliability audit and rollout proposal

**Status:** Read-only audit and proposed design. No deployments, migrations, access changes, token rotations, or schedules authorized by this document.

## Confirmed today

- Evil Archive already has Patreon V2 reader OAuth, stable Patreon user IDs on linked site accounts, four enabled tier-ID mappings, entitlement rows, and existing chapter authorization. Keep these interfaces. In a live split test, a creator-side lookup recognized a paid Nemesis membership while the old reader OAuth refresh was rejected. Creator-side lookup in Admin is currently read-only and checks one account at a time.
- The ordinary reader verifier still drives sync from browser activity and a reader credential. It treats a terminal Patreon refresh error as a generic failure. The saved credential can fail before the API ever checks whether the user paid. The read-only pilot does not update access. The precise cause of the original rejection is unknown; separate refresh and token persistence is a plausible failure mode, not an established cause.
- The existing `provider-webhook` expects a custom shared header, a normalized payload, and sometimes a site user ID. It does not verify Patreon's raw signed webhook body. No Patreon webhook or campaign resync audit entries appeared in the last 90 days. Do not replace the generic endpoint or assume native Patreon already uses it.
- Live catalog: Supabase Vault is installed; `pg_cron` and `pg_net` are not. The repo has no tracked scheduler for this flow, and the database has no Cron catalog. An external scheduler or webhook relay outside the repo/project audit is not ruled out. Check with the owner before enabling a scheduler or registering a duplicate webhook.
- Admin's Reader CRM, existing entitlement audit table, and Edge Function logs are reusable. A reader-notification email path uses Resend, but its subscriber publication queue is not a suitable incident queue; reuse the authorized mail transport if configured, not reader recipients, rows, or the same job.
- The live chapter predicate uses effective active rows with active tiers and effective dates, and gives Writer test overrides their own rules. Audit test/administrator accounts separately, and do not override manual, key, or Boosty grants.

## Read-only count method

1. Run the local exporter with a hidden Creator's Access Token prompt. Scan the entire fixed campaign, follow every cursor, reject duplicate IDs, incomplete pages or inconsistent reported totals, and keep no names, emails, addresses or credentials. Use the temporary export only on this machine.
2. Capture one read-only, consistent site snapshot via the restricted role. Join exact linked Patreon user IDs (pseudonymized in the roster export), not display names or billing email. Compare the highest current entitled paid tier versus live ranked site access. Record both snapshot times; there is no cross-system atomic snapshot, so changes during that window are timing candidates.
3. Count linked paid accounts with no access or insufficient tier, confirmed formerly paid accounts with a still-effective Patreon grant (show which would lose access without that grant), and excess Patreon tier after downgrade. Keep independent grants, unlinked patrons, protected paid-through cases, incomplete/missing roster or mapping cases, and orphan/ambiguous accounts separate. An absent record alone is not a cancellation.

**Exact counts:** Pending a complete verified creator roster export. The existing site-only audit recorded 568 active Patreon links, 114 with no effective Patreon grant and a last sync older than 30 days, and separately 135 effective non-expiring Patreon grants with a last sync older than 30 days. These are review populations, not confirmed mismatches.

## Proposed production design

| Part | Reuse | Add only what is missing |
|---|---|---|
| Account ownership | Existing Patreon OAuth and stored provider user ID | Keep the OAuth callback and current sign-in intact during migration. Only link or relink when the user proves ownership. After rollout, a linked user’s routine access update never requires their Patreon refresh token. |
| Membership source | Proven creator campaign API and current tier-ID mappings | A shared creator membership client fetches only necessary fields. One server-side reconciler compares Patreon facts with just the Patreon-sourced entitlement. It uses one transaction for a linked reader’s change plus audit, is idempotent, and refuses to supersede newer state. The same trusted path handles manual admin retries, webhook-triggered reads and scheduled checks. |
| Scheduler | Supabase project and function hosting | If no external scheduler is already operating, enable Supabase Cron and `pg_net` in an owner-reviewed migration. Tick a protected worker with a dedicated server-only credential, never a public key or a service credential in the browser. Start with a full sweep every 15 minutes, subject to observed API/runtime limits; resume large scans from persisted cursors and publish a snapshot only when complete. Use an independent heartbeat alert if the scheduler itself stops. |
| Fast events | Existing Edge Functions and entitlement rules | Add a Patreon-specific intake; leave the existing generic webhook alone. Verify the signature against the raw bytes and allowlist the campaign and relevant V2 events. Store a durable deduplicated job before acknowledging. A webhook is a signal to read current authoritative state, not a command that can revoke access; this tolerates duplicate, missing and out-of-order events. Scheduled sweeps catch lost or unconfigured events. |
| Creator credential | Existing V2 client; installed Vault | Securely seed the creator-side access/refresh pair in an owner-controlled store, preferably Vault after permission review. Keep creator credentials separate from reader OAuth; access only through narrowly scoped server-only operations. Refresh before expiry under a single-writer lease, persist the replacement pair atomically before further provider calls, and reject stale writers. If Patreon revokes the refresh grant or refresh delivery is ambiguous, stop replaying it, alert Admin to reauthorize only the creator integration, and preserve the reader access safety policy. |
| Admin and alerts | Reader CRM, entitlement audit log, Edge logs, approved mail transport | Admin page shows last complete run, age, last webhook/credential check, backlog, failures and discrepancy counts by category, with a safe correlation ID and affected readers. Alert on creator authorization failure, a stale/missing heartbeat, growing backlog or repeat failures, with dedupe and recovery notices. Never log credentials or raw webhook payloads. |

### Access policy

- A confirmed entitlement can grant, restore, upgrade or downgrade to the currently entitled paid tier. Use tier IDs and effective terms rather than the display name or whether a patron clicked cancel.
- A canceled-but-still-paid patron retains the tier through the verified paid-through period. Reduce or expire only when reliable provider evidence shows entitlement ended, or an already verified end date has passed according to the approved policy. Honor refunds/declines only according to verified current rights, not the event name.
- A timeout, rate limit, token rejection, partial roster, missing mapping, contradictory payment state, or absent record by itself is **unknown**, not canceled. Do not write a cancellation or extend access indefinitely on an error. Keep the last verified state, and put any bounded grace past a known renewal boundary behind a separate owner-approved policy. Back off with jitter and honor Patreon's retry hints; stop and alert on terminal authorization failures.
- Update only the matching Patreon entitlement, never independent grants or identity links. For removals/downgrades, initially require an explicit current provider observation or a targeted follow-up after a complete sweep. Use verified timestamps/versioning and fencing so a late webhook cannot overwrite newer information. Avoid a mass revoke from an empty or unexpectedly changed roster.

### Rollout and acceptance

1. **This audit:** publish point-in-time counts and unresolved exceptions; no writes.
2. **Staging:** test native signature verification, duplicate and late deliveries, lost events, whole/partial pagination, limits and timeouts, refresh rotation and crashes, concurrent reader/link activity, paid-through cancellation, downgrade, declined payment, and a return like the pilot. Verify non-admin denial, worker-only credentials, alert delivery and redaction.
3. **Production report-only:** after approval, deploy the worker with all writes disabled; compare at least two full consecutive sweeps and manual samples, verify heartbeat and alert delivery, and observe webhook arrivals. Do not change reader auth or entitlements yet.
4. **Controlled writes:** grant/upgrade a small allowlisted set first. Confirm correct site access and zero changes to other grant sources. Enable full increases next; enable downgrades and revocations separately after paid-through/absence tests and owner sign-off. Add an operator kill switch that stops writes without disabling reporting. Preserve reasoned before/after audit records; reverse only reviewed erroneous changes, never bulk restore memberships blindly.
5. **Clean up after proof:** stop reader-side Patreon refresh as the normal entitlement path, keep initial OAuth and explicit relink intact, and retain the read-only Admin lookup. Keep the existing Boosty and non-Patreon paths unchanged.

### Owner actions

- **Now:** run the hidden-prompt roster export and tell Codex that it finished. No token in chat, no browser control, no production action.
- **After seeing counts and approving the plan:** confirm any external schedule/relay, choose alert recipients and the outage grace policy, then provision the creator credential pair and dedicated webhook/worker secrets through the owner-controlled deployment workflow. Review and apply any new production migration yourself.

### Provider references

- [Patreon campaign member endpoint and current entitled tiers](https://docs.patreon.com/#get-api-oauth2-v2-campaigns-campaign_id-members)
- [Patreon webhook signing and events](https://docs.patreon.com/#webhooks)
- [Patreon OAuth and rate limits](https://docs.patreon.com/#oauth)
- [Supabase scheduling](https://supabase.com/docs/guides/functions/schedule-functions) and [Vault](https://supabase.com/docs/guides/database/vault)
